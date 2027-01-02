// Azure DevOps: reading, discovery and field updates. Requests go through the transport that the caller built.
import { z } from 'zod';
import { t } from '../core/i18n.js';
import { itemKind, mappedKind, type TypeRule } from '../core/lifecycle-kinds.js';
import { typesFor } from '../core/lifecycle-profile.js';
import { DEPENDENCIES_FIELD, formatFieldId, type LifecycleItemV1 } from '../core/lifecycle.js';
import {
  DESCRIPTION, field, fieldsObject, itemCoverage, itemType, LifecycleWaitError, label, linkList, list, listLimit, numericId, projectGuid,
  readableProject, REPRO_STEPS,
  type Account, type CapturedField, type CommonRead, type Discovery, type DiscoveryOption, type LeftOut, type LifecycleLink, type ProviderFieldUpdate,
  type ProviderRefusal, type ProviderRequest, type ProviderUpdates, type UpdateSession,
} from '../core/lifecycle-provider.js';

const azureCriteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const azureDescription = 'System.Description';
/** The only read that asks for a preview version: 7.2 documents which fields are Markdown. Every other request is 7.1. */
const batchPreview = '7.2-preview.1';
/** The error types of Azure that refuse a version. A 400 without a readable type is taken as one of them. */
const versionErrors = new Set(['VssVersionOutOfRangeException', 'VssVersionNotSupportedException', 'VssInvalidPreviewVersionException']);
/** The link types that have a kind of their own. A predecessor is recorded in `dependencies` and the parent in `parent`. */
const azureLinks = new Map<string, LifecycleLink['kind']>([
  ['System.LinkTypes.Hierarchy-Forward', 'child'], ['System.LinkTypes.Dependency-Forward', 'blocks'],
  ['System.LinkTypes.Related', 'related'], ['System.LinkTypes.Duplicate-Forward', 'duplicate'],
  ['System.LinkTypes.Duplicate-Reverse', 'duplicate'], ['Microsoft.VSTS.Common.TestedBy-Forward', 'test'],
]);
/** An artifact link says what it points to in its name, such as "Fixed in Commit" or "GitHub Pull Request". */
const azureArtifacts: Array<[RegExp, LifecycleLink['kind']]> = [
  [/Pull Request$/, 'pull-request'], [/Commit$|Changeset$/, 'commit'], [/Branch$/, 'branch'],
];
const azureTarget = (url: string) => /\/_apis\/wit\/workItems\/([1-9][0-9]*)$/i.exec(url)?.[1];

/** What the relations of one work item say. Azure sends every relation of an item when they are expanded. */
function azureRelations(relations: Array<{ rel: string; url: string; attributes?: { name?: string } }>) {
  const dependencies = new Set<string>();
  const parents = new Set<string | undefined>();
  const links = linkList();
  let dependenciesKnown = true;
  for (const { rel, url, attributes } of relations) {
    // An attachment is a file of the item itself, not a link to something else.
    if (rel === 'AttachedFile') continue;
    // A remote link or a hyperlink can point to another organization or site, where the number means something else: it keeps
    // its whole address. A remote predecessor is not an item that `dependencies` can name.
    const remote = rel.startsWith('System.LinkTypes.Remote.');
    if (rel === 'System.LinkTypes.Remote.Dependency-Reverse') dependenciesKnown = false;
    const target = remote || rel === 'Hyperlink' ? undefined : azureTarget(url);
    if (rel === 'System.LinkTypes.Hierarchy-Reverse') parents.add(target);
    else if (rel === 'System.LinkTypes.Dependency-Reverse') {
      if (target) dependencies.add(target);
      else dependenciesKnown = false;
    } else if (rel === 'ArtifactLink') {
      const name = attributes?.name;
      links.add(azureArtifacts.find(([pattern]) => pattern.test(name ?? ''))?.[1] ?? 'other', name ?? rel, url);
    } else links.add(azureLinks.get(rel) ?? 'other', rel, azureLinks.has(rel) ? target : target ?? url);
  }
  const [id] = parents;
  const parent: NonNullable<LifecycleItemV1['parent']> = !parents.size ? { coverage: 'absent' }
    : parents.size === 1 && id ? { coverage: 'observed', id } : { coverage: 'unknown' };
  return { dependencies: [...dependencies], dependenciesKnown, parent, links: links.result(true) };
}

const notApplicable = Symbol('not-applicable');
/** The fields of one work item type. An answer without any is not a definition. */
const azureTypeFields = z.object({ value: z.array(z.object({ referenceName: z.string() })).min(1) });

const backlogLevel = z.object({ workItemTypes: z.array(z.object({ name: z.string() })) });
/** The backlog levels of the process of a project. Bugs are a category apart: a team decides where it shows them.
 *  Its reference is in docs/lifecycle-provider-feasibility.md, as that of the states below. */
const azureLevels = z.object({ taskBacklog: backlogLevel, requirementBacklog: backlogLevel,
  portfolioBacklogs: z.array(backlogLevel).nullish(), bugWorkItems: backlogLevel.nullish() });
/** The category of each state of each type. */
const azureStates = z.object({ workItemTypeMappedStates: z.array(z.object({ workItemTypeName: z.string(), states: z.record(z.string(), z.unknown()) })) });
const azureStateCategories = new Map<unknown, NonNullable<LifecycleItemV1['stateCategory']>>([
  ['Proposed', 'open'], ['InProgress', 'in-progress'], ['Resolved', 'in-progress'], ['Completed', 'closed'], ['Removed', 'removed'],
]);

/** What the process of the project says, asked for once by a read, or by all the reads of one connection. */
export interface AzureProcess {
  levels?: Map<string, Extract<TypeRule, { provider: 'azure-devops' }>['level']>;
  states?: Map<string, Map<string, unknown>>;
}

/** A batch holds `null`, or nothing, for an item that it omits. */
const azureBatch = z.object({
  value: z.array(z.object({
    id: z.number().int().positive(),
    rev: z.number().int().positive(),
    fields: fieldsObject,
    /** The format of the multi-line fields, which 7.2-preview.1 documents. `textFormat` reads it. */
    multilineFieldsFormat: z.unknown().optional(),
    relations: z.array(z.object({ rel: z.string(), url: z.string(),
      attributes: z.object({ name: z.string().optional().catch(undefined) }).optional().catch(undefined) })).optional(),
  }).nullable()).max(200),
});

/** The format of a text by `multilineFieldsFormat`, or undefined when nothing proves it. The reference of 7.2 does not
 *  say that a field without a mark is HTML: that is our reading of it until a live read confirms it, and it is not
 *  extended to 7.1, which does not document the member. Any other shape or value proves nothing. */
function textFormat(marks: unknown, name: string, documented: boolean): 'html' | 'markdown' | undefined {
  const unmarked = documented ? 'html' : undefined;
  if (marks === undefined || marks === null) return unmarked;
  if (typeof marks !== 'object' || Array.isArray(marks)) return undefined;
  const entries = Object.entries(marks);
  // Every reference name of Azure has a period: a map with another key is not a map of fields.
  if (entries.some(([key]) => !key.includes('.'))) return undefined;
  const found = entries.filter(([key]) => key.trim().toLowerCase() === name.toLowerCase())
    .map(([, mark]) => typeof mark === 'string' ? mark.trim().toLowerCase() : undefined);
  if (!found.length) return unmarked;
  const [mark] = found;
  return found.every(other => other === mark) && (mark === 'html' || mark === 'markdown') ? mark : undefined;
}

export type AzureReadRequest = CommonRead & { provider: 'azure-devops'; area: string };

export function azureCredentials(env: NodeJS.ProcessEnv) {
  const bearer = env.SPECTORQUE_AZURE_ACCESS_TOKEN;
  if (bearer) return 'Bearer ' + bearer;
  if (env.AZURE_DEVOPS_PAT) return 'Basic ' + Buffer.from(':' + env.AZURE_DEVOPS_PAT).toString('base64');
  throw new Error('Provide SPECTORQUE_AZURE_ACCESS_TOKEN or AZURE_DEVOPS_PAT in the local environment.');
}

export const azureItemId = (id: string) => numericId.safeParse(id).success && Number(id) <= 2147483647;
/** The tenant-specific Azure organization URL identifies the source. REST transport uses dev.azure.com/<tenant>. */
export const azureOrigin = (tenant: string) => 'https://' + tenant + '.visualstudio.com';
export const azureBase = (tenant: string) => 'https://dev.azure.com/' + tenant;

/** The project of a selection. Undefined when the provider does not give it: it does not exist or is not visible. */
export async function azureProject(get: ProviderRequest, tenant: string, project: string) {
  return z.object({ id: projectGuid, name: z.string() }).safeParse(
    await get(azureBase(tenant) + '/_apis/projects/' + encodeURIComponent(project) + '?api-version=7.1')).data;
}

/** An area is the project itself or one below it. A query for another one would not be about the selected project. */
export const azureAreaInProject = (area: string, name: string) => area === name || area.startsWith(name + '\\');

export async function readAzure(request: AzureReadRequest, get: ProviderRequest, expectedActor?: string, known: AzureProcess = {}) {
  const org = azureBase(request.tenant);
  const found = await azureProject(get, request.tenant, request.project);
  if (!found) throw new Error('Could not resolve the selected Azure project.');
  const project = { data: found };
  if (!azureAreaInProject(request.area, found.name)) throw new Error('Select an exact area within the Azure project.');
  const types = typesFor(request.profile, { provider: 'azure-devops', origin: azureOrigin(request.tenant), projectId: project.data.id });
  /** Without the levels no type can be told from another, so a read that needs them and does not get them stops. */
  const levelOf = async (type: string) => {
    if (!known.levels) {
      const answer = await azureProcessLevels(get, org + '/' + project.data.id);
      if (!answer.levels) {
        throw new Error(t(request.language, 'lifecycle.azureLevels', { answer: answer.status ?? t(request.language, 'lifecycle.azureLevelsNoAnswer') }));
      }
      known.levels = answer.levels;
    }
    return known.levels.get(type);
  };
  /** An optional question: when it fails, the categories stay unknown and the capture goes on. */
  const statesByType = async () => {
    if (!known.states) {
      const answer = azureStates.safeParse(await get(org + '/' + project.data.id + '/_apis/work/backlogconfiguration?api-version=7.1').catch(error => {
        if (error instanceof LifecycleWaitError) throw error;
        return undefined;
      }));
      known.states = new Map(answer.data?.workItemTypeMappedStates.map(entry => [entry.workItemTypeName, new Map(Object.entries(entry.states))]));
    }
    return known.states;
  };
  const items = new Map<string, LifecycleItemV1>();
  const leftOut: LeftOut[] = [];
  // Azure leaves an empty field out of the item, so an absent one is empty only where its type has the field.
  const typeFields = new Map<string, Set<string> | undefined>();
  /** What an item holds in a field: null when it is empty, `notApplicable` when the definition of its type was read and
   *  lacks the field, and undefined when that is not known. A definition that could not be read, for any reason, leaves
   *  the fields of its type unknown for the rest of the read: it is one optional question, so it never stops the read. */
  const valueOf = async (fields: Record<string, unknown>, name: string) => {
    if (fields[name] !== undefined) return fields[name];
    const type = encodeURIComponent(String(fields['System.WorkItemType']));
    if (!typeFields.has(type)) {
      const defined = await get(org + '/' + project.data.id + '/_apis/wit/workitemtypes/' + type + '/fields?api-version=7.1')
        .catch(error => {
          if (error instanceof LifecycleWaitError) throw error;
          return undefined;
        });
      const parsed = azureTypeFields.safeParse(defined);
      typeFields.set(type, parsed.success ? new Set(parsed.data.value.map(entry => entry.referenceName)) : undefined);
    }
    const defined = typeFields.get(type);
    return defined && (defined.has(name) ? null : notApplicable);
  };
  const recorded = (name: string, value: unknown, revision: string, format: 'html' | 'markdown'): CapturedField =>
    value === notApplicable ? { id: name, coverage: 'not-applicable' } : field(name, value, revision, format);
  // The preview version is asked for until Azure refuses it, and then the rest of this read uses 7.1.
  let version: typeof batchPreview | '7.1' = batchPreview;
  const readBatch = async (body: object): Promise<unknown> => {
    const ask = () => get(org + '/' + project.data.id + '/_apis/wit/workitemsbatch?api-version=' + version, body);
    try { return await ask(); }
    catch (error) {
      const refusal = (error as ProviderRefusal).refusal;
      if (version === '7.1' || !refusal || (refusal.typeKey && !versionErrors.has(refusal.typeKey))) throw error;
      version = '7.1';
      return ask();
    }
  };
  for (let offset = 0; offset < request.ids.length; offset += 200) {
    const ids = request.ids.slice(offset, offset + 200);
    const result = azureBatch.safeParse(await readBatch({ ids: ids.map(Number), $expand: 'Relations', errorPolicy: 'Omit' }));
    if (!result.success) throw new Error('Could not read the selected Azure work items.');
    const received = new Set<string>();
    for (const row of result.data.value) {
      if (!row) continue;
      const id = String(row.id);
      if (!ids.includes(id) || items.has(id)) throw new Error('Unexpected Azure work item identity.');
      received.add(id);
      if (row.fields['System.TeamProject'] !== project.data.name || row.fields['System.AreaPath'] !== request.area) {
        leftOut.push({ reason: 'outside-scope', id, parent: azureRelations(row.relations ?? []).parent });
        continue;
      }
      if (expectedActor !== undefined) {
        const editor = z.object({ id: projectGuid }).safeParse(row.fields['System.ChangedBy']);
        if (!editor.success || editor.data.id !== expectedActor) continue;
      }
      const revision = String(row.rev);
      const type = itemType(row.fields['System.WorkItemType']);
      const level = type && !mappedKind(type, types) ? await levelOf(type.name) : undefined;
      const kind = itemKind(type, { provider: 'azure-devops', level }, types);
      const { dependencies, dependenciesKnown, parent, links } = azureRelations(row.relations ?? []);
      if (!type || !kind) {
        leftOut.push({ reason: 'type-not-mapped', id, type, parent });
        continue;
      }
      const fields = [
        field('title', row.fields['System.Title'], revision, 'text'),
        field('state', row.fields['System.State'], revision, 'text'),
      ];
      // `multilineFieldsFormat` names the fields by their reference name; the description is recorded as `body`.
      const proofs: CapturedField[] = [];
      const rich = async (name: string, id: string) => {
        const format = textFormat(row.multilineFieldsFormat, name, version !== '7.1');
        const entry = recorded(id, await valueOf(row.fields, name), revision, format ?? 'html');
        if (!format && entry.coverage === 'observed') proofs.push({ id: formatFieldId(id), coverage: 'unknown' });
        return entry;
      };
      fields.push(await rich(azureDescription, DESCRIPTION));
      // Every field that holds a value comes with the item, so a text here is never left behind, whatever the type. An
      // empty one is asked about only for a bug: in another type it says nothing.
      if (row.fields[REPRO_STEPS] !== undefined || type.name === 'Bug' || level === 'bug') fields.push(await rich(REPRO_STEPS, REPRO_STEPS));
      if (kind !== 'task') fields.push(await rich(azureCriteria, azureCriteria));
      fields.push(...proofs);
      // Recorded as a field, as the GitHub reader does: the coverage of the item alone does not say which data is missing.
      if (!dependenciesKnown) fields.push({ id: DEPENDENCIES_FIELD, coverage: 'unknown' });
      items.set(id, { id, key: id, kind, fields, coverage: itemCoverage(fields, dependenciesKnown && parent.coverage !== 'unknown'),
        dependencies, type, parent, links, stateCategory: 'unknown', milestones: { coverage: 'unknown' } });
    }
    // Not returned: deleted or not visible to this account, and Azure does not say which.
    leftOut.push(...ids.filter(id => !received.has(id)).map(id => ({ reason: 'not-received' as const, id })));
  }
  const states = items.size ? await statesByType() : undefined;
  for (const item of items.values()) {
    const state = item.fields.find(entry => entry.id === 'state');
    if (state?.coverage !== 'observed') continue;
    item.stateCategory = azureStateCategories.get(states?.get(item.type!.name)?.get(state.evidence.original)) ?? 'unknown';
  }
  return { projectId: project.data.id, items, leftOut };
}

/** Azure DevOps answers a caller it does not know with one of these accounts: a public organization names the second. */
const anonymousAzure = new Set(['00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']);

/** The account that the writes are made as. Undefined when Azure does not know the caller. */
export async function azureIdentity(get: ProviderRequest, base: string) {
  const id = z.object({ authenticatedUser: z.object({ id: projectGuid }) })
    .safeParse(await get(base + '/_apis/connectionData')).data?.authenticatedUser.id;
  return id && anonymousAzure.has(id.toLowerCase()) ? undefined : id;
}

export async function azureAccount(get: ProviderRequest, tenant: string): Promise<Account> {
  const user = z.object({ authenticatedUser: z.object({ id: projectGuid, providerDisplayName: label.optional() }) })
    .safeParse(await get(azureBase(tenant) + '/_apis/connectionData')).data?.authenticatedUser;
  if (!user || anonymousAzure.has(user.id.toLowerCase())) throw new Error('Could not establish the Azure account.');
  return { id: user.id, name: user.providerDisplayName?.trim() || user.id };
}

export async function azureProjects(get: ProviderRequest, tenant: string): Promise<Discovery> {
  const page = z.object({ value: z.array(z.object({ id: projectGuid, name: label.min(1) })).max(1000) })
    .parse(await get(azureBase(tenant) + '/_apis/projects?$top=' + (listLimit + 1) + '&api-version=7.1'));
  // A project the reader does not accept is not offered, and the list says it is incomplete.
  const readable = page.value.filter(project => readableProject(project.name));
  return list(readable.map(project => ({ id: project.name, name: project.name }))
    .sort((a, b) => a.name.localeCompare(b.name)), readable.length < page.value.length);
}

interface AreaNode { name: string; hasChildren?: boolean; children?: AreaNode[] }
const areaNode: z.ZodType<AreaNode> = z.lazy(() => z.object({ name: label.min(1), hasChildren: z.boolean().optional(), children: z.array(areaNode).max(500).optional() }));

export async function azureAreas(get: ProviderRequest, tenant: string, project: string): Promise<Discovery> {
  const root = areaNode.parse(await get(azureBase(tenant) + '/' + encodeURIComponent(project) +
    '/_apis/wit/classificationnodes/areas?$depth=8&api-version=7.1'));
  const options: DiscoveryOption[] = [];
  // An area that is too deep or too long to list is not offered, and the list says it is incomplete.
  let omitted = false;
  const walk = (node: AreaNode, parent?: string) => {
    if (options.length > listLimit) return;
    const path = parent ? parent + '\\' + node.name : node.name;
    if (path.length <= 512) options.push({ id: path, name: path });
    else omitted = true;
    if (node.hasChildren && !node.children?.length) omitted = true;
    for (const child of node.children ?? []) walk(child, path);
  };
  walk(root);
  return list(options, omitted);
}

/** Where the process of a project has each type, or the status of the answer that did not say. */
async function azureProcessLevels(get: ProviderRequest, projectUrl: string) {
  let status: string | undefined;
  const answer = azureLevels.safeParse(await get(projectUrl + '/_apis/work/processconfiguration?api-version=7.1').catch(error => {
    if (error instanceof LifecycleWaitError) throw error;
    status = /HTTP \d{3}/.exec((error as Error).message)?.[0];
  }));
  if (!answer.success) return { status };
  const { taskBacklog, requirementBacklog, portfolioBacklogs, bugWorkItems } = answer.data;
  const levels: NonNullable<AzureProcess['levels']> = new Map();
  for (const [level, backlogs] of [['task', [taskBacklog]], ['requirement', [requirementBacklog]], ['portfolio', portfolioBacklogs ?? []],
    ['bug', bugWorkItems ? [bugWorkItems] : []]] as const) {
    for (const { name } of backlogs.flatMap(backlog => backlog.workItemTypes)) levels.set(name, level);
  }
  return { levels };
}

export async function azureItems(get: ProviderRequest, tenant: string, project: string, area: string): Promise<Discovery> {
  const base = azureBase(tenant) + '/' + encodeURIComponent(project) + '/_apis/wit/';
  // The area is a WIQL string literal: a quote is doubled, and the query only reads what the credential can see.
  const quoted = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const query = async (top: number, filter = '') => z.object({ workItems: z.array(z.object({ id: z.number().int().positive() })).max(20_000) })
    .parse(await get(base + 'wiql?$top=' + top + '&api-version=7.1', { query:
      'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.AreaPath] = ' +
      quoted(area) + filter + ' ORDER BY [System.Id]' })).workItems.map(item => item.id);
  // The first query is not filtered by type, so that a person sees every type. Up to two batches, every item of the area
  // is read, and the types that are not read are counted. In a larger area one batch shows them, without a count, and a
  // second query asks for the items that can be chosen by their types. Either way the requests are bounded.
  const whole = 2 * listLimit;
  const ids = await query(whole + 1);
  const counted = ids.length <= whole;
  const batch = async (ids: number[]) => z.object({ value: z.array(z.object({ id: z.number().int().positive(), fields: z.record(z.string(), z.unknown()) }).nullable()).max(listLimit) })
    .parse(await get(base + 'workitemsbatch?api-version=7.1',
      { ids, fields: ['System.Title', 'System.WorkItemType', 'System.State', 'System.Parent'], errorPolicy: 'Omit' }))
    .value.filter(row => row !== null).filter(row => ids.includes(row.id));
  const rows: Awaited<ReturnType<typeof batch>> = [];
  const asked = counted ? ids : ids.slice(0, listLimit);
  for (let offset = 0; offset < asked.length; offset += listLimit) rows.push(...await batch(asked.slice(offset, offset + listLimit)));
  const text = (value: unknown) => typeof value === 'string' ? value : '';
  // The levels of the process say which types are read, as in the read. Without them every type is listed as not read,
  // so that a person can map it.
  const process = rows.length ? await azureProcessLevels(get, azureBase(tenant) + '/' + encodeURIComponent(project)) : undefined;
  const levels = process?.levels;
  if (!counted && levels?.size) {
    const found = await query(listLimit + 1, ' AND [System.WorkItemType] IN (' + [...levels.keys()].map(quoted).join(', ') + ')');
    const more = found.slice(0, listLimit).filter(id => !asked.includes(id));
    if (more.length) rows.push(...await batch(more));
    asked.push(...more);
  }
  // Azure returns the type of every row. One without it is offered, and the read names it if it is not captured.
  const unread = new Map<string, number>();
  let choosable = 0;
  const options = rows.flatMap(row => {
    const type = text(row.fields['System.WorkItemType']);
    const parent = row.fields['System.Parent'];
    const read = !type || itemKind({ name: type }, { provider: 'azure-devops', level: levels?.get(type) });
    if (!read) unread.set(type, (unread.get(type) ?? 0) + 1);
    // The limit of a list is of what can be chosen: the other items stay, for a person to map their types.
    else if (++choosable > listLimit) return [];
    return [{
      id: String(row.id), name: text(row.fields['System.Title']) || String(row.id),
      detail: ['#' + row.id, type, text(row.fields['System.State'])].filter(Boolean).join(' · '),
      ...(type ? { type: { name: type } } : {}), ...(typeof parent === 'number' ? { parent: String(parent) } : {}),
      ...(read ? {} : { disabled: true }),
    }];
  });
  // An item the provider leaves out of the batch is not listed, and the list says it is incomplete.
  // A sign-in page, which a CLI command reports with its own status, refuses as a 401 does.
  const refused = /^HTTP (?:401|403|203|3\d\d)$/.test(process?.status ?? '');
  const listed: Discovery = { options, limited: !counted || choosable > listLimit || rows.length < asked.length,
    ...(refused ? { refused } : process && !levels ? { unreadLevels: true } : {}) };
  return counted ? { ...listed, unread: [...unread].map(([type, count]) => ({ type, count })) } : { ...listed, uncounted: true };
}

export const azureUnprovenCriteria = 'Azure did not prove the format of these acceptance criteria. ' +
  'They are not updated directly. Edit them in Azure Boards.';
export const azureMarkdownCriteria = 'These acceptance criteria are written in Markdown, and they are not updated directly. ' +
  'Edit them in Azure Boards.';

/** Only the criteria of a work item are written, in HTML. Markdown criteria are refused by name. */
export function azureWritable(operation: ProviderFieldUpdate) {
  if (operation.target.fieldId !== azureCriteria) return false;
  if (operation.before.format === 'markdown' || operation.after.format === 'markdown') throw new Error(azureMarkdownCriteria);
  return operation.before.format === 'html' && operation.after.format === 'html';
}

/** A patch that the revision guards. Azure validates it first without saving it. */
export function azureUpdates({ get, base, projectId, accountId, identity, observe, supported }: UpdateSession): ProviderUpdates {
  async function patch(operation: ProviderFieldUpdate, validate: boolean) {
    const revision = Number(operation.before.revision.value);
    if (!supported(operation) || !Number.isSafeInteger(revision) || revision <= 0 ||
        String(revision) !== operation.before.revision.value) throw new Error('Unsupported Azure criteria update.');
    if (await identity() !== accountId) throw new Error('Lifecycle account changed before update.');
    const current = await observe(operation);
    if (!current || current.format !== operation.before.format || current.original !== operation.before.original ||
        current.revision.kind !== operation.before.revision.kind || current.revision.value !== operation.before.revision.value) {
      throw new Error('Lifecycle source changed before update.');
    }
    const path = '/' + projectId + '/_apis/wit/workitems/' + operation.target.itemId + '?api-version=7.1';
    const result = await get(base + path + (validate ? '&validateOnly=true' : ''), [
      { op: 'test', path: '/rev', value: revision },
      { op: 'replace', path: '/fields/' + azureCriteria, value: operation.after.original },
    ], true);
    const response = z.object({ id: z.number(), fields: fieldsObject.optional() }).safeParse(result);
    if (!response.success || response.data.id !== Number(operation.target.itemId)) {
      throw new Error('Azure did not return the expected work item identity.');
    }
    return response.data.fields?.[azureCriteria];
  }

  return {
    editor: accountId,
    async capability(operation) {
      const preview = await patch(operation, true);
      if (typeof preview !== 'string') return 'unknown';
      return preview === operation.after.original ? 'direct' : 'blocked';
    },
    async apply(operation) { await patch(operation, false); },
    async verify(operation, actual, acknowledged) {
      const before = Number(operation.before.revision.value);
      return acknowledged && Number.isSafeInteger(before) && before > 0 && String(before) === operation.before.revision.value &&
        actual.revision.value === String(before + 1) && actual.original === operation.after.original;
    },
  };
}
