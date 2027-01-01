// The issue type and the typed relations of a GitHub Projects capture (#281). Every answer is synthetic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaptureLimit, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { LifecycleWaitError } from '../src/core/lifecycle-provider.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { reconcileSnapshots } from '../src/core/lifecycle-reconciliation.js';
import { lifecycleStatus } from '../src/core/lifecycle-status.js';
import { readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { azureProcess } from './azure-process.js';
import type { ReadProfile } from '../src/core/lifecycle-provider.js';

const env = { SPECTORQUE_GITHUB_TOKEN: 'synthetic-read-token' };
const time = '2026-12-31T10:00:00Z';
const last = { hasNextPage: false, endCursor: null };
const more = (endCursor: string) => ({ hasNextPage: true, endCursor });
/** An Issue as a relation names it: `fixture/a#12` has the node ID `I_a12`. */
const ref = (repo: string, number: number) => ({ id: 'I_' + repo + number, number, repository: { nameWithOwner: 'fixture/' + repo } });
const many = (count: number, repo = 'many', from = 1) => Array.from({ length: count }, (_, index) => ref(repo, from + index));
const connection = (nodes: unknown[], pageInfo: object = last, totalCount = nodes.length) => ({ totalCount, nodes, pageInfo });
const card = (repo: string, number: number, content: object = {}) => ({ id: 'PVTI_' + repo + number, type: 'ISSUE', isArchived: false,
  fieldValues: { nodes: [], pageInfo: last }, content: { __typename: 'Issue', ...ref(repo, number), title: 'Booking', body: 'Text', state: 'OPEN',
    updatedAt: time, parent: null, issueType: null, subIssues: connection([]), blockedBy: connection([]), blocking: connection([]),
    duplicateOf: null, issueDependenciesSummary: { totalBlockedBy: 0 }, ...content } });
type Request = { query: string; variables: { id?: string; after?: string } };
const page = (nodes: unknown[], pageInfo: object = last, totalCount = nodes.length) =>
  ({ data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: time, items: { totalCount, pageInfo, nodes } } } } });
/** A follow-up request asks for one connection of one Issue. */
const asked = (query: string) => /node\(id:\$id\)\{\.\.\. on Issue \{ id (\w+)\(/.exec(query)?.[1];
const node = (id: string, relation: string, value: object) => ({ data: { node: { id, [relation]: value } } });

/** What a person writes in the profile to keep reading the Issues whose type a token cannot see. */
const unseen = (kind: 'requirement' | 'task' = 'requirement') => ({ source: { provider: 'github-projects' as const, origin: 'https://github.com',
  projectId: 'PVT_fixture' }, types: [{ type: { name: 'REDACTED' }, kind }] });
/** GitHub answers only what was asked for: without `issueType` in the query there is none in the cards. */
const answered = (query: string, value: unknown) => query.includes('issueType') ? value
  : JSON.parse(JSON.stringify(value, (key, member) => key === 'issueType' ? undefined : member));
async function capture(answer: (request: Request) => unknown, onLimit?: (limit: CaptureLimit) => void, profile?: ReadProfile) {
  const requests: Request[] = [];
  const result = await readPersonalGitHubProject('fixture', '7', 'en', env, async (_, init) => {
    const request = JSON.parse(String(init?.body)) as Request;
    requests.push(request);
    const value = await answer(request);
    return value instanceof Response ? value : Response.json(answered(request.query, value));
  }, onLimit, undefined, profile);
  return { result, requests };
}
const item = (snapshot: SourceSnapshotV1, id: string) => snapshot.items.find(entry => entry.id === id)!;
const links = (snapshot: SourceSnapshotV1, id: string) => item(snapshot, id).links?.entries.map(link => [link.kind, link.name, link.target]);
const dependencies = (snapshot: SourceSnapshotV1, id: string) => item(snapshot, id).fields.filter(field => field.id === 'dependencies');
const blockers = (nodes: unknown[], pageInfo: object = last, totalCount = nodes.length) =>
  ({ blockedBy: connection(nodes, pageInfo, totalCount), issueDependenciesSummary: { totalBlockedBy: totalCount } });
const at = (index: number, ...path: (string | number)[]) => ['user', 'projectV2', 'items', 'nodes', index, 'content', ...path];

test('the query asks for the issue type and every typed relation, each with its own page', async () => {
  const { requests } = await capture(() => page([card('a', 1)]));
  for (const part of [/issueType \{ id name \}/, /parent \{ id \}/, /subIssues\(first:50\)/, /blockedBy\(first:50\)/, /blocking\(first:50\)/,
    /duplicateOf \{ id number repository \{ nameWithOwner \} \}/]) assert.match(requests[0].query, part);
});

test('#12 in two repositories are two items, and each link names its own', async () => {
  const { result } = await capture(() => page([card('a', 12), card('b', 12),
    card('c', 1, { ...blockers([ref('a', 12), ref('b', 12)]), blocking: connection([ref('d', 12)]), duplicateOf: ref('b', 12) })]));
  assert.equal(result.items.length, 3);
  assert.deepEqual(item(result, 'PVTI_c1').dependencies, ['PVTI_a12', 'PVTI_b12']);
  assert.deepEqual(links(result, 'PVTI_c1'), [['duplicate', 'duplicateOf', 'PVTI_b12'], ['blocks', 'blocking', 'fixture/d#12']]);
  assert.equal(item(result, 'PVTI_c1').links?.coverage, 'observed');
  assert.equal(item(result, 'PVTI_c1').coverage, 'observed');
  assert.deepEqual(dependencies(result, 'PVTI_c1'), []);
  assert.equal(result.coverage, 'complete');
});

test('a sub-issue in another repository keeps its repository and is not read as part of the Project', async () => {
  const { result, requests } = await capture(() => page([card('a', 1, { subIssues: connection([ref('other', 3), ref('a', 2)]) }), card('a', 2)]));
  assert.equal(requests.length, 1);
  assert.deepEqual(result.items.map(entry => entry.id), ['PVTI_a1', 'PVTI_a2']);
  assert.deepEqual(links(result, 'PVTI_a1'), [['child', 'subIssues', 'PVTI_a2'], ['child', 'subIssues', 'fixture/other#3']]);
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'observed');
  assert.deepEqual(result.unread, []);
  assert.equal(result.coverage, 'complete');
});

test('a blocker outside the Project is a dependency, so the capture is not complete', async () => {
  const { result } = await capture(() => page([card('a', 1, blockers([ref('other', 9)]))]));
  assert.deepEqual(item(result, 'PVTI_a1').dependencies, ['fixture/other#9']);
  assert.equal(item(result, 'PVTI_a1').coverage, 'observed');
  assert.equal(result.coverage, 'partial');
});

test('a blocker without access beside partial data is forbidden, and only that relation is marked', async () => {
  const { result } = await capture(() => ({ ...page([card('a', 1, blockers([ref('a', 2), null])), card('a', 2, { blocking: connection([ref('a', 1)]) })]),
    errors: [{ type: 'FORBIDDEN', message: 'private upstream detail', path: at(0, 'blockedBy', 'nodes', 1) }] }));
  assert.deepEqual(item(result, 'PVTI_a1').dependencies, ['PVTI_a2']);
  assert.deepEqual(dependencies(result, 'PVTI_a1'), [{ id: 'dependencies', coverage: 'forbidden' }]);
  assert.equal(item(result, 'PVTI_a1').coverage, 'partial');
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'observed');
  assert.deepEqual(item(result, 'PVTI_a1').parent, { coverage: 'absent' });
  assert.equal(item(result, 'PVTI_a2').coverage, 'observed');
  assert.deepEqual(links(result, 'PVTI_a2'), [['blocks', 'blocking', 'PVTI_a1']]);
  assert.doesNotMatch(JSON.stringify(result), /private upstream detail/);
});

test('a connection that is silent about what it left out is partial, not read', async () => {
  const { result } = await capture(() => page([card('a', 1, { subIssues: connection([ref('a', 2)], last, 2) }),
    card('a', 2, { ...blockers([], last, 1) })]));
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
  assert.deepEqual(dependencies(result, 'PVTI_a2'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('an error that names no field leaves every relation of the page partial', async () => {
  const { result } = await capture(() => ({ ...page([card('a', 1)]), errors: [{ message: 'resource limits were exceeded' }] }), undefined, unseen());
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
  assert.equal(result.coverage, 'partial');
});

test('a second page of blockedBy is followed with its own cursor', async () => {
  const { result, requests } = await capture(({ query, variables }) => asked(query)
    ? node(variables.id!, asked(query)!, connection([ref('b', 2)], last, 2))
    : page([card('a', 1, blockers([ref('b', 1)], more('blocked-2'), 2))]));
  assert.equal(requests.length, 2);
  assert.equal(asked(requests[1].query), 'blockedBy');
  assert.deepEqual(requests[1].variables, { id: 'I_a1', after: 'blocked-2' });
  assert.deepEqual(item(result, 'PVTI_a1').dependencies, ['fixture/b#1', 'fixture/b#2']);
  assert.deepEqual(dependencies(result, 'PVTI_a1'), []);
});

test('each connection has its own cursor', async () => {
  const { requests } = await capture(({ query, variables }) => asked(query)
    ? node(variables.id!, asked(query)!, connection([ref('z', 1)], last, 2))
    : page([card('a', 1, { subIssues: connection([ref('s', 1)], more('sub-2'), 2), ...blockers([ref('b', 1)], more('blocked-2'), 2),
      blocking: connection([ref('k', 1)], more('blocking-2'), 2) })]));
  assert.deepEqual(requests.slice(1).map(request => [asked(request.query), request.variables.after]).sort(),
    [['blockedBy', 'blocked-2'], ['blocking', 'blocking-2'], ['subIssues', 'sub-2']]);
});

test('a relation is cut at 100 and says so', async () => {
  const { result, requests } = await capture(({ query, variables }) => asked(query)
    ? node(variables.id!, asked(query)!, connection(many(50, 'many', 51), more('cut-3'), 130))
    : page([card('a', 1, blockers(many(50), more('cut-2'), 130))]));
  assert.equal(requests.length, 2);
  assert.equal(item(result, 'PVTI_a1').dependencies.length, 100);
  assert.deepEqual(dependencies(result, 'PVTI_a1'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('an item holds at most 100 links, and says that it was cut', async () => {
  const { result } = await capture(() => page([card('a', 1, { subIssues: connection(many(60)), blocking: connection(many(60, 'k')) })]));
  assert.equal(item(result, 'PVTI_a1').links?.entries.length, 100);
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
});

test('a repeated cursor stops that connection and leaves it partial', async () => {
  const { result, requests } = await capture(({ query, variables }) => asked(query)
    ? node(variables.id!, asked(query)!, connection([ref('b', 2)], more('same'), 9))
    : page([card('a', 1, { subIssues: connection([ref('b', 1)], more('same'), 9) })]));
  assert.equal(requests.length, 2);
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
  assert.equal(links(result, 'PVTI_a1')?.length, 2);
});

test('a refused further page keeps what was read, asks for no more relations and leaves the capture incomplete', async () => {
  const cut = { subIssues: connection([ref('s', 1)], more('sub-2'), 2) };
  const { result, requests } = await capture(({ query }) => asked(query) ? new Response('private', { status: 403 })
    : page([card('a', 1, cut), card('a', 2, cut)]));
  assert.equal(requests.length, 2);
  for (const id of ['PVTI_a1', 'PVTI_a2']) {
    assert.equal(item(result, id).links?.coverage, 'partial');
    assert.equal(links(result, id)?.length, 1);
  }
  assert.equal(result.coverage, 'partial');
});

test('a wait longer than the operation allows stops the capture', async () => {
  await assert.rejects(capture(({ query }) => asked(query) ? new Response(null, { status: 429, headers: { 'retry-after': '3600' } })
    : page([card('a', 1, { subIssues: connection([], more('sub-2'), 1) })])), LifecycleWaitError);
});

test('the issue type is recorded with its ID and decides the kind', async () => {
  const { result } = await capture(() => page([card('a', 1, { issueType: { id: 'IT_task', name: 'Task' } }), card('a', 2),
    card('a', 3, { issueType: { id: 'IT_x', name: ' ' } })]), undefined, unseen());
  assert.deepEqual(item(result, 'PVTI_a1').type, { name: 'Task', id: 'IT_task' });
  assert.deepEqual(result.items.map(entry => entry.kind), ['task', 'requirement', 'requirement']);
  assert.deepEqual([item(result, 'PVTI_a2').type, item(result, 'PVTI_a2').coverage], [{ name: 'Issue' }, 'observed']);
  // A type that GitHub sent and the capture cannot hold is not "no type".
  assert.deepEqual([item(result, 'PVTI_a3').type, item(result, 'PVTI_a3').coverage], [{ name: 'REDACTED' }, 'observed']);
});

test('a refused issue type is recorded as not received, never as no type', async () => {
  const { result, requests } = await capture(() => ({ ...page([card('a', 1)]),
    errors: [{ type: 'FORBIDDEN', path: at(0, 'issueType') }] }), undefined, unseen());
  assert.equal(requests.length, 1);
  assert.deepEqual(item(result, 'PVTI_a1').type, { name: 'REDACTED' });
  assert.deepEqual(item(result, 'PVTI_a1').parent, { coverage: 'absent' });
  assert.equal(item(result, 'PVTI_a1').coverage, 'observed');
  assert.equal(result.coverage, 'complete');
  const duplicate = await capture(() => ({ ...page([card('a', 1)]), errors: [{ type: 'FORBIDDEN', path: at(0, 'duplicateOf') }] }));
  assert.equal(item(duplicate.result, 'PVTI_a1').links?.coverage, 'partial');
});

/** The card as a query without the relations answers it. */
const before = (repo: string, number: number, content: object = {}) => {
  const full = card(repo, number, content);
  const { blockedBy, blocking, duplicateOf, ...rest } = full.content as Record<string, unknown>;
  return { ...full, content: { ...rest, subIssues: { totalCount: 0 } } };
};
const isBefore = (query: string) => !query.includes('blockedBy(');

test('a refused field that takes the whole Issue with it is read again without the relations, and keeps its type', async () => {
  const { result, requests } = await capture(({ query }) => isBefore(query) ? page([before('a', 1), before('a', 2)])
    : { ...page([{ ...card('a', 1), content: null }, card('a', 2, { blocking: connection([ref('a', 1)]) })]),
      errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }] });
  assert.equal(requests.length, 2);
  const lost = item(result, 'PVTI_a1');
  assert.equal(lost.coverage, 'observed');
  assert.deepEqual(lost.type, { name: 'Issue' });
  assert.deepEqual(item(result, 'PVTI_a2').type, { name: 'Issue' });
  assert.equal(lost.kind, 'requirement');
  assert.deepEqual(lost.links, { coverage: 'unknown', entries: [] });
  assert.deepEqual(dependencies(result, 'PVTI_a1'), []);
  assert.deepEqual(links(result, 'PVTI_a2'), [['blocks', 'blocking', 'PVTI_a1']]);
  assert.equal(result.coverage, 'complete');
});

const refusedWhole = { data: null, errors: [{ message: 'Something went wrong while executing your query.' }] };
const typedCards = (answer: (repo: string, number: number, content?: object) => object) => [answer('a', 1, { issueType: { id: 'IT_task', name: 'Task' } }), answer('a', 2),
  answer('a', 3, { issueType: { id: 'IT_feature', name: 'Feature' } })];

test('a query refused without a place is asked without the relations before it is asked without the type', async () => {
  const { result, requests } = await capture(({ query }) => isBefore(query) ? page(typedCards(before)) : refusedWhole);
  assert.deepEqual(result.items.map(entry => entry.kind), ['task', 'requirement', 'specification']);
  assert.deepEqual([result.unread, result.coverage, requests.length], [[], 'complete', 2]);
});

test('a page refused after another was read without the relations is asked without the type', async () => {
  const { requests } = await capture(({ query, variables }) => !isBefore(query) || (variables.after && query.includes('issueType')) ? refusedWhole
    : variables.after ? page([before('a', 2)], last, 2) : page([before('a', 1)], more('next'), 2), undefined, unseen());
  assert.deepEqual(requests.map(({ query }) => [isBefore(query), query.includes('issueType')]), [[false, true], [true, true], [true, true], [true, false]]);
});

test('a refusal that names the issue type is asked at once without it', async () => {
  const { requests } = await capture(({ query }) => query.includes('issueType') ? { data: null, errors: [{ type: 'FORBIDDEN', path: at(0, 'issueType') }] }
    : page([before('a', 1)]), undefined, unseen());
  assert.equal(requests.length, 2);
});

test('a heavy query is not asked without the type when it stays heavy', async () => {
  let calls = 0;
  await assert.rejects(capture(() => { calls++; return new Response(null, { status: 502 }); }), /HTTP 502/);
  assert.equal(calls, 2);
});

test('a type left in doubt by an error without a place is settled by one more read of the page', async () => {
  const limits = { message: 'Resource limits for this query exceeded.' };
  const blocked = blockers([ref('a', 2)]);
  const extended = [card('a', 1, { issueType: { id: 'IT_task', name: 'Task' } }), card('a', 2), card('a', 3, blocked)];
  const { result, requests } = await capture(({ query }) => isBefore(query) ? page(typedCards(before)) : { ...page(extended), errors: [limits] });
  assert.equal(requests.length, 2);
  // What the first answer held is kept: its relations, and that it was not whole.
  assert.deepEqual(result.items.map(entry => [entry.kind, entry.type!.name]), [['task', 'Task'], ['requirement', 'Issue'], ['specification', 'Feature']]);
  assert.deepEqual(item(result, 'PVTI_a3').dependencies, ['PVTI_a2']);
  assert.deepEqual([result.unread, result.coverage], [[], 'partial']);
  // The second answer settles nothing if it has such an error too, and a type refused by name stays refused.
  const doubtful = await capture(() => ({ ...page([card('a', 1)]), errors: [limits] }));
  assert.deepEqual([doubtful.requests.length, doubtful.result.unread![0].type], [2, { name: 'REDACTED' }]);
  const named = await capture(({ query }) => isBefore(query) ? page([before('a', 1), before('a', 2)])
    : { ...page([card('a', 1), card('a', 2)]), errors: [limits, { type: 'FORBIDDEN', path: at(0, 'issueType') }] });
  assert.deepEqual([named.result.items.map(entry => entry.id), named.result.unread![0].itemIds], [['PVTI_a2'], ['PVTI_a1']]);
  // No doubt, no second read; and none after a rate limit.
  assert.equal((await capture(() => ({ ...page([card('a', 1, { issueType: { id: 'IT_bug', name: 'Bug' } })]), errors: [limits] }))).requests.length, 1);
  assert.equal((await capture(() => ({ ...page([card('a', 1)]), errors: [{ type: 'RATE_LIMITED' }] }))).requests.length, 1);
  // An archived card keeps its kind whatever its type is, so its doubt is not worth a second read.
  assert.equal((await capture(() => ({ ...page([{ ...card('a', 1), isArchived: true }]), errors: [limits] }))).requests.length, 1);
});

test('an Issue lost to its own type is read again without the type', async () => {
  const { result, requests } = await capture(({ query }) => query.includes('issueType')
    ? { ...page([{ ...card('a', 1), content: null }]), errors: [{ type: 'FORBIDDEN', path: at(0, 'issueType') }] }
    : page([before('a', 1)]), undefined, unseen());
  assert.deepEqual(requests.map(({ query }) => query.includes('issueType')), [true, false]);
  assert.deepEqual([item(result, 'PVTI_a1').kind, item(result, 'PVTI_a1').coverage], ['requirement', 'observed']);
});

test('a token that cannot run the new query gets the capture of today, and the old query for the rest', async () => {
  const { result, requests } = await capture(({ query, variables }) => query.includes('issueType')
    ? { errors: [{ type: 'INSUFFICIENT_SCOPES', message: 'private upstream detail' }] }
    : variables.after ? page([before('a', 2, { issueDependenciesSummary: { totalBlockedBy: 1 } })], last, 2)
      : page([before('a', 1)], more('next'), 2), undefined, unseen());
  assert.deepEqual(requests.map(request => isBefore(request.query)), [false, true, true, true]);
  for (const entry of result.items) assert.deepEqual(entry.links, { coverage: 'unknown', entries: [] });
  for (const entry of result.items) assert.deepEqual(entry.type, { name: 'REDACTED' });
  assert.equal(item(result, 'PVTI_a1').coverage, 'observed');
  assert.deepEqual(dependencies(result, 'PVTI_a2'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('a rate limit is not retried with the old query, and a refusal of every query fails as before', async () => {
  let calls = 0;
  await assert.rejects(capture(() => { calls++; return { errors: [{ type: 'RATE_LIMITED' }] }; }), /did not return capture data/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(capture(() => { calls++; return { errors: [{ type: 'INSUFFICIENT_SCOPES' }] }; }), /did not return capture data/);
  assert.equal(calls, 3);
});

test('a link to a card that does not fit names its Issue by repository and number', async () => {
  const nodes = Array.from({ length: 12 }, (_, index) => card('big', index + 10,
    { body: 'é'.repeat(50_000), ...(index === 0 ? blockers([ref('big', 21)]) : {}) }));
  const { result } = await capture(() => page(nodes), () => {});
  assert.ok(result.items.length < 12);
  assert.deepEqual(item(result, 'PVTI_big10').dependencies, ['fixture/big#21']);
});

test('the largest accepted Project stays within 1650 requests and the node limit', async () => {
  let queryText = '', requests = 0, extended = 0, further = 0, cursors = 0;
  const lists = () => ({ subIssues: connection([], more('s'), 3), blockedBy: connection([], more('b'), 3),
    blocking: connection([], more('k'), 3), issueDependenciesSummary: { totalBlockedBy: 3 } });
  const cards = (from: number, old: boolean) => Array.from({ length: 20 }, (_, index) => {
    const row = old ? before('n', from + index) : card('n', from + index, lists());
    return { ...row, content: !old && index === 0 ? null : row.content, fieldValues: { nodes: [], pageInfo: more('f') } };
  });
  const { result } = await capture(({ query, variables }) => {
    requests++;
    const relation = asked(query);
    if (relation) { further++; return node(variables.id!, relation, connection([], more('r' + ++cursors), 3)); }
    if (variables.id) return { data: { node: { id: variables.id, fieldValues: { nodes: [], pageInfo: more('f' + ++cursors) } } } };
    const old = isBefore(query);
    if (!old) { queryText = query; extended++; }
    const value = page(cards((extended - 1) * 20 + 1, old), more('p' + extended), 1000);
    // Every page loses an Issue, so every page is asked for twice.
    return old ? value : { ...value, errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }] };
  }, () => {});
  assert.equal(result.items.length, 500);
  // 25 pages asked for twice, 3 more pages of fields per card and 100 further pages of relations in all.
  assert.equal(further, 100);
  assert.equal(requests, 25 * 2 + 500 * 3 + 100);
  // https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api
  const [items, fields, ...relations] = [...queryText.matchAll(/first:(\d+)/g)].map(match => Number(match[1]));
  assert.equal(items + items * (fields + relations.reduce((sum, value) => sum + value, 0)), 3420);
});

test('an entry that GitHub leaves null, or counts only in the summary, keeps the relation partial', async () => {
  const { result } = await capture(() => page([
    card('a', 1, { subIssues: connection([ref('a', 9), null], last, 1) }),
    card('a', 2, { blockedBy: connection([ref('a', 9)]), issueDependenciesSummary: { totalBlockedBy: 2 } }),
  ]));
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
  assert.deepEqual(dependencies(result, 'PVTI_a2'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('a further page that overshoots 100 is cut', async () => {
  const { result } = await capture(({ query, variables }) => asked(query)
    ? node(variables.id!, asked(query)!, connection(many(100, 'many', 51), last, 150))
    : page([card('a', 1, blockers(many(50), more('cut-2'), 150))]));
  assert.equal(item(result, 'PVTI_a1').dependencies.length, 100);
  assert.deepEqual(dependencies(result, 'PVTI_a1'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('a further page of cards without a node at a lost place does not crash the merge', async () => {
  const { result } = await capture(({ query }) => isBefore(query) ? page([before('a', 1), null], last, 2)
    : { ...page([{ ...card('a', 1), content: null }, null], last, 2), errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }] });
  assert.deepEqual(result.items.map(entry => entry.id), ['PVTI_a1']);
  assert.equal(result.coverage, 'partial');
});

test('no error is lost when a page is read twice, and one without a place leaves every relation partial', async () => {
  const { result } = await capture(({ query }) => isBefore(query) ? page([before('a', 1), before('a', 2)])
    : { ...page([{ ...card('a', 1), content: null }, card('a', 2, { blocking: connection([ref('a', 1)]) })]),
      errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }, { message: 'resource limits exceeded' }] }, undefined, unseen());
  assert.equal(result.coverage, 'partial');
  assert.equal(item(result, 'PVTI_a2').links?.coverage, 'partial');
});

test('the errors of a page read twice still name the card that they named', async () => {
  const { result } = await capture(({ query }) => isBefore(query) ? page([before('a', 2), before('a', 1)])
    : { ...page([{ ...card('a', 1, blockers([ref('a', 9)])), content: null },
      card('a', 2, { blocking: connection([ref('a', 1)]) })]),
    errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }, { type: 'FORBIDDEN', path: at(1, 'blocking', 'nodes', 0) }] });
  assert.equal(item(result, 'PVTI_a2').links?.coverage, 'partial');
  assert.deepEqual(links(result, 'PVTI_a2'), [['blocks', 'blocking', 'PVTI_a1']]);
  assert.deepEqual(item(result, 'PVTI_a1').links, { coverage: 'unknown', entries: [] });
});

test('the old query keeps the extended page when it fails itself', async () => {
  const { result, requests } = await capture(({ query }) => isBefore(query) ? new Response('private', { status: 500 })
    : { ...page([{ ...card('a', 1), content: null }, card('a', 2, { blocking: connection([ref('a', 1)]) })]),
      errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }] });
  assert.equal(requests.length, 2);
  assert.deepEqual(links(result, 'PVTI_a2'), [['blocks', 'blocking', 'fixture/a#1']]);
  assert.equal(item(result, 'PVTI_a1').coverage, 'partial');
});

for (const [name, heavy] of [['502', () => new Response('private', { status: 502 })], ['504', () => new Response('private', { status: 504 })],
  ['an answer over 4 MB', () => new Response('x', { headers: { 'content-length': '4000001' } })],
  ['no answer within 15 seconds', () => { throw new DOMException('private', 'TimeoutError'); }]] as const) {
  test(name + ' on the new query reads that page and the rest without the relations, and keeps the types', async () => {
    const { result, requests } = await capture(({ query, variables }) => !isBefore(query) ? heavy()
      : variables.after ? page([before('a', 2)], last, 2) : page([before('a', 1)], more('next'), 2));
    assert.deepEqual(requests.map(request => isBefore(request.query)), [false, true, true]);
    assert.equal(result.items.length, 2);
    for (const entry of result.items) assert.deepEqual([entry.type, entry.links?.coverage], [{ name: 'Issue' }, 'unknown']);
  });
}

test('401, 403, a rate limit and a secondary limit are never asked again as before', async () => {
  const limited = { message: 'You have exceeded a secondary rate limit. Please wait.' };
  for (const answer of [() => new Response(null, { status: 401 }), () => new Response(null, { status: 403 }),
    () => ({ errors: [limited] }), () => ({ data: null, errors: [limited] }), () => ({ message: limited.message })]) {
    let calls = 0;
    await assert.rejects(capture(() => { calls++; return answer(); }));
    assert.equal(calls, 1);
  }
  const { requests } = await capture(() => ({ ...page([{ ...card('a', 1), content: null }]),
    errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }, limited] }));
  assert.equal(requests.length, 1);
});

test('a further page that says it was limited is the last one asked for', async () => {
  const { requests } = await capture(({ query }) => asked(query) ? { data: { node: null }, errors: [{ type: 'RATE_LIMITED' }] }
    : page([card('a', 1, blockers([], more('b'), 2)), card('a', 2, blockers([], more('b'), 2))]));
  assert.equal(requests.length, 2);
});

test('an error on a further page marks the relation, and FORBIDDEN makes blockers forbidden', async () => {
  for (const [type, coverage] of [['FORBIDDEN', 'forbidden'], ['SERVICE_UNAVAILABLE', 'unknown']] as const) {
    const { result } = await capture(({ query, variables }) => asked(query)
      ? { ...node(variables.id!, asked(query)!, connection([ref('b', 2)], last, 2)), errors: [{ type, path: ['node', 'blockedBy', 'nodes', 0] }] }
      : page([card('a', 1, blockers([ref('b', 1)], more('b'), 2))]));
    assert.deepEqual(dependencies(result, 'PVTI_a1'), [{ id: 'dependencies', coverage }]);
    assert.equal(item(result, 'PVTI_a1').dependencies.length, 2);
  }
});

test('a further page that answers for another Issue is not taken', async () => {
  const { result } = await capture(({ query }) => asked(query) ? node('I_other', asked(query)!, connection([ref('b', 2)]))
    : page([card('a', 1, blockers([ref('b', 1)], more('b'), 2))]));
  assert.deepEqual(item(result, 'PVTI_a1').dependencies, ['fixture/b#1']);
  assert.deepEqual(dependencies(result, 'PVTI_a1'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('a blocker named twice is one dependency', async () => {
  const { result } = await capture(() => page([card('a', 1, blockers([ref('b', 1), ref('b', 1), { ...ref('b', 1), id: 'I_moved' }]))]));
  assert.deepEqual(item(result, 'PVTI_a1').dependencies, ['fixture/b#1']);
});

test('blockers are followed before any other relation of any card', async () => {
  const cut = { ...blockers([ref('z', 1)], more('b'), 2), subIssues: connection([ref('z', 2)], more('s'), 2) };
  const { result, requests } = await capture(({ query, variables }) => {
    if (asked(query)) return node(variables.id!, asked(query)!, connection([ref('z', 3)], last, 2));
    const number = Number(variables.after ?? 0);
    return page(Array.from({ length: 20 }, (_, index) => card('a', number * 20 + index + 1, cut)), number < 2 ? more(String(number + 1)) : last, 60);
  });
  const names = requests.map(request => asked(request.query)).filter(Boolean);
  assert.deepEqual(names, [...Array(60).fill('blockedBy'), ...Array(40).fill('subIssues')]);
  assert.equal(result.items.filter(entry => entry.links?.coverage === 'partial').length, 20);
  assert.equal(result.items.flatMap(entry => entry.fields).filter(field => field.id === 'dependencies').length, 0);
});

test('the order that GitHub answers in does not change the revision of a capture', async () => {
  const read = async (order: (entries: object[]) => object[]) => (await capture(() => page([card('a', 1, {
    ...blockers(order([ref('b', 1), ref('b', 2)])), subIssues: connection(order([ref('s', 1), ref('s', 2)])),
    blocking: connection(order([ref('k', 1), ref('k', 2)])) })]))).result;
  const first = await read(entries => entries);
  const second = await read(entries => [...entries].reverse());
  assert.equal(second.revision.value, first.revision.value);
  assert.deepEqual(item(second, 'PVTI_a1').dependencies, ['fixture/b#1', 'fixture/b#2']);
});

test('an Issue that blocks more than were listed has partial links', async () => {
  const { result, requests } = await capture(() => page([card('a', 1, { issueDependenciesSummary: { totalBlockedBy: 0, totalBlocking: 2 },
    blocking: connection([ref('b', 1)]) })]));
  assert.match(requests[0].query, /totalBlocking/);
  assert.equal(item(result, 'PVTI_a1').links?.coverage, 'partial');
});

test('links are dropped before any card, whole relations and marked partial', async () => {
  const long = 'r'.repeat(200);
  const limits: CaptureLimit[] = [];
  const { result } = await capture(() => page(Array.from({ length: 20 }, (_, index) => card('a', index + 1,
    { body: 'é'.repeat(20_000), ...(index < 10 ? { subIssues: connection(many(50, long)), blocking: connection(many(50, long + 'k')) }
      : { subIssues: connection([ref('few', 1)]) }) }))), limit => limits.push(limit));
  assert.equal(result.items.length, 20);
  assert.deepEqual(limits, []);
  assert.ok(result.items.some(entry => entry.links?.coverage === 'partial' && !entry.links.entries.length));
  assert.ok(result.items.some(entry => entry.links?.entries.length === 100));
  // The largest go first: a card with one link keeps it.
  assert.equal(result.items.filter(entry => entry.links?.coverage === 'observed' && entry.links.entries.length === 1).length, 10);
  // Only links were cut, so what is read of the items and the capture stays as it was.
  assert.equal(result.coverage, 'complete');
  assert.ok(result.items.every(entry => entry.coverage === 'observed'));
});

test('cards are cut when they do not fit without links, until the longer names also fit', async () => {
  const long = 'r'.repeat(200);
  const outside = (number: number) => ({ id: 'I_far' + number, number, repository: { nameWithOwner: 'fixture/' + long } });
  const limits: CaptureLimit[] = [];
  const { result } = await capture(({ variables }) => {
    const number = Number(variables.after ?? 0);
    const rows = Array.from({ length: 20 }, (_, index) => {
      const at = number * 20 + index;
      // Eight cards wait for the last fifty, so that naming those by repository, once cut, adds more than one card.
      const content = at < 8 ? blockers(Array.from({ length: 50 }, (_, last) => outside(90 + last))) : {};
      const row = card('c', at, { body: 'é'.repeat(4000), ...content, ...(at >= 90 ? { ...outside(at) } : {}) });
      return row;
    });
    return page(rows, number < 6 ? more(String(number + 1)) : last, 140);
  }, limit => limits.push(limit));
  assert.ok(result.items.length < 140);
  assert.deepEqual(limits.map(limit => limit.kind), ['size']);
  assert.equal(result.coverage, 'partial');
  assert.ok(item(result, 'PVTI_c0').dependencies.every(name => name.startsWith('fixture/')));
});

/** Verified, not changed: a predecessor that is not in the capture blocks an update in the three providers. */
test('a predecessor outside the capture blocks the update in Azure, Jira and GitHub', async () => {
  const project = 'c9743f14-119f-4f66-95a7-18812c303e18';
  const azure = await readLifecycleProvider({ provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab', ids: ['4'], language: 'en' },
    { SPECTORQUE_AZURE_ACCESS_TOKEN: 'synthetic' }, async input => azureProcess(input) ?? Response.json(String(input).includes('/_apis/projects/') ? { id: project, name: 'Lab' }
      : { value: [{ id: 4, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story',
        'System.Title': 'Booking', 'System.State': 'New', 'Microsoft.VSTS.Common.AcceptanceCriteria': '<p>30</p>' },
      relations: [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'https://example.invalid/_apis/wit/workItems/99' }] }] }));
  const document = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: '30' }] }] };
  const jira = await readLifecycleProvider({ provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: 'customfield_10042',
    ids: ['4'], language: 'en' }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'synthetic' },
  async input => Response.json(new URL(String(input)).pathname.endsWith('/project/LAB') ? { id: '10' } : { id: '4', key: 'LAB-4', fields: {
    project: { id: '10' }, issuetype: { name: 'Story', subtask: false }, summary: 'Booking', status: { name: 'To Do' }, description: null,
    updated: '2026-12-31T10:00:00.000+0000', customfield_10042: document, issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { id: '99' } }] } }));
  const github = (await capture(() => page([card('a', 1, blockers([ref('other', 9)]))]))).result;
  for (const [external, id, field] of [[azure, '4', 'Microsoft.VSTS.Common.AcceptanceCriteria'], [jira, '4', 'customfield_10042'],
    [github, 'PVTI_a1', 'body']] as const) {
    const local: SourceSnapshotV1 = { ...external, mode: 'hybrid', items: external.items.map(entry => ({ ...entry, fields: entry.fields.map(value =>
      value.id === field && value.coverage === 'observed' ? { ...value, evidence: { ...value.evidence, original: value.evidence.original + ' changed' } } : value) })) };
    const plan = await planFieldUpdates({ schemaVersion: '1.0', mode: 'hybrid', source: external.source, scope: external.scope,
      fields: [{ itemKind: 'requirement', fieldId: field, role: 'criteria' }], bindings: [{ itemId: id }] }, local, external, external,
    { accountId: 'operator', workspace: '/lab' });
    assert.deepEqual([plan.operations.length, plan.blockers], [0, [{ itemId: id, reason: 'unobserved-predecessor' }]]);
  }
});

test('an abort, a network failure and an answer that is not JSON are not asked again', async () => {
  for (const answer of [() => { throw new DOMException('private', 'AbortError'); }, () => { throw new TypeError('private'); },
    () => new Response('<html>private</html>')]) {
    let calls = 0;
    await assert.rejects(capture(() => { calls++; return answer(); }));
    assert.equal(calls, 1);
  }
});

test('the old query is tried once after a timeout, also when it times out itself', async () => {
  let calls = 0;
  await assert.rejects(capture(() => { calls++; throw new DOMException('private', 'TimeoutError'); }), /request failed/);
  assert.equal(calls, 2);
});

const lostFirst = (nodes: unknown[], errors: unknown[] = []) =>
  ({ ...page(nodes), errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }, ...errors] });

test('a long wait asked of the old query during the merge stops the capture', async () => {
  await assert.rejects(capture(({ query }) => isBefore(query) ? new Response(null, { status: 429, headers: { 'retry-after': '3600' } })
    : lostFirst([{ ...card('a', 1), content: null }])), LifecycleWaitError);
});

test('the errors of the old query stay in the merge', async () => {
  const { result } = await capture(({ query }) => isBefore(query) ? { ...page([before('a', 1), before('a', 2)]), errors: [{ message: 'partial' }] }
    : lostFirst([{ ...card('a', 1), content: null }, card('a', 2)]), undefined, unseen());
  assert.equal(result.coverage, 'partial');
  assert.equal(item(result, 'PVTI_a2').links?.coverage, 'partial');
});

test('an error about a card that the old query no longer brings marks the whole page and no other card', async () => {
  const { result } = await capture(({ query }) => isBefore(query) ? page([before('a', 1), before('a', 3)])
    : lostFirst([{ ...card('a', 1), content: null }, card('a', 2), card('a', 3)], [{ type: 'FORBIDDEN', path: at(1, 'parent') }]), undefined, unseen());
  assert.deepEqual(item(result, 'PVTI_a3').parent, { coverage: 'unknown' });
  assert.equal(item(result, 'PVTI_a3').links?.coverage, 'partial');
  assert.equal(result.coverage, 'partial');
});

/** What 0.6.1 gave for this token, checked against its reader, once a person maps the type that it cannot read. */
test('a token that cannot read the new fields plans, retires and reports as before them with a mapping', async () => {
  const read = async (numbers: number[]) => (await capture(({ query }) => !query.includes('issueType')
    ? page(numbers.map(number => before('a', number))) : { errors: [{ type: 'INSUFFICIENT_SCOPES' }] }, undefined, unseen())).result;
  const base = await read([1, 2, 3]);
  const external = await read([1, 2]);
  assert.equal(base.coverage, 'complete');
  const local: SourceSnapshotV1 = { ...base, mode: 'hybrid', items: base.items.map(entry => ({ ...entry, fields: entry.fields.map(field =>
    entry.id === 'PVTI_a1' && field.id === 'body' && field.coverage === 'observed'
      ? { ...field, evidence: { ...field.evidence, original: 'Changed' } } : field) })) };
  const profile = { schemaVersion: '1.0' as const, mode: 'hybrid' as const, source: base.source, scope: base.scope,
    fields: [{ itemKind: 'requirement' as const, fieldId: 'body', role: 'criteria' as const }],
    bindings: ['PVTI_a1', 'PVTI_a2', 'PVTI_a3'].map(itemId => ({ itemId, localPath: itemId + '.md' })) };
  const plan = await planFieldUpdates({ ...profile, bindings: profile.bindings.slice(0, 2) }, local, base, base,
    { accountId: 'operator', workspace: '/lab' });
  assert.deepEqual([plan.operations.map(operation => operation.target.itemId), plan.blockers], [['PVTI_a1'], []]);
  const retired = reconcileSnapshots(profile, local, external, base, { itemId: 'PVTI_a3', fieldId: 'body' });
  assert.equal(retired.items.find(entry => entry.id === 'PVTI_a3')?.fields[0].state, 'retired');
  const status = lifecycleStatus(base, 'roadmap');
  // The state category is new in 0.7.0, so progress knows these as open.
  assert.deepEqual(status.progress, { closed: 0, total: 3, unknown: 0, removed: 0, atLeast: false });
  assert.deepEqual([status.groups, status.levels], [[['PVTI_a1', 'PVTI_a2', 'PVTI_a3']], [1]]);
  assert.deepEqual(status.items.map(entry => [entry.coverage, entry.dependenciesRead, entry.review, entry.next]),
    Array(3).fill(['observed', true, 'prerequisites-recorded', 'review-evidence']));
});

test('an error outside the cards makes a capture read twice partial, also when every card is whole', async () => {
  const child = (parent: number) => ({ parent: { id: 'I_a' + parent } });
  const { result } = await capture(({ query }) => isBefore(query) ? page([before('a', 1, child(2)), before('a', 2, child(1))])
    : lostFirst([{ ...card('a', 1), content: null }, card('a', 2, child(1))], [{ path: ['user', 'projectV2', 'updatedAt'] }]));
  assert.ok(result.items.every(entry => entry.coverage === 'observed'));
  assert.equal(result.coverage, 'partial');
});
