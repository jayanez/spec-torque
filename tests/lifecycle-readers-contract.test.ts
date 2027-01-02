// What the three live readers record in a 1.1 capture, on mocked provider answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, parseSourceSnapshot, snapshotJson, snapshotText, type CaptureLimit, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { azureItems } from '../src/node/lifecycle-discover.js';
import { readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import { itemReading, summarize } from '../src/web/capture-model.js';
import { azureProcess } from './azure-process.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab\\Booking', language: 'en' } as const;
const jira = { provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: 'customfield_10042', language: 'en' } as const;
const workItem = (id: number | string) => 'https://dev.azure.com/sandbox/' + projectId + '/_apis/wit/workItems/' + id;
const item = (capture: SourceSnapshotV1, id: string) => capture.items.find(entry => entry.id === id)!;

const azureRow = (id: number, type = 'User Story', relations?: object[], fields: object = {}) => ({ id, rev: 3, relations, fields: {
  'System.TeamProject': 'Lab', 'System.AreaPath': azure.area, 'System.WorkItemType': type, 'System.Title': 'Booking',
  'System.State': 'Active', 'System.Description': '<p>Text</p>', [criteria]: '<p>30 minutes</p>', ...fields } });

function readAzure(ids: string[], rows: unknown[], onLimit?: (limit: CaptureLimit) => void) {
  return readLifecycleProvider({ ...azure, ids }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, async input =>
    String(input).includes('/_apis/projects/') ? Response.json({ id: projectId, name: 'Lab' }) : azureProcess(input) ?? Response.json({ value: rows }), onLimit);
}

const document = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const jiraIssue = (id: string, fields: object = {}, type: object = { id: '10001', name: 'Story', subtask: false }) => ({
  id, key: 'LAB-' + id, fields: { project: { id: '10' }, issuetype: type, summary: 'Booking', updated: '2026-12-17T10:00:00.000+0000',
    status: { name: 'To Do', statusCategory: { key: 'new' } }, description: null, customfield_10042: document('30 minutes'),
    issuelinks: [], ...fields } });
function readJira(ids: string[], issues: Record<string, object>) {
  return readLifecycleProvider({ ...jira, ids }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' },
    async input => {
      const { pathname } = new URL(String(input));
      if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
      const found = issues[/\/issue\/([^/]+)$/.exec(pathname)?.[1] ?? ''];
      return found ? Response.json(found) : new Response(null, { status: 404 });
    });
}

test('Azure records the parent, and an item with a parent is no longer partial for it', async () => {
  const capture = await readAzure(['4'], [azureRow(4, 'User Story', [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: workItem(1) }])]);
  assert.equal(capture.schemaVersion, '1.1');
  const story = item(capture, '4');
  assert.deepEqual(story.type, { name: 'User Story' });
  assert.deepEqual(story.parent, { coverage: 'observed', id: '1' });
  assert.equal(story.coverage, 'observed');
  assert.equal(capture.coverage, 'complete');
  assert.equal(story.stateCategory, 'unknown');
  assert.deepEqual(story.milestones, { coverage: 'unknown' });
  assert.deepEqual(capture.milestones, { coverage: 'unknown', entries: [] });
  assert.deepEqual(capture.unread, []);
  assert.deepEqual(story.links, { coverage: 'observed', entries: [] });
});

test('Azure keeps the parent unknown when its relation cannot be read, and absent when there is none', async () => {
  const capture = await readAzure(['4', '5'], [azureRow(4, 'Task', [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.invalid/x' }]),
    azureRow(5)]);
  assert.deepEqual([item(capture, '4').parent, item(capture, '4').coverage], [{ coverage: 'unknown' }, 'partial']);
  assert.deepEqual(item(capture, '5').parent, { coverage: 'absent' });
});

test('Azure records its relations as links, and predecessors only as dependencies', async () => {
  const relation = (rel: string, url: string, name?: string) => ({ rel, url, ...(name ? { attributes: { name } } : {}) });
  const artifact = (name: string) => relation('ArtifactLink', 'vstfs:///Git/' + name.replaceAll(' ', ''), name);
  const relations = [
    relation('System.LinkTypes.Hierarchy-Forward', workItem(52)), relation('System.LinkTypes.Dependency-Forward', workItem(6)),
    relation('System.LinkTypes.Dependency-Reverse', workItem(5)), relation('System.LinkTypes.Related', workItem(7)),
    relation('System.LinkTypes.Duplicate-Reverse', workItem(8)), relation('Microsoft.VSTS.Common.TestedBy-Forward', workItem(9)),
    artifact('Branch'), artifact('Fixed in Commit'), artifact('Pull Request'), artifact('GitHub Commit'), artifact('Wiki Page'),
    relation('Hyperlink', 'https://example.invalid/design'), relation('AttachedFile', 'https://example.invalid/file', 'notes.txt'),
  ];
  const story = item(await readAzure(['4'], [azureRow(4, 'User Story', relations)]), '4');
  assert.deepEqual(story.dependencies, ['5']);
  assert.equal(story.links?.coverage, 'observed');
  assert.deepEqual(story.links?.entries.map(link => [link.kind, link.name, link.target]), [
    ['child', 'System.LinkTypes.Hierarchy-Forward', '52'], ['blocks', 'System.LinkTypes.Dependency-Forward', '6'],
    ['related', 'System.LinkTypes.Related', '7'], ['duplicate', 'System.LinkTypes.Duplicate-Reverse', '8'],
    ['test', 'Microsoft.VSTS.Common.TestedBy-Forward', '9'], ['branch', 'Branch', 'vstfs:///Git/Branch'],
    ['commit', 'Fixed in Commit', 'vstfs:///Git/FixedinCommit'], ['pull-request', 'Pull Request', 'vstfs:///Git/PullRequest'],
    ['commit', 'GitHub Commit', 'vstfs:///Git/GitHubCommit'], ['other', 'Wiki Page', 'vstfs:///Git/WikiPage'],
    ['other', 'Hyperlink', 'https://example.invalid/design'],
  ]);
});

test('an Azure link that cannot be recorded leaves the links partial and the item whole', async () => {
  const many = Array.from({ length: 101 }, (_, index) => ({ rel: 'System.LinkTypes.Related', url: workItem(index + 100) }));
  const capture = await readAzure(['4', '5'], [azureRow(4, 'User Story', many),
    azureRow(5, 'User Story', [{ rel: 'System.LinkTypes.Related', url: 'https://example.invalid/unreadable' }])]);
  assert.equal(item(capture, '4').links?.entries.length, 100);
  for (const id of ['4', '5']) assert.deepEqual([item(capture, id).links?.coverage, item(capture, id).coverage], ['partial', 'observed']);
});

test('an Azure remote link or hyperlink keeps its whole address, and a remote predecessor leaves dependencies unknown', async () => {
  const remote = 'https://dev.azure.com/other-org/_apis/wit/workItems/77';
  const relations = ['System.LinkTypes.Remote.Related', 'System.LinkTypes.Remote.Dependency-Forward', 'Hyperlink']
    .map(rel => ({ rel, url: remote }));
  const capture = await readAzure(['4', '5'], [azureRow(4, 'User Story', relations),
    azureRow(5, 'User Story', [{ rel: 'System.LinkTypes.Remote.Dependency-Reverse', url: remote }])]);
  assert.deepEqual(item(capture, '4').links?.entries.map(link => link.target), [remote, remote, remote]);
  assert.equal(item(capture, '4').coverage, 'observed');
  assert.deepEqual([item(capture, '5').dependencies, item(capture, '5').coverage], [[], 'partial']);
  assert.deepEqual(item(capture, '5').links?.entries.map(link => link.target), [remote]);
});

test('Azure names what it was asked for and did not capture, with a null entry in the batch', async () => {
  const capture = await readAzure(['4', '5', '6', '7'], [azureRow(4), null, azureRow(5, 'Impediment'),
    azureRow(6, 'User Story', undefined, { 'System.AreaPath': 'Lab' })]);
  assert.deepEqual(capture.items.map(entry => entry.id), ['4']);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual(capture.unread, [
    { reason: 'type-not-mapped', type: { name: 'Impediment' }, count: 1, itemIds: ['5'], parents: [{ coverage: 'absent', itemIds: ['5'] }] },
    { reason: 'outside-scope', count: 1, itemIds: ['6'], parents: [{ coverage: 'absent', itemIds: ['6'] }] },
    { reason: 'not-received', count: 1, itemIds: ['7'] },
  ]);
});

test('the Azure item list skips a null entry of the batch and says that it is incomplete', async () => {
  const list = await azureItems(async url => url.includes('/wiql') ? { workItems: [{ id: 4 }, { id: 5 }] }
    : { value: [null, { id: 4, fields: { 'System.Title': 'Booking' } }] }, 'sandbox', 'Lab', 'Lab');
  assert.deepEqual([list.options.map(option => option.id), list.limited], [['4'], true]);
});

test('an Azure selection that does not fit names the items that were cut', async () => {
  const ids = Array.from({ length: 12 }, (_, index) => String(index + 1));
  const rows = ids.map(id => azureRow(Number(id), 'User Story', undefined, { [criteria]: 'x'.repeat(100_000) }));
  const capture = await readAzure(ids, rows, () => {});
  assert.deepEqual(capture.unread, [{ reason: 'limit', count: 3, itemIds: ['10', '11', '12'], parents: [{ coverage: 'absent', itemIds: ['10', '11', '12'] }] }]);
  assert.ok(Buffer.byteLength(snapshotJson(capture)) <= LIFECYCLE_SNAPSHOT_LIMIT);
});

test('500 items fit in a snapshot with what 1.1 adds', async () => {
  const ids = Array.from({ length: 500 }, (_, index) => String(index + 1));
  const rows = ids.map(id => azureRow(Number(id), 'Product Backlog Item',
    [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: workItem(900_000) }, { rel: 'System.LinkTypes.Related', url: workItem(900_001) }]));
  let calls = 0;
  const capture = await readLifecycleProvider({ ...azure, ids }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, async input =>
    String(input).includes('/_apis/projects/') ? Response.json({ id: projectId, name: 'Lab' })
      : azureProcess(input) ?? Response.json({ value: rows.slice(calls++ * 200, calls * 200) }));
  assert.equal(capture.items.length, 500);
  assert.ok(Buffer.byteLength(snapshotJson(capture)) <= LIFECYCLE_SNAPSHOT_LIMIT);
});

test('an Azure item with a parent is planned for a criteria update', async () => {
  const external = await readAzure(['4'], [azureRow(4, 'User Story', [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: workItem(1) }])]);
  const local: SourceSnapshotV1 = { ...external, mode: 'hybrid', items: external.items.map(entry => ({ ...entry, fields: entry.fields.map(field =>
    field.id === criteria && field.coverage === 'observed' ? { ...field, evidence: { ...field.evidence, original: '<p>60 minutes</p>' } } : field) })) };
  const plan = await planFieldUpdates({ schemaVersion: '1.0', mode: 'hybrid', source: external.source, scope: external.scope,
    fields: [{ itemKind: 'requirement', fieldId: criteria, role: 'criteria' }], bindings: [{ itemId: '4' }] }, local, external, external,
  { accountId: 'operator', workspace: '/lab' });
  assert.deepEqual([plan.operations.length, plan.blockers], [1, []]);
});

test('a synchronization plan compares a saved 1.0 base with a live 1.1 read', async () => {
  const external = await readAzure(['4'], [azureRow(4, 'User Story', [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: workItem(1) }])]);
  const { milestones: _milestones, unread: _unread, ...members } = external;
  const base: SourceSnapshotV1 = { ...members, schemaVersion: '1.0', mode: 'hybrid', coverage: 'partial',
    items: external.items.map(({ id, key, kind, fields, dependencies }) => ({ id, key, kind, fields, dependencies, coverage: 'partial' })) };
  const local: SourceSnapshotV1 = { ...base, items: base.items.map(entry => ({ ...entry, fields: entry.fields.map(field =>
    field.id === criteria && field.coverage === 'observed' ? { ...field, evidence: { ...field.evidence, original: '<p>60 minutes</p>' } } : field) })) };
  assert.doesNotThrow(() => parseSourceSnapshot(JSON.stringify(base)));
  const plan = await planFieldUpdates({ schemaVersion: '1.0', mode: 'hybrid', source: external.source, scope: external.scope,
    fields: [{ itemKind: 'requirement', fieldId: criteria, role: 'criteria' }], bindings: [{ itemId: '4' }] }, local, external, base,
  { accountId: 'operator', workspace: '/lab' });
  assert.deepEqual([plan.operations.map(operation => operation.target), plan.blockers],
    [[{ itemId: '4', fieldId: criteria, destination: 'external' }], []]);
});

test('the text of an item names the parent that was observed, and no other', async () => {
  const capture = await readAzure(['4', '5'], [azureRow(4, 'User Story', [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: workItem(1) }]),
    azureRow(5)]);
  assert.match(snapshotText(inspectSourceSnapshot(capture, '4'), 'en'), /^  Part of "1"$/m);
  assert.match(snapshotText(inspectSourceSnapshot(capture, '4'), 'es'), /^  Parte de "1"$/m);
  assert.doesNotMatch(snapshotText(inspectSourceSnapshot(capture, '5'), 'en'), /Part of/);
});

test('Jira records type, parent, state category and links', async () => {
  const link = (name: string, direction: 'inwardIssue' | 'outwardIssue', id: string, phrase: object = {}) =>
    ({ type: { name, ...phrase }, [direction]: { id } });
  const capture = await readJira(['1', '2', '3'], {
    1: jiraIssue('1', { parent: { id: '900' }, status: { name: 'Doing', statusCategory: { key: 'indeterminate' } }, issuelinks: [
      link('Blocks', 'inwardIssue', '2'), link('Blocks', 'outwardIssue', '3', { inward: 'is blocked by', outward: 'blocks' }),
      link('Relates', 'inwardIssue', '4', { inward: 'relates to' }), link('Duplicate', 'outwardIssue', '5'), link('Cloners', 'outwardIssue', '6')] }),
    2: jiraIssue('2', { parent: { id: '1' }, status: { name: 'Done', statusCategory: { key: 'done' } } }, { id: '10002', name: 'Sub-task', subtask: true }),
    3: jiraIssue('3', { status: { name: 'Odd', statusCategory: { key: 'undefined' } } }),
  });
  const story = item(capture, '1');
  assert.deepEqual(story.type, { name: 'Story', id: '10001' });
  assert.deepEqual(story.parent, { coverage: 'observed', id: '900' });
  assert.equal(story.coverage, 'observed');
  assert.deepEqual(story.dependencies, ['2']);
  assert.deepEqual(story.links, { coverage: 'partial', entries: [{ kind: 'blocks', name: 'blocks', target: '3' },
    { kind: 'related', name: 'relates to', target: '4' }, { kind: 'duplicate', name: 'Duplicate', target: '5' },
    { kind: 'other', name: 'Cloners', target: '6' }] });
  assert.deepEqual([item(capture, '1').stateCategory, item(capture, '2').stateCategory, item(capture, '3').stateCategory],
    ['in-progress', 'closed', 'unknown']);
  assert.deepEqual([item(capture, '2').parent, item(capture, '2').coverage], [{ coverage: 'observed', id: '1' }, 'observed']);
  assert.deepEqual(item(capture, '3').parent, { coverage: 'absent' });
  assert.deepEqual(item(capture, '3').milestones, { coverage: 'unknown' });
  assert.deepEqual(capture.milestones, { coverage: 'unknown', entries: [] });
});

test('Jira keeps unknown what it could not read of the parent and the links', async () => {
  const capture = await readJira(['1', '2'], {
    1: jiraIssue('1', { issuelinks: undefined, parent: { key: 'LAB-9' } }),
    2: jiraIssue('2', {}, { id: '10002', name: 'Sub-task', subtask: true }),
  });
  assert.deepEqual([item(capture, '1').links, item(capture, '1').parent, item(capture, '1').coverage],
    [{ coverage: 'unknown', entries: [] }, { coverage: 'unknown' }, 'partial']);
  assert.deepEqual(item(capture, '2').parent, { coverage: 'unknown' });
});

test('Jira asks for a whole issue or none, so a field that fails is never read as empty', async () => {
  const reads: string[] = [];
  await readLifecycleProvider({ ...jira, ids: ['1'] }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' },
    async input => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
      if (url.pathname.endsWith('/issue/1') && url.searchParams.get('fields')?.includes('parent')) reads.push(url.searchParams.get('failFast') ?? '');
      return Response.json(jiraIssue('1'));
    });
  assert.deepEqual(reads, ['true']);
});

test('Jira gives no type to an unread issue whose type it did not send', async () => {
  const capture = await readJira(['1', '2', '3'], { 1: jiraIssue('1'), 2: jiraIssue('2', { issuetype: undefined }),
    3: jiraIssue('3', { issuetype: { name: 'Story' } }) });
  assert.deepEqual(capture.unread, [{ reason: 'type-not-mapped', count: 2, itemIds: ['2', '3'], keys: [{ id: '2', key: 'LAB-2' }, { id: '3', key: 'LAB-3' }] }]);
});

test('Jira names what it was asked for and did not capture, by its ID, and by what was requested when nothing was received', async () => {
  const capture = await readJira(['LAB-1', 'LAB-2', 'LAB-3', 'LAB-4'], {
    'LAB-1': jiraIssue('1'),
    'LAB-2': jiraIssue('2', {}, { id: '10000', name: 'Improvement', subtask: false }),
    'LAB-3': jiraIssue('3', { project: { id: '11' } }),
  });
  assert.deepEqual(capture.unread, [
    { reason: 'type-not-mapped', type: { name: 'Improvement', id: '10000' }, count: 1, itemIds: ['2'], parents: [{ coverage: 'absent', itemIds: ['2'] }], keys: [{ id: '2', key: 'LAB-2' }] },
    { reason: 'outside-scope', count: 1, itemIds: ['3'], parents: [{ coverage: 'absent', itemIds: ['3'] }], keys: [{ id: '3', key: 'LAB-3' }] },
    { reason: 'not-received', count: 1, itemIds: ['LAB-4'] },
  ]);
});

const time = '2026-12-17T10:00:00Z';
const lastPage = { hasNextPage: false, endCursor: null };
const card = (id: string, content: object = {}) => ({ id, type: 'ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo: lastPage },
  content: { __typename: 'Issue', id: 'I_' + id, number: 1, repository: { nameWithOwner: 'fixture/' + id }, title: 'Booking', body: 'Text',
    state: 'OPEN', updatedAt: time, parent: null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 0 }, ...content } });
const readGitHub = (nodes: unknown[], totalCount = nodes.length) => readPersonalGitHubProject('fixture', '7', 'en',
  { SPECTORQUE_GITHUB_TOKEN: 'mock' }, async () => Response.json({ data: { user: { login: 'fixture',
    projectV2: { id: 'PVT_fixture', updatedAt: time, items: { totalCount, pageInfo: lastPage, nodes } } } } }));

test('GitHub records type, parent and state category, and leaves links unknown', async () => {
  const capture = await readGitHub([
    card('one', { subIssues: { totalCount: 2 } }),
    card('two', { state: 'CLOSED', parent: { id: 'I_one' } }),
    card('three', { parent: { id: 'I_elsewhere' } }),
    { id: 'draft', type: 'DRAFT_ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo: lastPage },
      content: { __typename: 'DraftIssue', id: 'DI_1', title: 'Draft', body: 'Text', updatedAt: time } },
  ]);
  assert.equal(capture.schemaVersion, '1.1');
  const [one, two, three, draft] = ['one', 'two', 'three', 'draft'].map(id => item(capture, id));
  assert.deepEqual(one.type, { name: 'Issue' });
  assert.deepEqual(draft.type, { name: 'DraftIssue' });
  assert.deepEqual([one.parent, draft.parent], [{ coverage: 'absent' }, { coverage: 'absent' }]);
  assert.deepEqual(two.parent, { coverage: 'observed', id: 'one' });
  assert.deepEqual([three.parent, three.coverage], [{ coverage: 'unknown' }, 'partial']);
  assert.ok(![one, two, three].some(entry => entry.fields.some(field => field.id === 'parent-project-item')));
  // Sub-issues are links, which have their own coverage.
  assert.deepEqual([one.coverage, one.links], ['observed', { coverage: 'unknown', entries: [] }]);
  assert.deepEqual([one.stateCategory, two.stateCategory, draft.stateCategory], ['open', 'closed', 'unknown']);
  assert.deepEqual(one.milestones, { coverage: 'unknown' });
  assert.deepEqual(capture.milestones, { coverage: 'unknown', entries: [] });
  assert.deepEqual(capture.unread, []);
});

test('a GitHub parent that a page with errors leaves null is not absent', async () => {
  const page = { totalCount: 3, pageInfo: lastPage, nodes: [card('one'), card('two'), card('three')] };
  const capture = await readPersonalGitHubProject('fixture', '7', 'en', { SPECTORQUE_GITHUB_TOKEN: 'mock' }, async () => Response.json({
    data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: time, items: page } } },
    errors: [{ type: 'FORBIDDEN', path: ['user', 'projectV2', 'items', 'nodes', 1, 'content', 'parent'] },
      { type: 'NOT_FOUND', path: ['user', 'projectV2', 'items', 'nodes', 2, 'content', 'parent'] }],
  }));
  assert.deepEqual(['one', 'two', 'three'].map(id => [item(capture, id).parent?.coverage, item(capture, id).coverage]),
    [['unknown', 'partial'], ['forbidden', 'partial'], ['unknown', 'partial']]);
});

test('a redacted card stays among the items, with what was forbidden', async () => {
  const capture = await readGitHub([{ id: 'hidden', type: 'REDACTED', isArchived: false, content: null, fieldValues: null }]);
  assert.deepEqual(capture.items, [{ id: 'hidden', kind: 'task', coverage: 'unknown',
    fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }], dependencies: [],
    type: { name: 'REDACTED' }, parent: { coverage: 'forbidden' }, links: { coverage: 'unknown', entries: [] },
    stateCategory: 'unknown', milestones: { coverage: 'forbidden' } }]);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual(capture.unread, []);
  assert.equal(itemReading(capture.items[0]), 'hidden');
});

test('a card without content and without that signal is unknown, not forbidden', async () => {
  const capture = await readGitHub([{ ...card('one'), content: null }]);
  const [one] = capture.items;
  assert.deepEqual([one.type, one.parent, one.coverage], [{ name: 'Issue' }, { coverage: 'unknown' }, 'partial']);
  assert.ok(one.fields.some(field => field.id === 'content-id' && field.coverage === 'unknown'));
});

test('GitHub counts the cards it did not capture', async () => {
  const capture = await readGitHub([card('one'), null, { id: 'broken' }], 5);
  assert.deepEqual(capture.unread, [{ reason: 'not-received', count: 4, itemIds: ['broken'] }]);
});

test('a live read that names what it left out is summarized once by its cause', () => {
  const capture = { coverage: 'partial' as const, items: [], unread: [{ reason: 'not-received' as const, count: 1, itemIds: ['7'] }] };
  assert.equal(summarize(capture, { paginationLimited: false, requested: 1 }).leftOut, false);
  // An imported file records no other cause.
  assert.equal(summarize(capture).leftOut, true);
  const cut = { ...capture, unread: [{ reason: 'limit' as const, count: 3, itemIds: [] }] };
  assert.equal(summarize(cut, { paginationLimited: true, cardLimit: { kept: 0, total: 3 } }).leftOut, false);
  assert.equal(summarize(capture, { paginationLimited: false }).leftOut, true);
});
