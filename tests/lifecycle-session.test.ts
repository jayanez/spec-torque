import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';
import { startServer } from '../src/node/server.js';

const secret = 'fixture-only-test-secret';
const azure = { provider: 'azure-devops', tenant: 'sandbox', auth: 'entra', token: secret, language: 'es' };
const azureScope = { project: 'Lab', area: 'Lab', ids: ['4'] };
const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const accountId = '43eb1cf1-c610-497c-9441-e8b7132921a1';

type Sessions = ReturnType<typeof lifecycleSessions>;
interface Success { connectionId: string; account: string; expiresAt: string; projects: unknown; snapshot: SourceSnapshotV1; paginationLimited: boolean }

/** Runs an operation that must succeed and returns its value. */
async function ok(sessions: Sessions, path: string, body: unknown): Promise<Success> {
  const result = await sessions.operation(path, body);
  assert.equal(result.status, 200, JSON.stringify(result.value));
  return result.value as Success;
}

function refused(status: number, reason: string, field?: string) {
  return { status, value: { error: 'Lifecycle connection request failed.', reason, ...(field ? { field } : {}) } };
}

function fixture(input: RequestInfo | URL, title = 'Reservas') {
  const url = new URL(String(input));
  assert.equal(url.origin, 'https://dev.azure.com');
  assert.match(url.pathname, /^\/sandbox\//);
  if (url.pathname.endsWith('/connectionData')) {
    return Response.json({ authenticatedUser: { id: accountId, providerDisplayName: 'Ada Reader' } });
  }
  if (url.pathname.endsWith('/_apis/projects')) return Response.json({ value: [{ id: projectId, name: 'Lab' }] });
  if (url.pathname.endsWith('/projects/Lab')) return Response.json({ id: projectId, name: 'Lab' });
  assert.match(url.pathname, /\/workitemsbatch$/);
  return Response.json({ value: [{ id: 4, rev: 7, fields: {
    'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story',
    'System.Title': title, 'System.State': 'New',
    'Microsoft.VSTS.Common.AcceptanceCriteria': '<p>La reserva se mantiene durante 30 minutos.</p>',
  }, relations: [] }] });
}

test('connect verifies the account, lists projects and reads no item', async t => {
  const paths: string[] = [];
  const sessions = lifecycleSessions(async (url, init) => {
    paths.push(new URL(String(url)).pathname);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Basic ' + Buffer.from(':' + secret).toString('base64'));
    return fixture(url);
  });
  t.after(sessions.close);
  const before = Date.now();
  const connected = await ok(sessions, 'connect', { ...azure, auth: 'pat' });
  assert.match(connected.connectionId, /^[a-f0-9]{64}$/);
  assert.equal(connected.account, 'Ada Reader');
  assert.deepEqual(connected.projects, { options: [{ id: 'Lab', name: 'Lab' }], limited: false });
  const remaining = Date.parse(connected.expiresAt) - before;
  assert.ok(remaining >= 30 * 60_000 && remaining < 31 * 60_000, String(remaining));
  assert.deepEqual(Object.keys(connected).sort(), ['account', 'connectionId', 'expiresAt', 'projects']);
  assert.deepEqual(paths, ['/sandbox/_apis/connectionData', '/sandbox/_apis/projects']);
});

test('connection state is isolated and disconnect aborts an in-flight response', async t => {
  let block = false;
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(init?.redirect, 'manual');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + secret);
    if (block) {
      markStarted();
      await new Promise<void>(resolve => init?.signal?.addEventListener('abort', () => resolve(), { once: true }));
    }
    return fixture(url);
  };
  const sessions = lifecycleSessions(fetcher);
  t.after(sessions.close);
  const a = await ok(sessions, 'connect', azure);
  const b = await ok(sessions, 'connect', azure);
  assert.equal(JSON.stringify(a).includes(secret), false);
  assert.notEqual(a.connectionId, b.connectionId);
  const first = { connectionId: a.connectionId, scope: azureScope };
  const second = { connectionId: b.connectionId, scope: azureScope };
  block = true;
  const pending = sessions.operation('read', first);
  await started;
  assert.deepEqual(await sessions.operation('read', first), refused(409, 'read-in-progress'));
  assert.deepEqual(await sessions.operation('disconnect', { connectionId: a.connectionId }),
    { status: 200, value: { disconnected: true } });
  assert.deepEqual(await pending, refused(410, 'session-expired'));
  assert.deepEqual(await sessions.operation('read', first), refused(410, 'session-expired'));
  block = false;
  const read = await ok(sessions, 'read', second);
  assert.equal(read.connectionId, b.connectionId);
  assert.equal(read.paginationLimited, false);
  assert.equal(read.snapshot.source.projectId, projectId);
  const criteria = read.snapshot.items[0].fields[2];
  assert.ok(criteria.coverage === 'observed');
  assert.equal(criteria.evidence.original, '<p>La reserva se mantiene durante 30 minutos.</p>');
});

test('rejects invalid input before egress and names the field to correct', async t => {
  let calls = 0;
  const sessions = lifecycleSessions(async url => { calls++; return fixture(url); });
  t.after(sessions.close);
  for (const [body, field] of [
    [{ ...azure, tenant: 'https://outside.invalid' }, 'tenant'],
    [{ ...azure, token: 'short' }, 'token'],
    [{ ...azure, auth: 'basic' }, 'auth'],
    [{ provider: 'jira-cloud', tenant: 'sandbox', email: 'not-an-email', token: secret, language: 'en' }, 'email'],
    [{ ...azure, project: 'Lab' }, undefined],
    [{}, 'provider'],
  ] as const) {
    assert.deepEqual(await sessions.operation('connect', body), refused(400, 'invalid-request', field));
  }
  assert.equal(calls, 0);
  const { connectionId } = await ok(sessions, 'connect', azure);
  calls = 0;
  for (const [scope, field] of [
    [{ ...azureScope, ids: [] }, 'ids'],
    [{ ...azureScope, project: 'Lab/Other' }, 'project'],
    [{ project: 'Lab', ids: ['4'] }, 'area'],
    [{ project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] }, 'area'],
  ] as const) {
    assert.deepEqual(await sessions.operation('read', { connectionId, scope }), refused(400, 'invalid-scope', field));
  }
  assert.deepEqual(await sessions.operation('read', { connectionId: 'x', scope: azureScope }),
    refused(400, 'invalid-scope', 'connectionId'));
  assert.deepEqual(await sessions.operation('update', { connectionId }), refused(404, 'unknown-operation'));
  assert.equal(calls, 0);
  // A rejected scope is not a failed connection.
  await ok(sessions, 'read', { connectionId, scope: azureScope });
});

test('does not expose a credential reflected by the provider and closes the connection', async t => {
  let title = 'Reservas';
  const sessions = lifecycleSessions(async url => fixture(url, title));
  t.after(sessions.close);
  for (const reflected of [secret, 'echo ' + Buffer.from(':' + secret).toString('base64')]) {
    title = 'Reservas';
    const { connectionId } = await ok(sessions, 'connect', azure);
    title = reflected;
    assert.deepEqual(await sessions.operation('read', { connectionId, scope: azureScope }),
      refused(502, 'unsafe-provider-response'));
    title = 'Reservas';
    assert.deepEqual(await sessions.operation('read', { connectionId, scope: azureScope }), refused(410, 'session-expired'));
  }
});

test('refuses redirects and reports upstream access and rate limits', async t => {
  let respond: (() => Response) | undefined;
  let calls = 0;
  const sessions = lifecycleSessions(async (url, init) => {
    calls++;
    assert.equal(init?.redirect, 'manual');
    return respond ? respond() : fixture(url);
  });
  t.after(sessions.close);
  const upstream = (status: number, headers: Record<string, string> = {}) => () => new Response(null, { status, headers });
  const redirect = upstream(302, { Location: 'https://other.invalid' });
  const limited = upstream(403, { 'x-ratelimit-remaining': '0' });
  const offline = () => { throw new TypeError('offline'); };
  for (const [answer, status, reason] of [
    [redirect, 403, 'provider-access-denied'],
    [upstream(401), 403, 'provider-access-denied'],
    [upstream(403), 403, 'provider-access-denied'],
    [upstream(429), 429, 'provider-rate-limited'],
    [limited, 429, 'provider-rate-limited'],
    [upstream(503), 502, 'provider-unavailable'],
    [offline, 502, 'provider-unavailable'],
  ] as const) {
    respond = answer;
    calls = 0;
    assert.deepEqual(await sessions.operation('connect', azure), refused(status, reason));
    assert.equal(calls, 1);
  }
  // Only a rejected credential ends an established connection.
  respond = undefined;
  const { connectionId } = await ok(sessions, 'connect', azure);
  const read = () => sessions.operation('read', { connectionId, scope: azureScope });
  for (const [answer, status, reason] of [
    [redirect, 422, 'scope-unverified'],
    [upstream(403), 403, 'provider-access-denied'],
    [upstream(429), 429, 'provider-rate-limited'],
    [upstream(503), 502, 'provider-unavailable'],
  ] as const) {
    respond = answer;
    assert.deepEqual(await read(), refused(status, reason));
  }
  respond = undefined;
  assert.equal((await read()).status, 200);
  respond = upstream(401);
  assert.deepEqual(await read(), refused(403, 'provider-access-denied'));
  respond = undefined;
  assert.deepEqual(await read(), refused(410, 'session-expired'));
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

test('session routes carry a connection from connect to discover, read and disconnect', async t => {
  const { server, url, token } = await startServer(process.cwd(), 0, {}, { providerConnections: true,
    providerFetch: async input => new URL(String(input)).pathname.endsWith('/classificationnodes/areas')
      ? Response.json({ name: 'Lab', children: [{ name: 'Web' }] }) : fixture(input) });
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const post = async (operation: string, body: object) => {
    const response = await fetch(url + '/api/lifecycle/' + operation, { method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': token, Origin: url } });
    return { status: response.status, value: await response.json() };
  };
  const connected = await post('connect', azure);
  assert.equal(connected.status, 200);
  const { connectionId } = connected.value;
  assert.deepEqual(await post('discover', { connectionId, kind: 'areas', project: 'Lab' }), { status: 200, value: {
    connectionId, options: [{ id: 'Lab', name: 'Lab' }, { id: 'Lab\\Web', name: 'Lab\\Web' }], limited: false } });
  const read = await post('read', { connectionId, scope: azureScope });
  assert.equal(read.status, 200);
  assert.equal(read.value.snapshot.items[0].id, '4');
  assert.deepEqual(await post('disconnect', { connectionId }), { status: 200, value: { disconnected: true } });
  assert.deepEqual(await post('read', { connectionId, scope: azureScope }), refused(410, 'session-expired'));
  assert.deepEqual(await post('update', { connectionId }), refused(404, 'unknown-operation'));
});

test('Jira retains ADF and refuses credentials reflected through serialized evidence', async t => {
  const credential = 'fixture-"quoted"\\secret';
  let description = 'Keep the hold for 30 minutes.';
  const sessions = lifecycleSessions(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://sandbox.atlassian.net');
    assert.equal(init?.redirect, 'manual');
    assert.equal(new Headers(init?.headers).get('authorization'),
      'Basic ' + Buffer.from('reader@example.invalid:' + credential).toString('base64'));
    if (url.pathname.endsWith('/myself')) return Response.json({ accountId, displayName: 'Ada Reader' });
    if (url.pathname.endsWith('/project/search')) return Response.json({ isLast: true, values: [{ key: 'LAB', name: 'Lab' }] });
    if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (url.pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: 0, isLast: true, values: [] });
    assert.match(url.pathname, /\/issue\/(LAB-1|111)$/);
    return Response.json({ id: '111', key: 'LAB-1', fields: {
      project: { id: '10' }, issuetype: { subtask: false, name: 'Story' }, summary: 'Booking',
      status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [],
      customfield_10042: { type: 'doc', version: 1, content: [{ type: 'paragraph',
        content: [{ type: 'text', text: description }] }] },
    } });
  });
  t.after(sessions.close);
  const connected = await ok(sessions, 'connect', { provider: 'jira-cloud', tenant: 'sandbox', language: 'en',
    email: 'reader@example.invalid', token: credential });
  assert.equal(connected.account, 'Ada Reader');
  const request = { connectionId: connected.connectionId,
    scope: { project: 'LAB', criteriaField: 'customfield_10042', ids: ['LAB-1'] } };
  const read = await ok(sessions, 'read', request);
  const criteria = read.snapshot.items[0].fields[2];
  assert.ok(criteria.coverage === 'observed');
  assert.equal(criteria.evidence.format, 'adf-json');
  assert.equal(JSON.parse(criteria.evidence.original).content[0].content[0].text, 'Keep the hold for 30 minutes.');
  description = credential;
  assert.deepEqual(await sessions.operation('read', request), refused(502, 'unsafe-provider-response'));
});

test('GitHub verifies the authenticated viewer and personal project before reading cards', async t => {
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  let owner = 'reader';
  const sessions = lifecycleSessions(async (input, init) => {
    assert.equal(String(input), 'https://api.github.com/graphql');
    assert.equal(init?.redirect, 'manual');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + secret);
    const request = JSON.parse(String(init?.body));
    requests.push(request);
    if (request.query.includes('viewer')) {
      return Response.json({ data: { viewer: { login: 'reader', name: null,
        projectsV2: { totalCount: 1, nodes: [{ number: 7, title: 'Roadmap', closed: false }] } } } });
    }
    const projectV2 = { id: 'PVT_TEST', updatedAt: '2026-12-17T10:00:00Z', items: { totalCount: 1,
      nodes: [{ id: 'PVTI_TEST', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }],
      pageInfo: { hasNextPage: false, endCursor: null } } };
    return Response.json({ data: { user: { login: owner, projectV2 } } });
  });
  t.after(sessions.close);
  const connected = await ok(sessions, 'connect', { provider: 'github-projects', language: 'en', token: secret });
  assert.equal(connected.account, 'reader');
  assert.equal(requests.length, 1);
  assert.doesNotMatch(requests[0].query, /items\(/);
  const request = { connectionId: connected.connectionId, scope: { project: '7' } };
  const capture = await ok(sessions, 'read', request);
  // The owner is the authenticated login, not a value the client supplies.
  assert.deepEqual(requests[1].variables, { owner: 'reader', number: 7 });
  assert.equal(capture.snapshot.scope, 'reader#7');
  assert.equal(capture.snapshot.coverage, 'partial');
  assert.deepEqual(await sessions.operation('read', { ...request, scope: { project: '7', owner: 'other' } }),
    refused(400, 'invalid-scope'));
  assert.equal(requests.length, 2);
  owner = 'other';
  assert.deepEqual(await sessions.operation('read', request), refused(422, 'scope-unverified'));
});

test('expiry discards a connection and makes the ID unusable', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let calls = 0;
  const sessions = lifecycleSessions(async url => { calls++; return fixture(url); }, 1000);
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', azure);
  t.mock.timers.tick(999);
  await ok(sessions, 'read', { connectionId, scope: azureScope });
  t.mock.timers.tick(2);
  calls = 0;
  assert.deepEqual(await sessions.operation('read', { connectionId, scope: azureScope }), refused(410, 'session-expired'));
  assert.deepEqual(await sessions.operation('discover', { connectionId, kind: 'areas', project: 'Lab' }),
    refused(410, 'session-expired'));
  assert.equal(calls, 0);
});

test('bounds simultaneous connections and frees a place on disconnect', async t => {
  const sessions = lifecycleSessions(async url => fixture(url));
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', azure);
  for (let count = 1; count < 12; count++) await ok(sessions, 'connect', azure);
  assert.deepEqual(await sessions.operation('connect', azure), refused(429, 'connection-limit'));
  await sessions.operation('disconnect', { connectionId });
  await ok(sessions, 'connect', azure);
});
