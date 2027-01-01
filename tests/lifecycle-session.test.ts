import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';
import { startServer } from '../src/node/server.js';
import { azureProcess } from './azure-process.js';

const secret = 'fixture-only-test-secret';
const azure = { provider: 'azure-devops', tenant: 'sandbox', auth: 'entra', token: secret, language: 'es' };
const azureScope = { project: 'Lab', area: 'Lab', ids: ['4'] };
const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const accountId = '43eb1cf1-c610-497c-9441-e8b7132921a1';

type Sessions = ReturnType<typeof lifecycleSessions>;
interface Success { connectionId: string; account: string; accountId: string; expiresAt: string; projects: unknown; snapshot: SourceSnapshotV1; paginationLimited: boolean; excluded?: number; fieldLimited?: true; cardLimit?: { kept: number; total: number }; sizeLimit?: { kept: number; total: number } }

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
  const process = azureProcess(url);
  if (process) return process;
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
  assert.equal(connected.accountId, accountId);
  assert.deepEqual(connected.projects, { options: [{ id: 'Lab', name: 'Lab' }], limited: false });
  const remaining = Date.parse(connected.expiresAt) - before;
  assert.ok(remaining >= 30 * 60_000 && remaining < 31 * 60_000, String(remaining));
  assert.deepEqual(Object.keys(connected).sort(), ['account', 'accountId', 'connectionId', 'expiresAt', 'projects']);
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
  const criteria = read.snapshot.items[0].fields[3];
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
    [{ provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic', email: 'not-an-email', token: secret, language: 'en' }, 'email'],
    // The kind of Jira token decides which host receives it, so it is never assumed.
    [{ provider: 'jira-cloud', tenant: 'sandbox', email: 'reader@example.invalid', token: secret, language: 'en' }, 'auth'],
    [{ provider: 'jira-cloud', tenant: 'sandbox', auth: 'pat', email: 'reader@example.invalid', token: secret, language: 'en' }, 'auth'],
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
    [redirect, 403, 'credential-rejected'],
    [upstream(401), 403, 'credential-rejected'],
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
    [upstream(404), 422, 'scope-unverified'],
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
  assert.deepEqual(await read(), refused(403, 'credential-rejected'));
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
  const connected = await ok(sessions, 'connect', { provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic', language: 'en',
    email: 'reader@example.invalid', token: credential });
  assert.equal(connected.account, 'Ada Reader');
  const request = { connectionId: connected.connectionId,
    scope: { project: 'LAB', criteriaField: 'customfield_10042', ids: ['LAB-1'] } };
  const read = await ok(sessions, 'read', request);
  const criteria = read.snapshot.items[0].fields[3];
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

test('a failed connection frees its place', async t => {
  let respond: (() => Response) | undefined;
  const sessions = lifecycleSessions(async url => respond ? respond() : fixture(url));
  t.after(sessions.close);
  const failures = [
    [() => new Response(null, { status: 401 }), refused(403, 'credential-rejected')],
    [() => new Response(null, { status: 404 }), refused(422, 'scope-unverified', 'tenant')],
    [() => new Response(null, { status: 429 }), refused(429, 'provider-rate-limited')],
    [() => { throw new TypeError('offline'); }, refused(502, 'provider-unavailable')],
    [() => Response.json({}), refused(403, 'account-unverified')],
  ] as const;
  // Each kind of failure alone would fill the 12 places.
  for (const [answer, expected] of failures) {
    respond = answer;
    for (let attempt = 1; attempt <= 13; attempt++) {
      assert.deepEqual(await sessions.operation('connect', azure), expected, 'attempt ' + attempt);
    }
  }
  respond = undefined;
  for (let count = 0; count < 12; count++) await ok(sessions, 'connect', azure);
  assert.deepEqual(await sessions.operation('connect', azure), refused(429, 'connection-limit'));
});

test('a GitHub token without a scope is told that it lacks a permission', async t => {
  const message = "Your token has not been granted the required scopes to execute this query.";
  const viewer = { login: 'octo', name: null, projectsV2: null };
  for (const [body, reason] of [
    [{ errors: [{ type: 'INSUFFICIENT_SCOPES' }] }, 'provider-access-denied'],
    [{ data: null, errors: [{ message }] }, 'provider-access-denied'],
    [{ data: { viewer }, errors: [{ type: 'FORBIDDEN' }] }, 'provider-access-denied'],
    // Any other answer without the account states no cause.
    [{ data: { viewer }, errors: [{ type: 'SERVICE_ERROR' }] }, 'account-unverified'],
    [{ data: { viewer } }, 'account-unverified'],
  ] as const) {
    const sessions = lifecycleSessions(async () => Response.json(body));
    t.after(sessions.close);
    assert.deepEqual(await sessions.operation('connect', github), refused(403, reason), JSON.stringify(body));
  }
});

test('an operation past its deadline stops and reports the provider as unavailable', async t => {
  // AbortSignal.timeout is not covered by the mock timers, so the signals are supplied here and fired by hand.
  const deadlines: { ms: number; controller: AbortController }[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    const controller = new AbortController();
    // 15 s is the limit of one request; the longer ones belong to the operation.
    if (ms !== 15_000) deadlines.push({ ms, controller });
    return controller.signal;
  });
  let expire = false;
  let calls = 0;
  const sessions = lifecycleSessions(async url => {
    calls++;
    // The response still arrives: only the deadline itself can stop the operation before its next request.
    if (expire) deadlines.at(-1)!.controller.abort();
    return new URL(String(url)).pathname.endsWith('/wiql') ? Response.json({ workItems: [{ id: 4 }] }) : fixture(url);
  });
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', azure);
  for (const [path, body, ms] of [
    ['connect', azure, 30_000],
    ['discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' }, 30_000],
    ['read', { connectionId, scope: azureScope }, 300_000],
  ] as const) {
    deadlines.length = 0;
    calls = 0;
    expire = true;
    assert.deepEqual(await sessions.operation(path, body), refused(502, 'provider-unavailable'), path);
    assert.equal(calls, 1, path);
    assert.deepEqual(deadlines.map(entry => entry.ms), [ms], path);
    // The connection itself is still good.
    expire = false;
    await ok(sessions, 'read', { connectionId, scope: azureScope });
  }
});

test('a GitHub capture says when it stopped at a page limit', async t => {
  let itemPages = 1;
  let fieldPages = 1;
  let calls = 0;
  let body = '';
  const page = (current: number, total: number) => ({ hasNextPage: current < total, endCursor: 'c' + current });
  const position = (after?: string) => after ? Number(after.slice(1)) + 1 : 1;
  const sessions = lifecycleSessions(async (_, init) => {
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes('viewer')) {
      return Response.json({ data: { viewer: { login: 'reader', name: null, projectsV2: { totalCount: 0, nodes: [] } } } });
    }
    calls++;
    const current = position(variables.after);
    if (query.includes('node(id:')) {
      return Response.json({ data: { node: { id: variables.id, fieldValues: { nodes: [], pageInfo: page(current, fieldPages) } } } });
    }
    return Response.json({ data: { user: { login: 'reader', projectV2: { id: 'PVT_TEST', updatedAt: '2026-12-17T10:00:00Z',
      ...(query.includes('is:open') && { all: { totalCount: itemPages + 3 } }),
      items: { totalCount: itemPages, pageInfo: page(current, itemPages), nodes: [{ id: 'PVTI_' + current, type: 'DRAFT_ISSUE', isArchived: false,
        content: { id: 'DI_' + current, title: 'Card', __typename: 'DraftIssue', body, updatedAt: '2026-12-17T10:00:00Z' },
        fieldValues: { nodes: [], pageInfo: page(1, fieldPages) } }] } } } } });
  });
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', { provider: 'github-projects', language: 'en', token: secret });
  // 25 pages of cards and 4 pages of fields for each card are read; one more is the limit.
  for (const [cards, fields, limited, items, requests] of [
    [25, 1, false, 25, 25], [26, 1, true, 25, 25], [1, 4, false, 1, 4], [1, 5, true, 1, 4],
  ] as const) {
    [itemPages, fieldPages, calls] = [cards, fields, 0];
    const read = await ok(sessions, 'read', { connectionId, scope: { project: '7' } });
    assert.equal(read.paginationLimited, limited, cards + '/' + fields);
    assert.equal(read.snapshot.items.length, items);
    assert.equal(read.snapshot.coverage, limited ? 'partial' : 'complete');
    assert.equal(calls, requests);
    assert.equal(read.sizeLimit, undefined);
    assert.deepEqual(read.cardLimit, cards === 26 ? { kept: 25, total: 26 } : undefined);
    assert.equal(read.fieldLimited, fields === 5 || undefined);
  }
  [itemPages, fieldPages] = [2, 1];
  const open = await ok(sessions, 'read', { connectionId, scope: { project: '7', openOnly: true } });
  assert.equal(open.excluded, 3);
  assert.equal(open.snapshot.scope, 'reader#7 is:open');
  assert.equal((await ok(sessions, 'read', { connectionId, scope: { project: '7', openOnly: false } })).excluded, undefined);
  // Ten cards of 100 KB and their other fields exceed 1 MB. The tenth page shows it, and no more are requested.
  [itemPages, fieldPages, calls, body] = [20, 1, 0, 'x'.repeat(100_000)];
  const read = await ok(sessions, 'read', { connectionId, scope: { project: '7' } });
  assert.deepEqual(read.sizeLimit, { kept: 9, total: 20 });
  assert.equal(read.paginationLimited, false);
  assert.equal(read.snapshot.coverage, 'partial');
  assert.equal(calls, 10);
});

/** A GitHub Project of two pages. `second` answers the request for the second one. */
const twoPages = (second: (init?: RequestInit) => Response | Promise<Response>): typeof fetch => async (_, init) => {
  const { query, variables } = JSON.parse(String(init?.body));
  if (query.includes('viewer')) {
    return Response.json({ data: { viewer: { login: 'reader', name: null, projectsV2: { totalCount: 0, nodes: [] } } } });
  }
  if (variables.after) return second(init);
  return Response.json({ data: { user: { login: 'reader', projectV2: { id: 'PVT_TEST', updatedAt: '2026-12-17T10:00:00Z',
    items: { totalCount: 2, pageInfo: { hasNextPage: true, endCursor: 'c1' },
      nodes: [{ id: 'PVTI_1', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }] } } } } });
};
const github = { provider: 'github-projects', language: 'en', token: secret };

test('a GitHub credential refused in the middle of a read ends the connection instead of returning a part', async t => {
  const sessions = lifecycleSessions(twoPages(() => new Response(null, { status: 401 })));
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', github);
  const read = () => sessions.operation('read', { connectionId, scope: { project: '7' } });
  assert.deepEqual(await read(), refused(403, 'credential-rejected'));
  assert.deepEqual(await read(), refused(410, 'session-expired'));
});

/** Never answers: it ends only when its request is aborted, as fetch does. */
const untilAborted = (signal?: AbortSignal | null) => new Promise<never>((_, reject) => {
  const stop = () => reject(signal!.reason);
  if (signal!.aborted) stop();
  else signal!.addEventListener('abort', stop, { once: true });
});

test('an operation whose caller has gone stops its request and leaves the connection free', { timeout: 10_000 }, async t => {
  let hold = false;
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const sessions = lifecycleSessions(async (url, init) => {
    if (!hold) return fixture(url);
    markStarted();
    return untilAborted(init?.signal);
  });
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', azure);
  const request = { connectionId, scope: azureScope };
  hold = true;
  const gone = new AbortController();
  const pending = sessions.operation('read', request, gone.signal);
  await started;
  gone.abort();
  assert.deepEqual(await pending, refused(502, 'provider-unavailable'));
  hold = false;
  assert.equal((await ok(sessions, 'read', request)).snapshot.items[0].id, '4');
});

test('a GitHub read whose caller has gone on a later page is not reported as a capture', { timeout: 10_000 }, async t => {
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const sessions = lifecycleSessions(twoPages(init => { markStarted(); return untilAborted(init?.signal); }));
  t.after(sessions.close);
  const { connectionId } = await ok(sessions, 'connect', github);
  const gone = new AbortController();
  const pending = sessions.operation('read', { connectionId, scope: { project: '7' } }, gone.signal);
  await started;
  gone.abort();
  assert.deepEqual(await pending, refused(502, 'provider-unavailable'));
});

test('closing the client connection aborts the provider request and keeps the session', { timeout: 10_000 }, async t => {
  let hold = true;
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  let markAborted!: () => void;
  const aborted = new Promise<void>(resolve => { markAborted = resolve; });
  const { server, url, token } = await startServer(process.cwd(), 0, {}, { providerConnections: true,
    providerFetch: async (input, init) => {
      if (!new URL(String(input)).pathname.endsWith('/classificationnodes/areas')) return fixture(input);
      if (!hold) return Response.json({ name: 'Lab' });
      init!.signal!.addEventListener('abort', markAborted, { once: true });
      markStarted();
      return untilAborted(init!.signal);
    } });
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const post = (operation: string, body: object, signal?: AbortSignal) => fetch(url + '/api/lifecycle/' + operation, {
    method: 'POST', body: JSON.stringify(body), signal,
    headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': token, Origin: url } });
  const { connectionId } = await (await post('connect', azure)).json();
  const request = { connectionId, kind: 'areas', project: 'Lab' };
  const client = new AbortController();
  const pending = post('discover', request, client.signal);
  await started;
  client.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  // The request to the provider ends because the client left: nothing else would end it before 15 seconds.
  await aborted;
  hold = false;
  const next = await post('discover', request);
  assert.equal(next.status, 200);
  assert.deepEqual((await next.json()).options, [{ id: 'Lab', name: 'Lab' }]);
});
