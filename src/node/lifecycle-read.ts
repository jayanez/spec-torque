import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { fittingItems, LifecycleSnapshotError, parseSourceSnapshot, snapshotJson, type CaptureLimit, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import type { Language } from '../core/types.js';
import { boundedJson } from './http.js';

export const webLabel = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
const numericId = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const projectGuid = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
const azureCriteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const azureDescription = 'System.Description';
const fieldsObject = z.record(z.string(), z.unknown());
const azureBatch = z.object({
  value: z.array(z.object({
    id: z.number().int().positive(),
    rev: z.number().int().positive(),
    fields: fieldsObject,
    /** The multi-line fields that a person wrote in Markdown. Azure documents it for writes, and not in this answer: without it,
     *  or with a value that is not known, a text is recorded as HTML, the default. To be confirmed with a real account. */
    multilineFieldsFormat: fieldsObject.nullish().catch(undefined),
    relations: z.array(z.object({ rel: z.string(), url: z.string() })).optional(),
  })).max(200),
});
const jiraIssue = z.object({ id: numericId, key: z.string(), fields: fieldsObject });
const linkedIssue = z.object({ id: numericId });
const jiraLinks = z.array(z.object({
  type: z.object({ name: z.string() }),
  inwardIssue: linkedIssue.optional(),
  outwardIssue: linkedIssue.optional(),
}));

interface CommonRead {
  tenant: string;
  project: string;
  ids: string[];
  language: Language;
}

export type LifecycleReadRequest = CommonRead & (
  { provider: 'azure-devops'; area: string } |
  // `apiBase` is set only by the local session after it verified the Atlassian gateway for a scoped token.
  { provider: 'jira-cloud'; criteriaField: string; apiBase?: string }
);

type Field = LifecycleItemV1['fields'][number];
/** The description of an item has the name that it has in a GitHub capture. */
const DESCRIPTION = 'body';

/** An issue names its type as the project does, so the name can be in Spanish. Its other type fields do not tell a story from a task. */
const jiraKinds = new Map<string, LifecycleItemV1['kind']>([
  ['Story', 'requirement'], ['Historia', 'requirement'], ['Historia de usuario', 'requirement'],
  ['Task', 'task'], ['Tarea', 'task'],
]);

/** What a Jira issue is read as. Undefined for a type that is not read, such as an epic or a bug. */
export const jiraKind = (type: { name: string; subtask: boolean }) => type.subtask ? 'task' : jiraKinds.get(type.name);

function field(id: string, value: unknown, revision: string, format: 'text' | 'html' | 'markdown' | 'adf-json'): Field {
  if (value === undefined) return { id, coverage: 'unknown' };
  if (value === null || value === '') return { id, coverage: 'absent' };
  const original = format === 'adf-json'
    ? (z.object({ type: z.literal('doc'), version: z.literal(1), content: z.array(z.unknown()) }).safeParse(value).success
      ? JSON.stringify(value) : undefined)
    : (typeof value === 'string' ? value : undefined);
  if (!original || original.length > 100_000) return { id, coverage: 'unsupported' };
  return { id, coverage: 'observed', evidence: {
    format, original, firstLine: 1, revision: { kind: 'provider', value: revision },
  } };
}

export function credentials(request: Pick<LifecycleReadRequest, 'provider'>, env: NodeJS.ProcessEnv) {
  if (request.provider === 'azure-devops') {
    const bearer = env.SPECTORQUE_AZURE_ACCESS_TOKEN;
    if (bearer) return 'Bearer ' + bearer;
    if (env.AZURE_DEVOPS_PAT) return 'Basic ' + Buffer.from(':' + env.AZURE_DEVOPS_PAT).toString('base64');
    throw new Error('Provide SPECTORQUE_AZURE_ACCESS_TOKEN or AZURE_DEVOPS_PAT in the local environment.');
  }
  if (env.SPECTORQUE_JIRA_EMAIL && env.SPECTORQUE_JIRA_API_TOKEN) {
    return 'Basic ' + Buffer.from(env.SPECTORQUE_JIRA_EMAIL + ':' + env.SPECTORQUE_JIRA_API_TOKEN).toString('base64');
  }
  throw new Error('Provide SPECTORQUE_JIRA_EMAIL and SPECTORQUE_JIRA_API_TOKEN in the local environment.');
}

export function transport(authorization: string, fetcher: typeof fetch) {
  return async (url: string, body?: object, patch = false): Promise<unknown> => {
    let response: Response;
    try {
      response = await fetcher(url, {
        method: patch ? 'PATCH' : body ? 'POST' : 'GET',
        headers: {
          Authorization: authorization, Accept: 'application/json',
          ...(body ? { 'Content-Type': patch ? 'application/json-patch+json' : 'application/json' } : {}),
        },
        body: body && JSON.stringify(body),
        redirect: 'manual', signal: AbortSignal.timeout(15_000),
      });
    } catch { throw new Error('Lifecycle provider request failed.'); }
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Lifecycle provider returned HTTP ' + response.status + '.');
    }
    try { return await boundedJson(response, 4_000_000); }
    catch { throw new Error('Lifecycle provider response was invalid or exceeded the size limit.'); }
  };
}

function itemCoverage(fields: Field[], linksKnown: boolean): LifecycleItemV1['coverage'] {
  return linksKnown && fields.every(entry => entry.coverage === 'observed' || entry.coverage === 'absent')
    ? 'observed' : 'partial';
}

async function readAzure(request: Extract<LifecycleReadRequest, { provider: 'azure-devops' }>,
  get: ReturnType<typeof transport>, expectedActor?: string) {
  const org = 'https://dev.azure.com/' + request.tenant;
  const project = z.object({ id: projectGuid, name: z.string() }).safeParse(
    await get(org + '/_apis/projects/' + encodeURIComponent(request.project) + '?api-version=7.1'));
  if (!project.success) throw new Error('Could not resolve the selected Azure project.');
  if (request.area !== project.data.name && !request.area.startsWith(project.data.name + '\\')) {
    throw new Error('Select an exact area within the Azure project.');
  }
  const items = new Map<string, LifecycleItemV1>();
  // Azure leaves an empty field out of the item, so an absent one is empty only where its type has the field.
  const typeFields = new Map<string, boolean>();
  /** What an item holds in a field: null when it is empty, and undefined when that is not known. A type that could not be asked
   *  about, for any reason, leaves the field unknown for the rest of the read: it is one optional question, so it never stops the read. */
  const valueOf = async (fields: Record<string, unknown>, name: string) => {
    if (fields[name] !== undefined) return fields[name];
    const path = encodeURIComponent(String(fields['System.WorkItemType'])) + '/fields/' + name;
    let known = typeFields.get(path);
    if (known === undefined) {
      const defined = await get(org + '/' + project.data.id + '/_apis/wit/workitemtypes/' + path + '?api-version=7.1').catch(() => undefined);
      known = z.object({ referenceName: z.literal(name) }).safeParse(defined).success;
      typeFields.set(path, known);
    }
    return known ? null : undefined;
  };
  for (let offset = 0; offset < request.ids.length; offset += 200) {
    const ids = request.ids.slice(offset, offset + 200);
    const result = azureBatch.safeParse(await get(org + '/' + project.data.id + '/_apis/wit/workitemsbatch?api-version=7.1',
      { ids: ids.map(Number), $expand: 'Relations', errorPolicy: 'Omit' }));
    if (!result.success) throw new Error('Could not read the selected Azure work items.');
    for (const row of result.data.value) {
      const id = String(row.id);
      if (!ids.includes(id) || items.has(id)) throw new Error('Unexpected Azure work item identity.');
      if (row.fields['System.TeamProject'] !== project.data.name || row.fields['System.AreaPath'] !== request.area) continue;
      if (expectedActor !== undefined) {
        const editor = z.object({ id: projectGuid }).safeParse(row.fields['System.ChangedBy']);
        if (!editor.success || editor.data.id !== expectedActor) continue;
      }
      const revision = String(row.rev);
      const type = row.fields['System.WorkItemType'];
      const kind = type === 'Task' ? 'task' :
        type === 'User Story' || type === 'Product Backlog Item' || type === 'Requirement' ? 'requirement' : undefined;
      if (!kind) continue;
      const fields = [
        field('title', row.fields['System.Title'], revision, 'text'),
        field('state', row.fields['System.State'], revision, 'text'),
      ];
      const markdown = String(row.multilineFieldsFormat?.[azureDescription]).toLowerCase() === 'markdown';
      fields.push(field(DESCRIPTION, await valueOf(row.fields, azureDescription), revision, markdown ? 'markdown' : 'html'));
      if (kind === 'requirement') fields.push(field(azureCriteria, await valueOf(row.fields, azureCriteria), revision, 'html'));
      const dependencies = new Set<string>();
      let linksKnown = true;
      for (const link of row.relations ?? []) {
        if (link.rel === 'System.LinkTypes.Hierarchy-Reverse') linksKnown = false;
        if (link.rel !== 'System.LinkTypes.Dependency-Reverse') continue;
        const target = /\/_apis\/wit\/workItems\/([1-9][0-9]*)$/i.exec(link.url)?.[1];
        if (!target) { linksKnown = false; continue; }
        dependencies.add(target);
      }
      items.set(id, { id, key: id, kind, fields, coverage: itemCoverage(fields, linksKnown), dependencies: [...dependencies] });
    }
  }
  return { projectId: project.data.id, items };
}

const jiraHistory = z.object({ startAt: z.literal(0), total: z.number().int().min(0).max(100),
  isLast: z.boolean(), values: z.array(z.object({ id: z.string().min(1).max(512), created: z.string(),
    author: z.object({ accountId: z.string().min(1) }),
    items: z.array(z.object({ fieldId: z.string().optional() })).min(1),
  })).max(100) }).refine(page => page.isLast && page.values.length === page.total &&
    new Set(page.values.map(entry => entry.id)).size === page.values.length &&
    page.values.every(entry => Number.isFinite(Date.parse(entry.created))));

async function readJira(request: Extract<LifecycleReadRequest, { provider: 'jira-cloud' }>,
  get: ReturnType<typeof transport>) {
  const base = (request.apiBase ?? 'https://' + request.tenant + '.atlassian.net') + '/rest/api/3';
  const project = z.object({ id: numericId }).safeParse(
    await get(base + '/project/' + encodeURIComponent(request.project)));
  if (!project.success) throw new Error('Could not resolve the selected Jira project.');
  const fields = ['project', 'summary', 'status', 'issuetype', 'updated', 'parent', 'issuelinks', 'description', request.criteriaField];
  const items = new Map<string, LifecycleItemV1>();
  for (const requested of request.ids) {
    const raw = await get(base + '/issue/' + encodeURIComponent(requested) + '?fields=' + fields.join(','));
    if (raw === undefined) continue;
    const row = jiraIssue.safeParse(raw);
    if (!row.success) throw new Error('Invalid Jira issue response.');
    const { id, key, fields: values } = row.data;
    const projectRef = linkedIssue.safeParse(values.project);
    if (!projectRef.success || projectRef.data.id !== project.data.id) continue;
    if ((numericId.safeParse(requested).success ? id : key) !== requested || items.has(id)) {
      throw new Error('Unexpected Jira issue identity. Read renamed issues by stable ID.');
    }
    const updated = z.string().min(1).max(64).safeParse(values.updated);
    if (!updated.success) throw new Error('Missing Jira update timestamp.');
    const issueType = z.object({ subtask: z.boolean(), name: z.string().min(1) }).safeParse(values.issuetype);
    if (!issueType.success) continue;
    const kind = jiraKind(issueType.data);
    if (!kind) continue;
    const status = z.object({ name: z.string() }).safeParse(values.status);
    const observed = [
      field('title', values.summary, updated.data, 'text'),
      field('state', status.success ? status.data.name : undefined, updated.data, 'text'),
      // Jira sends null for an empty field. One that it leaves out was not received.
      field(DESCRIPTION, values.description, updated.data, 'adf-json'),
    ];
    if (kind === 'requirement') observed.push(field(request.criteriaField, values[request.criteriaField], updated.data, 'adf-json'));
    if (kind === 'requirement') {
      try {
        const history = jiraHistory.safeParse(await get(base + '/issue/' + id + '/changelog?startAt=0&maxResults=100'));
        const confirmation = jiraIssue.safeParse(await get(base + '/issue/' + id + '?fields=updated,' + request.criteriaField));
        const criteria = observed.find(entry => entry.id === request.criteriaField);
        if (history.success && confirmation.success && confirmation.data.id === id &&
            confirmation.data.fields.updated === updated.data &&
            isDeepStrictEqual(confirmation.data.fields[request.criteriaField], values[request.criteriaField]) &&
            history.data.values.every(entry => Date.parse(entry.created) <= Date.parse(updated.data)) &&
            criteria?.coverage === 'observed') {
          criteria.evidence.historyIds = history.data.values.map(entry => entry.id);
        }
      } catch { /* Missing history proof never grants assisted verification authority. */ }
    }

    const links = jiraLinks.safeParse(values.issuelinks);
    const dependencies = new Set<string>();
    for (const link of links.success ? links.data : []) {
      if (link.type.name === 'Blocks' && link.inwardIssue) dependencies.add(link.inwardIssue.id);
    }
    const linksKnown = links.success && !issueType.data.subtask && values.parent == null
      && links.data.every(link => Boolean(link.inwardIssue || link.outwardIssue));
    items.set(id, { id, key, kind, fields: observed, coverage: itemCoverage(observed, linksKnown),
      dependencies: [...dependencies] });
  }
  return { projectId: project.data.id, items };
}

/** Explicit, bounded provider observation. No network activity is initiated by offline inspection. */
export async function readLifecycleProvider(request: LifecycleReadRequest,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, onLimit?: (limit: CaptureLimit) => void) {
  return captureProvider(request, env, fetcher, undefined, onLimit);
}

/** Azure DevOps answers a caller it does not know with one of these accounts: a public organization names the second. */
export const anonymousAzure = new Set(['00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']);
export const jiraCriteriaField = /^customfield_[1-9][0-9]{0,14}$/;

/** A project name or ID that can be placed in a provider address. */
export const readableProject = (project: string) => Boolean(project.trim()) && project.length <= 100 && project !== '.' && project !== '..' &&
  !/[\\/%\p{Cc}\p{Cf}]/u.test(project);

async function captureProvider(request: LifecycleReadRequest, env: NodeJS.ProcessEnv,
  fetcher: typeof fetch, expectedAzureActor?: string, onLimit?: (limit: CaptureLimit) => void) {
  const jiraKey = /^[A-Z][A-Z0-9_]{0,63}-[1-9][0-9]{0,14}$/;
  if (!webLabel.safeParse(request.tenant).success || !readableProject(request.project) ||
      !request.ids.length || request.ids.length > LIFECYCLE_ITEM_LIMIT || new Set(request.ids).size !== request.ids.length ||
      request.ids.some(id => request.provider === 'azure-devops' ? !numericId.safeParse(id).success || Number(id) > 2147483647
        : !numericId.safeParse(id).success && !jiraKey.test(id))) {
    throw new Error('Invalid Lifecycle tenant, project or item IDs.');
  }
  if (request.provider === 'jira-cloud' && !jiraCriteriaField.test(request.criteriaField)) {
    throw new Error('Select a Jira custom field ID.');
  }
  const get = transport(credentials(request, env), fetcher);
  const { projectId, items } = request.provider === 'azure-devops' ? await readAzure(request, get, expectedAzureActor) : await readJira(request, get);
  // The tenant-specific Azure organization URL identifies the source. REST transport uses dev.azure.com/<tenant>.
  const origin = request.provider === 'azure-devops' ? 'https://' + request.tenant + '.visualstudio.com'
    : 'https://' + request.tenant + '.atlassian.net';
  const snapshot = (entries: LifecycleItemV1[]): SourceSnapshotV1 => {
    const read = new Set(entries.map(entry => entry.id));
    const complete = entries.length === request.ids.length && entries.every(entry =>
      entry.coverage === 'observed' && entry.dependencies.every(id => read.has(id)));
    return {
      schemaVersion: '1.0', origin: 'export', source: { provider: request.provider, origin, projectId },
      mode: 'external-only', language: request.language, capturedAt: new Date().toISOString(),
      revision: { kind: 'sha256', value: createHash('sha256').update(snapshotJson(entries)).digest('hex') },
      scope: request.provider === 'azure-devops' ? request.area : projectId,
      coverage: complete ? 'complete' : entries.length ? 'partial' : 'unknown',
      items: entries,
    };
  };
  const all = [...items.values()];
  const kept = fittingItems(all, snapshot(all));
  if (kept < all.length) {
    // Without a caller to tell, as in a write, a capture that does not fit is refused instead of cut.
    if (!onLimit) throw new LifecycleSnapshotError('capture-too-large');
    onLimit({ kind: 'size', kept, total: all.length });
  }
  return parseSourceSnapshot(snapshotJson(snapshot(all.slice(0, kept).sort((a, b) => a.id.localeCompare(b.id, 'en')))));
}

async function lifecycleAccount(get: ReturnType<typeof transport>, base: string, azure: boolean) {
  const raw = await get(base + (azure ? '/_apis/connectionData' : '/rest/api/3/myself'));
  const id = azure
    ? z.object({ authenticatedUser: z.object({ id: projectGuid }) }).safeParse(raw).data?.authenticatedUser.id
    : z.object({ accountId: z.string().min(1) }).safeParse(raw).data?.accountId;
  return azure && id && anonymousAzure.has(id.toLowerCase()) ? undefined : id;
}

export interface ProviderFieldUpdate {
  target: { itemId: string; fieldId: string; destination: 'local' | 'external' };
  before: SourceEvidenceV1;
  after: SourceEvidenceV1;
}

/** Bind update capabilities to the same explicitly selected source as the read path. */
export async function connectLifecycleUpdates(request: LifecycleReadRequest,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch) {
  const snapshot = await readLifecycleProvider(request, env, fetcher);
  const get = transport(credentials(request, env), fetcher);
  const isAzure = request.provider === 'azure-devops';
  const base = isAzure ? 'https://dev.azure.com/' + request.tenant : snapshot.source.origin;
  const identity = async () => {
    const id = await lifecycleAccount(get, base, isAzure);
    if (!id) throw new Error('Could not establish the authenticated Lifecycle account.');
    return id;
  };
  const accountId = await identity();
  const projectId = snapshot.source.projectId;
  const selectedIds = new Set(snapshot.items.map(item => item.id));

  async function observe(operation: ProviderFieldUpdate, expectedAzureActor?: string) {
    if (!selectedIds.has(operation.target.itemId)) return undefined;
    const capture = await captureProvider({ ...request, ids: [operation.target.itemId] }, env, fetcher, expectedAzureActor);
    if (capture.source.projectId !== projectId || capture.scope !== snapshot.scope) return undefined;
    const field = capture.items.find(item => item.id === operation.target.itemId)?.fields
      .find(entry => entry.id === operation.target.fieldId);
    return field?.coverage === 'observed' ? field.evidence : undefined;
  }

  const supported = (operation: ProviderFieldUpdate) =>
    selectedIds.has(operation.target.itemId) && operation.target.destination === 'external' && numericId.safeParse(operation.target.itemId).success &&
    operation.before.revision.kind === 'provider' &&
    (request.provider === 'azure-devops'
      ? operation.target.fieldId === azureCriteria && operation.before.format === 'html' && operation.after.format === 'html'
      : operation.target.fieldId === request.criteriaField && operation.before.format === 'adf-json' && operation.after.format === 'adf-json');

  async function patch(operation: ProviderFieldUpdate, validate: boolean) {
    const revision = Number(operation.before.revision.value);
    if (!supported(operation) || !isAzure || !Number.isSafeInteger(revision) || revision <= 0 ||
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
    snapshot, accountId,
    async capability(operation: ProviderFieldUpdate): Promise<'direct' | 'assisted' | 'blocked' | 'unknown'> {
      if (!supported(operation)) return 'unknown';
      if (await identity() !== accountId) return 'blocked';
      const current = await observe(operation);
      if (current?.format !== operation.before.format || current.original !== operation.before.original ||
          current.revision.kind !== operation.before.revision.kind ||
          current.revision.value !== operation.before.revision.value) return 'blocked';
      if (isAzure) {
        const preview = await patch(operation, true);
        if (typeof preview !== 'string') return 'unknown';
        return preview === operation.after.original ? 'direct' : 'blocked';
      }
      if (!operation.before.historyIds || operation.before.historyIds.length >= 100 || !current.historyIds ||
          !isDeepStrictEqual(operation.before.historyIds, current.historyIds)) return 'unknown';
      const metadata = await get(base + '/rest/api/3/issue/' + operation.target.itemId + '/editmeta');
      const fields = z.object({ fields: fieldsObject }).safeParse(metadata).data?.fields;
      const edit = z.object({ operations: z.array(z.string()) }).safeParse(fields?.[operation.target.fieldId]);
      return edit.success && edit.data.operations.includes('set') ? 'assisted' : 'blocked';
    },
    async apply(operation: ProviderFieldUpdate) { await patch(operation, false); },
    async verify(operation: ProviderFieldUpdate, acknowledged = false) {
      if (await identity() !== accountId) return false;
      if (!supported(operation)) return false;
      const actual = await observe(operation, isAzure ? accountId : undefined);
      if (actual?.format !== operation.after.format) return false;
      if (isAzure) {
        const before = Number(operation.before.revision.value);
        return acknowledged && Number.isSafeInteger(before) && before > 0 && String(before) === operation.before.revision.value &&
          actual.revision.value === String(before + 1) && actual.original === operation.after.original;
      }
      if (actual.original === operation.after.original) return assistedHistoryMatches(operation, actual);
      if (actual.format !== 'adf-json') return false;
      try { return isDeepStrictEqual(JSON.parse(actual.original), JSON.parse(operation.after.original)) &&
        await assistedHistoryMatches(operation, actual); }
      catch { return false; }
    },
  };
}
