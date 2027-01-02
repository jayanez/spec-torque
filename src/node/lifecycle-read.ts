// The Azure DevOps and Jira reads and writes, without the rules of either one: each provider has them in its own module.
import { createHash } from 'node:crypto';
import { fittingItems, LifecycleSnapshotError, parseSourceSnapshot, snapshotJson, unprovenFormat, type CaptureLimit, type LifecycleItemV1, type SourceSnapshotV1 } from '../core/lifecycle.js';
import {
  groupUnread, numericId, readableProject, unreadMilestones, webLabel, type ProviderFieldUpdate, type UpdateCapability, type UpdateSession,
} from '../core/lifecycle-provider.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import {
  azureBase, azureCredentials, azureIdentity, azureItemId, azureOrigin, azureUnprovenCriteria, azureUpdates, azureWritable, readAzure,
  type AzureProcess, type AzureReadRequest,
} from './lifecycle-azure.js';
import {
  jiraCredentials, jiraCriteriaField, jiraIdentity, jiraItemId, jiraOrigin, jiraUpdates, jiraWritable, readJira, type JiraReadRequest,
} from './lifecycle-jira.js';
import { paced, renewWait, transport } from './lifecycle-transport.js';

export { readableProject, webLabel, type ProviderFieldUpdate } from '../core/lifecycle-provider.js';
export { jiraCriteriaField } from './lifecycle-jira.js';
export { transport } from './lifecycle-transport.js';

export type LifecycleReadRequest = AzureReadRequest | JiraReadRequest;

export function credentials(request: Pick<LifecycleReadRequest, 'provider'>, env: NodeJS.ProcessEnv) {
  return request.provider === 'azure-devops' ? azureCredentials(env) : jiraCredentials(env);
}

/** What a read refuses before it makes any request. */
export function checkReadRequest(request: LifecycleReadRequest) {
  if (!webLabel.safeParse(request.tenant).success || !readableProject(request.project) ||
      !request.ids.length || request.ids.length > LIFECYCLE_ITEM_LIMIT || new Set(request.ids).size !== request.ids.length ||
      !request.ids.every(request.provider === 'azure-devops' ? azureItemId : jiraItemId)) {
    throw new Error('Invalid Lifecycle tenant, project or item IDs.');
  }
  if (request.provider === 'jira-cloud' && request.criteriaField !== undefined && !jiraCriteriaField.test(request.criteriaField)) {
    throw new Error('Select a Jira custom field ID.');
  }
}

/** Explicit, bounded provider observation. No network activity is initiated by offline inspection. */
export async function readLifecycleProvider(request: LifecycleReadRequest,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, onLimit?: (limit: CaptureLimit) => void) {
  return captureProvider(request, env, fetcher, undefined, onLimit);
}

async function captureProvider(request: LifecycleReadRequest, env: NodeJS.ProcessEnv,
  fetcher: typeof fetch, expectedAzureActor?: string, onLimit?: (limit: CaptureLimit) => void, azureProcess?: AzureProcess) {
  checkReadRequest(request);
  const get = transport(credentials(request, env), paced(fetcher));
  const { projectId, items, leftOut } = request.provider === 'azure-devops' ? await readAzure(request, get, expectedAzureActor, azureProcess) : await readJira(request, get);
  const origin = request.provider === 'azure-devops' ? azureOrigin(request.tenant) : jiraOrigin(request.tenant);
  const all = [...items.values()];
  // The parents and keys of what was not read never leave an item out: without them those parents are unknown.
  let withParents = true;
  const snapshot = (entries: LifecycleItemV1[]): SourceSnapshotV1 => {
    const read = new Set(entries.map(entry => entry.id));
    // What was read and does not fit is left out by the size limit. An ID that was captured is never named as left out.
    const rows = [...leftOut.filter(row => !items.has(row.id!)),
      ...all.filter(entry => !read.has(entry.id)).map(({ id, parent }) => ({ reason: 'limit' as const, id, parent }))];
    const unread = groupUnread(withParents ? rows : rows.map(row => ({ ...row, parent: undefined, key: undefined })));
    const milestones = unreadMilestones();
    const complete = !unread.length && entries.length === request.ids.length && entries.every(entry =>
      entry.coverage === 'observed' && entry.dependencies.every(id => read.has(id)));
    return {
      schemaVersion: '1.1', origin: 'export', source: { provider: request.provider, origin, projectId },
      mode: 'external-only', language: request.language, capturedAt: new Date().toISOString(),
      revision: { kind: 'sha256', value: createHash('sha256').update(snapshotJson({ items: entries, milestones, unread })).digest('hex') },
      scope: request.provider === 'azure-devops' ? request.area : projectId,
      coverage: complete ? 'complete' : entries.length ? 'partial' : 'unknown',
      items: entries, milestones, unread,
    };
  };
  let kept = fittingItems(all, snapshot(all));
  if (kept < all.length) {
    withParents = false;
    kept = fittingItems(all, snapshot(all));
  }
  if (kept < all.length) {
    // Without a caller to tell, as in a write, a capture that does not fit is refused instead of cut.
    if (!onLimit) throw new LifecycleSnapshotError('capture-too-large');
    // Measured again with every item named as cut, so that the names that are added also fit.
    kept = fittingItems(all, snapshot([]));
    onLimit({ kind: 'size', kept, total: all.length });
    withParents = true;
    withParents = fittingItems(all.slice(0, kept), snapshot(all.slice(0, kept))) === kept;
  }
  return parseSourceSnapshot(snapshotJson(snapshot(all.slice(0, kept).sort((a, b) => a.id.localeCompare(b.id, 'en')))));
}

/** Bind update capabilities to the same explicitly selected source as the read path. */
export async function connectLifecycleUpdates(request: LifecycleReadRequest,
  env: NodeJS.ProcessEnv = process.env, source: typeof fetch = fetch) {
  // Every request of this connection observes the delay the provider asked for. Connecting has one total wait, and so
  // does each later capability, update and verification.
  const fetcher = paced(source);
  // The levels and states of an Azure process are asked for once per connection, and not again for each reread.
  const azureProcess: AzureProcess = {};
  const snapshot = await captureProvider(request, env, fetcher, undefined, undefined, azureProcess);
  const get = transport(credentials(request, env), fetcher);
  const base = request.provider === 'azure-devops' ? azureBase(request.tenant) : snapshot.source.origin;
  const identity = async () => {
    const id = await (request.provider === 'azure-devops' ? azureIdentity : jiraIdentity)(get, base);
    if (!id) throw new Error('Could not establish the authenticated Lifecycle account.');
    return id;
  };
  const accountId = await identity();
  const projectId = snapshot.source.projectId;
  const selectedIds = new Set(snapshot.items.map(item => item.id));

  async function observe(operation: ProviderFieldUpdate, expectedAzureActor?: string) {
    if (!selectedIds.has(operation.target.itemId)) return undefined;
    const capture = await captureProvider({ ...request, ids: [operation.target.itemId] }, env, fetcher, expectedAzureActor, undefined, azureProcess);
    // A reread that verifies a write names its editor. Before a write, the format of the field must be proven.
    if (expectedAzureActor === undefined &&
        unprovenFormat(capture.items.find(item => item.id === operation.target.itemId), operation.target.fieldId)) {
      throw new Error(azureUnprovenCriteria);
    }
    if (capture.source.projectId !== projectId || capture.scope !== snapshot.scope) return undefined;
    const field = capture.items.find(item => item.id === operation.target.itemId)?.fields
      .find(entry => entry.id === operation.target.fieldId);
    return field?.coverage === 'observed' ? field.evidence : undefined;
  }

  const supported = (operation: ProviderFieldUpdate) =>
    selectedIds.has(operation.target.itemId) && operation.target.destination === 'external' && numericId.safeParse(operation.target.itemId).success &&
    operation.before.revision.kind === 'provider' &&
    (request.provider === 'azure-devops' ? azureWritable(operation) : jiraWritable(operation, request.criteriaField));

  const session: UpdateSession = { get, base, projectId, accountId, identity, observe, supported };
  const provider = request.provider === 'azure-devops' ? azureUpdates(session) : jiraUpdates(session);

  return {
    snapshot, accountId,
    async capability(operation: ProviderFieldUpdate): Promise<UpdateCapability> {
      if (!supported(operation)) return 'unknown';
      renewWait(fetcher);
      if (await identity() !== accountId) return 'blocked';
      const current = await observe(operation);
      if (current?.format !== operation.before.format || current.original !== operation.before.original ||
          current.revision.kind !== operation.before.revision.kind ||
          current.revision.value !== operation.before.revision.value) return 'blocked';
      return provider.capability(operation, current);
    },
    async apply(operation: ProviderFieldUpdate) {
      renewWait(fetcher);
      await provider.apply(operation);
    },
    async verify(operation: ProviderFieldUpdate, acknowledged = false) {
      renewWait(fetcher);
      if (await identity() !== accountId) return false;
      if (!supported(operation)) return false;
      const actual = await observe(operation, provider.editor);
      if (actual?.format !== operation.after.format) return false;
      return provider.verify(operation, actual, acknowledged);
    },
  };
}
