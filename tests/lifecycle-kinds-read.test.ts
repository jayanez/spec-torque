// What the three readers and `lifecycle-read --profile` do with the type of an item (#471). Every answer is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectSourceSnapshot, parseSourceSnapshot, snapshotJson, snapshotText, type CaptureLimit, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { assessLifecycle } from '../src/core/lifecycle-assessment.js';
import { defaultFeatures, defaultProfile } from '../src/core/lifecycle-defaults.js';
import { assessmentGaps } from '../src/core/lifecycle-report.js';
import { reviewLifecycleItem } from '../src/core/lifecycle-review.js';
import { describeMissingAccess } from '../src/node/lifecycle-sync-confirm.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { reconcileSnapshots } from '../src/core/lifecycle-reconciliation.js';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import { LifecycleWaitError } from '../src/core/lifecycle-provider.js';
import { processes, states } from './azure-process.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
type Types = NonNullable<SourceProfileV1['types']>;
const profileOf = (provider: SourceProfileV1['source']['provider'], types: Types, source: Partial<SourceProfileV1['source']> = {}): SourceProfileV1 => ({
  schemaVersion: '1.1', mode: 'hybrid', scope: 'any', fields: [], bindings: [], types, source: { provider, ...{
    'azure-devops': { origin: 'https://sandbox.visualstudio.com', projectId }, 'jira-cloud': { origin: 'https://sandbox.atlassian.net', projectId: '10' },
    'github-projects': { origin: 'https://github.com', projectId: 'PVT_fixture' } }[provider], ...source } });
const kinds = (capture: SourceSnapshotV1) => Object.fromEntries(capture.items.map(item => [item.id, item.kind]));
const item = (capture: SourceSnapshotV1, id: string) => capture.items.find(entry => entry.id === id)!;

const row = (id: number, type: string | undefined, fields: object = {}, relations: object[] = []) => ({ id, rev: 3, relations, fields: {
  'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': type, 'System.Title': 'Item ' + id, 'System.State': 'Active',
  'System.Description': '<p>Text</p>', [criteria]: '<p>30 minutes</p>', 'System.ChangedBy': { id: actor }, ...fields } });
interface AzureLab { process?: unknown; backlog?: () => Response; profile?: SourceProfileV1 }
function azureLab(rows: { id: number }[], { process = processes.agile, backlog = () => Response.json(states('User Story', 'Task', 'Epic')), profile }: AzureLab = {}) {
  const asked: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    asked.push(url.pathname.split('/_apis/')[1] + url.search);
    if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    if (url.pathname === `/sandbox/${projectId}/_apis/work/processconfiguration`) return typeof process === 'function' ? process() as Response : Response.json(process);
    if (url.pathname === `/sandbox/${projectId}/_apis/work/backlogconfiguration`) return backlog();
    if (init?.method === 'PATCH') return Response.json({ id: 4, fields: { [criteria]: (JSON.parse(String(init.body)) as { value: string }[])[1].value } });
    const { ids } = JSON.parse(String(init?.body)) as { ids: number[] };
    return Response.json({ value: rows.filter(entry => ids.includes(entry.id)) });
  };
  const request = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab', language: 'en', profile,
    ids: rows.map(entry => String(entry.id)) } as const;
  return { asked, fetcher, request, env: { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' } };
}
const readAzure = async (rows: { id: number }[], options?: AzureLab) => {
  const { asked, fetcher, request, env } = azureLab(rows, options);
  return { asked, capture: await readLifecycleProvider({ ...request, ids: [...request.ids] }, env, fetcher) };
};

test('Azure decides by the backlog levels of each process, and not by the name of the type', async () => {
  const rows = ['Epic', 'Feature', 'User Story', 'Product Backlog Item', 'Requirement', 'Bug', 'Issue', 'Task'].map((type, index) => row(index + 1, type));
  const read = async (process: object) => {
    const { capture } = await readAzure(rows, { process });
    return Object.fromEntries(capture.items.map(entry => [entry.type!.name, entry.kind]));
  };
  const common = { Epic: 'specification', Feature: 'specification', Bug: 'requirement', Task: 'task' };
  assert.deepEqual(await read(processes.agile), { ...common, 'User Story': 'requirement' });
  assert.deepEqual(await read(processes.scrum), { ...common, 'Product Backlog Item': 'requirement' });
  assert.deepEqual(await read(processes.cmmi), { ...common, Requirement: 'requirement' });
  assert.deepEqual(await read(processes.basic), { Epic: 'specification', Issue: 'requirement', Task: 'task' });
});

test('Issue is a requirement in Basic, and in Agile it is not read until a profile maps it', async () => {
  const issue = [row(4, 'Issue')];
  assert.deepEqual(kinds((await readAzure(issue, { process: processes.basic })).capture), { 4: 'requirement' });
  const agile = (await readAzure(issue)).capture;
  assert.deepEqual([agile.items, agile.coverage, agile.unread],
    [[], 'unknown', [{ reason: 'type-not-mapped', type: { name: 'Issue' }, count: 1, itemIds: ['4'], parents: [{ coverage: 'absent', itemIds: ['4'] }] }]]);
  const mapped = await readAzure(issue, { profile: profileOf('azure-devops', [{ type: { name: 'Issue' }, kind: 'requirement' }]) });
  assert.deepEqual([kinds(mapped.capture), mapped.capture.unread], [{ 4: 'requirement' }, []]);
});

test('a type "Riesgo" is counted by name before it is mapped, and read with its texts after', async () => {
  const rows = [row(4, 'User Story'), row(5, 'Riesgo'), row(6, 'Riesgo')];
  const before = (await readAzure(rows)).capture;
  assert.deepEqual(before.unread, [{ reason: 'type-not-mapped', type: { name: 'Riesgo' }, count: 2, itemIds: ['5', '6'], parents: [{ coverage: 'absent', itemIds: ['5', '6'] }] }]);
  for (const [language, line] of [['en', 'type "Riesgo"'], ['es', 'tipo "Riesgo"']] as const) {
    assert.match(snapshotText(inspectSourceSnapshot(before), language).toLowerCase(), new RegExp(line.toLowerCase()));
  }
  const after = (await readAzure(rows, { profile: profileOf('azure-devops', [{ type: { name: 'Riesgo' }, kind: 'decision' }]) })).capture;
  assert.deepEqual([kinds(after), after.unread, after.coverage], [{ 4: 'requirement', 5: 'decision', 6: 'decision' }, [], 'complete']);
  assert.deepEqual(item(after, '5').type, { name: 'Riesgo' });
  assert.deepEqual(item(after, '5').fields.map(field => [field.id, field.coverage]),
    ['title', 'state', 'body', criteria].map(id => [id, 'observed']));
});

test('an epic is read with its description and criteria, and a type that Azure did not send is not guessed', async () => {
  const { capture } = await readAzure([row(4, 'Epic'), row(5, undefined), row(6, 'Task')]);
  assert.deepEqual(item(capture, '4').fields.map(field => field.id), ['title', 'state', 'body', criteria]);
  assert.deepEqual(item(capture, '6').fields.map(field => field.id), ['title', 'state', 'body']);
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', count: 1, itemIds: ['5'], parents: [{ coverage: 'absent', itemIds: ['5'] }] }]);
});

test('a parent outside the area is kept by its ID, and is named as left out when it was asked for', async () => {
  const parent = [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/sandbox/_apis/wit/workItems/9' }];
  const { capture } = await readAzure([row(4, 'User Story', {}, parent), row(9, 'Epic', { 'System.AreaPath': 'Lab\\Other' })]);
  assert.deepEqual(item(capture, '4').parent, { coverage: 'observed', id: '9' });
  assert.deepEqual(capture.unread, [{ reason: 'outside-scope', count: 1, itemIds: ['9'], parents: [{ coverage: 'absent', itemIds: ['9'] }] }]);
});

test('Azure records the category of a state, for the type of the item', async () => {
  const names = ['New', 'Active', 'Resolved', 'Closed', 'Cut', 'Odd', 'Nowhere', 'constructor'];
  const { capture } = await readAzure([...names.map((state, index) => row(index + 1, 'User Story', { 'System.State': state })),
    row(20, 'Bug', { 'System.State': 'Active' })]);
  assert.deepEqual([...names.map((_, index) => item(capture, String(index + 1)).stateCategory), item(capture, '20').stateCategory],
    ['open', 'in-progress', 'in-progress', 'closed', 'removed', 'unknown', 'unknown', 'unknown', 'unknown']);
});

test('a failed question about the states leaves them unknown, and the capture whole', async () => {
  for (const backlog of [() => new Response(null, { status: 404 }), () => new Response('private', { status: 403 }), () => new Response('private', { status: 503 }),
    () => Response.json({ workItemTypeMappedStates: 'odd' }), () => Response.json({}), () => { throw new Error('private'); }]) {
    const { capture, asked } = await readAzure([row(4, 'User Story'), row(5, 'Task')], { backlog });
    assert.deepEqual(capture.items.map(entry => [entry.stateCategory, entry.coverage]), Array(2).fill(['unknown', 'observed']));
    assert.equal(capture.coverage, 'complete');
    assert.equal(asked.filter(path => path.startsWith('work/backlogconfiguration')).length, 1);
  }
  await assert.rejects(readAzure([row(4, 'User Story')],
    { backlog: () => new Response(null, { status: 429, headers: { 'retry-after': '3600' } }) }), LifecycleWaitError);
});

test('levels that were not read stop the capture, because no type could be told', async () => {
  for (const process of [() => new Response(null, { status: 404 }), {}, { taskBacklog: { workItemTypes: 'odd' } }]) {
    await assert.rejects(readAzure([row(4, 'User Story')], { process }), /backlog levels.*maps the types.*`types`.*--profile/);
  }
  for (const status of [401, 403, 500]) await assert.rejects(readAzure([row(4, 'User Story')], { process: () => new Response('private', { status }) }),
    (error: Error) => /backlog levels/.test(error.message) && error.message.includes('HTTP ' + status) && !error.message.includes('private'));
  const lab = azureLab([row(4, 'User Story')], { process: () => new Response(null, { status: 500 }) });
  await assert.rejects(readLifecycleProvider({ ...lab.request, language: 'es', ids: ['4'] }, lab.env, lab.fetcher), /niveles de backlog.*HTTP 500.*asigne los tipos/);
  // A wait keeps its own message.
  await assert.rejects(readAzure([row(4, 'User Story')],
    { process: () => new Response(null, { status: 429, headers: { 'retry-after': '3600' } }) }), LifecycleWaitError);
  // A profile that maps every type that was found needs no level.
  const { capture, asked } = await readAzure([row(4, 'User Story')], { process: {},
    profile: profileOf('azure-devops', [{ type: { name: 'User Story' }, kind: 'requirement' }]) });
  assert.deepEqual(kinds(capture), { 4: 'requirement' });
  assert.ok(!asked.some(path => path.startsWith('work/processconfiguration')));
});

test('an Azure capture asks once for the levels and once for the states, whatever it holds', async () => {
  const rows = Array.from({ length: 201 }, (_, index) => row(index + 1, index % 2 ? 'Task' : 'User Story'));
  assert.deepEqual((await readAzure(rows)).asked, ['projects/Lab?api-version=7.1', 'wit/workitemsbatch?api-version=7.2-preview.1',
    'work/processconfiguration?api-version=7.1', 'wit/workitemsbatch?api-version=7.2-preview.1', 'work/backlogconfiguration?api-version=7.1']);
  // Nothing was captured, so there is no state to look up.
  assert.ok(!(await readAzure([row(4, 'Riesgo')])).asked.some(path => path.startsWith('work/backlogconfiguration')));
});

test('a connection asks for the levels and the states once, also when it rereads an item', async () => {
  const lab = azureLab([row(4, 'User Story')]);
  const session = await connectLifecycleUpdates({ ...lab.request, ids: ['4'] }, lab.env, lab.fetcher);
  const field = session.snapshot.items[0].fields.find(entry => entry.id === criteria)!;
  assert.ok(field.coverage === 'observed');
  assert.equal(await session.capability({ target: { itemId: '4', fieldId: criteria, destination: 'external' }, before: field.evidence,
    after: { ...field.evidence, original: '<p>60 minutes</p>' } }), 'direct');
  assert.equal(lab.asked.filter(path => path.startsWith('work/')).length, 2);
});

const document = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: '30 minutes' }] }] };
async function readJira(types: (object | undefined)[], options: { profile?: SourceProfileV1; fields?: object | ((id: string) => object); byKey?: boolean } = {}) {
  const asked: string[] = [];
  const capture = await readLifecycleProvider({ provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: 'customfield_10042', language: 'en',
    ids: types.map((_, index) => (options.byKey ? 'LAB-' : '') + (index + 1)), profile: options.profile }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' },
  async input => {
    const { pathname } = new URL(String(input));
    asked.push(pathname.split('/rest/api/3/')[1]);
    if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: 0, isLast: true, values: [] });
    const id = pathname.split('/').at(-1)!.replace('LAB-', '');
    return Response.json({ id, key: 'LAB-' + id, fields: { project: { id: '10' }, issuetype: types[Number(id) - 1], summary: 'Item', description: document,
      updated: '2026-12-17T10:00:00.000+0000', status: { name: 'To Do' }, issuelinks: [], customfield_10042: document,
      ...typeof options.fields === 'function' ? options.fields(id) : options.fields } });
  });
  return { asked, capture };
}

test('an epic is a specification in company-managed and team-managed Jira projects, in English and Spanish', async () => {
  for (const name of ['Epic', 'Épica']) {
    const company = { id: '10000', name, subtask: false, hierarchyLevel: 1 };
    // A type of a team-managed project has its own ID and belongs to that project.
    const team = { id: '10034', name, subtask: false, hierarchyLevel: 1, entityId: projectId, scope: { type: 'PROJECT', project: { id: '10' } } };
    const { capture, asked } = await readJira([company, team], { fields: { parent: { id: '900' } } });
    assert.deepEqual(kinds(capture), { 1: 'specification', 2: 'specification' });
    assert.deepEqual([item(capture, '1').type, item(capture, '2').type], [{ name, id: '10000' }, { name, id: '10034' }]);
    // A parent of another project is kept by its ID.
    assert.deepEqual(item(capture, '1').parent, { coverage: 'observed', id: '900' });
    assert.deepEqual(item(capture, '1').fields.map(field => [field.id, field.coverage]),
      ['title', 'state', 'body', 'customfield_10042'].map(id => [id, 'observed']));
    assert.deepEqual(asked, ['project/LAB', 'issue/1', 'issue/1/changelog', 'issue/1', 'issue/2', 'issue/2/changelog', 'issue/2']);
  }
});

test('two Jira types called "Task" are told apart by the ID that a profile maps', async () => {
  const types = ['10002', '10077'].map(id => ({ id, name: 'Task', subtask: false, hierarchyLevel: 0 }));
  assert.deepEqual(kinds((await readJira(types)).capture), { 1: 'task', 2: 'task' });
  const profile = profileOf('jira-cloud', [{ type: { name: 'Task', id: '10077' }, kind: 'requirement' }]);
  assert.deepEqual(kinds((await readJira(types, { profile })).capture), { 1: 'task', 2: 'requirement' });
});

test('a Jira type of level 0 that is not known is unread, each ID with its own count', async () => {
  const risk = (id: string) => ({ id, name: 'Riesgo', subtask: false, hierarchyLevel: 0 });
  const { capture } = await readJira([risk('7'), risk('8'), risk('7'), undefined, { id: '9', name: 'Error', subtask: false, hierarchyLevel: 0 }]);
  assert.deepEqual(kinds(capture), { 5: 'requirement' });
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', type: { name: 'Riesgo', id: '7' }, count: 2, itemIds: ['1', '3'], parents: [{ coverage: 'absent', itemIds: ['1', '3'] }], keys: [{ id: '1', key: 'LAB-1' }, { id: '3', key: 'LAB-3' }] },
    { reason: 'type-not-mapped', type: { name: 'Riesgo', id: '8' }, count: 1, itemIds: ['2'], parents: [{ coverage: 'absent', itemIds: ['2'] }], keys: [{ id: '2', key: 'LAB-2' }] },
    { reason: 'type-not-mapped', count: 1, itemIds: ['4'], keys: [{ id: '4', key: 'LAB-4' }] }]);
});

const time = '2026-12-31T10:00:00Z';
const last = { hasNextPage: false, endCursor: null };
const none = { totalCount: 0, nodes: [], pageInfo: last };
const card = (number: number, issueType: object | null, content: object = {}, more: object = {}) => ({ id: 'card-' + number, type: 'ISSUE', isArchived: false,
  fieldValues: { nodes: [], pageInfo: last }, content: { __typename: 'Issue', id: 'I_' + number, number, repository: { nameWithOwner: 'fixture/lab' },
    title: 'Card', body: 'Text', state: 'OPEN', updatedAt: time, parent: null, issueType, subIssues: none, blockedBy: none, blocking: none, duplicateOf: null,
    issueDependenciesSummary: { totalBlockedBy: 0, totalBlocking: 0 }, ...content }, ...more });
const type = (name: string, id = 'IT_' + name) => ({ id, name });
async function readGitHub(nodes: unknown[], options: { profile?: SourceProfileV1; errors?: unknown[]; onLimit?: (limit: CaptureLimit) => void } = {}) {
  let requests = 0;
  const capture = await readPersonalGitHubProject('fixture', '7', 'en', { SPECTORQUE_GITHUB_TOKEN: 'mock' }, async (_, init) => {
    requests++;
    const from = Number((JSON.parse(String(init?.body)) as { variables: { after?: string } }).variables.after ?? 0), to = from + 20;
    return Response.json({ data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: time,
      items: { totalCount: nodes.length, pageInfo: to < nodes.length ? { hasNextPage: true, endCursor: String(to) } : last, nodes: nodes.slice(from, to) } } } }, ...(options.errors ? { errors: options.errors } : {}) });
  }, options.onLimit, undefined, options.profile);
  return { requests, capture };
}

test('GitHub decides by the issue type, and an Issue without one stays a requirement', async () => {
  const { capture, requests } = await readGitHub([card(1, type('Feature')), card(2, type('Bug')), card(3, type('Task')), card(4, null)]);
  assert.deepEqual(kinds(capture), { 'card-1': 'specification', 'card-2': 'requirement', 'card-3': 'task', 'card-4': 'requirement' });
  assert.deepEqual([capture.coverage, capture.unread, requests], ['complete', [], 1]);
});

test('a custom GitHub type is unread until it is mapped, and what names its card still does', async () => {
  const reference = (number: number) => ({ id: 'I_' + number, number, repository: { nameWithOwner: 'fixture/lab' } });
  const more = { totalCount: 2, nodes: [reference(8)], pageInfo: { hasNextPage: true, endCursor: 'next' } };
  const nodes = [card(1, type('Riesgo'), { blockedBy: more }), card(2, null, { parent: { id: 'I_1' },
    blockedBy: { totalCount: 1, nodes: [reference(1)], pageInfo: last }, issueDependenciesSummary: { totalBlockedBy: 1, totalBlocking: 0 } })];
  const { capture, requests } = await readGitHub(nodes);
  assert.deepEqual(kinds(capture), { 'card-2': 'requirement' });
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', type: type('Riesgo'), count: 1, itemIds: ['card-1'], parents: [{ coverage: 'absent', itemIds: ['card-1'] }] }]);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual([item(capture, 'card-2').parent, item(capture, 'card-2').dependencies], [{ coverage: 'observed', id: 'card-1' }, ['card-1']]);
  // Nothing more is asked about a card that is not read.
  assert.equal(requests, 1);
  const mapped = await readGitHub([card(1, type('Riesgo')), nodes[1]], { profile: profileOf('github-projects', [{ type: { name: 'Riesgo' }, kind: 'decision' }]) });
  assert.deepEqual([kinds(mapped.capture), mapped.capture.unread, mapped.capture.coverage], [{ 'card-1': 'decision', 'card-2': 'requirement' }, [], 'complete']);
});

test('a GitHub type that was not received is unread, never "no type"', async () => {
  const errors = [{ type: 'FORBIDDEN', path: ['user', 'projectV2', 'items', 'nodes', 0, 'content', 'issueType'] }];
  const nodes = [card(1, null), card(2, null)];
  const { capture } = await readGitHub(nodes, { errors });
  assert.deepEqual(kinds(capture), { 'card-2': 'requirement' });
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', type: { name: 'REDACTED' }, count: 1, itemIds: ['card-1'], parents: [{ coverage: 'absent', itemIds: ['card-1'] }] }]);
  const mapped = await readGitHub(nodes, { errors, profile: profileOf('github-projects', [{ type: { name: 'REDACTED' }, kind: 'requirement' }]) });
  assert.deepEqual([kinds(mapped.capture), mapped.capture.coverage], [{ 'card-1': 'requirement', 'card-2': 'requirement' }, 'complete']);
});

test('the text of a capture says which type was not sent and how to read a type', async () => {
  const text = (capture: SourceSnapshotV1, language: 'en' | 'es') => snapshotText(inspectSourceSnapshot(capture), language);
  const errors = [{ type: 'FORBIDDEN', path: ['user', 'projectV2', 'items', 'nodes', 0, 'content', 'issueType'] }];
  const { capture } = await readGitHub([card(1, null), card(2, type('Riesgo'))], { errors });
  assert.match(text(capture, 'en'), /type not sent by the provider \(recorded as "REDACTED"\) · "card-1"/);
  assert.match(text(capture, 'en'), /type "Riesgo" · "card-2"\nTo read a type, choose “Read as” in the capture summary of the Workbench, or map its name in `types` of a source profile/);
  assert.match(text(capture, 'es'), /tipo no enviado por el proveedor \(registrado como "REDACTED"\) · "card-1"/);
  assert.match(text(capture, 'es'), /Para leer un tipo, elige «Leer como» en el resumen de la captura del Workbench, o asigna su nombre en `types` de un perfil de fuente/);
  // A type without any name cannot be mapped, and other reasons need no mapping.
  const nameless = (await readAzure([row(5, undefined), row(6, 'Task', { 'System.AreaPath': 'Lab\\Other' })])).capture;
  assert.match(text(nameless, 'en'), /type not mapped · 1 item · type not sent by the provider · "5"/);
  assert.doesNotMatch(text(nameless, 'en'), /To read a type/);
});

test('pull requests and archived or undisclosed cards keep their kind, whatever their type or the profile says', async () => {
  const nodes = [card(1, type('Feature'), {}, { isArchived: true }), card(2, type('Riesgo'), {}, { isArchived: true }),
    card(3, null, {}, { type: 'PULL_REQUEST', content: { __typename: 'PullRequest', id: 'PR_3', title: 'PR' } }), card(4, null, {}, { content: null }),
    { id: 'card-5', type: 'REDACTED', isArchived: false, content: null, fieldValues: null },
    card(6, null, {}, { type: 'DRAFT_ISSUE', content: { __typename: 'DraftIssue', id: 'DI_6', title: 'Draft', body: 'Text', updatedAt: time } })];
  const all = ['Issue', 'Feature', 'PullRequest', 'REDACTED'].map(name => ({ type: { name }, kind: 'specification' as const }));
  for (const profile of [undefined, profileOf('github-projects', all)]) {
    assert.deepEqual(Object.values(kinds((await readGitHub(nodes, { profile })).capture)), Array(6).fill('task'));
  }
  // A draft is eligible as a feature, so a person can say what it is.
  const drafts = profileOf('github-projects', [{ type: { name: 'DraftIssue' }, kind: 'requirement' }]);
  assert.equal(kinds((await readGitHub(nodes, { profile: drafts })).capture)['card-6'], 'requirement');
});

test('a profile that bound a typed Issue keeps its plan and its retirement with a mapping', async () => {
  const cards = [card(1, type('Task')), card(2, type('Riesgo')), card(3, null)];
  // What a capture recorded before the type decided the kind.
  const typed = await readGitHub(cards, { profile: profileOf('github-projects', ['Task', 'Riesgo'].map(name => ({ type: { name }, kind: 'requirement' }))) });
  const base = typed.capture;
  const profile: SourceProfileV1 = { ...profileOf('github-projects', []), scope: base.scope,
    fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'criteria' }], bindings: base.items.map(entry => ({ itemId: entry.id })) };
  const local: SourceSnapshotV1 = { ...base, mode: 'hybrid' };
  const states = (external: SourceSnapshotV1) => reconcileSnapshots(profile, local, external, base).items.map(entry => entry.fields[0]?.state ?? entry.coverage);
  assert.deepEqual(states((await readGitHub(cards)).capture), ['unknown', 'unknown', 'unchanged']);
  assert.deepEqual(states(base), ['unchanged', 'unchanged', 'unchanged']);
  const gone = { itemId: 'card-3', fieldId: 'body' };
  assert.throws(() => reconcileSnapshots(profile, local, { ...local, mode: 'external-only', coverage: 'partial', items: [] }, base, gone), /Retirement requires/);
  const mapped = (await readGitHub(cards.slice(0, 2), { profile: { ...profile, types: ['Task', 'Riesgo'].map(name => ({ type: { name }, kind: 'requirement' })) } })).capture;
  assert.equal(reconcileSnapshots(profile, local, mapped, base, gone).items.find(entry => entry.id === 'card-3')?.fields[0].state, 'retired');
});

test('the types of a profile are used only for the project they were written for', async () => {
  const mismatch = { code: 'profile-source-mismatch' };
  await assert.rejects(readAzure([row(4, 'Riesgo')], { profile: profileOf('azure-devops', [], { projectId: actor }) }), mismatch);
  await assert.rejects(readAzure([row(4, 'Riesgo')], { profile: profileOf('jira-cloud', []) }), mismatch);
  await assert.rejects(readJira([undefined], { profile: profileOf('jira-cloud', [], { origin: 'https://other.atlassian.net' }) }), mismatch);
  await assert.rejects(readGitHub([card(1, null)], { profile: profileOf('github-projects', [], { projectId: 'PVT_other' }) }), mismatch);
});

test('lifecycle-read --profile maps a type and writes nothing', t => {
  const folder = mkdtempSync(join(tmpdir(), 'spectorque-kinds-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const lab = `globalThis.fetch = async (input, init) => {
    const { hostname, pathname } = new URL(String(input));
    if (hostname === 'api.github.com') return Response.json({ data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: '${time}',
      items: { totalCount: 1, pageInfo: ${JSON.stringify(last)}, nodes: [${JSON.stringify(card(1, type('Riesgo')))}] } } } } });
    if (hostname !== 'dev.azure.com') throw new Error('blocked');
    if (pathname.includes('/_apis/projects/')) return Response.json({ id: '${projectId}', name: 'Lab' });
    if (pathname.endsWith('/processconfiguration')) return Response.json(${JSON.stringify(processes.agile)});
    if (pathname.endsWith('/workitemsbatch')) return Response.json({ value: [${JSON.stringify(row(4, 'Riesgo'))}] });
    return new Response(null, { status: 404 });
  };`;
  const azure = ['azure-devops', '--tenant', 'sandbox', '--project', 'Lab', '--area', 'Lab', '--ids', '4'];
  const github = ['github-projects', '--tenant', 'fixture', '--project', '7'];
  const path = join(folder, 'profile.json');
  const run = (args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', '--import', 'data:text/javascript,' + encodeURIComponent(lab),
    'src/cli.ts', 'lifecycle-read', ...args], { encoding: 'utf8', timeout: 30_000,
    env: { PATH: process.env.PATH, SPECTORQUE_GITHUB_TOKEN: 'synthetic', SPECTORQUE_AZURE_ACCESS_TOKEN: 'synthetic' } });
  for (const [args, provider] of [[azure, 'azure-devops'], [github, 'github-projects']] as const) {
    writeFileSync(path, snapshotJson(profileOf(provider, [{ type: { name: 'Riesgo' }, kind: 'requirement' }])));
    const without = run(args);
    assert.equal(without.status, 0, without.stderr);
    assert.equal(parseSourceSnapshot(without.stdout).unread?.[0].reason, 'type-not-mapped');
    const mapped = run([...args, '--profile', path]);
    assert.equal(mapped.status, 0, mapped.stderr);
    assert.deepEqual(parseSourceSnapshot(mapped.stdout).items.map(entry => entry.kind), ['requirement']);
  }
  // The profile is now the one of GitHub.
  for (const [language, message] of [['en', /profile is for another provider, origin or project/], ['es', /perfil es de otro proveedor, origen o proyecto/]] as const) {
    const other = run([...azure, '--profile', path, '--language', language]);
    assert.deepEqual([other.status, other.stdout], [1, '']);
    assert.match(other.stderr, message);
    assert.doesNotMatch(other.stderr, /scope|ámbito/);
  }
  const elsewhere = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'analyze', '--profile', path], { encoding: 'utf8', timeout: 30_000 });
  assert.match(elsewhere.stderr, /--profile requires lifecycle-read, lifecycle-assess, lifecycle-snapshot, lifecycle-reconcile or lifecycle-rebind/);
  const missing = run([...azure, '--profile', join(folder, 'none.json')]);
  assert.deepEqual([missing.status, missing.stdout], [1, '']);
  assert.deepEqual(readdirSync(folder), ['profile.json']);
});

test('each reader records the parent of what it leaves out, with no request more', async () => {
  const up = (id: number) => [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.invalid/_apis/wit/workItems/' + id }];
  const rows = [row(1, 'Epic'), row(2, 'Riesgo', {}, up(1)), row(3, 'Riesgo', {}, up(1)), row(4, 'Riesgo'),
    row(5, 'Task', { 'System.AreaPath': 'Lab\\Other' }, up(2))];
  const azure = await readAzure(rows);
  assert.deepEqual(azure.capture.unread!.map(entry => [entry.reason, entry.parents]), [
    ['type-not-mapped', [{ coverage: 'observed', id: '1', itemIds: ['2', '3'] }, { coverage: 'absent', itemIds: ['4'] }]],
    ['outside-scope', [{ coverage: 'observed', id: '2', itemIds: ['5'] }]]]);
  assert.equal(azure.asked.length, (await readAzure([row(1, 'Epic'), row(2, 'Task')])).asked.length);
  // Relations that could not be read say nothing of the parent.
  const broken = await readAzure([row(2, 'Riesgo', {}, [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'odd' }])]);
  assert.equal(broken.capture.unread![0].parents, undefined);

  const risk = { id: '7', name: 'Riesgo', subtask: false, hierarchyLevel: 0 };
  const jira = await readJira([risk], { fields: { parent: { id: '900' } } });
  assert.deepEqual(jira.capture.unread![0].parents, [{ coverage: 'observed', id: '900', itemIds: ['1'] }]);
  assert.deepEqual(jira.asked, ['project/LAB', 'issue/1']);

  const github = await readGitHub([card(1, null), card(2, type('Riesgo'), { parent: { id: 'I_1' } }), card(3, type('Riesgo'), { parent: { id: 'I_2' } }),
    card(4, type('Riesgo'), { parent: { id: 'I_elsewhere' } })]);
  // A parent that has no card has no ID in the capture: it stays unknown.
  assert.deepEqual([github.capture.unread![0].parents, github.capture.unread![0].count, github.requests],
    [[{ coverage: 'observed', id: 'card-1', itemIds: ['card-2'] }, { coverage: 'observed', id: 'card-2', itemIds: ['card-3'] }], 3, 1]);
});

test('the parents of what was not read leave out no item of a capture that is cut', async () => {
  const up = [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.invalid/_apis/wit/workItems/1' }];
  const size = (relations: object[], text: number) => azureLab(Array.from({ length: 12 }, (_, index) => row(index + 1, 'User Story', { [criteria]: 'x'.repeat(100_000), 'System.Description': 'x'.repeat(text) }, index ? relations : [])));
  const run = async (relations: object[], text: number) => {
    const { request, env, fetcher } = size(relations, text);
    return readLifecycleProvider({ ...request, ids: [...request.ids] }, env, fetcher, () => {});
  };
  const cut = await run(up, 1_000);
  assert.deepEqual(cut.unread, [{ reason: 'limit', count: 3, itemIds: ['10', '11', '12'], parents: [{ coverage: 'observed', id: '1', itemIds: ['10', '11', '12'] }] }]);
  // At a size where the parents (some 80 bytes) do not fit, they are dropped and the same items are kept.
  const base = Buffer.byteLength(snapshotJson({ ...cut, unread: [{ reason: 'limit', count: 3, itemIds: ['10', '11', '12'] }] }));
  const text = 1_000 + Math.floor((1_000_000 - 40 - base) / 9);
  const tight = await run(up, text);
  assert.deepEqual([tight.items.length, tight.unread], [9, [{ reason: 'limit', count: 3, itemIds: ['10', '11', '12'] }]]);
  assert.ok(Buffer.byteLength(snapshotJson(tight)) <= 1_000_000);
});

test('the repro steps of an Azure bug are read with their name and format, whatever holds the description', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const field = (capture: SourceSnapshotV1, id = '4') => item(capture, id).fields.find(entry => entry.id === repro);
  for (const process of [processes.agile, processes.scrum, processes.cmmi]) {
    const both = (await readAzure([Object.assign(row(4, 'Bug', { [repro]: '1. Open' }), { multilineFieldsFormat: { [repro]: 'Markdown' } })], { process })).capture;
    const found = field(both);
    assert.ok(found?.coverage === 'observed');
    assert.deepEqual([found.evidence.format, found.evidence.original, item(both, '4').fields.filter(entry => entry.id === 'body').map(entry => entry.coverage)],
      ['markdown', '1. Open', ['observed']]);
    const html = field((await readAzure([row(4, 'Bug', { [repro]: '<p>1</p>', 'System.Description': undefined })], { process })).capture);
    assert.ok(html?.coverage === 'observed' && html.evidence.format === 'html');
  }
  // Empty is absent. A bug that does not send it is asked about by its type, which was not served here: unknown.
  assert.deepEqual(field((await readAzure([row(4, 'Bug', { [repro]: '' })])).capture), { id: repro, coverage: 'absent' });
  assert.equal(field((await readAzure([row(4, 'Bug')])).capture)?.coverage, 'unknown');
  // Another type has no record of it, unless it holds a text.
  assert.equal(field((await readAzure([row(4, 'User Story')])).capture), undefined);
  assert.equal(field((await readAzure([row(4, 'User Story', { [repro]: '<p>1</p>' })])).capture)?.coverage, 'observed');
});

test('an unproven format of the repro steps is marked, and a type without the field is not asked to have it', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const lab = azureLab([row(4, 'Bug', { [repro]: '<p>1</p>' }), row(5, 'Bug')]);
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/workitemsbatch') && url.searchParams.get('api-version') !== '7.1') return new Response(null, { status: 400 });
    if (url.pathname.includes('/workitemtypes/')) return Response.json({ value: [{ referenceName: 'System.Description' }] });
    return lab.fetcher(input, init);
  };
  const capture = await readLifecycleProvider({ ...lab.request, ids: ['4', '5'] }, lab.env, fetcher);
  assert.ok(item(capture, '4').fields.some(entry => entry.id === 'format:' + repro && entry.coverage === 'unknown'));
  assert.deepEqual(item(capture, '5').fields.find(entry => entry.id === repro), { id: repro, coverage: 'not-applicable' });
});

test('the repro steps are never planned, retired nor written, also when a profile maps them', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const at = async (text: string) => (await readAzure([row(4, 'Bug', { [repro]: text })])).capture;
  const [base, changed] = [await at('<p>1</p>'), await at('<p>2</p>')];
  const profile: SourceProfileV1 = { ...profileOf('azure-devops', []), source: base.source, scope: base.scope, bindings: [{ itemId: '4', localPath: 'bug.md' }],
    fields: [{ itemKind: 'requirement', fieldId: repro, role: 'requirement' }, { itemKind: 'requirement', fieldId: 'body', role: 'requirement' }] };
  const local = (capture: SourceSnapshotV1): SourceSnapshotV1 => ({ ...capture, mode: 'hybrid' });
  const context = { accountId: 'operator', workspace: '/lab' };
  for (const [mine, theirs] of [[changed, base], [base, changed]])
    assert.deepEqual((await planFieldUpdates(profile, local(mine), theirs, base, context)).operations, []);
  assert.throws(() => reconcileSnapshots(profile, local(base), { ...base, items: [{ ...base.items[0], fields: [{ id: repro, coverage: 'absent' }] }] }, base,
    { itemId: '4', fieldId: repro }), /Retirement must target a mapped field/);
  const lab = azureLab([row(4, 'Bug', { [repro]: '<p>1</p>' })]);
  const session = await connectLifecycleUpdates({ ...lab.request, ids: ['4'] }, lab.env, lab.fetcher);
  const before = session.snapshot.items[0].fields.find(entry => entry.id === repro)!;
  assert.ok(before.coverage === 'observed');
  const operation = { target: { itemId: '4', fieldId: repro, destination: 'external' as const }, before: before.evidence, after: { ...before.evidence, original: '<p>2</p>' } };
  await assert.rejects(Promise.resolve().then(() => session.apply(operation)));
  assert.ok(!lab.asked.some(path => path.startsWith('wit/workitems/')));
});

test('Jira issues asked for by key have one identity, read or not, and keep their key to be shown', async () => {
  const epic = { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 }, risk = { id: '7', name: 'Riesgo', subtask: false, hierarchyLevel: 0 };
  const subtask = { id: '8', name: 'Subtask', subtask: true, hierarchyLevel: -1 };
  // LAB-1 is the epic; LAB-2 and LAB-3 are not read, one under the other, and the subtask LAB-4 is under the last one.
  const types = [epic, risk, risk, subtask];
  const fields = (id: string) => ({ parent: id === '1' ? undefined : { id: String(Number(id) - 1) } });
  const { capture, asked } = await readJira(types, { fields, byKey: true });
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', type: { name: 'Riesgo', id: '7' }, count: 2, itemIds: ['2', '3'],
    parents: [{ coverage: 'observed', id: '1', itemIds: ['2'] }, { coverage: 'observed', id: '2', itemIds: ['3'] }], keys: [{ id: '2', key: 'LAB-2' }, { id: '3', key: 'LAB-3' }] }]);
  assert.deepEqual(defaultFeatures(capture).map(({ id, items }) => [id, [...items!].sort()]), [['1', ['2', '3', '4']]]);
  assert.equal(asked.length, (await readJira(types, { fields })).asked.length);
  // The same identity and the same key, whichever of them was asked for.
  assert.deepEqual((await readJira(types, { fields })).capture.unread, capture.unread);
  assert.match(snapshotText(inspectSourceSnapshot(capture), 'en'), /type "Riesgo" · "LAB-2", "LAB-3"/);
  const [result] = await assessLifecycle(capture, defaultProfile(capture), defaultFeatures(capture));
  assert.match(assessmentGaps(result, 'en').incomplete.join('\n'), /type "Riesgo"\): "LAB-2"[^]*Parent of "LAB-4" not read \(type not mapped, type "Riesgo"\): "LAB-3"/);
});

test('an empty text of a type in the bug category is asked about, whatever its name', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const process = { ...processes.agile, bugWorkItems: { workItemTypes: [{ name: 'Defecto' }] } };
  const { capture } = await readAzure([row(4, 'Defecto', { [repro]: '' })], { process });
  const absent = await readAzure([row(4, 'Defecto')], { process });
  assert.deepEqual(item(capture, '4').fields.find(entry => entry.id === repro), { id: repro, coverage: 'absent' });
  assert.equal(item(absent.capture, '4').fields.find(entry => entry.id === repro)?.coverage, 'unknown');
});

test('a profile that maps the repro steps is told that they are only read, and nothing else is blocked', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const at = async (minutes: number) => (await readAzure([row(4, 'Bug', { [repro]: '<p>' + minutes + '</p>', [criteria]: '<p>' + minutes + ' minutes</p>' }), row(5, 'User Story')])).capture;
  const [base, changed] = [await at(30), await at(45)];
  const profile: SourceProfileV1 = { ...profileOf('azure-devops', []), source: base.source, scope: base.scope, bindings: [{ itemId: '4' }, { itemId: '5' }],
    fields: [{ itemKind: 'requirement', fieldId: repro, role: 'requirement' }, { itemKind: 'requirement', fieldId: criteria, role: 'criteria' }] };
  const plan = (profile: SourceProfileV1) => planFieldUpdates(profile, { ...changed, mode: 'hybrid' }, base, base, { accountId: 'operator', workspace: '/lab' });
  const { operations, blockers } = await plan(profile);
  assert.deepEqual(operations.map(operation => [operation.target.itemId, operation.target.fieldId]), [['4', criteria]]);
  assert.deepEqual(blockers, [{ itemId: '4', fieldId: repro, reason: 'read-only' }]);
  assert.match(describeMissingAccess(blockers, 'en'), /^"4" · "Microsoft\.VSTS\.TCM\.ReproSteps": .*only read/);
  assert.match(describeMissingAccess(blockers, 'es'), /^"4" · "Microsoft\.VSTS\.TCM\.ReproSteps": .*solo se lee/);
  // Without that mapping there is nothing to say, also when the description is mapped and the repro steps are read with it.
  for (const fields of [profile.fields.slice(1), [{ itemKind: 'requirement' as const, fieldId: 'body', role: 'requirement' as const }, profile.fields[1]]]) {
    const other = await plan({ ...profile, fields });
    assert.deepEqual([other.blockers, other.operations.length], [[], 1]);
  }
});

test('the review of an Azure bug reads its repro steps as its description', async () => {
  const repro = 'Microsoft.VSTS.TCM.ReproSteps';
  const { capture } = await readAzure([row(4, 'Bug', { [repro]: '<p>The system MUST respond quickly.</p>', 'System.Description': '' }), row(5, 'User Story')]);
  const review = await reviewLifecycleItem(capture, defaultProfile(capture), '4');
  assert.deepEqual(review.coverage.map(field => [field.fieldId, field.state]), [['body', 'absent'], [repro, 'reviewed'], [criteria, 'reviewed']]);
  assert.ok(review.findings.some(finding => finding.evidence[0].fieldId === repro));
  assert.ok(!(await reviewLifecycleItem(capture, defaultProfile(capture), '5')).coverage.some(field => field.fieldId === repro));
});

test('the parents of unread GitHub cards go before any link or card, and come back when they fit', async () => {
  const parentOf = Array.from({ length: 60 }, (_, index) => card(100 + index, type('Riesgo'), { parent: { id: 'I_' + (100 + index - 1) } }));
  const big = (size: number, count: number) => Array.from({ length: count }, (_, index) => card(index + 1, null, { body: 'x'.repeat(size),
    ...index === 0 && { subIssues: { totalCount: 1, nodes: [{ id: 'I_2', number: 2, repository: { nameWithOwner: 'fixture/lab' } }], pageInfo: last } } }));
  const read = async (size: number, count: number) => {
    const limits: unknown[] = [];
    const { capture } = await readGitHub([...big(size, count), ...parentOf], { onLimit: limit => limits.push(limit) });
    return { capture, limits, bytes: Buffer.byteLength(snapshotJson(capture)), parents: capture.unread!.reduce((sum, entry) => sum + (entry.parents?.length ?? 0), 0) };
  };
  const small = await read(1_000, 12);
  assert.ok(small.parents > 50);
  // Without the parents everything fits, so nothing else is dropped.
  const exact = 1_000 + Math.ceil((1_000_000 - small.bytes) / 12) + 50;
  const tight = await read(exact, 12);
  assert.deepEqual([tight.parents, tight.limits, tight.capture.items.length], [0, [], 12]);
  assert.equal(item(tight.capture, 'card-1').links!.entries.length, 1);
  // No further page is read once the cards fill a snapshot. Cards are cut because they do not fit, and then there is room for the parents.
  const cut = await read(95_000, 12);
  assert.deepEqual([cut.limits.length, cut.capture.items.length < 12, cut.parents > 5], [1, true, true]);
  assert.ok(cut.bytes <= 1_000_000);
  // The same cut, with room for the names of the cards and not for their parents.
  const bare = Buffer.byteLength(snapshotJson({ ...cut.capture, unread: cut.capture.unread!.map(({ parents: _parents, ...entry }) => entry) }));
  const kept = cut.capture.items.length, full = await read(95_000 + Math.floor((1_000_000 - bare - 300) / kept), 12);
  assert.deepEqual([full.capture.items.length, full.parents], [kept, 0]);
  assert.ok(full.bytes <= 1_000_000);
});

test('the parents and the keys of unread Jira issues leave out no issue', async () => {
  const story = { id: '1', name: 'Story', subtask: false, hierarchyLevel: 0 }, risk = { id: '7', name: 'Riesgo', subtask: false, hierarchyLevel: 0 };
  const types = Array.from({ length: 50 }, (_, index) => index < 10 ? story : risk);
  const text = (length: number) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(length) }] }] });
  const read = async (length: number) => (await readJira(types, { fields: id => ({ customfield_10042: text(Number(id) > 10 ? 1 : 90_000), description: text(Number(id) > 10 ? 1 : length) }) })).capture;
  const small = await read(1_000);
  assert.deepEqual([small.items.length, small.unread![0].keys!.length], [10, 40]);
  const bytes = Buffer.byteLength(snapshotJson({ ...small, unread: small.unread!.map(({ parents: _parents, keys: _keys, ...entry }) => entry) }));
  // There is room for the names of the unread issues, and not for their keys.
  const full = await read(1_000 + Math.floor((1_000_000 - bytes - 300) / 10));
  assert.deepEqual([full.items.length, full.unread!.map(entry => [entry.count, entry.itemIds.length, entry.parents, entry.keys])], [10, [[40, 40, undefined, undefined]]]);
});
