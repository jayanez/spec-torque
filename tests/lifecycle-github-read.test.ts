import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspectSourceSnapshot, parseSourceSnapshot, snapshotText, type CaptureLimit } from '../src/core/lifecycle.js';
import { itemReading } from '../src/web/capture-model.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';

const env = { SPECTORQUE_GITHUB_TOKEN: 'synthetic-read-token' };
const time = '2026-12-17T10:00:00Z';
const pageInfo = { hasNextPage: false, endCursor: null };
const status = { __typename: 'ProjectV2ItemFieldSingleSelectValue', name: 'In Progress',
  field: { id: 'status-id', name: 'Status' } };
const head = { id: 'PVT_fixture', updatedAt: time };

for (const language of ['en', 'es'] as const) {
  test('personal Project capture retains separate identities and partial coverage (' + language + ')', async () => {
    const fixture = parseSourceSnapshot(readFileSync('fixtures/lifecycle/github-projects-' + language + '.json', 'utf8'));
    const issues = fixture.items.filter(item => item.kind === 'requirement').slice(0, 2).map((item, index) => {
      const field = (id: string) => {
        const match = item.fields.find(value => value.id === id);
        return match?.coverage === 'observed' ? match.evidence.original : '';
      };
      return { id: item.id, type: 'ISSUE', isArchived: index !== 0, fieldValues: {
        nodes: index === 0 ? [] : [status], pageInfo: index === 0 ? { hasNextPage: true, endCursor: 'fields-next' } : pageInfo,
      }, content: {
        __typename: 'Issue', id: 'issue-' + index, number: 42, repository: { nameWithOwner: 'fixture/repo-' + index },
        title: field('title'), body: field('body'), state: field('state') || 'OPEN', updatedAt: time, parent: null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 0 },
      } };
    });
    let calls = 0;
    const fetcher: typeof fetch = async (url, init) => {
      calls++;
      assert.equal(url, 'https://api.github.com/graphql');
      assert.equal(init?.redirect, 'manual');
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + env.SPECTORQUE_GITHUB_TOKEN);
      const { query, variables } = JSON.parse(String(init?.body));
      assert.match(query, /^query\(/);
      if (variables.id) {
        assert.deepEqual(variables, { id: issues[0].id, after: 'fields-next' });
        return Response.json({ data: { node: { id: issues[0].id, fieldValues: { nodes: [status], pageInfo } } } });
      }
      const user = { login: 'fixture', projectV2: { ...head, items: variables.after ? {
        totalCount: 4, pageInfo, nodes: [issues[1], { id: 'hidden', type: 'REDACTED', isArchived: false,
          content: null, fieldValues: null }, { id: 'pr', isArchived: false, type: 'PULL_REQUEST',
          fieldValues: { nodes: [], pageInfo }, content: { id: 'pr-content', __typename: 'PullRequest', title: 'PR', body: 'Discard' } }],
      } : { totalCount: 4, pageInfo: { hasNextPage: true, endCursor: 'next-item' }, nodes: [issues[0]] } } };
      return Response.json({ data: { user }, ...(variables.after ? { errors: [{ message: 'private upstream detail' }] } : {}) });
    };
    const result = await readPersonalGitHubProject('fixture', '7', language, env, fetcher);
    assert.equal(calls, 3);
    assert.equal(result.coverage, 'partial');
    assert.equal(result.items.length, 4);
    assert.equal(result.items.find(item => item.id === 'hidden')?.coverage, 'unknown');
    assert.equal(result.items.find(item => item.id === 'pr')?.kind, 'task');
    const capture = JSON.stringify(result);
    assert.doesNotMatch(capture, /synthetic-read-token|private upstream detail|Discard/);
    assert.equal(result.items.find(item => item.id === issues[1].id)?.kind, 'task');
    const observed = result.items.filter(item => item.key?.endsWith('#42'));
    assert.deepEqual(new Set(observed.map(item => item.key)), new Set(['fixture/repo-0#42', 'fixture/repo-1#42']));
    for (const item of observed) {
      assert.ok(item.fields.some(field => field.id === 'state' && field.coverage === 'observed'));
      assert.ok(item.fields.some(field => field.id === 'project-field:status-id' && field.coverage === 'observed'));
      assert.ok(item.fields.some(field => field.id === 'content-id' && field.coverage === 'observed'));
    }
  });
}

test('invalid selectors or missing dedicated credentials never reach the network', async () => {
  const fetcher: typeof fetch = async () => { throw new Error('unexpected network call'); };
  await assert.rejects(readPersonalGitHubProject('https://elsewhere.test', '7', 'en', env, fetcher), /user login/);
  await assert.rejects(readPersonalGitHubProject('fixture', '7', 'en', { GH_TOKEN: 'unused' }, fetcher), /SPECTORQUE_GITHUB_TOKEN/);
});

test('GitHub rate limits fail without retrying or exposing the response body', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return new Response('sensitive upstream message', { status: 429 });
  };
  await assert.rejects(readPersonalGitHubProject('fixture', '7', 'en', env, fetcher), {
    message: 'GitHub Projects returned HTTP 429. Try again after any service rate limit resets.',
  });
  assert.equal(calls, 1);
});

test('a repeated continuation cursor preserves observed cards as partial', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    const id = 'draft-' + ++calls;
    return Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, items: {
      totalCount: 3, pageInfo: { hasNextPage: true, endCursor: 'repeated' }, nodes: [{
        id, type: 'DRAFT_ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo },
        content: { id: id + '-content', title: 'Booking draft', __typename: 'DraftIssue' },
      }],
    } } } } });
  };
  const capture = await readPersonalGitHubProject('fixture', '7', 'en', env, fetcher);
  assert.equal(capture.coverage, 'partial');
  assert.equal(capture.items.length, 2);
  assert.equal(calls, 2);
});

test('a draft card keeps its description, and a missing one is unknown', async () => {
  const content = { id: 'DI_1', title: 'Booking draft', __typename: 'DraftIssue' };
  const read = (extra: object) => readPersonalGitHubProject('fixture', '7', 'en', env, async (_, init) => {
    assert.match(JSON.parse(String(init?.body)).query, /on DraftIssue \{ id title body updatedAt \}/);
    return Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, items: { totalCount: 1, pageInfo, nodes: [
      { id: 'PVTI_1', type: 'DRAFT_ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo }, content: { ...content, ...extra } }] } } } } });
  });
  const body = (capture: Awaited<ReturnType<typeof read>>) => capture.items[0].fields.find(field => field.id === 'body');
  const updatedAt = '2026-12-18T09:00:00Z';
  const full = await read({ body: '- Cancel within 60 minutes', updatedAt });
  assert.equal(full.coverage, 'complete');
  assert.equal(full.items[0].kind, 'task');
  assert.deepEqual(body(full), { id: 'body', coverage: 'observed', evidence: { format: 'markdown',
    original: '- Cancel within 60 minutes', firstLine: 1, revision: { kind: 'provider', value: updatedAt } } });
  const empty = await read({ body: '', updatedAt });
  assert.equal(body(empty)?.coverage, 'absent');
  assert.equal(empty.coverage, 'complete');
  const missing = await read({});
  assert.equal(body(missing)?.coverage, 'unknown');
  assert.equal(missing.coverage, 'partial');
});

for (const [name, dependencies, coverage] of [
  ['no blockers', { issueDependenciesSummary: { totalBlockedBy: 0 } }, 'observed'],
  ['two open blockers', { issueDependenciesSummary: { totalBlockedBy: 2 } }, 'partial'],
  // GitHub's `blockedBy` leaves the closed ones out, so an answer of 0 there does not mean that there are none.
  ['one closed blocker', { issueDependenciesSummary: { blockedBy: 0, totalBlockedBy: 1 } }, 'partial'],
  ['no summary', {}, 'partial'],
  ['a null summary', { issueDependenciesSummary: null }, 'partial'],
  ['a summary without the count', { issueDependenciesSummary: { blockedBy: 0 } }, 'partial'],
  ['a null count', { issueDependenciesSummary: { totalBlockedBy: null } }, 'partial'],
] as const) {
  test('an Issue with ' + name + ' is ' + coverage, async () => {
    let query = '';
    const capture = await readPersonalGitHubProject('fixture', '7', 'en', env, async (_, init) => {
      query = JSON.parse(String(init?.body)).query;
      return Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, items: { totalCount: 1, pageInfo, nodes: [
        { id: 'PVTI_1', type: 'ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo }, content: { __typename: 'Issue', id: 'I_1', number: 1,
          repository: { nameWithOwner: 'fixture/repo' }, title: 'Booking', body: 'Text', state: 'OPEN', updatedAt: time, parent: null,
          subIssues: { totalCount: 0 }, ...dependencies } }] } } } } });
    });
    assert.equal(capture.items[0].coverage, coverage);
    assert.equal(capture.coverage, coverage === 'observed' ? 'complete' : 'partial');
    assert.deepEqual(capture.items[0].dependencies, []);
    // The capture names the cause, and says nothing about dependencies that GitHub counted as none.
    assert.deepEqual(capture.items[0].fields.filter(field => field.id === 'dependencies'),
      coverage === 'observed' ? [] : [{ id: 'dependencies', coverage: 'unknown' }]);
    // Its own text was read either way: what is missing is a relation, which is named.
    assert.equal(itemReading(capture.items[0]), coverage === 'observed' ? 'read' : 'relations');
    assert.match(query, /issueDependenciesSummary \{ totalBlockedBy( totalBlocking)? \}/);
  });
}

test('dependencies are not named as the cause for a card whose Issue was not received, or for another cause', async () => {
  const read = async (card: object) => (await readPersonalGitHubProject('fixture', '7', 'en', env, async () =>
    Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, items: { totalCount: 1, pageInfo, nodes: [
      { id: 'PVTI_1', type: 'ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo }, ...card }] } } } } }))).items[0];
  const received = { __typename: 'Issue', id: 'I_1', number: 1, repository: { nameWithOwner: 'fixture/repo' }, title: 'Booking', body: 'Text',
    state: 'OPEN', updatedAt: time, parent: null, subIssues: { totalCount: 1 }, issueDependenciesSummary: { totalBlockedBy: 0 } };
  for (const [name, card] of Object.entries({
    'no access': { content: null }, 'unreadable Issue': { content: { __typename: 'Issue', id: 'I_1', title: 'Booking' } },
    // A Project field may have any name: its own prefix keeps it apart.
    'a Project field called dependencies': { content: received, fieldValues: { pageInfo, nodes: [
      { __typename: 'ProjectV2ItemFieldTextValue', text: 'None', field: { id: 'dependencies', name: 'dependencies' } }] } },
  })) {
    const item = await read(card);
    assert.equal(item.coverage, name === 'a Project field called dependencies' ? 'observed' : 'partial', name);
    assert.ok(!item.fields.some(field => field.id === 'dependencies'), name);
  }
  // Sub-issues are links, which have their own coverage: they no longer make the card partial.
  assert.equal((await read({ content: received })).coverage, 'observed');
});

test('a Project larger than a snapshot keeps the first cards that fit, in Project order', async () => {
  // The parent is the last card, so it is left out: no kept card may point to it. The first IDs sort last.
  const issue = (index: number) => ({ id: 'PVTI_' + (99 - index), type: 'ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo },
    content: { __typename: 'Issue', id: 'I_' + index, number: index + 1, repository: { nameWithOwner: 'fixture/repo' }, title: 'Card',
      body: 'é'.repeat(50_000), state: 'OPEN', updatedAt: time, parent: index === 0 ? { id: 'I_11' } : null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 0 } } });
  const nodes = Array.from({ length: 12 }, (_, index) => issue(index));
  const fetcher: typeof fetch = async () => Response.json({ data: { user: { login: 'fixture',
    projectV2: { ...head, items: { totalCount: 12, pageInfo, nodes } } } } });
  const limits: CaptureLimit[] = [];
  const capture = await readPersonalGitHubProject('fixture', '7', 'en', env, fetcher, limit => limits.push(limit));
  assert.deepEqual(limits, [{ kind: 'size', kept: 9, total: 12 }]);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual(capture.items.map(item => item.id).sort(), nodes.slice(0, 9).map(node => node.id).sort());
  const child = capture.items.find(item => item.id === 'PVTI_99');
  assert.equal(child?.coverage, 'partial');
  assert.ok(!child?.fields.some(field => field.id === 'parent-project-item'));
  // Nobody would hear that the capture was cut.
  await assert.rejects(readPersonalGitHubProject('fixture', '7', 'en', env, fetcher), { code: 'snapshot-too-large' });
});

test('GitHub filters the open cards, and the capture names that scope and is told how many others there are', async () => {
  const queries: string[] = [];
  const fetcher: typeof fetch = async (_, init) => {
    const { query } = JSON.parse(String(init?.body));
    queries.push(query);
    const open = query.includes('query:"is:open"');
    return Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, ...(open && { all: { totalCount: 10 } }), items: { totalCount: 1, pageInfo, nodes: [
      { id: 'PVTI_1', type: 'DRAFT_ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo },
        content: { id: 'DI_1', title: 'Booking draft', __typename: 'DraftIssue', body: 'Text', updatedAt: time } }] } } } } });
  };
  const excluded: number[] = [];
  const open = await readPersonalGitHubProject('fixture', '7', 'en', env, fetcher, undefined, count => excluded.push(count));
  assert.deepEqual(excluded, [9]);
  assert.equal(open.scope, 'fixture#7 is:open');
  // Complete for what was asked: the others were left out on purpose.
  assert.equal(open.coverage, 'complete');
  assert.equal((await readPersonalGitHubProject('fixture', '7', 'en', env, fetcher)).scope, 'fixture#7');
  assert.equal(queries.length, 2);
  assert.match(queries[0], /all:items\(first:1\)\{totalCount\}/);
  assert.doesNotMatch(queries[1], /is:open|all:items/);
});

test('the values of Project fields that were dropped are recorded, and a kind that is never read is not one of them', async () => {
  const value = (id: string, more: object = {}) => ({ __typename: 'ProjectV2ItemFieldTextValue', text: 'x', field: { id, name: id }, ...more });
  const more = { hasNextPage: true, endCursor: 'next' };
  const read = async (fieldValues: unknown, next?: () => Response) => {
    const capture = await readPersonalGitHubProject('fixture', '7', 'en', env, async (_, init) => {
      if (JSON.parse(String(init?.body)).variables.after) return next!();
      return Response.json({ data: { user: { login: 'fixture', projectV2: { ...head, items: { totalCount: 1, pageInfo, nodes: [
        { id: 'PVTI_1', type: 'DRAFT_ISSUE', isArchived: false, fieldValues, content: { id: 'DI_1', title: 'Draft', __typename: 'DraftIssue', body: 'Text', updatedAt: time } }] } } } } });
    }, () => {});
    return { capture, marks: capture.items[0].fields.filter(field => field.id === 'project-fields') };
  };
  const page = (data: object) => () => Response.json({ data: { node: data } });
  const mark = [{ id: 'project-fields', coverage: 'unknown' }];
  for (const [name, fieldValues, next] of [
    ['null values', null], ['a null value', { nodes: [null], pageInfo }], ['a value without its field', { nodes: [value('a', { field: undefined })], pageInfo }],
    ['a repeated field', { nodes: [value('a'), value('a')], pageInfo }], ['a cursor that is missing', { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } }],
    ['a failed page', { nodes: [value('a')], pageInfo: more }, () => new Response(null, { status: 500 })],
    ['an invalid page', { nodes: [value('a')], pageInfo: more }, page({ id: 'PVTI_1', fieldValues: null })],
    ['a repeated cursor', { nodes: [], pageInfo: more }, page({ id: 'PVTI_1', fieldValues: { nodes: [], pageInfo: more } })],
  ] as [string, unknown, (() => Response)?][]) {
    const { capture, marks } = await read(fieldValues, next);
    assert.deepEqual([marks, capture.items[0].coverage, capture.coverage], [mark, 'partial', 'partial'], name);
  }
  const whole = await read({ nodes: [value('a')], pageInfo: more }, page({ id: 'PVTI_1', fieldValues: { nodes: [value('b')], pageInfo } }));
  assert.deepEqual([whole.marks, whole.capture.coverage], [[], 'complete']);
  // Labels arrive without a value: the card is partial as before, and nothing was dropped.
  const labels = await read({ nodes: [{ __typename: 'ProjectV2ItemFieldLabelValue' }], pageInfo });
  assert.deepEqual([labels.marks, labels.capture.coverage], [[], 'partial']);
  const text = (language: 'en' | 'es') => read(null).then(({ capture }) => snapshotText(inspectSourceSnapshot(capture, 'PVTI_1'), language));
  assert.match(await text('en'), /Some of its Project fields were not read\./);
  assert.match(await text('es'), /Algunos de sus campos del Project no se han leído\./);
});
