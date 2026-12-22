import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';

const secret = 'fixture-only-test-secret';
const guid = 'c9743f14-119f-4f66-95a7-18812c303e18';
const otherGuid = '43eb1cf1-c610-497c-9441-e8b7132921a1';
const credentials = {
  azure: { provider: 'azure-devops', tenant: 'sandbox', auth: 'pat', token: secret, language: 'en' },
  jira: { provider: 'jira-cloud', tenant: 'sandbox', email: 'reader@example.invalid', token: secret, language: 'en' },
  github: { provider: 'github-projects', token: secret, language: 'en' },
};
const site = 'https://sandbox.atlassian.net';
const gateway = 'https://api.atlassian.com/ex/jira/' + guid;

interface Call { url: URL; authorization: string | null; body: any }
type Route = unknown | ((call: Call) => unknown);
/** Answers by origin and path. An unlisted destination is an HTTP 404 and stays in the record. */
type Routes = Record<string, Route>;

const azureRoutes: Routes = {
  'https://dev.azure.com/sandbox/_apis/connectionData': { authenticatedUser: { id: otherGuid, providerDisplayName: 'Ada' } },
  'https://dev.azure.com/sandbox/_apis/projects': { value: [{ id: guid, name: 'Lab' }] },
};
const jiraRoutes: Routes = {
  [site + '/rest/api/3/myself']: { accountId: 'a1', displayName: 'Ada' },
  [site + '/rest/api/3/project/search']: { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] },
};
const viewer = (nodes: unknown[], totalCount = nodes.length) => ({ 'https://api.github.com/graphql':
  { data: { viewer: { login: 'reader', name: 'Ada', projectsV2: { totalCount, nodes } } } } });

function harness(t: TestContext, routes: Routes) {
  const calls: Call[] = [];
  const sessions = lifecycleSessions(async (input, init) => {
    assert.equal(init?.redirect, 'manual');
    const url = new URL(String(input));
    const call = { url, authorization: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const route = routes[url.origin + url.pathname];
    const answer = typeof route === 'function' ? await route(call) : route;
    return answer instanceof Response ? answer : answer === undefined ? new Response(null, { status: 404 }) : Response.json(answer);
  });
  t.after(sessions.close);
  const run = async (path: string, body: unknown) => {
    const { status, value } = await sessions.operation(path, body);
    return { status, value: value as Record<string, any> };
  };
  const connect = async (credential: object): Promise<string> => {
    const { status, value } = await run('connect', credential);
    assert.equal(status, 200, JSON.stringify(value));
    return value.connectionId;
  };
  return { calls, run, connect, routes };
}

function refused(status: number, reason: string, field?: string) {
  return { status, value: { error: 'Lifecycle connection request failed.', reason, ...(field ? { field } : {}) } };
}

const areasUrl = 'https://dev.azure.com/sandbox/Lab/_apis/wit/classificationnodes/areas';
const wiqlUrl = 'https://dev.azure.com/sandbox/Lab/_apis/wit/wiql';
const batchUrl = 'https://dev.azure.com/sandbox/Lab/_apis/wit/workitemsbatch';

test('every request goes to the fixed host of its provider with its credential', async t => {
  const azure = harness(t, { ...azureRoutes, [areasUrl]: { name: 'Lab' }, [wiqlUrl]: { workItems: [{ id: 4 }] }, [batchUrl]: { value: [] } });
  let connectionId = await azure.connect(credentials.azure);
  assert.equal((await azure.run('discover', { connectionId, kind: 'areas', project: 'Lab' })).status, 200);
  assert.equal((await azure.run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' })).status, 200);
  assert.deepEqual(azure.calls.map(call => call.url.origin + call.url.pathname), [
    'https://dev.azure.com/sandbox/_apis/connectionData', 'https://dev.azure.com/sandbox/_apis/projects', areasUrl, wiqlUrl, batchUrl]);
  const pat = 'Basic ' + Buffer.from(':' + secret).toString('base64');
  assert.ok(azure.calls.every(call => call.authorization === pat));

  const jira = harness(t, { ...jiraRoutes, [site + '/rest/api/3/field']: [], [site + '/rest/api/3/search/jql']: { issues: [] } });
  connectionId = await jira.connect(credentials.jira);
  assert.equal((await jira.run('discover', { connectionId, kind: 'fields', project: 'LAB' })).status, 200);
  assert.equal((await jira.run('discover', { connectionId, kind: 'items', project: 'LAB' })).status, 200);
  assert.deepEqual(jira.calls.map(call => call.url.origin + call.url.pathname), [
    site + '/rest/api/3/myself', site + '/rest/api/3/project/search', site + '/rest/api/3/field', site + '/rest/api/3/search/jql']);
  const basic = 'Basic ' + Buffer.from('reader@example.invalid:' + secret).toString('base64');
  assert.ok(jira.calls.every(call => call.authorization === basic));

  const github = harness(t, viewer([]));
  await github.connect(credentials.github);
  assert.deepEqual(github.calls.map(call => call.url.href), ['https://api.github.com/graphql']);
  assert.equal(github.calls[0].authorization, 'Bearer ' + secret);
});

test('a hostile tenant or project is rejected before egress', async t => {
  const { calls, run, connect } = harness(t, { ...azureRoutes, ...jiraRoutes });
  for (const credential of [credentials.azure, credentials.jira]) {
    for (const tenant of ['evil.com/x', 'a.b', 'evil.com#', 'evil.com?', 'user@evil.com', '../x', 'a%2fb', 'a\\b', 'a:443', 'a\n', '-a', '']) {
      assert.deepEqual(await run('connect', { ...credential, tenant }), refused(400, 'invalid-request', 'tenant'), tenant);
    }
  }
  assert.equal(calls.length, 0);
  const azure = await connect(credentials.azure);
  const jira = await connect(credentials.jira);
  calls.length = 0;
  for (const project of ['../x', 'a/b', 'a%2fb', 'a\\b', '..', '.', ' Lab', 'Lab\u0000', 'Lab\u202e', '']) {
    for (const connectionId of [azure, jira]) {
      for (const kind of ['areas', 'items']) {
        assert.deepEqual(await run('discover', { connectionId, kind, project, area: 'Lab' }),
          refused(400, 'invalid-scope', 'project'), project);
      }
    }
    assert.deepEqual(await run('read', { connectionId: azure, scope: { project, area: 'Lab', ids: ['4'] } }),
      refused(400, 'invalid-scope', 'project'), project);
    assert.deepEqual(await run('read', { connectionId: jira, scope: { project, criteriaField: 'customfield_1', ids: ['LAB-1'] } }),
      refused(400, 'invalid-scope', 'project'), project);
  }
  assert.equal(calls.length, 0);
});

test('project characters with a URL meaning stay inside one path segment', async t => {
  const { calls, run, connect } = harness(t, azureRoutes);
  const connectionId = await connect(credentials.azure);
  calls.length = 0;
  // The host answers 404 for this project, so the scope is not verified.
  assert.deepEqual(await run('discover', { connectionId, kind: 'areas', project: 'a?b#c@evil.com' }), refused(422, 'scope-unverified'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href,
    'https://dev.azure.com/sandbox/a%3Fb%23c%40evil.com/_apis/wit/classificationnodes/areas?$depth=8&api-version=7.1');
});

test('Azure items double a single quote in the area literal and describe each item', async t => {
  const { calls, run, connect } = harness(t, { ...azureRoutes, [wiqlUrl]: { workItems: [{ id: 4 }, { id: 5 }] },
    [batchUrl]: { value: [
      { id: 4, fields: { 'System.Title': 'Booking', 'System.WorkItemType': 'User Story', 'System.State': 'New' } },
      { id: 5, fields: {} }, { id: 99, fields: { 'System.Title': 'Not requested' } }] } });
  const connectionId = await connect(credentials.azure);
  calls.length = 0;
  const found = await run('discover', { connectionId, kind: 'items', project: 'Lab', area: "Lab\\O'Brien' OR 1=1" });
  assert.equal(calls[0].body.query, "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project " +
    "AND [System.AreaPath] = 'Lab\\O''Brien'' OR 1=1' " +
    "AND [System.WorkItemType] IN ('User Story', 'Product Backlog Item', 'Requirement', 'Task') ORDER BY [System.Id]");
  assert.deepEqual(calls[1].body, { ids: [4, 5], fields: ['System.Title', 'System.WorkItemType', 'System.State'], errorPolicy: 'Omit' });
  assert.deepEqual(found, { status: 200, value: { connectionId, limited: false, options: [
    { id: '4', name: 'Booking', detail: '#4 · User Story · New' }, { id: '5', name: '5', detail: '#5' }] } });
});

test('Azure areas flatten to backslash paths in tree order', async t => {
  const { run, connect } = harness(t, { ...azureRoutes, [areasUrl]: { name: 'Lab', children: [
    { name: 'Web', children: [{ name: 'Checkout' }] }, { name: 'API' }] } });
  const connectionId = await connect(credentials.azure);
  const { value } = await run('discover', { connectionId, kind: 'areas', project: 'Lab' });
  assert.deepEqual(value, { connectionId, limited: false, options:
    ['Lab', 'Lab\\Web', 'Lab\\Web\\Checkout', 'Lab\\API'].map(path => ({ id: path, name: path })) });
});

test('Azure areas that are too deep or too long to list mark the list incomplete', async t => {
  for (const tree of [
    { name: 'Lab', children: [{ name: 'Web', hasChildren: true }] },
    { name: 'Lab', children: [{ name: 'x'.repeat(509) }] },
  ]) {
    const { run, connect } = harness(t, { ...azureRoutes, [areasUrl]: tree });
    const connectionId = await connect(credentials.azure);
    const { value } = await run('discover', { connectionId, kind: 'areas', project: 'Lab' });
    assert.equal(value.limited, true);
    assert.equal(value.options.every((option: { id: string }) => option.id.length <= 512), true);
  }
});

test('lists are capped at 200 options and say so', async t => {
  const rows = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index + 1));
  for (const [count, limited] of [[200, false], [201, true]] as const) {
    const azure = harness(t, { ...azureRoutes,
      'https://dev.azure.com/sandbox/_apis/projects': { value: rows(count, n => ({ id: guid, name: 'P' + n })) },
      // The root is one option too.
      [areasUrl]: { name: 'Lab', children: rows(count - 1, n => ({ name: 'A' + n })) },
      [wiqlUrl]: { workItems: rows(count, id => ({ id })) },
      [batchUrl]: ({ body }: Call) => ({ value: body.ids.map((id: number) => ({ id, fields: {} })) }) });
    const connected = await azure.run('connect', credentials.azure);
    assert.equal(connected.value.projects.options.length, 200);
    assert.equal(connected.value.projects.limited, limited);
    const { connectionId } = connected.value;
    for (const kind of ['areas', 'items']) {
      const { value } = await azure.run('discover', { connectionId, kind, project: 'Lab', area: 'Lab' });
      assert.equal(value.options.length, 200, kind);
      assert.equal(value.limited, limited, kind);
    }
    assert.equal(azure.calls.at(-1)!.body.ids.length, 200);

    // Jira pages hold 200 at most: its own page markers report the remainder.
    const jira = harness(t, { ...jiraRoutes,
      [site + '/rest/api/3/project/search']: { isLast: !limited, values: rows(200, n => ({ key: 'P' + n, name: 'P' + n })) },
      [site + '/rest/api/3/field']: rows(count, n => ({ id: 'customfield_' + n, name: 'F' + n, schema: { custom: 'x:textarea' } })),
      [site + '/rest/api/3/search/jql']: { ...(limited ? { nextPageToken: 'next' } : {}),
        issues: rows(200, n => ({ key: 'LAB-' + n, fields: {} })) } });
    const joined = await jira.run('connect', credentials.jira);
    assert.equal(joined.value.projects.options.length, 200);
    assert.equal(joined.value.projects.limited, limited);
    for (const kind of ['fields', 'items']) {
      const { value } = await jira.run('discover', { connectionId: joined.value.connectionId, kind, project: 'LAB' });
      assert.equal(value.options.length, 200, kind);
      assert.equal(value.limited, limited, kind);
    }
  }
});

test('Jira fields keep paragraph custom fields and suggest the criteria by name', async t => {
  const textarea = { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' };
  const { run, connect } = harness(t, { ...jiraRoutes, [site + '/rest/api/3/field']: [
    { id: 'description', name: 'Description', custom: false, schema: {} },
    { id: 'customfield_1', name: 'Acceptance select', custom: true, schema: { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select' } },
    { id: 'customfield_0', name: 'Acceptance zero', custom: true, schema: textarea },
    { id: 'customfield_x', name: 'Acceptance text', custom: true, schema: textarea },
    { id: 'customfield_2', name: 'Notes', custom: true, schema: textarea },
    { id: 'customfield_4', name: 'Criterios', custom: true, schema: textarea },
    { id: 'customfield_3', name: 'Acceptance Criteria', custom: true, schema: textarea },
  ] });
  const connectionId = await connect(credentials.jira);
  assert.deepEqual((await run('discover', { connectionId, kind: 'fields' })).value, { connectionId, limited: false, options: [
    { id: 'customfield_3', name: 'Acceptance Criteria', detail: 'customfield_3', suggested: true },
    { id: 'customfield_4', name: 'Criterios', detail: 'customfield_4', suggested: true },
    { id: 'customfield_2', name: 'Notes', detail: 'customfield_2', suggested: false }] });
});

test('Jira items disable the issue types the reader does not observe', async t => {
  const issue = (key: string, issuetype: unknown, summary: string | null = key + ' title') =>
    ({ key, fields: { summary, status: { name: 'To Do' }, issuetype } });
  const { calls, run, connect } = harness(t, { ...jiraRoutes, [site + '/rest/api/3/search/jql']: { issues: [
    issue('LAB-1', { name: 'Story', subtask: false }), issue('LAB-2', { name: 'Task', subtask: false }),
    issue('LAB-3', { name: 'Step', subtask: true }), issue('LAB-4', { name: 'Epic', subtask: false }), issue('LAB-5', null, null)] } });
  const connectionId = await connect(credentials.jira);
  const { value } = await run('discover', { connectionId, kind: 'items', project: 'LAB' });
  assert.deepEqual(calls.at(-1)!.body, { jql: 'project = "LAB" ORDER BY key ASC', maxResults: 200, fields: ['summary', 'issuetype', 'status'] });
  assert.deepEqual(value.options, [
    { id: 'LAB-1', name: 'LAB-1 title', detail: 'LAB-1 · Story · To Do' },
    { id: 'LAB-2', name: 'LAB-2 title', detail: 'LAB-2 · Task · To Do' },
    { id: 'LAB-3', name: 'LAB-3 title', detail: 'LAB-3 · Step · To Do' },
    { id: 'LAB-4', name: 'LAB-4 title', detail: 'LAB-4 · Epic · To Do', disabled: true },
    { id: 'LAB-5', name: 'LAB-5', detail: 'LAB-5 · To Do', disabled: true }]);
});

test('a Jira project that is not a key is rejected before egress', async t => {
  const { calls, run, connect } = harness(t, jiraRoutes);
  const connectionId = await connect(credentials.jira);
  calls.length = 0;
  for (const project of ['lab', 'LAB" OR project = "HR', '1LAB', 'LAB HR']) {
    assert.deepEqual(await run('discover', { connectionId, kind: 'items', project }), refused(422, 'scope-unverified'), project);
  }
  assert.equal(calls.length, 0);
});

test('a scoped Jira token falls back to the gateway without sending the credential to the lookup', async t => {
  const { calls, run, connect } = harness(t, {
    [site + '/rest/api/3/myself']: () => new Response(null, { status: 401 }),
    [site + '/_edge/tenant_info']: { cloudId: guid.toUpperCase() },
    [gateway + '/rest/api/3/myself']: { accountId: 'a1', displayName: 'Ada' },
    [gateway + '/rest/api/3/project/search']: { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] },
    [gateway + '/rest/api/3/field']: [],
    [gateway + '/rest/api/3/project/LAB']: { id: '10' },
    [gateway + '/rest/api/3/issue/LAB-1']: { id: '111', key: 'LAB-1', fields: { project: { id: '10' }, summary: 'Booking',
      issuetype: { subtask: false, name: 'Task' }, status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [] } },
  });
  const connectionId = await connect(credentials.jira);
  assert.equal((await run('discover', { connectionId, kind: 'fields' })).status, 200);
  const read = await run('read', { connectionId, scope: { project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] } });
  assert.equal(read.status, 200);
  // The evidence names the site the person selected, not the transport.
  assert.equal(read.value.snapshot.source.origin, site);
  const basic = 'Basic ' + Buffer.from('reader@example.invalid:' + secret).toString('base64');
  assert.deepEqual(calls.map(call => [call.url.origin + call.url.pathname, call.authorization]), [
    [site + '/rest/api/3/myself', basic], [site + '/_edge/tenant_info', null],
    [gateway + '/rest/api/3/myself', basic], [gateway + '/rest/api/3/project/search', basic], [gateway + '/rest/api/3/field', basic],
    [gateway + '/rest/api/3/project/LAB', basic], [gateway + '/rest/api/3/issue/LAB-1', basic]]);
});

test('an invalid cloud ID never becomes a gateway address', async t => {
  for (const answer of [{ cloudId: '../../evil' }, { cloudId: guid + '@evil.com' }, {}, undefined]) {
    const { calls, run } = harness(t, { [site + '/_edge/tenant_info']: answer });
    assert.deepEqual(await run('connect', credentials.jira), refused(403, 'provider-access-denied'));
    assert.deepEqual(calls.map(call => call.url.href), [site + '/rest/api/3/myself', site + '/_edge/tenant_info']);
  }
});

test('GitHub projects omit closed projects and report the ones not listed', async t => {
  const nodes = [{ number: 7, title: 'Roadmap', closed: false }, { number: 3, title: 'Old', closed: true }, null,
    { number: 9, title: '', closed: false }];
  for (const [total, limited] of [[4, false], [5, true]] as const) {
    const { run } = harness(t, viewer(nodes, total));
    const { status, value } = await run('connect', credentials.github);
    assert.equal(status, 200);
    assert.equal(value.account, 'Ada');
    assert.deepEqual(value.projects, { limited, options: [
      { id: '7', name: 'Roadmap', detail: 'reader #7' }, { id: '9', name: '#9', detail: 'reader #9' }] });
  }
});

test('discover refuses a kind that does not apply to the provider or lacks its parent', async t => {
  const { calls, run, connect } = harness(t, { ...azureRoutes, ...jiraRoutes, ...viewer([]) });
  const azure = await connect(credentials.azure);
  const jira = await connect(credentials.jira);
  const github = await connect(credentials.github);
  calls.length = 0;
  for (const body of [
    { connectionId: azure, kind: 'fields', project: 'Lab' }, { connectionId: azure, kind: 'areas' },
    { connectionId: azure, kind: 'items', project: 'Lab' }, { connectionId: jira, kind: 'areas', project: 'LAB' },
    { connectionId: jira, kind: 'items' }, { connectionId: github, kind: 'areas', project: '7' },
    { connectionId: github, kind: 'fields', project: '7' }, { connectionId: github, kind: 'items', project: '7', area: 'x' },
  ]) {
    assert.deepEqual(await run('discover', body), refused(400, 'invalid-scope'), JSON.stringify(body));
  }
  assert.deepEqual(await run('discover', { connectionId: azure, kind: 'projects' }), refused(400, 'invalid-scope', 'kind'));
  assert.equal(calls.length, 0);
});

test('a different project identity for the same scope closes the connection, a new scope does not', async t => {
  const project = (id: string, name: string) => ({ id, name });
  const { run, connect, routes } = harness(t, { ...azureRoutes,
    'https://dev.azure.com/sandbox/_apis/projects/Lab': project(guid, 'Lab'),
    'https://dev.azure.com/sandbox/_apis/projects/Shop': project(otherGuid, 'Shop'),
    ['https://dev.azure.com/sandbox/' + guid + '/_apis/wit/workitemsbatch']: { value: [] },
    ['https://dev.azure.com/sandbox/' + otherGuid + '/_apis/wit/workitemsbatch']: { value: [] } });
  const connectionId = await connect(credentials.azure);
  const read = (name: string) => run('read', { connectionId, scope: { project: name, area: name, ids: ['4'] } });
  const readId = async (name: string) => {
    const { status, value } = await read(name);
    assert.equal(status, 200, JSON.stringify(value));
    return value.snapshot.source.projectId;
  };
  assert.equal(await readId('Lab'), guid);
  assert.equal(await readId('Shop'), otherGuid);
  assert.equal(await readId('Lab'), guid);
  assert.equal(await readId('Lab'), guid);
  routes['https://dev.azure.com/sandbox/_apis/projects/Lab'] = project(otherGuid, 'Lab');
  // Another project was read in between and other items are selected now: the replaced project is still noticed.
  assert.equal(await readId('Shop'), otherGuid);
  assert.deepEqual(await run('read', { connectionId, scope: { project: 'Lab', area: 'Lab', ids: ['5', '6'] } }), refused(409, 'scope-changed'));
  assert.deepEqual(await read('Shop'), refused(410, 'session-expired'));
});

test('one operation runs at a time on a connection', async t => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let markStarted!: () => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const { calls, run, connect } = harness(t, { ...azureRoutes,
    [areasUrl]: async () => { markStarted(); await gate; return { name: 'Lab' }; } });
  const connectionId = await connect(credentials.azure);
  const pending = run('discover', { connectionId, kind: 'areas', project: 'Lab' });
  await started;
  const count = calls.length;
  assert.deepEqual(await run('discover', { connectionId, kind: 'areas', project: 'Lab' }), refused(409, 'read-in-progress'));
  assert.deepEqual(await run('read', { connectionId, scope: { project: 'Lab', area: 'Lab', ids: ['4'] } }), refused(409, 'read-in-progress'));
  assert.equal(calls.length, count);
  release();
  assert.equal((await pending).status, 200);
  assert.equal((await run('discover', { connectionId, kind: 'areas', project: 'Lab' })).status, 200);
});

test('a credential reflected in a connect or discover list is never returned', async t => {
  const echoed = harness(t, { ...azureRoutes, 'https://dev.azure.com/sandbox/_apis/projects': { value: [{ id: guid, name: 'x ' + secret }] } });
  assert.deepEqual(await echoed.run('connect', credentials.azure), refused(502, 'unsafe-provider-response'));
  const basic = Buffer.from('reader@example.invalid:' + secret).toString('base64');
  for (const reflected of [secret, basic]) {
    const { run, connect } = harness(t, { ...jiraRoutes, [site + '/rest/api/3/search/jql']: { issues: [
      { key: 'LAB-1', fields: { summary: 'echo ' + reflected } }] } });
    const connectionId = await connect(credentials.jira);
    assert.deepEqual(await run('discover', { connectionId, kind: 'items', project: 'LAB' }), refused(502, 'unsafe-provider-response'));
    assert.deepEqual(await run('discover', { connectionId, kind: 'items', project: 'LAB' }), refused(410, 'session-expired'));
  }
});

test('a reflected credential cut by the display limit is not returned in part',
  async t => {
  const token = 'A1b2C3d4'.repeat(50);
  const { run, connect } = harness(t, { ...azureRoutes, [areasUrl]: { name: 'Lab' }, [wiqlUrl]: { workItems: [{ id: 4 }] },
    [batchUrl]: { value: [{ id: 4, fields: { 'System.Title': token } }] } });
  const connectionId = await connect({ ...credentials.azure, token });
  assert.deepEqual(await run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' }), refused(502, 'unsafe-provider-response'));
});

test('an operation named like an object property is unknown',
  async t => {
  const { calls, run } = harness(t, {});
  for (const path of ['constructor', 'toString', '__proto__']) {
    assert.deepEqual(await run(path, {}), refused(404, 'unknown-operation'), path);
  }
  assert.equal(calls.length, 0);
});

test('a rate-limited Jira site is reported as a rate limit',
  async t => {
  const { run } = harness(t, { [site + '/rest/api/3/myself']: () => new Response(null, { status: 429 }),
    [site + '/_edge/tenant_info']: { cloudId: guid },
    [gateway + '/rest/api/3/myself']: () => new Response(null, { status: 401 }) });
  assert.deepEqual(await run('connect', credentials.jira), refused(429, 'provider-rate-limited'));
});
