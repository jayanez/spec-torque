// What the three providers are asked, and what their answers become, pinned before the readers were split per provider (#470).
// Each request is recorded whole: method, address, headers, body, redirect rule and time limit. The expected values are in
// tests/fixtures/lifecycle-provider-pinned.json. A change there is a change of behavior, not of module layout.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { azureProcess } from './azure-process.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import {
  azureAccount, azureAreas, azureItems, azureProjects, githubAccess, jiraAccess, jiraAccount, jiraFields, jiraItems, jiraProjects,
} from '../src/node/lifecycle-discover.js';

const pinned = JSON.parse(readFileSync('tests/fixtures/lifecycle-provider-pinned.json', 'utf8')) as Record<string, unknown>;

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteriaField = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const azureEnv = { AZURE_DEVOPS_PAT: 'mock' };
const jiraEnv = { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' };
const githubEnv = { SPECTORQUE_GITHUB_TOKEN: 'mock' };
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab\\Booking', language: 'es' as const } as const;
const jira = { provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: 'customfield_10042', language: 'en' as const } as const;
const adf = (text: string) => ({ version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

type Answer = (url: URL, init: RequestInit) => unknown;
/** Each scenario gets its own mocked provider, so one that keeps state starts over. */
type Scenario = [name: string, provider: () => Answer, run: (fetcher: typeof fetch) => Promise<unknown>];

/** Runs one scenario and returns what it asked and what it gave back. */
async function observe(t: TestContext, answer: Answer, run: Scenario[2]) {
  const limits = new WeakMap<AbortSignal, number>();
  const real = AbortSignal.timeout.bind(AbortSignal);
  const timeout = t.mock.method(AbortSignal, 'timeout', (milliseconds: number) => {
    const signal = real(milliseconds);
    limits.set(signal, milliseconds);
    return signal;
  });
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T10:00:00.000Z') });
  const requests: unknown[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const { signal, ...rest } = init;
    requests.push({ url: String(input), ...rest, timeout: signal ? limits.get(signal) ?? 'unknown' : null });
    const value = await answer(new URL(String(input)), init);
    if (value instanceof Response) return value;
    return value === undefined ? new Response(null, { status: 404 }) : Response.json(value);
  };
  let result: unknown;
  try { result = await run(fetcher); }
  catch (error) { result = { error: (error as Error).constructor.name, message: (error as Error).message }; }
  finally {
    t.mock.timers.reset();
    timeout.mock.restore();
  }
  return JSON.parse(JSON.stringify({ requests, result: result ?? null }));
}

const azureRow = (id: number, type: string, fields: object = {}, more: object = {}) => ({ id, rev: 7, fields: {
  'System.TeamProject': 'Lab', 'System.AreaPath': azure.area, 'System.WorkItemType': type, 'System.Title': 'Reserva ' + id,
  'System.State': 'New', ...fields }, ...more });

const azureCapture: Answer = (url, init) => {
  if (url.pathname.includes('/_apis/projects/')) return { id: projectId, name: 'Lab' };
  const process = azureProcess(url);
  if (process) return process;
  if (url.pathname.includes('/workitemtypes/')) return url.pathname.endsWith('/fields') ? { value: [{ referenceName: 'System.Description' }] } : undefined;
  const { ids } = JSON.parse(String(init.body)) as { ids: number[] };
  if (!ids.includes(1)) return { value: [] };
  return { value: [
    azureRow(1, 'User Story', { [criteriaField]: '<p>30 minutos</p>', 'System.Description': '**DEBE** reservar' }, {
      multilineFieldsFormat: { 'System.Description': 'Markdown' },
      relations: [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'https://example.invalid/_apis/wit/workItems/2' }] }),
    azureRow(2, 'Task', {}, { relations: [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.invalid/_apis/wit/workItems/1' }] }),
    azureRow(3, 'Product Backlog Item'),
    azureRow(4, 'User Story', { 'System.AreaPath': 'Lab' }),
    azureRow(5, 'Bug'),
  ] };
};

const jiraIssue = (id: string, type: string, extra: object = {}, subtask = false) => ({ id, key: 'LAB-' + id, fields: {
  project: { id: '10' }, issuetype: { name: type, subtask }, summary: 'Booking ' + id, status: { name: 'To Do' },
  updated: '2026-12-17T10:00:00.000+0000', description: null, customfield_10042: adf('30 minutes'), issuelinks: [], ...extra } });
const history = { startAt: 0, total: 1, isLast: true, values: [{ id: 'h1', created: '2026-12-17T09:00:00.000+0000',
  author: { accountId: 'a1' }, items: [{ fieldId: jira.criteriaField }] }] };
const jiraCapture: Answer = url => {
  if (url.pathname.endsWith('/project/LAB')) return { id: '10' };
  if (url.pathname.endsWith('/changelog')) return history;
  const issues: Record<string, object> = {
    1: jiraIssue('1', 'Story', { issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { id: '2' } }] }),
    2: jiraIssue('2', 'Tarea', { parent: { id: '1' } }),
    3: jiraIssue('3', 'Subtask', {}, true),
    4: jiraIssue('4', 'Epic'),
    5: jiraIssue('5', 'Story', { project: { id: '11' } }),
  };
  return issues[url.pathname.split('/issue/')[1]?.replace('LAB-', '') ?? ''];
};

const time = '2026-12-17T10:00:00Z';
const lastPage = { hasNextPage: false, endCursor: null };
const status = { __typename: 'ProjectV2ItemFieldSingleSelectValue', name: 'In Progress', field: { id: 'status-id', name: 'Status' } };
const size = { __typename: 'ProjectV2ItemFieldNumberValue', number: 3, field: { id: 'size-id', name: 'Size' } };
const issueCard = (id: string, parent: string | null, fieldsPage: object = lastPage) => ({ id, type: 'ISSUE', isArchived: false,
  fieldValues: { nodes: [status], pageInfo: fieldsPage }, content: { __typename: 'Issue', id: 'content-' + id, number: 42,
    repository: { nameWithOwner: 'fixture/' + id }, title: 'Booking', body: 'MUST hold', state: 'OPEN', updatedAt: time,
    parent: parent ? { id: parent } : null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 1 } } });
const githubCapture: Answer = (_url, init) => {
  const { variables } = JSON.parse(String(init.body)) as { variables: { id?: string; after?: string } };
  if (variables.id) return { data: { node: { id: variables.id, fieldValues: { nodes: [size], pageInfo: lastPage } } } };
  const nodes = variables.after
    ? [issueCard('two', 'content-one'), { id: 'hidden', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }]
    : [issueCard('one', null, { hasNextPage: true, endCursor: 'fields-next' }),
      { id: 'draft', type: 'DRAFT_ISSUE', isArchived: true, fieldValues: { nodes: [], pageInfo: lastPage },
        content: { __typename: 'DraftIssue', id: 'content-draft', title: 'Draft', body: '', updatedAt: time } },
      { id: 'pr', type: 'PULL_REQUEST', isArchived: false, fieldValues: { nodes: [], pageInfo: lastPage },
        content: { __typename: 'PullRequest', id: 'content-pr', title: 'PR' } }];
  return { data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: time, all: { totalCount: 7 },
    items: { totalCount: 5, pageInfo: variables.after ? lastPage : { hasNextPage: true, endCursor: 'next' }, nodes } } } } };
};

const azureDiscovery: Answer = url => {
  if (url.pathname.endsWith('/connectionData')) return { authenticatedUser: { id: actor, providerDisplayName: 'Ada' } };
  if (url.pathname.endsWith('/_apis/projects')) return { value: [{ id: projectId, name: 'Lab' }] };
  if (url.pathname.endsWith('/areas')) return { name: 'Lab', children: [{ name: 'Booking' }] };
  if (url.pathname.endsWith('/wiql')) return { workItems: [{ id: 4 }] };
  if (url.pathname.endsWith('/myself')) return { accountId: 'a1' };
  return { value: [{ id: 4, fields: { 'System.Title': 'Booking', 'System.WorkItemType': 'Task', 'System.State': 'New' } }] };
};

const jiraDiscovery: Answer = url => {
  if (url.pathname.endsWith('/tenant_info')) return { cloudId: projectId.toUpperCase() };
  if (url.pathname.endsWith('/myself')) return { accountId: 'a1', displayName: 'Ada' };
  if (url.pathname.endsWith('/project/search')) return { isLast: true, values: [{ key: 'LAB', name: 'Lab' }] };
  if (url.pathname.endsWith('/field')) return [{ id: 'customfield_10042', name: 'Acceptance criteria', schema: { custom: 'x:textarea' } }];
  return { issues: [{ key: 'LAB-1', fields: { summary: 'Booking', issuetype: { name: 'Epic', subtask: false }, status: { name: 'To Do' } } }] };
};

function azureUpdates(): Answer {
  let revision = 7;
  let criteria = '<p>30 minutes</p>';
  return (url, init) => {
    if (url.pathname.endsWith('/connectionData')) return { authenticatedUser: { id: actor } };
    if (url.pathname.includes('/_apis/projects/')) return { id: projectId, name: 'Lab' };
    const process = azureProcess(url);
    if (process) return process;
    if (url.pathname.includes('/workitemtypes/')) return undefined;
    if (init.method === 'PATCH') {
      const { value } = (JSON.parse(String(init.body)) as { value: string }[])[1];
      if (url.searchParams.get('validateOnly') !== 'true') { criteria = value; revision++; }
      return { id: 4, fields: { [criteriaField]: value } };
    }
    return { value: [{ ...azureRow(4, 'User Story', { [criteriaField]: criteria, 'System.Description': '',
      'System.ChangedBy': { id: actor } }), rev: revision }] };
  };
}

/** The change in Jira is manual: `edit` stands for the person who saves it in the browser. */
let edited = false;
function jiraUpdates(): Answer {
  edited = false;
  return url => {
    if (url.pathname.endsWith('/myself')) return { accountId: 'a1' };
    if (url.pathname.endsWith('/project/LAB')) return { id: '10' };
    if (url.pathname.endsWith('/editmeta')) return { fields: { customfield_10042: { operations: ['set'] } } };
    if (url.pathname.endsWith('/changelog')) return !edited ? history : { ...history, total: 2, values: [...history.values,
      { id: 'h2', created: '2026-12-17T10:01:00.000+0000', author: { accountId: 'a1' }, items: [{ fieldId: jira.criteriaField }] }] };
    return jiraIssue('1', 'Story', { customfield_10042: adf(edited ? '60 minutes' : '30 minutes'),
      updated: edited ? '2026-12-17T10:01:00.000+0000' : '2026-12-17T10:00:00.000+0000' });
  };
}

async function azureUpdate(fetcher: typeof fetch) {
  const provider = await connectLifecycleUpdates({ ...azure, ids: ['4'] }, azureEnv, fetcher);
  const field = provider.snapshot.items[0].fields.find(entry => entry.id === criteriaField);
  assert.ok(field?.coverage === 'observed');
  const operation = { target: { itemId: '4', fieldId: criteriaField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: '<p>60 minutes</p>' } };
  const capability = await provider.capability(operation);
  await provider.apply(operation);
  const unsupported = await provider.capability({ ...operation, target: { ...operation.target, itemId: '999' } });
  return { accountId: provider.accountId, snapshot: provider.snapshot, capability, unsupported,
    verified: await provider.verify(operation, true), changedSince: await provider.capability(operation) };
}

async function jiraUpdate(fetcher: typeof fetch) {
  const provider = await connectLifecycleUpdates({ ...jira, ids: ['1'] }, jiraEnv, fetcher);
  const field = provider.snapshot.items[0].fields.find(entry => entry.id === jira.criteriaField);
  assert.ok(field?.coverage === 'observed');
  const operation = { target: { itemId: '1', fieldId: jira.criteriaField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: JSON.stringify(adf('60 minutes')) } };
  const capability = await provider.capability(operation);
  let applied: string | undefined;
  try { await provider.apply(operation); }
  catch (error) { applied = (error as Error).message; }
  edited = true;
  return { accountId: provider.accountId, snapshot: provider.snapshot, capability, applied, verified: await provider.verify(operation) };
}

const read = (fetcher: typeof fetch) => readLifecycleProvider({ ...azure, ids: ['4'] }, azureEnv, fetcher);
const readJira = (fetcher: typeof fetch) => readLifecycleProvider({ ...jira, ids: ['LAB-1'] }, jiraEnv, fetcher);
const readGitHub = (fetcher: typeof fetch) => readPersonalGitHubProject('fixture', '7', 'en', githubEnv, fetcher);
const lookup = (fetcher: typeof fetch) => jiraAccess('sandbox', true, 'Basic mock', fetcher);
const gateway = 'https://api.atlassian.com/ex/jira/' + projectId;
/** Two batches of work items: Azure accepts 200 in one. */
const manyIds = Array.from({ length: 201 }, (_, index) => String(index + 1));

const scenarios: Scenario[] = [
  ['azure capture', () => azureCapture, fetcher => readLifecycleProvider({ ...azure, ids: manyIds }, azureEnv, fetcher)],
  ['jira capture', () => jiraCapture,
    fetcher => readLifecycleProvider({ ...jira, ids: ['LAB-1', '2', 'LAB-3', '4', '5', '6'] }, jiraEnv, fetcher)],
  ['jira capture through the gateway', () => jiraCapture,
    fetcher => readLifecycleProvider({ ...jira, ids: ['LAB-1'], apiBase: gateway }, jiraEnv, fetcher)],
  ['github capture of the open cards', () => githubCapture, async fetcher => {
    let excluded: number | undefined;
    const snapshot = await readPersonalGitHubProject('fixture', '7', 'en', githubEnv, fetcher, undefined, count => { excluded = count; });
    return { snapshot, excluded };
  }],
  ['github capture of every card', () => githubCapture,
    fetcher => readPersonalGitHubProject('fixture', '7', 'es', githubEnv, fetcher)],
  ['azure discovery', () => azureDiscovery, async fetcher => {
    const { get } = await jiraAccess('sandbox', false, 'Basic mock', fetcher);
    return [await azureAccount(get, 'sandbox'), await azureProjects(get, 'sandbox'), await azureAreas(get, 'sandbox', 'My Lab'),
      await azureItems(get, 'sandbox', 'My Lab', "Lab\\O'Hara")];
  }],
  ['jira discovery', () => jiraDiscovery, async fetcher => {
    const classic = await jiraAccess('sandbox', false, 'Basic mock', fetcher);
    const scoped = await jiraAccess('sandbox', true, 'Basic mock', fetcher);
    return [classic.account, classic.base, scoped.account, scoped.base, await jiraAccount(scoped.get, scoped.base),
      await jiraProjects(scoped.get, scoped.base), await jiraFields(scoped.get, scoped.base), await jiraItems(scoped.get, scoped.base, 'LAB')];
  }],
  ['github discovery', () => () => ({ data: { viewer: { login: 'reader', name: 'Ada',
    projectsV2: { totalCount: 1, nodes: [{ number: 7, title: 'Lab', closed: false }] } } } }), fetcher => githubAccess('mock', fetcher)],
  ['azure field update', azureUpdates, azureUpdate],
  ['jira field update', jiraUpdates, jiraUpdate],
];

const failures: [string, () => Answer][] = [
  ['missing', () => () => new Response('private', { status: 404 })],
  ['redirected', () => () => new Response(null, { status: 302, headers: { location: 'https://example.invalid/' } })],
  ['limited', () => () => new Response('private', { status: 429, headers: { 'retry-after': '0' } })],
  ['unavailable', () => () => new Response('private', { status: 503 })],
  ['offline', () => () => { throw new Error('private'); }],
];
for (const [name, provider] of failures) {
  scenarios.push(['azure ' + name, provider, read], ['jira ' + name, provider, readJira],
    ['github ' + name, provider, readGitHub], ['jira site lookup ' + name, provider, lookup]);
}
/** An answer that declares one byte more than its caller accepts. */
const oversized = (bytes: number) => () => () => new Response('{}', { headers: { 'content-length': String(bytes) } });
scenarios.push(['azure oversized', oversized(4_000_001), read], ['github oversized', oversized(4_000_001), readGitHub],
  ['jira site lookup oversized', oversized(10_001), lookup]);

for (const [name, provider, run] of scenarios) {
  test('pinned: ' + name, async t => {
    assert.deepEqual(await observe(t, provider(), run), pinned[name]);
  });
}

test('pinned: every expected value belongs to a scenario', () => {
  assert.deepEqual(Object.keys(pinned).sort(), scenarios.map(([name]) => name).sort());
});
