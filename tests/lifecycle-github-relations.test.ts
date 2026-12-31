// The issue type and the typed relations of a GitHub Projects capture (#281). Every answer is synthetic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaptureLimit, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { LifecycleWaitError } from '../src/core/lifecycle-provider.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';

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

async function capture(answer: (request: Request) => unknown, onLimit?: (limit: CaptureLimit) => void) {
  const requests: Request[] = [];
  const result = await readPersonalGitHubProject('fixture', '7', 'en', env, async (_, init) => {
    const request = JSON.parse(String(init?.body)) as Request;
    requests.push(request);
    const value = await answer(request);
    return value instanceof Response ? value : Response.json(value);
  }, onLimit);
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
  assert.deepEqual(links(result, 'PVTI_a1'), [['child', 'subIssues', 'fixture/other#3'], ['child', 'subIssues', 'PVTI_a2']]);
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
  const { result } = await capture(() => ({ ...page([card('a', 1)]), errors: [{ message: 'resource limits were exceeded' }] }));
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

test('the issue type is recorded with its ID and does not decide the kind', async () => {
  const { result } = await capture(() => page([card('a', 1, { issueType: { id: 'IT_task', name: 'Task' } }), card('a', 2),
    card('a', 3, { issueType: { id: 'IT_x', name: ' ' } })]));
  assert.deepEqual(item(result, 'PVTI_a1').type, { name: 'Task', id: 'IT_task' });
  assert.equal(item(result, 'PVTI_a1').kind, 'requirement');
  assert.deepEqual(item(result, 'PVTI_a2').type, { name: 'Issue' });
  assert.deepEqual(item(result, 'PVTI_a3').type, { name: 'Issue' });
});

test('a token refused one nullable field gives the same capture, with that field unknown', async () => {
  const { result, requests } = await capture(() => ({ ...page([card('a', 1)]),
    errors: [{ type: 'FORBIDDEN', path: at(0, 'issueType') }] }));
  assert.equal(requests.length, 1);
  assert.deepEqual(item(result, 'PVTI_a1').type, { name: 'Issue' });
  assert.deepEqual(item(result, 'PVTI_a1').parent, { coverage: 'absent' });
  assert.equal(item(result, 'PVTI_a1').coverage, 'observed');
  assert.equal(result.coverage, 'complete');
  const duplicate = await capture(() => ({ ...page([card('a', 1)]), errors: [{ type: 'FORBIDDEN', path: at(0, 'duplicateOf') }] }));
  assert.equal(item(duplicate.result, 'PVTI_a1').links?.coverage, 'partial');
});

/** The card as the query without the new fields answers it. */
const before = (repo: string, number: number, content: object = {}) => {
  const full = card(repo, number, content);
  const { issueType, blockedBy, blocking, duplicateOf, ...rest } = full.content as Record<string, unknown>;
  return { ...full, content: { ...rest, subIssues: { totalCount: 0 } } };
};
const isBefore = (query: string) => !query.includes('blockedBy(');

test('a refused field that takes the whole Issue with it is read again without the new fields', async () => {
  const { result, requests } = await capture(({ query }) => isBefore(query) ? page([before('a', 1), before('a', 2)])
    : { ...page([{ ...card('a', 1), content: null }, card('a', 2, { blocking: connection([ref('a', 1)]) })]),
      errors: [{ type: 'FORBIDDEN', path: at(0, 'blockedBy') }] });
  assert.equal(requests.length, 2);
  const lost = item(result, 'PVTI_a1');
  assert.equal(lost.coverage, 'observed');
  assert.equal(lost.kind, 'requirement');
  assert.deepEqual(lost.links, { coverage: 'unknown', entries: [] });
  assert.deepEqual(dependencies(result, 'PVTI_a1'), []);
  assert.deepEqual(links(result, 'PVTI_a2'), [['blocks', 'blocking', 'PVTI_a1']]);
  assert.equal(result.coverage, 'complete');
});

test('a token that cannot run the new query gets the capture of today, and the old query for the rest', async () => {
  const { result, requests } = await capture(({ query, variables }) => !isBefore(query)
    ? { errors: [{ type: 'INSUFFICIENT_SCOPES', message: 'private upstream detail' }] }
    : variables.after ? page([before('a', 2, { issueDependenciesSummary: { totalBlockedBy: 1 } })], last, 2)
      : page([before('a', 1)], more('next'), 2));
  assert.equal(requests.length, 3);
  assert.deepEqual(requests.map(request => isBefore(request.query)), [false, true, true]);
  for (const entry of result.items) assert.deepEqual(entry.links, { coverage: 'unknown', entries: [] });
  assert.equal(item(result, 'PVTI_a1').coverage, 'observed');
  assert.deepEqual(dependencies(result, 'PVTI_a2'), [{ id: 'dependencies', coverage: 'unknown' }]);
});

test('a rate limit is not retried with the old query, and a refusal of both queries fails as before', async () => {
  let calls = 0;
  await assert.rejects(capture(() => { calls++; return { errors: [{ type: 'RATE_LIMITED' }] }; }), /did not return capture data/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(capture(() => { calls++; return { errors: [{ type: 'INSUFFICIENT_SCOPES' }] }; }), /did not return capture data/);
  assert.equal(calls, 2);
});

test('a link to a card that does not fit names its Issue by repository and number', async () => {
  const nodes = Array.from({ length: 12 }, (_, index) => card('big', index + 10,
    { body: 'é'.repeat(50_000), ...(index === 0 ? blockers([ref('big', 21)]) : {}) }));
  const { result } = await capture(() => page(nodes), () => {});
  assert.ok(result.items.length < 12);
  assert.deepEqual(item(result, 'PVTI_big10').dependencies, ['fixture/big#21']);
});

test('the largest accepted Project stays within 4525 requests and the node limit', async () => {
  let queryText = '', requests = 0, pages = 0, cursors = 0;
  const cards = (from: number) => Array.from({ length: 20 }, (_, index) => {
    const row = card('n', from + index, { subIssues: connection([], more('s'), 3), blockedBy: connection([], more('b'), 3),
      blocking: connection([], more('k'), 3), issueDependenciesSummary: { totalBlockedBy: 3 } });
    return { ...row, fieldValues: { nodes: [], pageInfo: more('f') } };
  });
  const { result } = await capture(({ query, variables }) => {
    requests++;
    const relation = asked(query);
    if (relation) return node(variables.id!, relation, connection([], more('r' + ++cursors), 3));
    if (variables.id) return { data: { node: { id: variables.id, fieldValues: { nodes: [], pageInfo: more('f' + ++cursors) } } } };
    queryText = query;
    pages++;
    return page(cards((pages - 1) * 20 + 1), more('p' + pages), 1000);
  }, () => {});
  assert.equal(result.items.length, 500);
  // 25 pages, 3 more pages of fields per card and 2 more of each of 3 relations. Under GitHub's 5,000 points an hour.
  assert.equal(requests, 25 + 500 * 3 + 500 * 3 * 2);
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
