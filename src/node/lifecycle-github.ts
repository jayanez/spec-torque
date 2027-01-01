// GitHub Projects: reading and discovery. It has no field updates. Requests go through the shared transport.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { itemKind, mappedKind, type TypeMapping } from '../core/lifecycle-kinds.js';
import { typesFor } from '../core/lifecycle-profile.js';
import { DEPENDENCIES_FIELD, fittingItems, LIFECYCLE_SNAPSHOT_LIMIT, parseSourceSnapshot, PROJECT_FIELDS_FIELD, snapshotJson, sourceIdentifier, type CaptureLimit, type LifecycleItemV1, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { groupUnread, itemType, label, LifecycleWaitError, linkList, list, unknownLinks, unreadMilestones, type LeftOut, type ReadProfile } from '../core/lifecycle-provider.js';
import { DISCOVERY_PROJECT_LIMIT, LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import type { Language } from '../core/types.js';
import { boundedJson } from './http.js';
import { paced, RESPONSE_LIMIT, send } from './lifecycle-transport.js';

const endpoint = 'https://api.github.com/graphql';
const pageSize = 20;
const maxFieldPages = 4;
/** The most entries of one relation, and of the links of one item: what a capture holds. */
const maxRelationLinks = 100;
const relationPageSize = 50;
const maxRelationPages = 3;
/** Further pages of relations in one whole capture. What is left then stays partial. */
const maxLinkPages = 100;
const relationNames = ['duplicateOf', 'blocking', 'subIssues', 'blockedBy'] as const;
type Relation = (typeof relationNames)[number];
const connectionNames = ['subIssues', 'blockedBy', 'blocking'] as const;
/** What a token or an older GitHub may refuse. The query without them is the one that captures used before. */
const addedFields: readonly string[] = ['issueType', ...relationNames];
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
/** The kinds of value that the query reads. Of any other, such as the labels or the assignees, GitHub sends only the kind. */
const readValues = new Set(['Text', 'SingleSelect', 'Number', 'Date', 'Iteration'].map(kind => `ProjectV2ItemField${kind}Value`));
const valuesPage = z.object({ nodes: z.array(fieldValue.nullable()).max(pageSize), pageInfo });
const issue = z.object({
  id: sourceIdentifier, number: z.number().int().positive(),
  repository: z.object({ nameWithOwner: sourceIdentifier }),
  title: z.string(), body: z.string(), state: z.string(), updatedAt: z.iso.datetime(),
  parent: z.object({ id: sourceIdentifier }).nullable(),
  /** Open and closed blockers. A missing count is unknown and never zero. */
  issueDependenciesSummary: z.object({ totalBlockedBy: z.number().int().nonnegative().nullish(),
    totalBlocking: z.number().int().nonnegative().nullish() }).nullish(),
  // Read one by one, so that one that did not arrive does not take the Issue with it.
  issueType: z.unknown().optional(), subIssues: z.unknown().optional(), blockedBy: z.unknown().optional(), blocking: z.unknown().optional(), duplicateOf: z.unknown().optional(),
});
/** An Issue that a relation names. */
const related = z.object({ id: sourceIdentifier, number: z.number().int().positive().nullish(),
  repository: z.object({ nameWithOwner: sourceIdentifier }).nullish() });
const connection = z.object({ totalCount: z.number().int().nonnegative().nullish(),
  nodes: z.array(related.nullable().catch(null)).max(maxRelationLinks), pageInfo });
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
const relatedSelection = 'id number repository { nameWithOwner }';
const relationSelection = (name: string, after = '') => `${name}(first:${relationPageSize}${after}){ totalCount nodes { ${relatedSelection} } pageInfo { hasNextPage endCursor } }`;
const issueRelations = {
  type: 'issueType { id name }',
  all: `${connectionNames.map(name => relationSelection(name)).join(' ')} duplicateOf { ${relatedSelection} }`,
  /** As before the relations were read: only the count of sub-issues. */
  count: 'subIssues(first:1) { totalCount }',
};
/** GitHub filters the cards itself, so closed ones are not downloaded. Drafts have no state and count as open.
 *  `lighter` leaves out the relations, and also the issue type when it is `untyped`. */
type Lighter = 'typed' | 'untyped';
const projectQuery = (openOnly: boolean, lighter?: Lighter) => `query($owner:String!,$number:Int!,$after:String){
  user(login:$owner){login projectV2(number:$number){id updatedAt${openOnly ? ' all:items(first:1){totalCount}' : ''}
    items(first:${pageSize},after:$after${openOnly ? ',query:"is:open"' : ''}){totalCount pageInfo{hasNextPage endCursor} nodes {
      id type isArchived
      fieldValues(first:${pageSize}){ ${fieldSelection} }
      content {
        __typename
        ... on Issue { id number repository { nameWithOwner } title body state updatedAt parent { id } ${lighter === 'typed' ? issueRelations.type + ' ' : ''}${lighter ? issueRelations.count : issueRelations.type + ' ' + issueRelations.all} issueDependenciesSummary { totalBlockedBy${lighter ? '' : ' totalBlocking'} } }
        ... on DraftIssue { id title body updatedAt }
        ... on PullRequest { id title }
      }
    }}
  }}
}`;
const relationQuery = (name: string) => `query($id:ID!,$after:String!){
  node(id:$id){... on Issue { id ${relationSelection(name, ',after:$after')} }}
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
/** A primary or secondary rate limit. GitHub can report one in a 200 with a message and no type. */
const limitError = z.union([z.object({ type: z.string().regex(/RATE_LIMIT/) }), z.object({ message: z.string().regex(/rate limit|abuse/i) })]);
const rateLimited = (errors: unknown[]) => errors.some(error => limitError.safeParse(error).success);
/** The failures after which a lighter query may be answered: no data for another reason than a rate limit, a 502, a 504,
 *  no answer in time or an answer over the size limit. The value is the query that may work: after a refusal, also the one without
 *  the issue type; after weight, which comes from the relations, only the one without them. Without its type an Issue is not read. */
const lighterMayWork = new WeakMap<Error, Lighter>();
/** The refusals that name the issue type: no query that asks for it can be answered. */
const typeRefused = new WeakSet<Error>();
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
    const failed = new Error('GitHub Projects request failed.');
    // The time limit of one request: nothing was answered, so no rate limit is passed over. An abort has another name, and
    // once the time of the whole operation is over its next request fails too.
    if (error instanceof Error && error.name === 'TimeoutError') lighterMayWork.set(failed, 'typed');
    throw failed;
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 403 && response.headers.has('retry-after')) {
      throw new Error('GitHub Projects is limiting requests (HTTP 403). Try again after the limit resets.');
    }
    const failed = new Error('GitHub Projects returned HTTP ' + response.status + '. Try again after any service rate limit resets.');
    if (response.status === 502 || response.status === 504) lighterMayWork.set(failed, 'typed');
    throw failed;
  }
  let raw: unknown;
  try { raw = await boundedJson(response, RESPONSE_LIMIT); }
  catch (error) {
    const failed = new Error('GitHub Projects response was invalid or exceeded the size limit.');
    if (error instanceof Error && error.message.includes('size limit')) lighterMayWork.set(failed, 'typed');
    throw failed;
  }
  const envelope = z.object({ data: z.record(z.string(), z.unknown()).nullish(), errors: z.array(z.unknown()).optional() }).safeParse(raw);
  const denied = Boolean(envelope.data?.errors?.some(error => accessError.safeParse(error).success));
  if (!envelope.success || !envelope.data.data) {
    const message = 'GitHub Projects did not return capture data. Verify access and rate limits.';
    const refusal = denied ? new GitHubAccessError(message) : new Error(message);
    if (envelope.success && envelope.data.errors?.length && !rateLimited(envelope.data.errors)) {
      lighterMayWork.set(refusal, 'untyped');
      if (envelope.data.errors.some(error => namesType(error))) typeRefused.add(refusal);
    }
    throw refusal;
  }
  return { data: envelope.data.data, partial: Boolean(envelope.data.errors?.length), denied, errors: envelope.data.errors ?? [] };
}

function nextCursor(page: z.infer<typeof pageInfo>, seen: Set<string>) {
  if (!page.hasNextPage) return undefined;
  if (!page.endCursor || seen.has(page.endCursor)) return null;
  seen.add(page.endCursor);
  return page.endCursor;
}

const pathError = z.object({ type: z.string().optional(), path: z.array(z.union([z.string(), z.number()])) });
const cardPath = (index: number) => ['user', 'projectV2', 'items', 'nodes', index, 'content'];
const under = (path: (string | number)[], prefix: (string | number)[]) => prefix.every((part, at) => path[at] === part);

/** An error that only concerns a field that was not asked for before. */
const onlyAdded = (error: unknown) => {
  const path = pathError.safeParse(error).data?.path;
  return Boolean(path && path[3] === 'nodes' && path[5] === 'content' && addedFields.includes(String(path[6])));
};

/** Whether an error names the issue type of a card: of the one at `index`, or of any. */
const namesType = (error: unknown, index?: number) => {
  const path = pathError.safeParse(error).data?.path;
  return Boolean(path && path[6] === 'issueType' && onlyAdded(error) && (index === undefined || path[4] === index));
};

/** What a `null` parent of the Issue on the card at `index` of a page says. With errors on the page it may only have failed to
 *  load, and it is forbidden only when an error names it. */
function nullParent(errors: unknown[], index: number): 'absent' | 'unknown' | 'forbidden' {
  if (!errors.length) return 'absent';
  const path = JSON.stringify([...cardPath(index), 'parent']);
  return errors.some(error => {
    const { data } = pathError.safeParse(error);
    return data?.type === 'FORBIDDEN' && JSON.stringify(data.path) === path;
  }) ? 'forbidden' : 'unknown';
}

/** Whether the errors of an answer touch the value at `prefix`, and whether one says that it is forbidden. An error that
 *  names no place may concern any value. */
function failure(errors: unknown[], prefix: (string | number)[]) {
  let failed = false;
  let forbidden = false;
  for (const error of errors) {
    const { data } = pathError.safeParse(error);
    if (!data) failed = true;
    else if (under(data.path, prefix) || under(prefix, data.path)) {
      failed = true;
      forbidden ||= data.type === 'FORBIDDEN';
    }
  }
  return { failed, forbidden };
}

type Related = z.infer<typeof related>;
/** Asks for a further page of a relation. Undefined once one was refused. */
type MorePages = (document: string, variables: object) => Promise<Awaited<ReturnType<typeof query>> | undefined>;
/** A relation of one Issue. `missing`: nothing of it was received. */
interface Reading { entries: Related[]; state: 'read' | 'partial' | 'missing'; forbidden: boolean }
const missing: Reading = { entries: [], state: 'missing', forbidden: false };

/** `name#number`, as an item key; the node ID when GitHub does not give the repository. */
function issueName(issue: Related) {
  const key = issue.repository && issue.number ? sourceIdentifier.safeParse(issue.repository.nameWithOwner + '#' + issue.number) : undefined;
  return key?.success ? key.data : issue.id;
}

function duplicate(value: unknown, errors: unknown[], index: number): Reading {
  const { failed, forbidden } = failure(errors, [...cardPath(index), 'duplicateOf']);
  if (value === null) return { entries: [], state: failed ? 'missing' : 'read', forbidden };
  const parsed = related.safeParse(value);
  return parsed.success ? { entries: [parsed.data], state: failed ? 'partial' : 'read', forbidden } : { ...missing, forbidden };
}

/** Follows the cursor of one connection of one Issue. */
async function relation(name: (typeof connectionNames)[number], first: unknown, issueId: string, errors: unknown[], index: number,
  more: MorePages): Promise<Reading> {
  let { failed, forbidden } = failure(errors, [...cardPath(index), name]);
  let page = connection.safeParse(first).data;
  if (!page) return { ...missing, forbidden };
  const entries = new Map<string, Related>();
  const seen = new Set<string>();
  let total = 0;
  for (let pageNumber = 1; ; pageNumber++) {
    total = Math.max(total, page.totalCount ?? 0);
    for (const node of page.nodes) {
      if (node) entries.set(node.id, node);
      else failed = true;
    }
    const after = nextCursor(page.pageInfo, seen);
    if (after === undefined) break;
    const next = after === null || pageNumber >= maxRelationPages || entries.size >= maxRelationLinks
      ? undefined : await more(relationQuery(name), { id: issueId, after });
    const parsed = next && z.object({ id: z.literal(issueId), [name]: connection }).safeParse(next.data.node);
    if (!next || !parsed?.success) { failed = true; break; }
    const then = failure(next.errors, ['node', name]);
    failed ||= then.failed;
    forbidden ||= then.forbidden;
    page = parsed.data[name] as z.infer<typeof connection>;
  }
  const kept = [...entries.values()].slice(0, maxRelationLinks);
  return { entries: kept, state: failed || total > kept.length || entries.size > kept.length ? 'partial' : 'read', forbidden };
}

const cardTypes = { ISSUE: 'Issue', DRAFT_ISSUE: 'DraftIssue', PULL_REQUEST: 'PullRequest', REDACTED: 'REDACTED' } as const;
const stateCategories: Record<string, 'open' | 'closed'> = { OPEN: 'open', CLOSED: 'closed' };

/** `typeRead`: whether the page brought the issue type of this card. Undefined when only the errors of the page can tell. An Issue whose type is not
 *  read gives only its type: nothing more is asked about it. */
async function captureCard(row: z.infer<typeof card>, revision: string, read: (document: string, variables: object) => ReturnType<typeof query>,
  errors: unknown[], index: number, typeRead: boolean | undefined, types: readonly TypeMapping[], onLimit?: (limit: CaptureLimit) => void) {
  const missingParent = nullParent(errors.filter(error => !onlyAdded(error)), index);
  const added = { type: { name: cardTypes[row.type] } as NonNullable<LifecycleItemV1['type']>, links: unknownLinks(), stateCategory: 'unknown' as const,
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
  if (content) {
    const issueType = z.object({ id: sourceIdentifier, name: z.string() }).safeParse(content.issueType).data;
    const typed = issueType && itemType(issueType.name, issueType.id);
    // REDACTED without an ID is a type that was not received, never "no type".
    const unread = !typed && (content.issueType != null || !(typeRead ?? !failure(errors, [...cardPath(index), 'issueType']).failed));
    added.type = typed || (unread ? { name: 'REDACTED' } : added.type);
  }
  // Only an Issue that was read, and is not archived, has the kind of its type. The other cards keep the one they had: a pull
  // request or an archived card cannot be part of a feature (`ineligibleCard`), and the rest gave no content.
  const kind = row.isArchived ? 'task' : content ? itemKind(added.type, { provider: 'github-projects' }, types)
    : isDraft ? mappedKind(added.type, types) ?? 'task' : 'task';
  // A draft or a pull request has no parent. That of an Issue is linked to its card once the whole Project is read.
  const parent = !isIssue ? 'absent' : !content ? 'unknown' : content.parent ? 'absent' : missingParent;
  if (!kind) return { unread: { reason: 'type-not-mapped', id: row.id, type: added.type, parent: { coverage: parent } } satisfies LeftOut,
    contentId: content?.id, parent: content?.parent?.id };
  // Where the field for unread blockers goes, once the relations are read.
  const blockedAt = fields.length;
  let partial = isIssue && !content;
  // Values of Project fields that did not arrive, were not asked for or cannot be recorded.
  let dropped = !row.fieldValues;
  let page = row.fieldValues;
  const seen = new Set<string>();
  const capturedFields = new Set<string>();
  for (let pageNumber = 1; page; pageNumber++) {
    for (const value of page.nodes) {
      const stored = value?.text ?? value?.name ?? value?.number ?? value?.date ?? value?.title;
      if (!value?.field || stored == null) {
        partial = true;
        dropped ||= !value || readValues.has(value.__typename);
        continue;
      }
      const id = 'project-field:' + value.field.id;
      if (!sourceIdentifier.safeParse(id).success || capturedFields.has(id)) { dropped = true; continue; }
      capturedFields.add(id);
      fields.push(observation(id, JSON.stringify({ name: value.field.name, value: stored }), revision));
    }
    const after = nextCursor(page.pageInfo, seen);
    if (after === undefined) break;
    if (after === null || pageNumber >= maxFieldPages) {
      if (after !== null) onLimit?.({ kind: 'fields' });
      dropped = true;
      break;
    }
    try {
      const next = await read(fieldQuery, { id: row.id, after });
      const parsed = z.object({ id: z.literal(row.id), fieldValues: valuesPage }).safeParse(next.data.node);
      if (!parsed.success) { dropped = true; break; }
      dropped ||= next.partial;
      page = parsed.data.fieldValues;
    } catch (error) {
      if (error instanceof LifecycleWaitError) throw error;
      dropped = true;
      break;
    }
  }
  if (dropped) fields.push({ id: PROJECT_FIELDS_FIELD, coverage: 'unknown' });
  partial ||= parent !== 'absent';
  const item: LifecycleItemV1 = { id: row.id, ...(key && key.success ? { key: key.data } : {}),
    kind, coverage: partial || fields.some(field => field.coverage !== 'observed' &&
      field.coverage !== 'absent') ? 'partial' : 'observed', fields, dependencies: [], ...added,
    parent: { coverage: parent },
    stateCategory: (content && stateCategories[content.state]) || 'unknown' };
  return { item, contentId: content?.id, parent: content?.parent?.id,
    source: content && { content, errors, index, blockedAt, relations: { subIssues: missing, blockedBy: missing, blocking: missing,
      duplicateOf: duplicate(content.duplicateOf, errors, index) } as Record<Relation, Reading> } };
}

type Captured = Extract<Awaited<ReturnType<typeof captureCard>>, { item: LifecycleItemV1 }>;

/** Reads the relations of every card, the blockers of all of them first: they are what a budget of pages is for. */
async function readRelations(rows: Captured[], more: MorePages) {
  for (const name of ['blockedBy', 'subIssues', 'blocking'] as const) {
    for (const { source } of rows) {
      if (!source) continue;
      const { content, errors, index } = source;
      // One after the other: a request is made only after the one before it was answered.
      source.relations[name] = await relation(name, content[name], content.id, errors, index, more);
    }
  }
  for (const { item, source } of rows) {
    if (!source) continue;
    const { blockedBy, blocking } = source.relations;
    const summary = source.content.issueDependenciesSummary;
    const total = summary?.totalBlockedBy;
    if (total != null && total > blockedBy.entries.length && blockedBy.state === 'read') blockedBy.state = 'partial';
    if ((summary?.totalBlocking ?? 0) > blocking.entries.length && blocking.state === 'read') blocking.state = 'partial';
    // A count of none says that there are none, also when the blockers themselves could not be asked for.
    if (blockedBy.state === 'partial' || (blockedBy.state === 'missing' && total !== 0)) {
      item.fields.splice(source.blockedAt, 0, { id: DEPENDENCIES_FIELD, coverage: blockedBy.forbidden ? 'forbidden' : 'unknown' });
      item.coverage = 'partial';
    }
  }
}

/** The relations of a card, once the cards of the capture are known: an Issue with a card is named by the card, and any
 *  other by its repository and number. It is not read as part of the Project. */
function withRelations(item: LifecycleItemV1, relations: Record<Relation, Reading> | undefined,
  byContent: Map<string | undefined, string>): LifecycleItemV1 {
  if (!relations) return item;
  // Sorted, so that the order GitHub answers in does not change the revision of the capture.
  const names = (issues: Related[]) => issues.map(issue => byContent.get(issue.id) ?? issueName(issue)).sort();
  const links = linkList();
  const kinds = [['duplicateOf', 'duplicate'], ['blocking', 'blocks'], ['subIssues', 'child']] as const;
  for (const [field, kind] of kinds) for (const target of names(relations[field].entries)) links.add(kind, field, target);
  const states = kinds.map(([field]) => relations[field].state);
  return { ...item, dependencies: [...new Set(names(relations.blockedBy.entries))],
    links: states.every(state => state === 'missing') ? unknownLinks() : links.result(states.every(state => state === 'read')) };
}

/** The item without its links: they are cut as a whole, so what is left never passes for all of them. */
const withoutLinks = (item: LifecycleItemV1): LifecycleItemV1 =>
  item.links?.entries.length ? { ...item, links: { coverage: 'partial', entries: [] } } : item;
const byteLength = (value: unknown) => new TextEncoder().encode(snapshotJson(value)).length;

/** Read queries only. A capture preserves field coverage and never delegates credentials to another host. */
function checkPersonalProject(owner: string, number: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner) || !/^[1-9][0-9]{0,9}$/.test(number) ||
    Number(number) > 2147483647) throw new Error('Provide a GitHub user login and a positive Project number.');
}

/** What the captures and profiles of a Project name as their source. */
const sourceOf = (identity: { id: string }) => ({ source: { provider: 'github-projects', origin: 'https://github.com', projectId: identity.id } } as const);

/** `onExcluded` asks for the open cards only, and is told how many others the Project holds. */
export async function readPersonalGitHubProject(owner: string, number: string, language: Language,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, onLimit?: (limit: CaptureLimit) => void,
  onExcluded?: (count: number) => void, profile?: ReadProfile) {
  checkPersonalProject(owner, number);
  const token = env.SPECTORQUE_GITHUB_TOKEN;
  if (!token || /\s/.test(token)) throw new Error('Provide SPECTORQUE_GITHUB_TOKEN in the local environment.');
  const operation = paced(fetcher);
  const read = (document: string, variables: object) => query(operation, token, document, variables);
  const seen = new Set<string>();
  const cards = new Map<string, Captured>();
  /** The cards of an Issue whose type is not read, by the ID of the card. */
  const untyped = new Map<string, { unread: LeftOut; contentId?: string; parent?: string }>();
  let types: readonly TypeMapping[] = [];
  let after: string | undefined;
  let first: { id: string; updatedAt: string; totalCount: number } | undefined;
  let partial = false;
  let limited = false;
  const invalid: (string | undefined)[] = [];
  let characters = 0;
  let lighter: Lighter | undefined;
  let stopped = false;
  let linkPages = 0;
  /** A further page of a relation. After one that was refused, or that reports a rate limit, no more are asked for. */
  const more = async (document: string, variables: object) => {
    if (stopped || linkPages >= maxLinkPages) return undefined;
    linkPages++;
    try {
      const response = await read(document, variables);
      if (rateLimited(response.errors)) stopped = partial = true;
      return response;
    } catch (error) {
      if (error instanceof LifecycleWaitError) throw error;
      stopped = partial = true;
      return undefined;
    }
  };
  type Answer = Awaited<ReturnType<typeof read>>;
  const nodesOf = (answer: Answer) => (answer.data.user as { projectV2?: { items?: { nodes?: unknown[] } } } | null)
    ?.projectV2?.items?.nodes;
  const nodeId = (node: unknown) => (node as { id?: unknown } | null)?.id;
  const contentOf = (node: unknown) => (node as { content?: unknown } | null | undefined)?.content;
  /** One page of cards, and whether it brought the type of each. A query that is refused or too heavy is asked without the
   *  relations, and a refused one also without the type, as before they were read, when it is refused again. */
  const readPage = async (): Promise<{ response: Answer; typeRead: (index: number) => boolean | undefined }> => {
    const variables = { owner, number: Number(number), after };
    const ask = (without?: Lighter) => read(projectQuery(Boolean(onExcluded), without), variables);
    const byErrors = () => undefined;
    const withoutType = async () => ({ response: await ask('untyped'), typeRead: () => false });
    const withoutRelations = async (refused = false) => {
      lighter = 'typed';
      try { return { response: await ask('typed'), typeRead: byErrors }; }
      catch (error) {
        const next = lighterMayWork.get(error as Error);
        // A query that is only too heavy is not lighter without the type, and would lose every Issue.
        if (!next || (next === 'typed' && !refused)) throw error;
        lighter = 'untyped';
        return withoutType();
      }
    };
    if (lighter) return lighter === 'untyped' ? withoutType() : withoutRelations();
    let response: Answer;
    try { response = await ask(); }
    catch (error) {
      const next = lighterMayWork.get(error as Error);
      if (!next) throw error;
      if (!typeRefused.has(error as Error)) return withoutRelations(next === 'untyped');
      lighter = 'untyped';
      return withoutType();
    }
    const extended = { response, typeRead: byErrors };
    // A refused field that cannot be null takes its Issue, and so its content, with it.
    const nodes = nodesOf(response) ?? [];
    const lost = response.errors.filter(onlyAdded).map(error => pathError.parse(error).path)
      .filter(path => !contentOf(nodes[path[4] as number]));
    // A type that is `null` beside an error that does not say what it is about may not have been sent. The same page without
    // the relations can tell, at the cost of the one read that a lost Issue also takes.
    const vague = response.errors.filter(error => !namesType(error));
    const doubtful = nodes.some((node, index) => {
      const { __typename, issueType } = (contentOf(node) ?? {}) as { __typename?: unknown; issueType?: unknown };
      return __typename === 'Issue' && issueType == null && !(node as { isArchived?: unknown }).isArchived &&
        failure(vague, [...cardPath(index), 'issueType']).failed;
    });
    if ((!lost.length && !doubtful) || rateLimited(response.errors)) return extended;
    const without = lost.some(path => path[6] === 'issueType') ? 'untyped' : 'typed';
    let old: Answer;
    try { old = await ask(without); }
    catch (error) {
      if (error instanceof LifecycleWaitError) throw error;
      return extended;
    }
    const merged = nodesOf(old);
    if (!merged) return extended;
    const places = new Map(merged.flatMap((node, index) => typeof nodeId(node) === 'string' ? [[nodeId(node), index] as const] : []));
    const kept = new Set<number>();
    const typeOf = (node: unknown) => (contentOf(node) as { issueType?: unknown } | null | undefined)?.issueType;
    /** The cards whose type the second answer gives, also when it is none. */
    const settled = new Set<number>();
    for (const [at, node] of merged.entries()) {
      if (typeOf(node) !== undefined && !failure(old.errors, [...cardPath(at), 'issueType']).failed) settled.add(at);
    }
    for (const [index, node] of nodes.entries()) {
      const at = places.get(nodeId(node));
      if (at === undefined || !contentOf(node)) continue;
      if (response.errors.some(error => namesType(error, index))) settled.delete(at);
      if (settled.has(at)) (contentOf(node) as { issueType?: unknown }).issueType ??= typeOf(merged[at]);
      merged[at] = node;
      kept.add(at);
    }
    // Every error stays. One about a card follows the card to its place; one about a card that is gone names no place.
    const moved = response.errors.map(error => {
      const data = pathError.safeParse(error).data;
      if (!data || !under(data.path, ['user', 'projectV2', 'items', 'nodes']) || typeof data.path[4] !== 'number') return error;
      const at = places.get(nodeId(nodes[data.path[4]]));
      return at === undefined ? { type: data.type } : { type: data.type, path: [...data.path.slice(0, 4), at, ...data.path.slice(5)] };
    });
    const errors = [...old.errors, ...moved];
    return { response: { ...old, errors, partial: errors.length > 0 },
      typeRead: index => settled.has(index) || (without === 'untyped' && !kept.has(index) ? false : undefined) };
  };
  do {
    let answer: Awaited<ReturnType<typeof readPage>>;
    try { answer = await readPage(); }
    catch (error) {
      if (!first || error instanceof LifecycleWaitError) throw error;
      partial = true;
      break;
    }
    const { response, typeRead } = answer;
    const user = z.object({ login: z.string(), projectV2: project }).safeParse(response.data.user);
    if (!user.success || user.data.login.toLowerCase() !== owner.toLowerCase()) {
      if (first && response.partial) { partial = true; break; }
      throw new Error('Could not read the selected personal GitHub Project.');
    }
    const current = user.data.projectV2;
    if (!first && current.all) onExcluded?.(Math.max(0, current.all.totalCount - current.items.totalCount));
    first ??= { id: current.id, updatedAt: current.updatedAt, totalCount: current.items.totalCount };
    if (first.id !== current.id) throw new Error('GitHub Project identity changed during capture.');
    types = typesFor(profile, sourceOf(current).source);
    // An error about a new field marks that field, and leaves the capture as it was before the field was asked for.
    const marked = response.errors.length > 0 && response.errors.every(onlyAdded);
    partial ||= current.updatedAt !== first.updatedAt || current.items.totalCount !== first.totalCount || (response.partial && !marked);
    for (const [index, node] of current.items.nodes.entries()) {
      const row = card.safeParse(node);
      if (!row.success) {
        invalid.push(sourceIdentifier.safeParse((node as { id?: unknown } | null)?.id).data);
        partial = true;
        continue;
      }
      if (cards.has(row.data.id) || untyped.has(row.data.id)) { partial = true; continue; }
      const captured = await captureCard(row.data, current.updatedAt, read, response.errors, index, typeRead(index), types, onLimit);
      if (captured.unread) { untyped.set(row.data.id, captured); continue; }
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
  await readRelations([...cards.values()], more);
  // A card that is named as unread by its type is still named by its ID where another one points to it.
  const cardsByContent = (rows: Captured[]) => new Map([...[...untyped].map(([id, card]) => [card.contentId, id] as const),
    ...rows.filter(row => row.contentId).map(row => [row.contentId, row.item.id] as const)]);
  const linked = (rows: Captured[]) => {
    const byContent = cardsByContent(rows);
    return rows.map(({ item: captured, parent, source }): LifecycleItemV1 => {
      const item = withRelations(captured, source?.relations, byContent);
      if (!parent) return item;
      // Items are cards. A parent without a card in the Project has no ID that the capture could point to.
      const card = byContent.get(parent);
      return card ? { ...item, parent: { coverage: 'observed', id: card } }
        : { ...item, parent: { coverage: 'unknown' }, coverage: item.coverage === 'observed' ? 'partial' : item.coverage };
    });
  };
  const rows = [...cards.values()];
  const everyCard = cardsByContent(rows);
  /** The parent of a card that is left out, which can be another one that is. Without a card it has no ID, as in an item. */
  const parentOf = (content: string | undefined, otherwise: LeftOut['parent']): LeftOut['parent'] => {
    if (!content) return otherwise;
    const id = everyCard.get(content);
    return id ? { coverage: 'observed', id } : { coverage: 'unknown' };
  };
  // The parents of what was not read never leave a card or a link out: without them those parents are unknown.
  let withParents = true;
  /** The cards of the scope that are not in the capture: cut by a limit, or not received. */
  const leftOut = (held: Set<string>) => {
    const cut = rows.filter(row => !held.has(row.item.id));
    const broken = invalid.filter((id): id is string => id !== undefined && !held.has(id));
    // Cards that no page brought, or that could not be read.
    const missing = Math.max(0, identity.totalCount - rows.length - untyped.size);
    const byLimit: LeftOut[] = cut.map(({ item, parent }) => ({ reason: 'limit', id: item.id, parent: parentOf(parent, item.parent) }));
    const byType: LeftOut[] = [...untyped.values()].map(({ unread, parent }) => ({ ...unread, parent: parentOf(parent, unread.parent) }));
    const named = withParents ? [...byType, ...byLimit] : [...byType, ...byLimit].map(row => ({ ...row, parent: undefined }));
    const unnamed = (reason: LeftOut['reason'], count: number): LeftOut[] => Array.from({ length: Math.max(0, count) }, () => ({ reason }));
    // Beyond a limit no page is asked for, so what was not brought is left out by it. Cards that could not be read are not.
    const notReceived = limited ? invalid.length : missing;
    return groupUnread([...named, ...unnamed('limit', limited ? missing - invalid.length : 0),
      ...broken.map((id): LeftOut => ({ reason: 'not-received', id })), ...unnamed('not-received', notReceived - broken.length)]);
  };
  const snapshot = (items: LifecycleItemV1[]): SourceSnapshotV1 => {
    const held = new Set(items.map(item => item.id));
    const unread = leftOut(held);
    const milestones = unreadMilestones();
    return {
      schemaVersion: '1.1', origin: 'export', mode: 'external-only', language,
      ...sourceOf(identity),
      capturedAt: new Date().toISOString(), // A filtered read is another scope: a card missing from it may only be closed.
      scope: owner.toLowerCase() + '#' + number + (onExcluded ? ' is:open' : ''),
      revision: { kind: 'sha256', value: createHash('sha256').update(snapshotJson({ items, milestones, unread })).digest('hex') },
      coverage: !partial && !unread.length && items.length === identity.totalCount && items.every(item => item.coverage === 'observed' &&
        item.dependencies.every(id => held.has(id)))
        ? 'complete' : items.length ? 'partial' : 'unknown',
      items, milestones, unread,
    };
  };
  let items = linked(rows);
  if (fittingItems(items, snapshot(items)) < items.length) withParents = false;
  if (fittingItems(items, snapshot(items)) < items.length) {
    // Links never leave a card out: they are dropped first, the largest of them before the others, until the cards fit.
    let excess = byteLength(snapshot(items)) - LIFECYCLE_SNAPSHOT_LIMIT;
    const largest = items.map((item, index) => ({ index, bytes: byteLength(item.links) })).sort((a, b) => b.bytes - a.bytes);
    for (const { index, bytes } of largest) {
      if (excess <= 0) break;
      const cut = withoutLinks(items[index]);
      if (cut === items[index]) continue;
      items[index] = cut;
      excess -= bytes - byteLength(cut.links);
    }
    // Without a caller to tell, a capture that still does not fit is refused instead of cut.
    if (onLimit && fittingItems(items, snapshot(items)) < items.length) {
      // Cards are named as left out, so the capture is not complete. Links alone, as their own errors, leave its coverage.
      const held = (count: number) => linked(rows.slice(0, count)).map(withoutLinks);
      // Measured again with every card named as cut, so that the names that are added also fit.
      let kept = fittingItems(held(rows.length), snapshot([]));
      items = held(kept);
      // A link to a card that was cut names its Issue instead, which can be longer.
      while (fittingItems(items, snapshot([])) < items.length) items = held(--kept);
      onLimit({ kind: 'size', kept, total: identity.totalCount });
      withParents = true;
      withParents = fittingItems(items, snapshot(items)) === items.length;
    }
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
