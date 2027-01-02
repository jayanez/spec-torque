// The item lists and the type mappings of the local session (#471). Every answer is synthetic.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';
import { processes } from './azure-process.js';

const secret = 'fixture-only-test-secret';
const guid = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const org = 'https://dev.azure.com/sandbox';
const site = 'https://sandbox.atlassian.net';

type Route = unknown | ((url: URL, body: any) => unknown);
function session(t: TestContext, routes: Record<string, Route>) {
  const asked: string[] = [];
  const sessions = lifecycleSessions(async (input, init) => {
    const url = new URL(String(input));
    asked.push(url.origin + url.pathname);
    const route = routes[url.origin + url.pathname];
    const answer = typeof route === 'function' ? route(url, init?.body ? JSON.parse(String(init.body)) : undefined) : route;
    return answer instanceof Response ? answer : answer === undefined ? new Response(null, { status: 404 }) : Response.json(answer);
  });
  t.after(sessions.close);
  const run = async (path: string, body: object) => {
    const { status, value } = await sessions.operation(path, body);
    return { status, value: value as Record<string, any> };
  };
  const connect = async (credential: object) => {
    const { status, value } = await run('connect', { token: secret, language: 'en', ...credential });
    assert.equal(status, 200, JSON.stringify(value));
    return value.connectionId as string;
  };
  return { asked, run, connect };
}

const azureFields: Record<string, object> = {
  '1': { 'System.WorkItemType': 'Epic' }, '2': { 'System.WorkItemType': 'User Story', 'System.Parent': 1 },
  '3': { 'System.WorkItemType': 'Risk', 'System.Parent': 1 }, '4': { 'System.WorkItemType': 'Bug', 'System.Parent': 90 },
};
const batch = (_url: URL, body: { ids: number[] }) => ({ value: body.ids.map(id => ({ id, rev: 1, relations: [],
  fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.Title': 'Item ' + id, 'System.State': 'New',
    'System.ChangedBy': { id: actor }, ...azureFields[id] } })) });
const azure = (extra: Record<string, Route> = {}): Record<string, Route> => ({
  [org + '/_apis/connectionData']: { authenticatedUser: { id: actor } },
  [org + '/_apis/projects']: { value: [{ id: guid, name: 'Lab' }] },
  [org + '/_apis/projects/Lab']: { id: guid, name: 'Lab' },
  [org + '/Lab/_apis/wit/wiql']: { workItems: Object.keys(azureFields).map(id => ({ id: Number(id) })) },
  [org + '/Lab/_apis/wit/workitemsbatch']: batch,
  [org + '/' + guid + '/_apis/wit/workitemsbatch']: batch,
  [org + '/' + guid + '/_apis/work/processconfiguration']: processes.agile,
  [org + '/Lab/_apis/work/processconfiguration']: processes.agile,
  ...extra,
});
const azureLogin = { provider: 'azure-devops', tenant: 'sandbox', auth: 'pat' };

test('the Azure list holds every item with its type and parent, and marks what the process gives no kind', async t => {
  const { run, connect, asked } = session(t, azure());
  const connectionId = await connect(azureLogin);
  const { value } = await run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' });
  assert.deepEqual(value.options, [
    { id: '1', name: 'Item 1', detail: '#1 · Epic · New', type: { name: 'Epic' } },
    { id: '2', name: 'Item 2', detail: '#2 · User Story · New', type: { name: 'User Story' }, parent: '1' },
    { id: '3', name: 'Item 3', detail: '#3 · Risk · New', type: { name: 'Risk' }, parent: '1', disabled: true },
    { id: '4', name: 'Item 4', detail: '#4 · Bug · New', type: { name: 'Bug' }, parent: '90' }]);
  assert.deepEqual(value.unread, [{ type: 'Risk', count: 1 }]);
  assert.equal(asked.filter(url => url.endsWith('processconfiguration')).length, 1);
});

test('without the levels of the process the Azure list marks every type, for a person to map it', async t => {
  const { run, connect } = session(t, azure({ [org + '/Lab/_apis/work/processconfiguration']: () => new Response(null, { status: 403 }) }));
  const connectionId = await connect(azureLogin);
  const { status, value } = await run('discover', { connectionId, kind: 'items', project: 'Lab', area: 'Lab' });
  assert.equal(status, 200);
  assert.deepEqual(value.options.map((option: { disabled?: boolean }) => option.disabled), [true, true, true, true]);
  // The cause travels with the list, so that the screen can say it.
  assert.equal(value.refused, true);
});

test('a read with the mappings of the session takes the type that a person mapped, and asks for nothing new', async t => {
  const { run, connect } = session(t, azure());
  const connectionId = await connect(azureLogin);
  const scope = { project: 'Lab', area: 'Lab', ids: ['3'] };
  const before = await run('read', { connectionId, scope });
  assert.equal(before.value.snapshot.items.length, 0);
  const after = await run('read', { connectionId, scope: { ...scope, types: [{ type: { name: 'Risk' }, kind: 'decision' }] } });
  assert.deepEqual(after.value.snapshot.items.map((item: { kind: string }) => item.kind), ['decision']);
});

test('mappings that a profile would refuse are an invalid scope', async t => {
  const { run, connect } = session(t, azure());
  const connectionId = await connect(azureLogin);
  for (const types of [[{ type: { name: 'Risk' }, kind: 'epic' }], [{ type: { name: 'Risk' }, kind: 'task' }, { type: { name: 'Risk' }, kind: 'decision' }]]) {
    const answer = await run('read', { connectionId, scope: { project: 'Lab', area: 'Lab', ids: ['3'], types } });
    assert.deepEqual([answer.status, answer.value.reason, answer.value.field], [400, 'invalid-scope', 'types']);
  }
});

const issue = (key: string, type: object | null, parent?: string) => ({ id: key.slice(4), key, fields: { summary: key, issuetype: type,
  status: { name: 'To Do' }, ...(parent ? { parent: { id: parent.slice(4), key: parent } } : {}) } });

const jiraLogin = { provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic', email: 'reader@example.invalid' };
const jira: Record<string, Route> = {
  [site + '/rest/api/3/myself']: { accountId: 'a1', displayName: 'Ada' },
  [site + '/rest/api/3/project/search']: { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] },
  [site + '/rest/api/3/project/LAB']: { id: '10000', key: 'LAB' },
  [site + '/rest/api/3/issue/LAB-1']: { id: '10001', key: 'LAB-1', fields: { project: { id: '10000', key: 'LAB' }, summary: 'One',
    status: { name: 'To Do' }, issuetype: { name: 'Risk', id: '12', subtask: false, hierarchyLevel: 0 }, updated: '2026-12-01T00:00:00.000+0000',
    description: null, issuelinks: [] } },
};

test('a Jira read takes the mappings of the session, and refuses those that a profile would', async t => {
  const { run, connect } = session(t, jira);
  const connectionId = await connect(jiraLogin);
  const scope = { project: 'LAB', ids: ['LAB-1'] };
  const before = await run('read', { connectionId, scope });
  assert.equal(before.value.snapshot.items.length, 0, JSON.stringify(before.value));
  const after = await run('read', { connectionId, scope: { ...scope, types: [{ type: { name: 'Risk' }, kind: 'decision' }] } });
  assert.deepEqual(after.value.snapshot.items.map((item: { kind: string }) => item.kind), ['decision']);
  const refused = await run('read', { connectionId, scope: { ...scope, types: [{ type: { name: 'Risk' }, kind: 'epic' }] } });
  assert.deepEqual([refused.status, refused.value.reason, refused.value.field], [400, 'invalid-scope', 'types']);
});

test('the Jira list follows the hierarchy level and names the parent by its key', async t => {
  const { run, connect, asked } = session(t, {
    [site + '/rest/api/3/myself']: { accountId: 'a1', displayName: 'Ada' },
    [site + '/rest/api/3/project/search']: { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] },
    [site + '/rest/api/3/search/jql']: { isLast: true, issues: [
      issue('LAB-1', { name: 'Epic', id: '10', subtask: false, hierarchyLevel: 1 }),
      issue('LAB-2', { name: 'Bug', id: '11', subtask: false, hierarchyLevel: 0 }, 'LAB-1'),
      issue('LAB-3', { name: 'Risk', id: '12', subtask: false, hierarchyLevel: 0 }),
      issue('LAB-4', { name: 'Sub-task', id: '13', subtask: true, hierarchyLevel: -1 })] },
  });
  const connectionId = await connect({ provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic', email: 'reader@example.invalid' });
  const { value } = await run('discover', { connectionId, kind: 'items', project: 'LAB' });
  assert.deepEqual(value.options.map((option: any) => [option.id, option.type.id, option.parent, option.disabled]), [
    ['LAB-1', '10', undefined, undefined], ['LAB-2', '11', 'LAB-1', undefined], ['LAB-3', '12', undefined, true],
    // A subtask always has a parent, so without it the parent was not read.
    ['LAB-4', '13', null, undefined]]);
  assert.equal(asked.length, 3);
});

test('a GitHub read takes the mapping of a type that was not sent', async t => {
  const connection = (nodes: unknown[]) => ({ totalCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes });
  const { run, connect } = session(t, {
    'https://api.github.com/graphql': (_url: URL, body: { query: string }) => body.query.includes('projectsV2(') ? { data: { viewer: { login: 'reader',
      name: 'Ada', projectsV2: { totalCount: 1, nodes: [{ number: 1, title: 'Lab', closed: false, items: { totalCount: 1 } }] } } } } : { data: { user: {
      login: 'reader', projectV2: { id: 'PVT_fixture', updatedAt: '2026-12-01T00:00:00Z', items: connection([{ id: 'PVTI_1', type: 'ISSUE', isArchived: false, updatedAt: '2026-12-01T00:00:00Z',
        fieldValues: connection([]), content: { __typename: 'Issue', id: 'I_1', number: 1, title: 'One', body: 'Text', state: 'OPEN',
          updatedAt: '2026-12-01T00:00:00Z', url: 'https://github.com/reader/lab/issues/1', repository: { nameWithOwner: 'reader/lab' },
          issueType: {}, blockedBy: connection([]), blocking: connection([]), subIssues: connection([]), parent: null, duplicateOf: null,
          issueDependenciesSummary: { totalBlockedBy: 0, totalBlocking: 0 } } }]) } } } },
  });
  const connectionId = await connect({ provider: 'github-projects' });
  const types = [{ type: { name: 'REDACTED' }, kind: 'requirement' }];
  const first = await run('read', { connectionId, scope: { project: '1' } });
  assert.equal(first.status, 200, JSON.stringify(first.value));
  assert.deepEqual(first.value.snapshot.unread.map((entry: any) => [entry.reason, entry.type?.name]), [['type-not-mapped', 'REDACTED']]);
  const second = await run('read', { connectionId, scope: { project: '1', types } });
  assert.deepEqual(second.value.snapshot.items.map((item: { kind: string }) => item.kind), ['requirement']);
});
