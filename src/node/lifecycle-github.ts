// GitHub Projects: reading and discovery. It has no field updates. Requests go through the shared transport.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { DEPENDENCIES_FIELD, fittingItems, LIFECYCLE_SNAPSHOT_LIMIT, parseSourceSnapshot, snapshotJson, sourceIdentifier, type CaptureLimit, type LifecycleItemV1, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { groupUnread, label, LifecycleWaitError, list, unknownLinks, unreadMilestones, type LeftOut } from '../core/lifecycle-provider.js';
import { DISCOVERY_PROJECT_LIMIT, LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import type { Language } from '../core/types.js';
import { boundedJson } from './http.js';
import { paced, RESPONSE_LIMIT, send } from './lifecycle-transport.js';

const endpoint = 'https://api.github.com/graphql';
const pageSize = 20;
const maxFieldPages = 4;
const cursor = z.string().min(1).max(2048);
const pageInfo = z.object({ hasNextPage: z.boolean(), endCursor: cursor.nullable() });
const fieldValue = z.object({
  __typename: z.string(),
  field: z.object({ id: sourceIdentifier, name: z.string() }).optional(),
  text: z.string().nullish(),
  name: z.string().nullish(),
  number: z.number().nullish(),
  date: z.string().nullish(),
  title: z.string().nullish(),
});
const valuesPage = z.object({ nodes: z.array(fieldValue.nullable()).max(pageSize), pageInfo });
const issue = z.object({
  id: sourceIdentifier, number: z.number().int().positive(),
  repository: z.object({ nameWithOwner: sourceIdentifier }),
  title: z.string(), body: z.string(), state: z.string(), updatedAt: z.iso.datetime(),
  parent: z.object({ id: sourceIdentifier }).nullable(),
  subIssues: z.object({ totalCount: z.number().int().nonnegative() }),
  /** Open and closed blockers. The links are not read, so a missing count is unknown and never zero. */
  issueDependenciesSummary: z.object({ totalBlockedBy: z.number().int().nonnegative().nullish() }).nullish(),
});
const draft = z.object({ body: z.string(), updatedAt: z.iso.datetime() });
const card = z.object({
  id: sourceIdentifier, type: z.enum(['ISSUE', 'DRAFT_ISSUE', 'PULL_REQUEST', 'REDACTED']),
  isArchived: z.boolean(),
  content: z.object({
    id: sourceIdentifier, title: z.string(),
    __typename: z.enum(['Issue', 'DraftIssue', 'PullRequest']),
  }).passthrough().nullable(),
  fieldValues: valuesPage.nullable(),
});
const project = z.object({
  id: sourceIdentifier, updatedAt: z.iso.datetime(),
  all: z.object({ totalCount: z.number().int().nonnegative() }).optional(),
  items: z.object({ totalCount: z.number().int().nonnegative(),
    nodes: z.array(z.unknown()).max(pageSize), pageInfo }),
});
const fieldSelection = `nodes {
  __typename
  ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { id name } } }
  ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { id name } } }
  ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2FieldCommon { id name } } }
  ... on ProjectV2ItemFieldDateValue { date field { ... on ProjectV2FieldCommon { id name } } }
  ... on ProjectV2ItemFieldIterationValue { title field { ... on ProjectV2FieldCommon { id name } } }
} pageInfo { hasNextPage endCursor }`;
/** GitHub filters the cards itself, so closed ones are not downloaded. Drafts have no state and count as open. */
const projectQuery = (openOnly: boolean) => `query($owner:String!,$number:Int!,$after:String){
  user(login:$owner){login projectV2(number:$number){id updatedAt${openOnly ? ' all:items(first:1){totalCount}' : ''}
    items(first:${pageSize},after:$after${openOnly ? ',query:"is:open"' : ''}){totalCount pageInfo{hasNextPage endCursor} nodes {
      id type isArchived
      fieldValues(first:${pageSize}){ ${fieldSelection} }
      content {
        __typename
        ... on Issue { id number repository { nameWithOwner } title body state updatedAt parent { id } subIssues(first:1) { totalCount } issueDependenciesSummary { totalBlockedBy } }
        ... on DraftIssue { id title body updatedAt }
        ... on PullRequest { id title }
      }
    }}
  }}
}`;
const fieldQuery = `query($id:ID!,$after:String!){
  node(id:$id){... on ProjectV2Item { id fieldValues(first:${pageSize},after:$after){ ${fieldSelection} } }}
}`;

type Observation = LifecycleItemV1['fields'][number];

function observation(id: string, value: string | undefined, revision: string, format: 'text' | 'markdown' = 'text'): Observation {
  if (value === undefined) return { id, coverage: 'unknown' };
  if (value === '') return { id, coverage: 'absent' };
  if (value.length > 100_000) return { id, coverage: 'unsupported' };
  return { id, coverage: 'observed', evidence: { format, original: value,
    firstLine: 1, revision: { kind: 'provider', value: revision } } };
}

/** GitHub refused the query itself, for a scope the token lacks or access the account lacks. It says so in a 200. */
export class GitHubAccessError extends Error {}
const accessError = z.object({ type: z.string().optional(), message: z.string().optional() })
  .refine(({ type, message }) => type === 'INSUFFICIENT_SCOPES' || type === 'FORBIDDEN' || message?.includes('required scopes'));

async function query(fetcher: typeof fetch, token: string, document: string, variables: object) {
  let response: Response;
  try {
    response = await send(fetcher, endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: document, variables }),
    });
  } catch (error) {
    if (error instanceof LifecycleWaitError) throw error;
    throw new Error('GitHub Projects request failed.');
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 403 && response.headers.has('retry-after')) {
      throw new Error('GitHub Projects is limiting requests (HTTP 403). Try again after the limit resets.');
    }
    throw new Error('GitHub Projects returned HTTP ' + response.status + '. Try again after any service rate limit resets.');
  }
  let raw: unknown;
  try { raw = await boundedJson(response, RESPONSE_LIMIT); }
  catch { throw new Error('GitHub Projects response was invalid or exceeded the size limit.'); }
  const envelope = z.object({ data: z.record(z.string(), z.unknown()).nullish(), errors: z.array(z.unknown()).optional() }).safeParse(raw);
  const denied = Boolean(envelope.data?.errors?.some(error => accessError.safeParse(error).success));
  if (!envelope.success || !envelope.data.data) {
    const message = 'GitHub Projects did not return capture data. Verify access and rate limits.';
    throw denied ? new GitHubAccessError(message) : new Error(message);
  }
  return { data: envelope.data.data, partial: Boolean(envelope.data.errors?.length), denied, errors: envelope.data.errors ?? [] };
}

function nextCursor(page: z.infer<typeof pageInfo>, seen: Set<string>) {
  if (!page.hasNextPage) return undefined;
  if (!page.endCursor || seen.has(page.endCursor)) return null;
  seen.add(page.endCursor);
  return page.endCursor;
}

const forbiddenError = z.object({ type: z.literal('FORBIDDEN'), path: z.array(z.union([z.string(), z.number()])) });

/** What a `null` parent of the Issue on the card at `index` of a page says. With errors on the page it may only have failed to
 *  load, and it is forbidden only when an error names it. */
function nullParent(errors: unknown[], index: number): 'absent' | 'unknown' | 'forbidden' {
  if (!errors.length) return 'absent';
  const path = JSON.stringify(['user', 'projectV2', 'items', 'nodes', index, 'content', 'parent']);
  return errors.some(error => JSON.stringify(forbiddenError.safeParse(error).data?.path) === path) ? 'forbidden' : 'unknown';
}

const cardTypes = { ISSUE: 'Issue', DRAFT_ISSUE: 'DraftIssue', PULL_REQUEST: 'PullRequest', REDACTED: 'REDACTED' } as const;
const stateCategories: Record<string, 'open' | 'closed'> = { OPEN: 'open', CLOSED: 'closed' };

async function captureCard(row: z.infer<typeof card>, revision: string, read: (document: string, variables: object) => ReturnType<typeof query>,
  missingParent: ReturnType<typeof nullParent>, onLimit?: (limit: CaptureLimit) => void) {
  const added = { type: { name: cardTypes[row.type] }, links: unknownLinks(), stateCategory: 'unknown' as const,
    milestones: { coverage: 'unknown' as const } };
  // GitHub says that the account cannot see the card: nothing of it is read, and its parent and milestone are forbidden too.
  if (row.type === 'REDACTED') {
    return { item: { id: row.id, kind: 'task', coverage: 'unknown',
      fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }], dependencies: [],
      ...added, parent: { coverage: 'forbidden' }, milestones: { coverage: 'forbidden' } } satisfies LifecycleItemV1 };
  }
  const fields: Observation[] = [
    observation('project-item-type', row.type, revision),
    observation('project-archived', String(row.isArchived), revision),
  ];
  if (!row.content) {
    return { item: { id: row.id, kind: 'task', coverage: 'partial',
      fields: [...fields, { id: 'content-id', coverage: 'unknown' }], dependencies: [],
      ...added, parent: { coverage: 'unknown' } } satisfies LifecycleItemV1 };
  }
  const detail = issue.safeParse(row.content);
  const isIssue = row.type === 'ISSUE' && row.content.__typename === 'Issue';
  const content = isIssue && detail.success ? detail.data : undefined;
  const isDraft = row.type === 'DRAFT_ISSUE' && row.content.__typename === 'DraftIssue';
  const written = isDraft ? draft.safeParse(row.content).data : content;
  const contentRevision = written?.updatedAt ?? revision;
  const key = content && sourceIdentifier.safeParse(content.repository.nameWithOwner + '#' + content.number);
  fields.push(observation('content-id', row.content.id, revision),
    observation('title', row.content.title, contentRevision));
  if (isIssue || isDraft) fields.push(observation('body', written?.body, contentRevision, 'markdown'));
  if (isIssue) fields.push(observation('state', content?.state, contentRevision));
  if (content && content.issueDependenciesSummary?.totalBlockedBy !== 0) fields.push({ id: DEPENDENCIES_FIELD, coverage: 'unknown' });
  let partial = !row.fieldValues || (isIssue && !content);
  let page = row.fieldValues;
  const seen = new Set<string>();
  const capturedFields = new Set<string>();
  for (let pageNumber = 1; page; pageNumber++) {
    for (const value of page.nodes) {
      const stored = value?.text ?? value?.name ?? value?.number ?? value?.date ?? value?.title;
      if (!value?.field || stored == null) { partial = true; continue; }
      const id = 'project-field:' + value.field.id;
      if (!sourceIdentifier.safeParse(id).success || capturedFields.has(id)) { partial = true; continue; }
      capturedFields.add(id);
      fields.push(observation(id, JSON.stringify({ name: value.field.name, value: stored }), revision));
    }
    const after = nextCursor(page.pageInfo, seen);
    if (after === undefined) break;
    if (after === null || pageNumber >= maxFieldPages) {
      if (after !== null) onLimit?.({ kind: 'fields' });
      partial = true;
      break;
    }
    try {
      const next = await read(fieldQuery, { id: row.id, after });
      const parsed = z.object({ id: z.literal(row.id), fieldValues: valuesPage }).safeParse(next.data.node);
      if (!parsed.success) { partial = true; break; }
      partial ||= next.partial;
      page = parsed.data.fieldValues;
    } catch (error) {
      if (error instanceof LifecycleWaitError) throw error;
      partial = true;
      break;
    }
  }
  // A draft or a pull request has no parent. That of an Issue is linked to its card once the whole Project is read.
  const parent = !isIssue ? 'absent' : !content ? 'unknown' : content.parent ? 'absent' : missingParent;
  partial ||= parent !== 'absent';
  const item: LifecycleItemV1 = { id: row.id, ...(key && key.success ? { key: key.data } : {}),
    kind: content && !row.isArchived ? 'requirement' : 'task', coverage: partial || fields.some(field => field.coverage === 'unknown' ||
      field.coverage === 'unsupported') ? 'partial' : 'observed', fields, dependencies: [], ...added,
    parent: { coverage: parent },
    stateCategory: (content && stateCategories[content.state]) || 'unknown' };
  return { item, contentId: content?.id, parent: content?.parent?.id };
}

/** Read queries only. A capture preserves field coverage and never delegates credentials to another host. */
function checkPersonalProject(owner: string, number: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner) || !/^[1-9][0-9]{0,9}$/.test(number) ||
    Number(number) > 2147483647) throw new Error('Provide a GitHub user login and a positive Project number.');
}

/** `onExcluded` asks for the open cards only, and is told how many others the Project holds. */
export async function readPersonalGitHubProject(owner: string, number: string, language: Language,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, onLimit?: (limit: CaptureLimit) => void,
  onExcluded?: (count: number) => void) {
  checkPersonalProject(owner, number);
  const token = env.SPECTORQUE_GITHUB_TOKEN;
  if (!token || /\s/.test(token)) throw new Error('Provide SPECTORQUE_GITHUB_TOKEN in the local environment.');
  const operation = paced(fetcher);
  const read = (document: string, variables: object) => query(operation, token, document, variables);
  const seen = new Set<string>();
  const cards = new Map<string, Awaited<ReturnType<typeof captureCard>>>();
  let after: string | undefined;
  let first: { id: string; updatedAt: string; totalCount: number } | undefined;
  let partial = false;
  let limited = false;
  const invalid: (string | undefined)[] = [];
  let characters = 0;
  do {
    let response: Awaited<ReturnType<typeof read>>;
    try { response = await read(projectQuery(Boolean(onExcluded)), { owner, number: Number(number), after }); }
    catch (error) {
      if (!first || error instanceof LifecycleWaitError) throw error;
      partial = true;
      break;
    }
    const user = z.object({ login: z.string(), projectV2: project }).safeParse(response.data.user);
    if (!user.success || user.data.login.toLowerCase() !== owner.toLowerCase()) {
      if (first && response.partial) { partial = true; break; }
      throw new Error('Could not read the selected personal GitHub Project.');
    }
    const current = user.data.projectV2;
    if (!first && current.all) onExcluded?.(Math.max(0, current.all.totalCount - current.items.totalCount));
    first ??= { id: current.id, updatedAt: current.updatedAt, totalCount: current.items.totalCount };
    if (first.id !== current.id) throw new Error('GitHub Project identity changed during capture.');
    partial ||= current.updatedAt !== first.updatedAt || current.items.totalCount !== first.totalCount || response.partial;
    for (const [index, node] of current.items.nodes.entries()) {
      const row = card.safeParse(node);
      if (!row.success) {
        invalid.push(sourceIdentifier.safeParse((node as { id?: unknown } | null)?.id).data);
        partial = true;
        continue;
      }
      if (cards.has(row.data.id)) { partial = true; continue; }
      const captured = await captureCard(row.data, current.updatedAt, read, nullParent(response.errors, index), onLimit);
      cards.set(row.data.id, captured);
      characters += snapshotJson(captured.item).length;
    }
    // More cards than a snapshot can hold: the rest would be read only to be left out.
    if (onLimit && characters > LIFECYCLE_SNAPSHOT_LIMIT) { limited = Boolean(current.items.pageInfo.hasNextPage); break; }
    const next = nextCursor(current.items.pageInfo, seen);
    if (next === null || (next && seen.size >= LIFECYCLE_ITEM_LIMIT / pageSize)) {
      if (next !== null) {
        limited = true;
        onLimit?.({ kind: 'cards', kept: cards.size, total: first.totalCount });
      }
      partial = true;
      break;
    }
    after = next;
  } while (after);
  if (!first) throw new Error('Missing GitHub Project identity.');
  const identity = first;
  const linked = (rows: Awaited<ReturnType<typeof captureCard>>[]) => {
    const byContent = new Map(rows.filter(row => row.contentId).map(row => [row.contentId, row.item.id]));
    return rows.map(({ item, parent }): LifecycleItemV1 => {
      if (!parent) return item;
      // Items are cards. A parent that is not among them has no ID that the capture could point to.
      const card = byContent.get(parent);
      return card ? { ...item, parent: { coverage: 'observed', id: card } }
        : { ...item, parent: { coverage: 'unknown' }, coverage: item.coverage === 'observed' ? 'partial' : item.coverage };
    });
  };
  const rows = [...cards.values()];
  /** The cards of the scope that are not in the capture: cut by a limit, or not received. */
  const leftOut = (held: Set<string>) => {
    const cut = rows.filter(row => !held.has(row.item.id)).map(row => row.item.id);
    const broken = invalid.filter((id): id is string => id !== undefined && !held.has(id));
    // Cards that no page brought, or that could not be read.
    const missing = Math.max(0, identity.totalCount - rows.length);
    const byLimit: LeftOut[] = cut.map(id => ({ reason: 'limit', id }));
    const unnamed = (reason: LeftOut['reason'], count: number): LeftOut[] => Array.from({ length: Math.max(0, count) }, () => ({ reason }));
    // Beyond a limit no page is asked for, so what was not brought is left out by it. Cards that could not be read are not.
    const notReceived = limited ? invalid.length : missing;
    return groupUnread([...byLimit, ...unnamed('limit', limited ? missing - invalid.length : 0),
      ...broken.map((id): LeftOut => ({ reason: 'not-received', id })), ...unnamed('not-received', notReceived - broken.length)]);
  };
  const snapshot = (items: LifecycleItemV1[]): SourceSnapshotV1 => {
    const unread = leftOut(new Set(items.map(item => item.id)));
    const milestones = unreadMilestones();
    return {
      schemaVersion: '1.1', origin: 'export', mode: 'external-only', language,
      source: { provider: 'github-projects', origin: 'https://github.com', projectId: identity.id },
      capturedAt: new Date().toISOString(), // A filtered read is another scope: a card missing from it may only be closed.
      scope: owner.toLowerCase() + '#' + number + (onExcluded ? ' is:open' : ''),
      revision: { kind: 'sha256', value: createHash('sha256').update(snapshotJson({ items, milestones, unread })).digest('hex') },
      coverage: !partial && !unread.length && items.length === identity.totalCount && items.every(item => item.coverage === 'observed')
        ? 'complete' : items.length ? 'partial' : 'unknown',
      items, milestones, unread,
    };
  };
  let items = linked(rows);
  // Without a caller to tell, a capture that does not fit is refused instead of cut.
  if (onLimit && fittingItems(items, snapshot(items)) < items.length) {
    // Measured again with every card named as cut, so that the names that are added also fit.
    const kept = fittingItems(items, snapshot([]));
    partial = true;
    items = linked(rows.slice(0, kept));
    onLimit({ kind: 'size', kept, total: identity.totalCount });
  }
  return parseSourceSnapshot(snapshotJson(snapshot(items.sort((a, b) => a.id.localeCompare(b.id, 'en')))));
}

export async function githubAccess(token: string, fetcher: typeof fetch) {
  const { data, denied } = await query(fetcher, token, `query {
    viewer { login name projectsV2(first: ${DISCOVERY_PROJECT_LIMIT}, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount nodes { number title closed }
    } }
  }`, {});
  const answer = z.object({ login: z.string().min(1).max(39), name: label.nullish(),
    projectsV2: z.object({ totalCount: z.number().int().nonnegative(),
      nodes: z.array(z.object({ number: z.number().int().positive(), title: label, closed: z.boolean() }).nullable()).max(DISCOVERY_PROJECT_LIMIT) }),
  }).safeParse(data.viewer);
  if (!answer.success) throw denied ? new GitHubAccessError('GitHub did not give access to the Projects of this account.') : answer.error;
  const viewer = answer.data;
  const projects = viewer.projectsV2.nodes.filter(project => project !== null && !project.closed);
  return { login: viewer.login, account: { id: viewer.login, name: viewer.name?.trim() || viewer.login },
    projects: list(projects.map(project => ({ id: String(project!.number), name: project!.title || '#' + project!.number,
      detail: viewer.login + ' #' + project!.number })), viewer.projectsV2.totalCount > viewer.projectsV2.nodes.filter(project => project !== null).length) };
}
