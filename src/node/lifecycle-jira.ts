// Jira Cloud: reading, discovery and field updates. Requests go through the shared transport.
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { itemKind } from '../core/lifecycle-kinds.js';
import { typesFor } from '../core/lifecycle-profile.js';
import { LifecycleChoiceError } from '../core/lifecycle-defaults.js';
import { DEPENDENCIES_FIELD, snapshotJson, type LifecycleItemV1, type SourceEvidenceV1 } from '../core/lifecycle.js';
import {
  LifecycleWaitError,
  DESCRIPTION, field, fieldsObject, itemCoverage, itemType, label, linkList, list, listLimit, numericId, projectGuid, webLabel, unknownLinks,
  type Account, type CommonRead, type Discovery, type LeftOut, type LifecycleLink, type ProviderFieldUpdate, type ProviderRequest,
  type ProviderUpdates, type UpdateSession,
} from '../core/lifecycle-provider.js';
import { boundedJson } from './http.js';
import { send, transport } from './lifecycle-transport.js';

const jiraIssue = z.object({ id: numericId, key: z.string(), fields: fieldsObject });
const linkedIssue = z.object({ id: numericId });
const jiraLinks = z.array(z.object({
  type: z.object({ name: z.string(), inward: z.string().optional().catch(undefined), outward: z.string().optional().catch(undefined) }),
  inwardIssue: linkedIssue.optional(),
  outwardIssue: linkedIssue.optional(),
}));

/** The link types of a Jira site that have a kind of their own. A site can rename them or add others. */
const jiraLinkKinds = new Map<string, LifecycleLink['kind']>([['Blocks', 'blocks'], ['Relates', 'related'], ['Duplicate', 'duplicate']]);
/** Jira puts every status in one of these categories, whatever the status is called. */
const jiraStateCategories = new Map<string, NonNullable<LifecycleItemV1['stateCategory']>>([
  ['new', 'open'], ['indeterminate', 'in-progress'], ['done', 'closed'],
]);

/** Issue links, apart from the ones that "depend on". Subtasks and development links are not asked for, so never whole. */
function jiraItemLinks(links: z.infer<typeof jiraLinks>) {
  const result = linkList();
  for (const { type, inwardIssue, outwardIssue } of links) {
    // An inward "Blocks" link says that this issue depends on the other one, which `dependencies` records.
    if (inwardIssue && type.name === 'Blocks') continue;
    const target = outwardIssue ?? inwardIssue;
    if (target) result.add(jiraLinkKinds.get(type.name) ?? 'other', (outwardIssue ? type.outward : type.inward) ?? type.name, target.id);
  }
  return result.result(false);
}

/** Jira leaves `parent` out of an issue that has none. A subtask always has one, so without it that is unknown. */
function jiraParent(value: unknown, subtask: boolean): NonNullable<LifecycleItemV1['parent']> {
  if (value === undefined || value === null) return { coverage: subtask ? 'unknown' : 'absent' };
  const parent = linkedIssue.safeParse(value);
  return parent.success ? { coverage: 'observed', id: parent.data.id } : { coverage: 'unknown' };
}

/** The list names items by key. As in the read, a subtask without a parent has one that was not read. */
function listedParent(value: unknown, subtask = false): { parent?: string | null } {
  if (value === undefined || value === null) return subtask ? { parent: null } : {};
  const parent = z.object({ key: z.string().max(80) }).safeParse(value);
  return { parent: parent.success ? parent.data.key : null };
}

// `apiBase` is set only by the local session after it verified the Atlassian gateway for a scoped token.
// Without `criteriaField` the specification of an issue is its description: no criteria are asked for or recorded.
export type JiraReadRequest = CommonRead & { provider: 'jira-cloud'; criteriaField?: string; apiBase?: string };

export function jiraCredentials(env: NodeJS.ProcessEnv) {
  if (env.SPECTORQUE_JIRA_EMAIL && env.SPECTORQUE_JIRA_API_TOKEN) {
    return 'Basic ' + Buffer.from(env.SPECTORQUE_JIRA_EMAIL + ':' + env.SPECTORQUE_JIRA_API_TOKEN).toString('base64');
  }
  throw new Error('Provide SPECTORQUE_JIRA_EMAIL and SPECTORQUE_JIRA_API_TOKEN in the local environment.');
}

const jiraKey = /^[A-Z][A-Z0-9_]{0,63}-[1-9][0-9]{0,14}$/;
export const jiraItemId = (id: string) => numericId.safeParse(id).success || jiraKey.test(id);
export const jiraCriteriaField = /^customfield_[1-9][0-9]{0,14}$/;
export const jiraProjectKeyPattern = /^[A-Z][A-Z0-9_]{0,63}$/;
export const jiraOrigin = (tenant: string) => 'https://' + tenant + '.atlassian.net';

/** The type of an issue. `hierarchyLevel` is over 0 for an epic and what is above it, and under 0 for a subtask, in company-managed
 *  and team-managed projects alike: `IssueTypeDetails` in the REST API of Jira Cloud. */
const jiraType = z.object({ subtask: z.boolean(), name: z.string().min(1), id: z.string().optional().catch(undefined),
  hierarchyLevel: z.number().int().optional().catch(undefined) });

const jiraHistory = z.object({ startAt: z.literal(0), total: z.number().int().min(0).max(100),
  isLast: z.boolean(), values: z.array(z.object({ id: z.string().min(1).max(512), created: z.string(),
    author: z.object({ accountId: z.string().min(1) }),
    items: z.array(z.object({ fieldId: z.string().optional() })).min(1),
  })).max(100) }).refine(page => page.isLast && page.values.length === page.total &&
    new Set(page.values.map(entry => entry.id)).size === page.values.length &&
    page.values.every(entry => Number.isFinite(Date.parse(entry.created))));

/** The project of a selection. Undefined when the provider does not give it: it does not exist or is not visible. */
export async function jiraProject(get: ProviderRequest, base: string, project: string) {
  return z.object({ id: numericId }).safeParse(await get(base + '/rest/api/3/project/' + encodeURIComponent(project))).data;
}

export async function readJira(request: JiraReadRequest, get: ProviderRequest) {
  const site = request.apiBase ?? jiraOrigin(request.tenant);
  const base = site + '/rest/api/3';
  const found = await jiraProject(get, site, request.project);
  if (!found) throw new Error('Could not resolve the selected Jira project.');
  const project = { data: found };
  const types = typesFor(request.profile, { provider: 'jira-cloud', origin: jiraOrigin(request.tenant), projectId: project.data.id });
  const { criteriaField } = request;
  const fields = ['project', 'summary', 'status', 'issuetype', 'updated', 'parent', 'issuelinks', 'description',
    ...(criteriaField ? [criteriaField] : [])];
  const items = new Map<string, LifecycleItemV1>();
  const leftOut: LeftOut[] = [];
  for (const requested of request.ids) {
    // Jira would otherwise answer without a field that it failed to load, and a missing `parent` or `issuetype` would be
    // read as the issue having none. With `failFast` the request fails instead.
    const raw = await get(base + '/issue/' + encodeURIComponent(requested) + '?fields=' + fields.join(',') + '&failFast=true');
    // A 404 is an issue that was deleted or that this account cannot see, and Jira does not say which.
    if (raw === undefined) { leftOut.push({ reason: 'not-received', id: requested }); continue; }
    const row = jiraIssue.safeParse(raw);
    if (!row.success) throw new Error('Invalid Jira issue response.');
    const { id, key, fields: values } = row.data;
    const projectRef = linkedIssue.safeParse(values.project);
    const issueType = jiraType.safeParse(values.issuetype);
    const parent = jiraParent(values.parent, issueType.data?.subtask ?? true);
    // By its ID, as the items are and as Jira names a parent, whether it was asked for by ID or by key.
    const leave = (reason: LeftOut['reason'], type?: LeftOut['type']) => leftOut.push({ reason, id, key, ...(type ? { type } : {}), parent });
    if (!projectRef.success || projectRef.data.id !== project.data.id) { leave('outside-scope'); continue; }
    if ((numericId.safeParse(requested).success ? id : key) !== requested || items.has(id)) {
      throw new Error('Unexpected Jira issue identity. Read renamed issues by stable ID.');
    }
    const updated = z.string().min(1).max(64).safeParse(values.updated);
    if (!updated.success) throw new Error('Missing Jira update timestamp.');
    const type = issueType.success ? itemType(issueType.data.name, issueType.data.id) : undefined;
    const kind = issueType.success ? itemKind(type, { provider: 'jira-cloud', ...issueType.data }, types) : undefined;
    if (!issueType.success || !type || !kind) {
      leave('type-not-mapped', type);
      continue;
    }
    const status = z.object({ name: z.string(), statusCategory: z.object({ key: z.string() }).optional().catch(undefined) })
      .safeParse(values.status);
    const observed = [
      field('title', values.summary, updated.data, 'text'),
      field('state', status.success ? status.data.name : undefined, updated.data, 'text'),
      // Jira sends null for an empty field. One that it leaves out was not received. No request that is made here proves
      // that a field does not apply to an issue, so none is recorded as `not-applicable`.
      field(DESCRIPTION, values.description, updated.data, 'adf-json'),
    ];
    // The history is only proof of a change to the criteria, so without that field neither is read.
    if (kind !== 'task' && criteriaField) {
      observed.push(field(criteriaField, values[criteriaField], updated.data, 'adf-json'));
      try {
        const history = jiraHistory.safeParse(await get(base + '/issue/' + id + '/changelog?startAt=0&maxResults=100'));
        const confirmation = jiraIssue.safeParse(await get(base + '/issue/' + id + '?fields=updated,' + criteriaField));
        const criteria = observed.find(entry => entry.id === criteriaField);
        if (history.success && confirmation.success && confirmation.data.id === id &&
            confirmation.data.fields.updated === updated.data &&
            isDeepStrictEqual(confirmation.data.fields[criteriaField], values[criteriaField]) &&
            history.data.values.every(entry => Date.parse(entry.created) <= Date.parse(updated.data)) &&
            criteria?.coverage === 'observed') {
          criteria.evidence.historyIds = history.data.values.map(entry => entry.id);
        }
      } catch (error) {
        if (error instanceof LifecycleWaitError) throw error;
        // Missing history proof never grants assisted verification authority.
      }
    }

    const links = jiraLinks.safeParse(values.issuelinks);
    const dependencies = new Set<string>();
    for (const link of links.success ? links.data : []) {
      if (link.type.name === 'Blocks' && link.inwardIssue) dependencies.add(link.inwardIssue.id);
    }
    const dependenciesKnown = links.success && links.data.every(link => Boolean(link.inwardIssue || link.outwardIssue));
    // Recorded as the Azure reader does: the coverage of the item alone does not say which data is missing.
    if (!dependenciesKnown) observed.push({ id: DEPENDENCIES_FIELD, coverage: 'unknown' });
    items.set(id, { id, key, kind, fields: observed, coverage: itemCoverage(observed, dependenciesKnown && parent.coverage !== 'unknown'),
      dependencies: [...dependencies], type, parent,
      links: links.success ? jiraItemLinks(links.data) : unknownLinks(),
      stateCategory: jiraStateCategories.get(status.success ? status.data.statusCategory?.key ?? '' : '') ?? 'unknown',
      milestones: { coverage: 'unknown' } });
  }
  return { projectId: project.data.id, items, leftOut };
}

/** The account that the writes are made as. */
export async function jiraIdentity(get: ProviderRequest, base: string) {
  return z.object({ accountId: z.string().min(1) }).safeParse(await get(base + '/rest/api/3/myself')).data?.accountId;
}

/**
 * The person says which kind of API token they hold, so the credential goes to exactly one host: a token without
 * scopes to the site itself, a token with scopes to the Atlassian gateway for that site's cloud ID. The cloud ID
 * lookup carries no credential.
 */
export async function jiraAccess(tenant: string, scoped: boolean, authorization: string, fetcher: typeof fetch) {
  const get = transport(authorization, fetcher);
  const base = await jiraApiBase(tenant, scoped, fetcher);
  return { account: await jiraAccount(get, base), base, get };
}

/** Where the token goes: the site, or for a token with scopes the Atlassian gateway of that site. Sends no credential. */
export async function jiraApiBase(tenant: string, scoped: boolean, fetcher: typeof fetch) {
  // The tenant is part of the host that is asked.
  if (!webLabel.safeParse(tenant).success) throw new Error('Invalid Lifecycle tenant, project or item IDs.');
  const site = jiraOrigin(tenant);
  if (!scoped) return site;
  const info = await send(fetcher, site + '/_edge/tenant_info', { headers: { Accept: 'application/json' } });
  // A 404 is a site that does not exist, said as an answer without a cloud ID is. Any other refusal stays as it was.
  let answer: unknown;
  if (!info.ok) {
    await info.body?.cancel();
    if (info.status !== 404) throw new Error('Could not resolve the Jira site.');
  } else {
    answer = await boundedJson(info, 10_000).catch(error => { if (!(error instanceof SyntaxError)) throw error; });
  }
  const cloudId = z.object({ cloudId: projectGuid }).safeParse(answer).data?.cloudId;
  if (!cloudId) throw new LifecycleChoiceError('lifecycle.connection.noCloudId', { tenant: snapshotJson(tenant) });
  return 'https://api.atlassian.com/ex/jira/' + cloudId.toLowerCase();
}

export async function jiraAccount(get: ProviderRequest, base: string): Promise<Account> {
  const user = z.object({ accountId: z.string().min(1).max(128), displayName: label.optional() })
    .parse(await get(base + '/rest/api/3/myself'));
  return { id: user.accountId, name: user.displayName?.trim() || user.accountId };
}

export async function jiraProjects(get: ProviderRequest, base: string): Promise<Discovery> {
  const page = z.object({ isLast: z.boolean().optional(),
    values: z.array(z.object({ key: z.string().regex(jiraProjectKeyPattern), name: label })).max(listLimit) })
    .parse(await get(base + '/rest/api/3/project/search?maxResults=' + listLimit + '&orderBy=name'));
  return list(page.values.map(project => ({ id: project.key, name: project.name, detail: project.key })), page.isLast === false);
}

export async function jiraFields(get: ProviderRequest, base: string): Promise<Discovery> {
  const fields = z.array(z.object({ id: z.string().max(256), name: label, custom: z.boolean().optional(),
    schema: z.object({ custom: z.string().max(256).optional() }).optional() })).max(5000).parse(await get(base + '/rest/api/3/field'));
  // The reader preserves Atlassian Document Format, which Jira stores for paragraph (textarea) custom fields.
  const options = fields.filter(field => jiraCriteriaField.test(field.id) && field.schema?.custom?.endsWith(':textarea'))
    .map(field => ({ id: field.id, name: field.name, detail: field.id, suggested: /accept|criteri/i.test(field.name) }))
    .sort((a, b) => Number(b.suggested) - Number(a.suggested) || a.name.localeCompare(b.name));
  return list(options);
}

/** One list of issues asks Jira for at most this many pages, whatever its tokens say. */
const jiraListPages = 10;
const jiraSearchPage = z.object({ isLast: z.boolean().optional(), nextPageToken: z.string().nullish(), issues: z.array(z.object({
  key: z.string().min(1).max(100),
  fields: z.object({ summary: label.nullish(), status: z.object({ name: label }).nullish(),
    issuetype: jiraType.extend({ name: label }).nullish(),
    // Read apart, so that a parent in a shape that is not known leaves only that unknown.
    parent: z.unknown().optional() }),
})).max(listLimit) });

/** What the transport says of a server that failed or that could not be reached. A refusal or a limit is neither. */
const jiraUnavailable = /^Lifecycle provider (?:returned HTTP 5\d\d\.|request failed\.)$/;

/** The issues of a project, page by page up to the list limit. The list is incomplete unless Jira ended it. */
export async function jiraItems(get: ProviderRequest, base: string, project: string): Promise<Discovery> {
  if (!jiraProjectKeyPattern.test(project)) throw new Error('Select a Jira project key.');
  const found = new Map<string, z.infer<typeof jiraSearchPage>['issues'][number]['fields']>();
  const tokens = new Set<string>();
  let nextPageToken: string | undefined;
  let complete = false;
  // The rule of the read: a type that it gives no kind is not selectable until a person maps it.
  const read = ({ issuetype: type }: z.infer<typeof jiraSearchPage>['issues'][number]['fields']) =>
    Boolean(type && itemKind(type, { provider: 'jira-cloud', subtask: type.subtask, hierarchyLevel: type.hierarchyLevel }));
  // The limit of a list is of what can be chosen, so the pages go on while the others take places in them.
  for (let request = 0; request < jiraListPages && [...found.values()].filter(read).length < listLimit; request++) {
    let answer: unknown;
    try {
      answer = await get(base + '/rest/api/3/search/jql', {
        jql: 'project = "' + project + '" ORDER BY key ASC', maxResults: listLimit, fields: ['summary', 'issuetype', 'status', 'parent'],
        ...(nextPageToken ? { nextPageToken } : {}) });
    } catch (error) {
      // What was listed stays, as an incomplete list.
      if (request && error instanceof Error && jiraUnavailable.test(error.message)) break;
      throw error;
    }
    const page = jiraSearchPage.parse(answer);
    const before = found.size;
    for (const { key, fields } of page.issues) found.set(key, fields);
    // Jira sends a null token, or none, with the last page.
    nextPageToken = page.nextPageToken ?? undefined;
    if (page.isLast === true || nextPageToken === undefined) { complete = page.isLast !== false; break; }
    // An empty or repeated token, or a page that adds nothing, could go on for ever.
    if (!nextPageToken || tokens.has(nextPageToken) || found.size === before) break;
    tokens.add(nextPageToken);
  }
  // Up to one limit of items to choose from, and one of the others.
  const kept = [0, 0];
  const listed = [...found].filter(([, fields]) => ++kept[read(fields) ? 0 : 1] <= listLimit);
  return { options: listed.map(([key, fields]) => {
    const type = fields.issuetype;
    return { id: key, name: fields.summary || key,
      detail: [key, type?.name, fields.status?.name].filter(Boolean).join(' · '),
      ...(type ? { type: { name: type.name, ...(type.id === undefined ? {} : { id: type.id }) } } : {}),
      ...listedParent(fields.parent, type?.subtask),
      ...(read(fields) ? {} : { disabled: true }) };
  }), limited: !complete || listed.length < found.size, ...(!complete || kept[1] > listLimit ? { uncounted: true } : {}) };
}

/** Only the selected criteria field is written, as an Atlassian document. */
export const jiraWritable = (operation: ProviderFieldUpdate, criteriaField?: string) =>
  operation.target.fieldId === criteriaField && operation.before.format === 'adf-json' && operation.after.format === 'adf-json';

/** A person saves the change in Jira. The history of the issue shows whether it was that change and no other. */
export function jiraUpdates({ get, base, accountId, identity, observe }: UpdateSession): ProviderUpdates {
  async function assistedHistoryMatches(operation: ProviderFieldUpdate, actual: SourceEvidenceV1) {
    const before = Date.parse(operation.before.revision.value);
    const after = Date.parse(actual.revision.value);
    if (!Number.isFinite(before) || !Number.isFinite(after) || after <= before) return false;
    const raw = await get(base + '/rest/api/3/issue/' + operation.target.itemId + '/changelog?startAt=0&maxResults=100');
    const page = jiraHistory.safeParse(raw);
    if (!page.success || !operation.before.historyIds) return false;
    const entries = page.data.values;
    const boundary = operation.before.historyIds;
    if (boundary.length > entries.length || boundary.some((id, index) => entries[index].id !== id)) return false;
    const changes = entries.slice(boundary.length);
    if (changes.length !== 1) return false;
    const change = changes[0];
    if (Date.parse(change.created) !== after || change.author.accountId !== accountId ||
        change.items.length !== 1 || change.items[0].fieldId !== operation.target.fieldId) return false;
    const reread = await observe(operation);
    return await identity() === accountId && reread?.revision.value === actual.revision.value &&
      reread.original === actual.original &&
      isDeepStrictEqual(reread.historyIds, entries.map(entry => entry.id));
  }

  return {
    async capability(operation, current) {
      if (!operation.before.historyIds || operation.before.historyIds.length >= 100 || !current.historyIds ||
          !isDeepStrictEqual(operation.before.historyIds, current.historyIds)) return 'unknown';
      const metadata = await get(base + '/rest/api/3/issue/' + operation.target.itemId + '/editmeta');
      const fields = z.object({ fields: fieldsObject }).safeParse(metadata).data?.fields;
      const edit = z.object({ operations: z.array(z.string()) }).safeParse(fields?.[operation.target.fieldId]);
      return edit.success && edit.data.operations.includes('set') ? 'assisted' : 'blocked';
    },
    // There is no direct write for Jira. The message is the one that a caller already receives.
    async apply() { throw new Error('Unsupported Azure criteria update.'); },
    async verify(operation, actual) {
      if (actual.original === operation.after.original) return assistedHistoryMatches(operation, actual);
      if (actual.format !== 'adf-json') return false;
      try { return isDeepStrictEqual(JSON.parse(actual.original), JSON.parse(operation.after.original)) &&
        await assistedHistoryMatches(operation, actual); }
      catch { return false; }
    },
  };
}
