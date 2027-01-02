import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';

const secret = 'fixture-only-test-secret';
const guid = 'c9743f14-119f-4f66-95a7-18812c303e18';
const otherGuid = '43eb1cf1-c610-497c-9441-e8b7132921a1';
const credentials = {
  azure: { provider: 'azure-devops', tenant: 'sandbox', auth: 'pat', token: secret, language: 'en' },
  jira: { provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic', email: 'reader@example.invalid', token: secret, language: 'en' },
  jiraScoped: { provider: 'jira-cloud', tenant: 'sandbox', auth: 'scoped', email: 'reader@example.invalid', token: secret, language: 'en' },
  github: { provider: 'github-projects', token: secret, language: 'en' },
};
const site = 'https://sandbox.atlassian.net';
const gateway = 'https://api.atlassian.com/ex/jira/' + guid;
const jiraBasic = 'Basic ' + Buffer.from('reader@example.invalid:' + secret).toString('base64');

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
const gatewayRoutes: Routes = {
  [site + '/_edge/tenant_info']: { cloudId: guid.toUpperCase() },
  [gateway + '/rest/api/3/myself']: { accountId: 'a1', displayName: 'Ada' },
  [gateway + '/rest/api/3/project/search']: { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] },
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

const azureAccountUrl = 'https://dev.azure.com/sandbox/_apis/connectionData';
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
  assert.ok(jira.calls.every(call => call.authorization === jiraBasic));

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
    "ORDER BY [System.Id]");
  assert.deepEqual(calls[1].body, { ids: [4, 5], fields: ['System.Title', 'System.WorkItemType', 'System.State', 'System.Parent'], errorPolicy: 'Omit' });
  // Without the levels of the process no type has a kind here, and a person can map it.
  assert.deepEqual(found, { status: 200, value: { connectionId, limited: false, options: [
    { id: '4', name: 'Booking', detail: '#4 · User Story · New', type: { name: 'User Story' }, disabled: true },
    { id: '5', name: '5', detail: '#5' }], unread: [{ type: 'User Story', count: 1 }], unreadLevels: true } });
});

test('Azure items left out of the batch mark the list incomplete', async t => {
  const { run, connect } = harness(t, { ...azureRoutes, [wiqlUrl]: { workItems: [{ id: 4 }, { id: 5 }] },
    [batchUrl]: { value: [{ id: 4, fields: { 'System.Title': 'Booking' } }] } });
  const connectionId = await connect(credentials.azure);
  assert.deepEqual(await run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' }),
    { status: 200, value: { connectionId, limited: true, options: [{ id: '4', name: 'Booking', detail: '#4' }], unread: [], unreadLevels: true } });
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
    // Above 200 items the list takes one more batch.
    assert.equal(azure.calls.filter(call => call.body?.ids).at(-1)!.body.ids.length, count - 200 || 200);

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

test('Jira items carry their type and parent, and an issue without a type is listed as before', async t => {
  const issue = (key: string, issuetype: unknown, summary: string | null = key + ' title') =>
    ({ key, fields: { summary, status: { name: 'To Do' }, issuetype } });
  const { calls, run, connect } = harness(t, { ...jiraRoutes, [site + '/rest/api/3/search/jql']: { issues: [
    issue('LAB-1', { name: 'Story', subtask: false }), issue('LAB-2', { name: 'Task', subtask: false }),
    issue('LAB-3', { name: 'Step', subtask: true }), issue('LAB-4', { name: 'Epic', subtask: false }), issue('LAB-5', null, null),
    issue('LAB-6', { name: 'Historia', subtask: false }), issue('LAB-7', { name: 'Tarea', subtask: false }),
    issue('LAB-8', { name: 'Historia de usuario', subtask: false }), issue('LAB-9', { name: 'Error', subtask: false })] } });
  const connectionId = await connect(credentials.jira);
  const { value } = await run('discover', { connectionId, kind: 'items', project: 'LAB' });
  assert.deepEqual(calls.at(-1)!.body, { jql: 'project = "LAB" ORDER BY key ASC', maxResults: 200, fields: ['summary', 'issuetype', 'status', 'parent'] });
  assert.deepEqual(value.options, [
    { id: 'LAB-1', name: 'LAB-1 title', detail: 'LAB-1 · Story · To Do', type: { name: 'Story' } },
    { id: 'LAB-2', name: 'LAB-2 title', detail: 'LAB-2 · Task · To Do', type: { name: 'Task' } },
    { id: 'LAB-3', name: 'LAB-3 title', detail: 'LAB-3 · Step · To Do', type: { name: 'Step' }, parent: null },
    { id: 'LAB-4', name: 'LAB-4 title', detail: 'LAB-4 · Epic · To Do', type: { name: 'Epic' }, disabled: true },
    { id: 'LAB-5', name: 'LAB-5', detail: 'LAB-5 · To Do', disabled: true },
    { id: 'LAB-6', name: 'LAB-6 title', detail: 'LAB-6 · Historia · To Do', type: { name: 'Historia' } },
    { id: 'LAB-7', name: 'LAB-7 title', detail: 'LAB-7 · Tarea · To Do', type: { name: 'Tarea' } },
    { id: 'LAB-8', name: 'LAB-8 title', detail: 'LAB-8 · Historia de usuario · To Do', type: { name: 'Historia de usuario' } },
    { id: 'LAB-9', name: 'LAB-9 title', detail: 'LAB-9 · Error · To Do', type: { name: 'Error' } }]);
});

test('a Jira project that is not a key is rejected before egress', async t => {
  const { calls, run, connect } = harness(t, jiraRoutes);
  const connectionId = await connect(credentials.jira);
  calls.length = 0;
  for (const project of ['lab', 'LAB" OR project = "HR', '1LAB', 'LAB HR']) {
    assert.deepEqual(await run('discover', { connectionId, kind: 'items', project }), refused(400, 'invalid-scope', 'project'), project);
  }
  assert.equal(calls.length, 0);
});

test('a scoped Jira token goes only to the gateway and the site lookup carries no credential', async t => {
  const { calls, run, connect } = harness(t, { ...jiraRoutes, ...gatewayRoutes,
    [gateway + '/rest/api/3/field']: [],
    [gateway + '/rest/api/3/project/LAB']: { id: '10' },
    [gateway + '/rest/api/3/issue/LAB-1']: { id: '111', key: 'LAB-1', fields: { project: { id: '10' }, summary: 'Booking',
      issuetype: { subtask: false, name: 'Task' }, status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [] } },
  });
  const connectionId = await connect(credentials.jiraScoped);
  assert.equal((await run('discover', { connectionId, kind: 'fields' })).status, 200);
  const read = await run('read', { connectionId, scope: { project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] } });
  assert.equal(read.status, 200);
  // The evidence names the site the person selected, not the transport.
  assert.equal(read.value.snapshot.source.origin, site);
  assert.deepEqual(calls.map(call => [call.url.origin + call.url.pathname, call.authorization]), [
    [site + '/_edge/tenant_info', null],
    [gateway + '/rest/api/3/myself', jiraBasic], [gateway + '/rest/api/3/project/search', jiraBasic], [gateway + '/rest/api/3/field', jiraBasic],
    [gateway + '/rest/api/3/project/LAB', jiraBasic], [gateway + '/rest/api/3/issue/LAB-1', jiraBasic]]);
});

test('a refused Jira token is not tried on the other host', async t => {
  const denied = () => new Response(null, { status: 401 });
  // The other host would accept the token in both cases.
  const classic = harness(t, { ...gatewayRoutes, [site + '/rest/api/3/myself']: denied });
  assert.deepEqual(await classic.run('connect', credentials.jira), refused(403, 'credential-rejected'));
  assert.deepEqual(classic.calls.map(call => [call.url.href, call.authorization]), [[site + '/rest/api/3/myself', jiraBasic]]);
  const scoped = harness(t, { ...jiraRoutes, ...gatewayRoutes, [gateway + '/rest/api/3/myself']: denied });
  assert.deepEqual(await scoped.run('connect', credentials.jiraScoped), refused(403, 'credential-rejected'));
  assert.deepEqual(scoped.calls.map(call => [call.url.href, call.authorization]),
    [[site + '/_edge/tenant_info', null], [gateway + '/rest/api/3/myself', jiraBasic]]);
});

test('an invalid cloud ID never becomes a gateway address', async t => {
  for (const answer of [{ cloudId: '../../evil' }, { cloudId: guid + '@evil.com' }, {}]) {
    const { calls, run } = harness(t, { [site + '/_edge/tenant_info']: answer });
    assert.deepEqual(await run('connect', credentials.jiraScoped), refused(403, 'account-unverified'));
    assert.deepEqual(calls.map(call => [call.url.href, call.authorization]), [[site + '/_edge/tenant_info', null]]);
  }
});

test('GitHub projects omit closed projects and report the ones not listed', async t => {
  const nodes = [{ number: 7, title: 'Roadmap', closed: false }, { number: 3, title: 'Old', closed: true },
    { number: 9, title: '', closed: false }];
  for (const [hidden, total, limited] of [[[], 3, false], [[], 4, true], [[null], 4, true]] as const) {
    const { run } = harness(t, viewer([...nodes, ...hidden], total));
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
    { connectionId: github, kind: 'areas', project: '7' },
    { connectionId: github, kind: 'fields', project: '7' }, { connectionId: github, kind: 'items', project: '7', area: 'x' },
  ]) {
    assert.deepEqual(await run('discover', body), refused(400, 'invalid-scope'), JSON.stringify(body));
  }
  assert.deepEqual(await run('discover', { connectionId: jira, kind: 'items' }), refused(400, 'invalid-scope', 'project'));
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

test('a rate limit on either Jira route is reported as a rate limit', async t => {
  const limited = () => new Response(null, { status: 429 });
  for (const [credential, url, requests] of [
    [credentials.jira, site + '/rest/api/3/myself', 1],
    [credentials.jiraScoped, site + '/_edge/tenant_info', 1],
    [credentials.jiraScoped, gateway + '/rest/api/3/myself', 2],
  ] as const) {
    const { calls, run } = harness(t, { ...jiraRoutes, ...gatewayRoutes, [url]: limited });
    assert.deepEqual(await run('connect', credential), refused(429, 'provider-rate-limited'), url);
    assert.equal(calls.length, requests, url);
  }
});

test('a GitHub limit answered with HTTP 200 and no data is reported as a rate limit', async t => {
  const spent = () => Response.json({ errors: [{ type: 'RATE_LIMITED' }] }, { headers: { 'x-ratelimit-remaining': '0' } });
  const { run, connect, routes } = harness(t, { 'https://api.github.com/graphql': spent });
  assert.deepEqual(await run('connect', credentials.github), refused(429, 'provider-rate-limited'));
  // The last request the limit allows is an answer like any other.
  const url = 'https://api.github.com/graphql';
  routes[url] = () => Response.json(viewer([])[url], { headers: { 'x-ratelimit-remaining': '0' } });
  const connectionId = await connect(credentials.github);
  routes[url] = spent;
  assert.deepEqual(await run('read', { connectionId, scope: { project: '7' } }), refused(429, 'provider-rate-limited'));
});

test('a spent limit hides neither a scope error in an Azure answer nor a rejected credential', async t => {
  const headers = { 'x-ratelimit-remaining': '0' };
  const { run, connect, routes } = harness(t, { ...azureRoutes, [areasUrl]: () => Response.json({ unexpected: true }, { headers }) });
  const connectionId = await connect(credentials.azure);
  const areas = () => run('discover', { connectionId, kind: 'areas', project: 'Lab' });
  assert.deepEqual(await areas(), refused(422, 'scope-unverified'));
  routes[areasUrl] = routes[azureAccountUrl] = () => new Response(null, { status: 401, headers });
  assert.deepEqual(await areas(), refused(403, 'credential-rejected'));
  assert.deepEqual(await areas(), refused(410, 'session-expired'));
});

test('names and details are shortened for display and identifiers are not', async t => {
  const long = 'n'.repeat(300);
  const short = 'n'.repeat(199) + '…';
  const exact = 'e'.repeat(200);
  const azure = harness(t, { ...azureRoutes,
    'https://dev.azure.com/sandbox/_apis/connectionData': { authenticatedUser: { id: otherGuid, providerDisplayName: long } },
    'https://dev.azure.com/sandbox/_apis/projects': { value: [{ id: guid, name: 'Lab' }] },
    [areasUrl]: { name: long } });
  const connected = await azure.run('connect', credentials.azure);
  assert.equal(connected.status, 200);
  assert.equal(connected.value.account, short);
  const { connectionId } = connected.value;
  assert.deepEqual((await azure.run('discover', { connectionId, kind: 'areas', project: 'Lab' })).value,
    { connectionId, limited: false, options: [{ id: long, name: short }] });
  // Exactly the limit is not cut.
  azure.routes[areasUrl] = { name: exact };
  assert.deepEqual((await azure.run('discover', { connectionId, kind: 'areas', project: 'Lab' })).value.options, [{ id: exact, name: exact }]);

  const jira = harness(t, { ...jiraRoutes, [site + '/rest/api/3/search/jql']: { issues: [{ key: 'LAB-1',
    fields: { summary: long, status: { name: long }, issuetype: { name: 'Story', subtask: false } } }] } });
  const joined = await jira.connect(credentials.jira);
  assert.deepEqual((await jira.run('discover', { connectionId: joined, kind: 'items', project: 'LAB' })).value.options,
    [{ id: 'LAB-1', name: short, detail: 'LAB-1 · Story · ' + 'n'.repeat(183) + '…', type: { name: 'Story' } }]);
});

test('an anonymous Azure account is not a connection', async t => {
  // The second is what a public organization answers without a credential.
  for (const id of ['00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']) {
    const { calls, run } = harness(t, { ...azureRoutes, 'https://dev.azure.com/sandbox/_apis/connectionData':
      { authenticatedUser: { id, providerDisplayName: 'Anonymous' } } });
    assert.deepEqual(await run('connect', credentials.azure), refused(403, 'account-unverified'), id);
    assert.deepEqual(calls.map(call => call.url.pathname), ['/sandbox/_apis/connectionData'], id);
  }
});

test('an organization or site that does not exist names the field to correct', async t => {
  for (const [credential, routes] of [
    [credentials.azure, {}], [credentials.jira, {}], [credentials.jiraScoped, {}],
    [credentials.jiraScoped, { [site + '/_edge/tenant_info']: { cloudId: guid } }],
    // The site lookup carries no credential, so its redirect says nothing about the token.
    [credentials.jiraScoped, { [site + '/_edge/tenant_info']: () => new Response(null, { status: 302, headers: { Location: 'https://renamed.example.invalid/' } }) }],
  ] as const) {
    const { run } = harness(t, routes);
    assert.deepEqual(await run('connect', credential), refused(422, 'scope-unverified', 'tenant'), credential.provider);
  }
  // GitHub has no organization or site to correct.
  const { run } = harness(t, {});
  assert.deepEqual(await run('connect', credentials.github), refused(403, 'account-unverified'));
});

const signInPages: [string, () => Response][] = [
  ...[301, 302, 303, 307, 308].map((status): [string, () => Response] =>
    [String(status), () => new Response(null, { status, headers: { Location: 'https://login.example.invalid/' } })]),
  ['203', () => new Response('<html>Sign in</html>', { status: 203, headers: { 'Content-Type': 'text/html' } })],
];

test('a redirect or a sign-in page ends the connection when the account is refused too', async t => {
  const azureRead = { scope: { project: 'Lab', area: 'Lab', ids: ['4'] } };
  const jiraRead = { scope: { project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] } };
  for (const [name, answer] of signInPages) {
    for (const [credential, path, body, url, account] of [
      [credentials.azure, 'discover', { kind: 'areas', project: 'Lab' }, areasUrl, azureAccountUrl],
      [credentials.azure, 'read', azureRead, 'https://dev.azure.com/sandbox/_apis/projects/Lab', azureAccountUrl],
      [credentials.jira, 'discover', { kind: 'fields' }, site + '/rest/api/3/field', site + '/rest/api/3/myself'],
      [credentials.jira, 'read', jiraRead, site + '/rest/api/3/project/LAB', site + '/rest/api/3/myself'],
      [credentials.jiraScoped, 'read', jiraRead, gateway + '/rest/api/3/project/LAB', gateway + '/rest/api/3/myself'],
      [credentials.github, 'read', { scope: { project: '7' } }, 'https://api.github.com/graphql', undefined],
    ] as const) {
      const { calls, run, connect, routes } = harness(t, { ...azureRoutes, ...jiraRoutes, ...gatewayRoutes, ...viewer([]) });
      const connectionId = await connect(credential);
      routes[url] = answer;
      if (account) routes[account] = answer;
      calls.length = 0;
      const label = [name, credential.provider, path].join(' ');
      assert.deepEqual(await run(path, { connectionId, ...body }), refused(403, 'credential-rejected'), label);
      assert.deepEqual(await run(path, { connectionId, ...body }), refused(410, 'session-expired'), label);
      // The redirect is not followed and the ended connection sends nothing.
      assert.deepEqual(calls.map(call => call.url.origin + call.url.pathname), account ? [url, account] : [url], label);
    }
  }
});

test('a 203 response is never read as data, even when its body is valid',
  async t => {
  const { run, connect, routes } = harness(t, { ...azureRoutes, [areasUrl]: () => Response.json({ name: 'Lab' }, { status: 203 }) });
  const connectionId = await connect(credentials.azure);
  const areas = () => run('discover', { connectionId, kind: 'areas', project: 'Lab' });
  assert.deepEqual(await areas(), refused(403, 'provider-access-denied'));
  // Nor as the account that keeps the connection open.
  const account = azureRoutes[azureAccountUrl];
  routes[azureAccountUrl] = () => Response.json(account, { status: 203 });
  assert.deepEqual(await areas(), refused(403, 'credential-rejected'));
  assert.deepEqual(await areas(), refused(410, 'session-expired'));
});

test('the first 24 characters of a long credential are refused, a shorter common part is not', async t => {
  const token = 'github_pat_11ABCDEFG0hIjKlMnOpQrStUvWxYz';
  const titled = (title: string) => harness(t, viewer([{ number: 7, title, closed: false }]));
  assert.deepEqual(await titled('echo ' + token.slice(0, 24) + '...').run('connect', { ...credentials.github, token }),
    refused(502, 'unsafe-provider-response'));
  for (const [title, credential] of [
    ['github_pat_ rotation', token], [token.slice(0, 23), token],
    // A credential of 24 characters or fewer is only compared whole.
    [secret.slice(0, 23), secret],
  ]) {
    const { status, value } = await titled(title).run('connect', { ...credentials.github, token: credential });
    assert.equal(status, 200, title);
    assert.equal(value.projects.options[0].name, title);
  }
});

test('the start of a credential is refused inside serialized evidence too',
  async t => {
  const token = 'fixture-"quoted"\\secret-with-a-longer-tail';
  const { run, connect } = harness(t, { ...jiraRoutes, [site + '/rest/api/3/project/LAB']: { id: '10' },
    [site + '/rest/api/3/issue/LAB-1']: { id: '111', key: 'LAB-1', fields: { project: { id: '10' }, summary: 'Booking',
      issuetype: { subtask: false, name: 'Story' }, status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [],
      customfield_1: { type: 'doc', version: 1, content: [{ type: 'text', text: token.slice(0, 24) }] } } } });
  const connectionId = await connect({ ...credentials.jira, token });
  assert.deepEqual(await run('read', { connectionId, scope: { project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] } }),
    refused(502, 'unsafe-provider-response'));
});

test('a sign-in page while connecting is a rejected credential', async t => {
  for (const [name, answer] of signInPages) {
    const { run } = harness(t, { ...azureRoutes, 'https://dev.azure.com/sandbox/_apis/connectionData': answer });
    assert.deepEqual(await run('connect', credentials.azure), refused(403, 'credential-rejected'), name);
  }
});

test('a permission that is missing keeps the connection: the account still answers', async t => {
  const answers: [string, () => Response][] = [['401', () => new Response(null, { status: 401 })], ...signInPages];
  for (const [name, answer] of answers) {
    for (const [credential, path, body, url] of [
      [credentials.azure, 'discover', { kind: 'items', project: 'Lab', area: 'Lab' }, wiqlUrl],
      [credentials.azure, 'read', { scope: { project: 'Lab', area: 'Lab', ids: ['4'] } }, 'https://dev.azure.com/sandbox/_apis/projects/Lab'],
      [credentials.jira, 'discover', { kind: 'items', project: 'LAB' }, site + '/rest/api/3/search/jql'],
      [credentials.jiraScoped, 'discover', { kind: 'fields' }, gateway + '/rest/api/3/field'],
    ] as const) {
      const { run, connect, routes } = harness(t, { ...azureRoutes, ...jiraRoutes, ...gatewayRoutes, [areasUrl]: { name: 'Lab' },
        [site + '/rest/api/3/field']: [] });
      const connectionId = await connect(credential);
      routes[url] = answer;
      const label = [name, credential.provider, path].join(' ');
      for (let again = 0; again < 2; again++) assert.deepEqual(await run(path, { connectionId, ...body }), refused(403, 'provider-access-denied'), label);
      routes[gateway + '/rest/api/3/field'] = [];
      const other = credential.provider === 'azure-devops' ? { kind: 'areas', project: 'Lab' } : { kind: 'fields' };
      assert.equal((await run('discover', { connectionId, ...other })).status, 200, label);
    }
  }
});

test('a refusal ends the connection when the account cannot be confirmed', async t => {
  const anonymous = { authenticatedUser: { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' } };
  for (const account of [() => new Response(null, { status: 503 }), () => { throw new TypeError('offline'); }, anonymous]) {
    const { run, connect, routes } = harness(t, { ...azureRoutes, [areasUrl]: () => new Response(null, { status: 401 }) });
    const connectionId = await connect(credentials.azure);
    routes[azureAccountUrl] = account;
    assert.deepEqual(await run('discover', { connectionId, kind: 'areas', project: 'Lab' }), refused(403, 'credential-rejected'));
    assert.deepEqual(await run('discover', { connectionId, kind: 'areas', project: 'Lab' }), refused(410, 'session-expired'));
  }
});

test('a connection stays busy, and can be ended, while its account is asked for again', async t => {
  for (const end of [false, true]) {
    const { run, connect, routes } = harness(t, { ...azureRoutes, [areasUrl]: () => new Response(null, { status: 401 }) });
    const connectionId = await connect(credentials.azure);
    const areas = () => run('discover', { connectionId, kind: 'areas', project: 'Lab' });
    const account = routes[azureAccountUrl];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let markAsked!: () => void;
    const asked = new Promise<void>(resolve => { markAsked = resolve; });
    routes[azureAccountUrl] = async () => { markAsked(); await gate; return account as object; };
    const pending = areas();
    await asked;
    assert.deepEqual(await areas(), refused(409, 'read-in-progress'));
    if (end) await run('disconnect', { connectionId });
    release();
    assert.deepEqual(await pending, end ? refused(410, 'session-expired') : refused(403, 'provider-access-denied'));
    assert.deepEqual(await areas(), end ? refused(410, 'session-expired') : refused(403, 'provider-access-denied'));
  }
});

test('connecting tells a token without access to projects from one that is refused', async t => {
  const denied = () => new Response(null, { status: 401 });
  for (const [credential, routes, account, projects] of [
    [credentials.azure, azureRoutes, azureAccountUrl, 'https://dev.azure.com/sandbox/_apis/projects'],
    [credentials.jira, jiraRoutes, site + '/rest/api/3/myself', site + '/rest/api/3/project/search'],
  ] as const) {
    const { calls, run } = harness(t, { ...routes, [projects]: denied });
    assert.deepEqual(await run('connect', credential), refused(403, 'provider-access-denied'));
    assert.equal(calls.length, 2);
    assert.deepEqual(await harness(t, { ...routes, [account]: denied }).run('connect', credential), refused(403, 'credential-rejected'));
  }
});

test('a classic GitHub token says which permission it lacks', async t => {
  const url = 'https://api.github.com/graphql';
  const answer = (scopes: string | undefined, body: object) => () => Response.json(body, { headers: scopes === undefined ? {} : { 'x-oauth-scopes': scopes } });
  const insufficient = { errors: [{ type: 'INSUFFICIENT_SCOPES' }] };
  for (const [scopes, reason] of [['', 'read-project-missing'], ['repo, gist', 'read-project-missing'],
    ['read:project', 'provider-access-denied'], ['repo, project', 'provider-access-denied'], [undefined, 'provider-access-denied']] as const) {
    assert.deepEqual(await harness(t, { [url]: answer(scopes, insufficient) }).run('connect', credentials.github), refused(403, reason), scopes);
  }
  const project = { data: { user: { login: 'reader', projectV2: { id: 'PVT_TEST', updatedAt: '2026-12-17T10:00:00Z',
    items: { totalCount: 1, pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [{ id: 'PVTI_1', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }] } } } } };
  for (const [scopes, withoutRepo] of [['read:project', true], ['read:project, public_repo', true], ['read:project, repo', undefined], [undefined, undefined]] as const) {
    const { run, connect, routes } = harness(t, viewer([]));
    const connectionId = await connect(credentials.github);
    routes[url] = answer(scopes, project);
    const { status, value } = await run('read', { connectionId, scope: { project: '7' } });
    assert.equal(status, 200, JSON.stringify(value));
    assert.equal(value.withoutRepo, withoutRepo, scopes);
  }
});

test('a 401 during discover ends the connection and a 403 does not', async t => {
  const { run, connect, routes } = harness(t, { ...azureRoutes, [areasUrl]: () => new Response(null, { status: 403 }) });
  const connectionId = await connect(credentials.azure);
  const areas = () => run('discover', { connectionId, kind: 'areas', project: 'Lab' });
  assert.deepEqual(await areas(), refused(403, 'provider-access-denied'));
  routes[areasUrl] = { name: 'Lab' };
  assert.equal((await areas()).status, 200);
  routes[areasUrl] = routes[azureAccountUrl] = () => new Response(null, { status: 401 });
  assert.deepEqual(await areas(), refused(403, 'credential-rejected'));
  assert.deepEqual(await areas(), refused(410, 'session-expired'));
});

/** A Jira story whose criteria are proven by its history unless one of the two optional requests is refused. */
function jiraStory(changelog: Route, confirmation?: Route): Routes {
  const issue = { id: '111', key: 'LAB-1', fields: { project: { id: '10' }, summary: 'Booking',
    issuetype: { subtask: false, name: 'Story' }, status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [],
    customfield_1: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hold it.' }] }] } } };
  return { ...jiraRoutes, [site + '/rest/api/3/project/LAB']: { id: '10' }, [site + '/rest/api/3/issue/LAB-1']: issue,
    [site + '/rest/api/3/issue/111']: confirmation ?? issue, [site + '/rest/api/3/issue/111/changelog']: changelog };
}
const history = { startAt: 0, total: 1, isLast: true, values: [{ id: '900', created: '2026-12-17T09:00:00.000+0000',
  author: { accountId: 'a1' }, items: [{ fieldId: 'summary' }] }] };
const jiraScope = { project: 'LAB', criteriaField: 'customfield_1', ids: ['LAB-1'] };

test('a Jira token without access to the history reads the item without that proof and keeps the session', async t => {
  const denied = () => new Response(null, { status: 401 });
  for (const [name, routes, historyIds] of [
    ['both answer', jiraStory(history), ['900']],
    ['changelog refused', jiraStory(denied), undefined],
    ['confirmation refused', jiraStory(history, denied), undefined],
  ] as const) {
    const { calls, run, connect } = harness(t, routes);
    const connectionId = await connect(credentials.jira);
    // Twice: the connection is still good after the refused request.
    for (let time = 0; time < 2; time++) {
      const { status, value } = await run('read', { connectionId, scope: jiraScope });
      assert.equal(status, 200, name + JSON.stringify(value));
      const criteria = value.snapshot.items[0].fields[3];
      assert.equal(criteria.coverage, 'observed', name);
      assert.deepEqual(criteria.evidence.historyIds, historyIds, name);
    }
    assert.equal(calls.filter(call => call.url.pathname.endsWith('/changelog')).length, 2, name);
  }
});

test('projects that cannot be offered mark the list as incomplete', async t => {
  const azure = harness(t, { ...azureRoutes, 'https://dev.azure.com/sandbox/_apis/projects': { value: [{ id: guid, name: '100% Lab' }, { id: guid, name: 'Zero\u200bwidth' }, { id: otherGuid, name: 'Shop' }] } });
  assert.deepEqual((await azure.run('connect', credentials.azure)).value.projects, { options: [{ id: 'Shop', name: 'Shop' }], limited: true });
  const github = harness(t, viewer([{ number: 7, title: 'Booking', closed: false }, null]));
  assert.equal((await github.run('connect', credentials.github)).value.projects.limited, true);
});

test('a refused Jira history followed by a network failure keeps the session', async t => {
  let offline = true;
  const { run, connect } = harness(t, { ...jiraStory(() => new Response(null, { status: 401 })),
    [site + '/rest/api/3/issue/LAB-2']: () => { if (offline) throw new TypeError('fetch failed'); return new Response(null, { status: 404 }); } });
  const connectionId = await connect(credentials.jira);
  const scope = { ...jiraScope, ids: ['LAB-1', 'LAB-2'] };
  assert.deepEqual(await run('read', { connectionId, scope }), refused(502, 'provider-unavailable'));
  offline = false;
  assert.equal((await run('read', { connectionId, scope })).status, 200);
});

test('a refused Jira history does not explain data that cannot be used', async t => {
  const routes = jiraStory(() => new Response(null, { status: 401 }));
  const url = site + '/rest/api/3/issue/111';
  const issue = routes[url] as object;
  const { run, connect } = harness(t, routes);
  const connectionId = await connect(credentials.jira);
  routes[url] = { ...issue, key: ' not a key ' };
  assert.deepEqual(await run('read', { connectionId, scope: { ...jiraScope, ids: ['111'] } }), refused(422, 'scope-unverified'));
  routes[url] = issue;
  assert.equal((await run('read', { connectionId, scope: { ...jiraScope, ids: ['111'] } })).status, 200);
});

test('a sign-in page in place of the Jira history costs the proof, and the connection only if the account is refused too', async t => {
  const { run, connect, routes } = harness(t, jiraStory(signInPages[0][1]));
  const connectionId = await connect(credentials.jira);
  assert.equal((await run('read', { connectionId, scope: jiraScope })).status, 200);
  routes[site + '/rest/api/3/myself'] = signInPages[0][1];
  assert.deepEqual(await run('read', { connectionId, scope: jiraScope }), refused(403, 'credential-rejected'));
  assert.deepEqual(await run('read', { connectionId, scope: jiraScope }), refused(410, 'session-expired'));
});

test('another JWT with the same header is provider text, the whole Entra token is not', async t => {
  // Two tokens of one issuer share their header, which is longer than the 24 characters compared for other credentials.
  const jwt = (subject: string) => [{ typ: 'JWT', alg: 'RS256', kid: 'fixture-signing-key' }, { sub: subject }, 'signature of ' + subject]
    .map(part => Buffer.from(typeof part === 'string' ? part : JSON.stringify(part)).toString('base64url')).join('.');
  const [token, other] = [jwt('reader'), jwt('someone else')];
  const long = jwt('a reader whose claims are long enough to be told apart from those of anyone else');
  assert.notEqual(token, other);
  assert.equal(token.slice(0, 24), other.slice(0, 24));
  const { run, connect, routes } = harness(t, { ...azureRoutes, [wiqlUrl]: { workItems: [{ id: 4 }] } });
  const connectionId = await connect({ ...credentials.azure, auth: 'entra', token });
  const items = (title: string) => {
    routes[batchUrl] = { value: [{ id: 4, fields: { 'System.Title': title } }] };
    return run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' });
  };
  const found = await items('Decode ' + other);
  assert.equal(found.status, 200, JSON.stringify(found.value));
  assert.match(found.value.options[0].name, /^Decode eyJ/);
  assert.deepEqual(await items('Decode ' + token), refused(502, 'unsafe-provider-response'));
  assert.deepEqual(await items('Booking'), refused(410, 'session-expired'));
  // Cut short inside its claims, the credential is still recognized.
  const again = await connect({ ...credentials.azure, auth: 'entra', token: long });
  routes[batchUrl] = { value: [{ id: 4, fields: { 'System.Title': 'Decode ' + long.slice(0, long.lastIndexOf('.') - 4) } }] };
  assert.deepEqual(await run('discover', { connectionId: again, kind: 'items', project: 'Lab', area: 'Lab' }), refused(502, 'unsafe-provider-response'));
});
