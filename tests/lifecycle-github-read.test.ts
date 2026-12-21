import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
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
        title: field('title'), body: field('body'), state: field('state') || 'OPEN', updatedAt: time, parent: null, subIssues: { totalCount: 0 },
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
    assert.equal(result.items.find(item => item.id === 'hidden')?.coverage, 'partial');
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
