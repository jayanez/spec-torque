import test from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';
import { startServer } from '../src/node/server.js';

const selection = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab',
  language: 'es', ids: ['4'], auth: 'entra', token: 'fixture-only-test-secret' };
const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const accountId = '43eb1cf1-c610-497c-9441-e8b7132921a1';

function fixture(input: RequestInfo | URL, title = 'Reservas') {
  const url = new URL(String(input));
  assert.equal(url.origin, 'https://dev.azure.com');
  assert.match(url.pathname, /^\/sandbox\//);
  if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: accountId } });
  if (url.pathname.endsWith('/projects/Lab')) return Response.json({ id: projectId, name: 'Lab' });
  assert.match(url.pathname, /\/workitemsbatch$/);
  return Response.json({ value: [{ id: 4, rev: 7, fields: {
    'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story',
    'System.Title': title, 'System.State': 'New',
    'Microsoft.VSTS.Common.AcceptanceCriteria': '<p>La reserva se mantiene durante 30 minutos.</p>',
  }, relations: [] }] });
}

test('connection state is isolated and disconnect aborts an in-flight response', async t => {
  let block = false;
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(init?.redirect, 'manual');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + selection.token);
    if (block) {
      markStarted();
      await new Promise<void>(resolve => init?.signal?.addEventListener('abort', () => resolve(), { once: true }));
    }
    return fixture(url);
  };
  const sessions = lifecycleSessions(fetcher);
  t.after(sessions.close);
  const a = await sessions.operation('connect', selection);
  const b = await sessions.operation('connect', selection);
  assert.equal(a.status, 200);
  assert.ok('connectionId' in a.value && 'connectionId' in b.value);
  assert.equal('account' in a.value && a.value.account, accountId);
  assert.equal(JSON.stringify(a).includes(selection.token), false);
  assert.notEqual(a.value.connectionId, b.value.connectionId);
  const first = { connectionId: a.value.connectionId };
  const second = { connectionId: b.value.connectionId };
  block = true;
  const pending = sessions.operation('read', first);
  await started;
  assert.equal((await sessions.operation('read', first)).status, 409);
  await sessions.operation('disconnect', first);
  assert.equal((await pending).status, 410);
  block = false;
  const read = await sessions.operation('read', second);
  assert.equal(read.status, 200);
  assert.ok('snapshot' in read.value && read.value.snapshot);
  const criteria = read.value.snapshot.items[0].fields[2];
  assert.ok(criteria.coverage === 'observed');
  assert.equal(criteria.evidence.original, '<p>La reserva se mantiene durante 30 minutos.</p>');
});

test('rejects invalid scope before egress and does not expose a credential reflected by the provider', async t => {
  let calls = 0;
  let title = 'Reservas';
  const sessions = lifecycleSessions(async url => { calls++; return fixture(url, title); });
  t.after(sessions.close);
  assert.equal((await sessions.operation('connect', { ...selection, tenant: 'https://outside.invalid' })).status, 422);
  assert.equal(calls, 0);
  const connected = await sessions.operation('connect', selection);
  assert.ok('connectionId' in connected.value);
  title = selection.token;
  const read = await sessions.operation('read', { connectionId: connected.value.connectionId });
  assert.equal(read.status, 502);
  assert.equal(JSON.stringify(read).includes(selection.token), false);
});

test('refuses redirects and reports upstream access and rate limits', async t => {
  let status = 302;
  const sessions = lifecycleSessions(async (_url, init) => {
    assert.equal(init?.redirect, 'manual');
    return new Response(null, { status, headers: { Location: 'https://other.invalid' } });
  });
  t.after(sessions.close);
  for (const [upstream, expected] of [[302, 502], [401, 403], [429, 429]]) {
    status = upstream;
    assert.equal((await sessions.operation('connect', selection)).status, expected);
  }
});

test('session routes require explicit capability, local session token and same-origin POST', async t => {
  for (const providerConnections of [false, true]) {
    const { server, url, token } = await startServer(process.cwd(), 0, {}, { providerConnections });
    t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
    const opened = await fetch(url + '/api/session').then(response => response.json());
    assert.equal(opened.providerConnections, providerConnections);
    const post = (origin?: string, supplied = token) => fetch(url + '/api/lifecycle/connect', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': supplied,
        ...(origin === undefined ? {} : { Origin: origin }) }, body: '{}',
    });
    assert.equal((await post(url)).status, providerConnections ? 400 : 404);
    assert.equal((await post(url, 'different')).status, 403);
    assert.equal((await post('https://outside.invalid')).status, 403);
    if (providerConnections) {
      assert.equal((await post()).status, 403);
      assert.equal((await post(url.replace('127.0.0.1', 'localhost'))).status, 403);
    }
  }
});

test('Jira retains ADF and refuses credentials reflected through serialized evidence', async t => {
  const credential = 'fixture-"quoted"\\secret';
  let description = 'Keep the hold for 30 minutes.';
  const sessions = lifecycleSessions(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://sandbox.atlassian.net');
    assert.equal(new Headers(init?.headers).get('authorization'),
      'Basic ' + Buffer.from('reader@example.invalid:' + credential).toString('base64'));
    if (url.pathname.endsWith('/myself')) return Response.json({ accountId });
    if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (url.pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: 0, isLast: true, values: [] });
    assert.match(url.pathname, /\/issue\/LAB-1$/);
    return Response.json({ id: '111', key: 'LAB-1', fields: {
      project: { id: '10' }, issuetype: { subtask: false, name: 'Story' }, summary: 'Booking',
      status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [],
      customfield_10042: { type: 'doc', version: 1, content: [{ type: 'paragraph',
        content: [{ type: 'text', text: description }] }] },
    } });
  });
  t.after(sessions.close);
  const connected = await sessions.operation('connect', { provider: 'jira-cloud', tenant: 'sandbox',
    project: 'LAB', language: 'en', ids: ['LAB-1'], criteriaField: 'customfield_10042',
    email: 'reader@example.invalid', token: credential });
  assert.equal(connected.status, 200);
  assert.ok('connectionId' in connected.value);
  const handle = { connectionId: connected.value.connectionId };
  const read = await sessions.operation('read', handle);
  assert.ok('snapshot' in read.value && read.value.snapshot);
  const criteria = read.value.snapshot.items[0].fields[2];
  assert.ok(criteria.coverage === 'observed');
  assert.equal(criteria.evidence.format, 'adf-json');
  description = credential;
  const rejected = await sessions.operation('read', handle);
  assert.deepEqual(rejected, { status: 502, value: {
    error: 'Lifecycle connection request failed.', reason: 'unsafe-provider-response',
  } });
});

test('GitHub verifies the authenticated viewer and personal project before reading cards', async t => {
  const requests: string[] = [];
  const sessions = lifecycleSessions(async (input, init) => {
    assert.equal(String(input), 'https://api.github.com/graphql');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + selection.token);
    const { query } = JSON.parse(String(init?.body)) as { query: string };
    requests.push(query);
    const projectV2 = { id: 'PVT_TEST', updatedAt: '2026-12-17T10:00:00Z', items: { totalCount: 1,
      nodes: [{ id: 'PVTI_TEST', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }],
      pageInfo: { hasNextPage: false, endCursor: null } } };
    return Response.json({ data: { viewer: { login: 'reader' }, user: { login: 'owner', projectV2 } } });
  });
  t.after(sessions.close);
  const connected = await sessions.operation('connect', { provider: 'github-projects',
    tenant: 'owner', project: '7', language: 'en', token: selection.token });
  assert.equal(connected.status, 200);
  assert.ok('connectionId' in connected.value);
  assert.equal('account' in connected.value && connected.value.account, 'reader');
  assert.equal(requests.length, 1);
  assert.doesNotMatch(requests[0], /items\(/);
  const capture = await sessions.operation('read', { connectionId: connected.value.connectionId });
  assert.ok('snapshot' in capture.value && capture.value.snapshot);
  assert.equal(capture.value.snapshot.coverage, 'partial');
});

test('expiry discards a connection and makes the ID unusable', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const sessions = lifecycleSessions(async url => fixture(url), 1000);
  t.after(sessions.close);
  const connected = await sessions.operation('connect', selection);
  assert.equal(connected.status, 200);
  assert.ok('connectionId' in connected.value);
  t.mock.timers.tick(1001);
  assert.equal((await sessions.operation('read', { connectionId: connected.value.connectionId })).status, 410);
});
