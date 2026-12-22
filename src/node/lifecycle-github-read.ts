import { createHash } from 'node:crypto';
import { z } from 'zod';
import { parseSourceSnapshot, snapshotJson, sourceIdentifier, type LifecycleItemV1 } from '../core/lifecycle.js';
import type { Language } from '../core/types.js';
import { boundedJson } from './http.js';

const endpoint = 'https://api.github.com/graphql';
const pageSize = 20;
const maxItems = 500;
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
});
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
const projectQuery = `query($owner:String!,$number:Int!,$after:String){
  user(login:$owner){login projectV2(number:$number){id updatedAt
    items(first:${pageSize},after:$after){totalCount pageInfo{hasNextPage endCursor} nodes {
      id type isArchived
      fieldValues(first:${pageSize}){ ${fieldSelection} }
      content {
        __typename
        ... on Issue { id number repository { nameWithOwner } title body state updatedAt parent { id } subIssues(first:1) { totalCount } }
        ... on DraftIssue { id title }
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

async function query(fetcher: typeof fetch, token: string, document: string, variables: object) {
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: document, variables }),
    });
  } catch { throw new Error('GitHub Projects request failed.'); }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('GitHub Projects returned HTTP ' + response.status + '. Try again after any service rate limit resets.');
  }
  let raw: unknown;
  try { raw = await boundedJson(response, 4_000_000); }
  catch { throw new Error('GitHub Projects response was invalid or exceeded the size limit.'); }
  const envelope = z.object({ data: z.record(z.string(), z.unknown()).nullish(), errors: z.array(z.unknown()).optional() }).safeParse(raw);
  if (!envelope.success || !envelope.data.data) throw new Error('GitHub Projects did not return capture data. Verify access and rate limits.');
  return { data: envelope.data.data, partial: Boolean(envelope.data.errors?.length) };
}

function nextCursor(page: z.infer<typeof pageInfo>, seen: Set<string>) {
  if (!page.hasNextPage) return undefined;
  if (!page.endCursor || seen.has(page.endCursor)) return null;
  seen.add(page.endCursor);
  return page.endCursor;
}

async function captureCard(row: z.infer<typeof card>, revision: string, read: (document: string, variables: object) => ReturnType<typeof query>, onLimit?: () => void) {
  const fields: Observation[] = [
    observation('project-item-type', row.type, revision),
    observation('project-archived', String(row.isArchived), revision),
  ];
  if (!row.content || row.type === 'REDACTED') {
    return { item: { id: row.id, kind: 'task', coverage: 'partial',
      fields: [...fields, { id: 'content-id', coverage: 'unknown' }], dependencies: [] } satisfies LifecycleItemV1 };
  }
  const detail = issue.safeParse(row.content);
  const isIssue = row.type === 'ISSUE' && row.content.__typename === 'Issue';
  const content = isIssue && detail.success ? detail.data : undefined;
  const key = content && sourceIdentifier.safeParse(content.repository.nameWithOwner + '#' + content.number);
  fields.push(observation('content-id', row.content.id, revision),
    observation('title', row.content.title, content?.updatedAt ?? revision));
  if (isIssue) fields.push(observation('body', content?.body, content?.updatedAt ?? revision, 'markdown'),
    observation('state', content?.state, content?.updatedAt ?? revision));
  let partial = !row.fieldValues || (isIssue && !content) || Boolean(content?.subIssues.totalCount);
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
      if (after !== null) onLimit?.();
      partial = true;
      break;
    }
    try {
      const next = await read(fieldQuery, { id: row.id, after });
      const parsed = z.object({ id: z.literal(row.id), fieldValues: valuesPage }).safeParse(next.data.node);
      if (!parsed.success) { partial = true; break; }
      partial ||= next.partial;
      page = parsed.data.fieldValues;
    } catch {
      partial = true;
      break;
    }
  }
  const item: LifecycleItemV1 = { id: row.id, ...(key && key.success ? { key: key.data } : {}),
    kind: content && !row.isArchived ? 'requirement' : 'task', coverage: partial || fields.some(field => field.coverage === 'unknown' ||
      field.coverage === 'unsupported') ? 'partial' : 'observed', fields, dependencies: [] };
  return { item, contentId: content?.id, parent: content?.parent?.id };
}

/** Read queries only. A capture preserves field coverage and never delegates credentials to another host. */
function checkPersonalProject(owner: string, number: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner) || !/^[1-9][0-9]{0,9}$/.test(number) ||
    Number(number) > 2147483647) throw new Error('Provide a GitHub user login and a positive Project number.');
}

export async function readPersonalGitHubProject(owner: string, number: string, language: Language,
  env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, onLimit?: () => void) {
  checkPersonalProject(owner, number);
  const token = env.SPECTORQUE_GITHUB_TOKEN;
  if (!token || /\s/.test(token)) throw new Error('Provide SPECTORQUE_GITHUB_TOKEN in the local environment.');
  const read = (document: string, variables: object) => query(fetcher, token, document, variables);
  const seen = new Set<string>();
  const cards = new Map<string, Awaited<ReturnType<typeof captureCard>>>();
  let after: string | undefined;
  let identity: { id: string; updatedAt: string; totalCount: number } | undefined;
  let partial = false;
  do {
    let response: Awaited<ReturnType<typeof read>>;
    try { response = await read(projectQuery, { owner, number: Number(number), after }); }
    catch (error) {
      if (!identity) throw error;
      partial = true;
      break;
    }
    const user = z.object({ login: z.string(), projectV2: project }).safeParse(response.data.user);
    if (!user.success || user.data.login.toLowerCase() !== owner.toLowerCase()) {
      if (identity && response.partial) { partial = true; break; }
      throw new Error('Could not read the selected personal GitHub Project.');
    }
    const current = user.data.projectV2;
    identity ??= { id: current.id, updatedAt: current.updatedAt, totalCount: current.items.totalCount };
    if (identity.id !== current.id) throw new Error('GitHub Project identity changed during capture.');
    partial ||= current.updatedAt !== identity.updatedAt || current.items.totalCount !== identity.totalCount || response.partial;
    for (const node of current.items.nodes) {
      const row = card.safeParse(node);
      if (!row.success || cards.has(row.data.id)) { partial = true; continue; }
      cards.set(row.data.id, await captureCard(row.data, current.updatedAt, read, onLimit));
    }
    const next = nextCursor(current.items.pageInfo, seen);
    if (next === null || (next && seen.size >= maxItems / pageSize)) {
      if (next !== null) onLimit?.();
      partial = true;
      break;
    }
    after = next;
  } while (after);
  if (!identity) throw new Error('Missing GitHub Project identity.');
  const byContent = new Map([...cards.values()].filter(row => row.contentId).map(row => [row.contentId, row.item.id]));
  const items = [...cards.values()].map(({ item, parent }) => {
    if (parent) {
      const parentCard = byContent.get(parent);
      if (parentCard) item.fields.push(observation('parent-project-item', parentCard, identity.updatedAt));
      else item.coverage = 'partial';
    }
    return item;
  }).sort((a, b) => a.id.localeCompare(b.id, 'en'));
  const complete = !partial && items.length === identity.totalCount && items.every(item => item.coverage === 'observed');
  return parseSourceSnapshot(snapshotJson({
    schemaVersion: '1.0', origin: 'export', mode: 'external-only', language,
    source: { provider: 'github-projects', origin: 'https://github.com', projectId: identity.id },
    capturedAt: new Date().toISOString(), scope: owner.toLowerCase() + '#' + number,
    revision: { kind: 'sha256', value: createHash('sha256').update(snapshotJson(items)).digest('hex') },
    coverage: complete ? 'complete' : items.length ? 'partial' : 'unknown', items,
  }));
}

export async function checkGitHubLifecycleConnection(owner: string, number: string, token: string, fetcher: typeof fetch) {
  checkPersonalProject(owner, number);
  const { data } = await query(fetcher, token, `query($owner:String!,$number:Int!) {
    viewer { login }
    user(login:$owner) { login projectV2(number:$number) { id } }
  }`, { owner, number: Number(number) });
  const selected = z.object({ login: z.string(), projectV2: z.object({ id: sourceIdentifier }) }).safeParse(data.user);
  if (!selected.success || selected.data.login.toLowerCase() !== owner.toLowerCase()) {
    throw new Error('Could not read the selected personal GitHub Project.');
  }
  return { projectId: selected.data.projectV2.id, scope: owner.toLowerCase() + '#' + number,
    account: z.object({ login: z.string().min(1).max(39) }).safeParse(data.viewer).data?.login ?? null };
}
