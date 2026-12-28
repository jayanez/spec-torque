import test from 'node:test';
import assert from 'node:assert/strict';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab\\Booking',
  ids: ['4', '5', '6'], language: 'es' } as const;
const jira = { provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: 'customfield_10042',
  ids: ['LAB-1', '123'], language: 'en' } as const;

test('Azure sends one bounded batch, retains HTML and revisions, and excludes out-of-area items', async () => {
  const criteria = '<ul><li>RF-001: El sistema DEBE mantener la reserva durante 30 minutos.</li></ul>';
  const fetcher: typeof fetch = async (input, options) => {
    assert.equal(options?.redirect, 'manual');
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer mock');
    if (String(input).includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    assert.equal(String(input), 'https://dev.azure.com/sandbox/' + projectId + '/_apis/wit/workitemsbatch?api-version=7.1');
    assert.deepEqual(JSON.parse(String(options?.body)), { ids: [4, 5, 6], $expand: 'Relations', errorPolicy: 'Omit' });
    const row = { id: 4, rev: 7, fields: {
      'System.TeamProject': 'Lab', 'System.AreaPath': azure.area, 'System.WorkItemType': 'User Story',
      'System.Title': 'Reservas', 'System.State': 'New', 'Microsoft.VSTS.Common.AcceptanceCriteria': criteria,
    }, relations: [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'https://example.invalid/_apis/wit/workItems/6' },
      { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://example.invalid/_apis/wit/workItems/7' }] };
    return Response.json({ value: [row, { ...row, id: 5, fields: { ...row.fields, 'System.AreaPath': 'Lab' } },
      { ...row, id: 6, fields: { ...row.fields, 'System.WorkItemType': undefined } }] });
  };
  const capture = await readLifecycleProvider({ ...azure, ids: [...azure.ids] },
    { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, fetcher);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual(capture.items.map(item => item.id), ['4']);
  assert.deepEqual(capture.items[0].dependencies, ['6']);
  assert.deepEqual(capture.items[0].fields[2], {
    id: 'Microsoft.VSTS.Common.AcceptanceCriteria', coverage: 'observed',
    evidence: { format: 'html', original: criteria, firstLine: 1, revision: { kind: 'provider', value: '7' } },
  });
});

test('criteria that Azure leaves out are empty where the type has the field, and otherwise not received', async () => {
  const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
  let answer = () => Response.json({ referenceName: criteria, name: 'Acceptance Criteria' });
  let asked: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    if (url.pathname.includes('/workitemtypes/')) { asked.push(url.pathname); return answer(); }
    const row = (id: number, type: string) => ({ id, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': azure.area,
      'System.WorkItemType': type, 'System.Title': 'Reservas', 'System.State': 'New' } });
    return Response.json({ value: [row(4, 'User Story'), row(5, 'User Story'), row(6, 'Task')] });
  };
  const read = async () => {
    asked = [];
    const capture = await readLifecycleProvider({ ...azure, ids: [...azure.ids] }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, fetcher);
    return { coverage: capture.coverage, criteria: capture.items.map(item => item.fields.find(field => field.id === criteria)?.coverage) };
  };
  assert.deepEqual(await read(), { coverage: 'complete', criteria: ['absent', 'absent', undefined] });
  // One question per type, and none for a task, which has no criteria to read.
  assert.deepEqual(asked, ['/sandbox/' + projectId + '/_apis/wit/workitemtypes/User%20Story/fields/' + criteria]);
  // A type without the field, a refusal or another answer never turns into "empty", nor stops the read.
  for (const other of [() => new Response(null, { status: 404 }), () => new Response(null, { status: 403 }), () => Response.json({ referenceName: 'System.Title' })]) {
    answer = other;
    assert.deepEqual(await read(), { coverage: 'partial', criteria: ['unknown', 'unknown', undefined] });
    assert.equal(asked.length, 1);
  }
});

test('Jira keeps ADF and stable IDs, including an issue whose key changed', async () => {
  const adf = { version: 1, type: 'doc', content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'FR-001: The system MUST hold bookings for 30 minutes.' }] }] };
  let unknownType = false;
  let parentOnly = false;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://sandbox.atlassian.net');
    if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    const booking = url.pathname.endsWith('/LAB-1');
    return Response.json({ id: booking ? '111' : '123', key: booking ? 'LAB-1' : 'LAB-2', fields: {
      project: { id: '10' }, issuetype: unknownType ? undefined : { subtask: false, name: 'Story' }, parent: parentOnly ? { id: '456' } : undefined, summary: 'Booking', status: { name: 'To Do' },
      updated: '2026-12-17T10:00:00.000+0000',
      issuelinks: booking ? [{ type: { name: 'Blocks' }, inwardIssue: { id: '123' } }] : [],
      customfield_10042: booking ? adf : null,
    } });
  };
  const capture = await readLifecycleProvider({ ...jira, ids: [...jira.ids] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  assert.equal(capture.coverage, 'complete');
  assert.deepEqual(capture.items.map(item => [item.id, item.key, item.dependencies]),
    [['111', 'LAB-1', ['123']], ['123', 'LAB-2', []]]);
  const criteria = capture.items[0].fields[2];
  assert.ok(criteria.coverage === 'observed');
  assert.deepEqual(JSON.parse(criteria.evidence.original), adf);
  const readStory = () => readLifecycleProvider({ ...jira, ids: ['LAB-1'] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  parentOnly = true;
  const withParent = await readStory();
  assert.deepEqual(withParent.items[0].dependencies, ['123']);
  assert.equal(withParent.items[0].coverage, 'partial');
  unknownType = true;
  const withoutKind = await readStory();
  assert.deepEqual(withoutKind.items, []);
  assert.notEqual(withoutKind.coverage, 'complete');
});

test('Jira reads stories and tasks by their English or Spanish type name, and no other type', async () => {
  const types = [['Story', false], ['Historia', false], ['Historia de usuario', false], ['Task', false], ['Tarea', false],
    ['Subtarea', true], ['Error', false], ['Epic', false], ['Historia', true]] as const;
  const fetcher: typeof fetch = async input => {
    const { pathname } = new URL(String(input));
    if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    const number = Number(/LAB-(\d+)$/.exec(pathname)?.[1]);
    // The history of a story is not part of this test.
    if (!number) return new Response(null, { status: 404 });
    const [name, subtask] = types[number - 1];
    return Response.json({ id: String(100 + number), key: 'LAB-' + number, fields: { project: { id: '10' },
      issuetype: { name, subtask }, summary: name, status: { name: 'Por hacer' }, updated: '2026-12-17T10:00:00.000+0000', issuelinks: [] } });
  };
  const capture = await readLifecycleProvider({ ...jira, ids: types.map((_, index) => 'LAB-' + (index + 1)) },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  assert.deepEqual(capture.items.map(item => [item.key, item.kind]), [['LAB-1', 'requirement'], ['LAB-2', 'requirement'],
    ['LAB-3', 'requirement'], ['LAB-4', 'task'], ['LAB-5', 'task'], ['LAB-6', 'task'], ['LAB-9', 'task']]);
  assert.equal(capture.coverage, 'partial');
});

test('a credentials redirect is never followed or exposed in an error', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (_input, options) => {
    calls++;
    assert.equal(options?.redirect, 'manual');
    return Response.redirect('https://example.invalid/private-login', 302);
  };
  await assert.rejects(readLifecycleProvider({ ...azure, ids: [...azure.ids] },
    { AZURE_DEVOPS_PAT: 'mock' }, fetcher), { message: 'Lifecycle provider returned HTTP 302.' });
  assert.equal(calls, 1);
});


test('an Azure selection larger than a snapshot is cut only for a caller that is told', async () => {
  const ids = Array.from({ length: 12 }, (_, index) => String(index + 1));
  const fetcher: typeof fetch = async input => String(input).includes('/_apis/projects/') ? Response.json({ id: projectId, name: 'Lab' })
    : Response.json({ value: ids.map(id => ({ id: Number(id), rev: 1, fields: { 'System.TeamProject': 'Lab',
      'System.AreaPath': azure.area, 'System.WorkItemType': 'User Story', 'System.Title': 'Booking', 'System.State': 'New',
      'Microsoft.VSTS.Common.AcceptanceCriteria': 'x'.repeat(100_000) },
      relations: id === '1' ? [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'https://example.invalid/_apis/wit/workItems/12' }] : [] })) });
  const env = { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' };
  const limits: unknown[] = [];
  const capture = await readLifecycleProvider({ ...azure, ids }, env, fetcher, limit => limits.push(limit));
  assert.deepEqual(limits, [{ kind: 'size', kept: 9, total: 12 }]);
  assert.equal(capture.coverage, 'partial');
  assert.deepEqual(capture.items.map(item => item.id), ids.slice(0, 9));
  assert.deepEqual(capture.items[0].dependencies, ['12']);
  await assert.rejects(readLifecycleProvider({ ...azure, ids }, env, fetcher), { code: 'snapshot-too-large' });
});

test('Azure validates and applies a revision-guarded criteria update and verifies by rereading', async () => {
  const criteriaField = 'Microsoft.VSTS.Common.AcceptanceCriteria';
  const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
  let revision = 7;
  let effectiveActor = actor;
  let authorized = true;
  let editor: string | undefined = actor;
  let effectiveArea: string = azure.area;
  let criteria = '<p>30 minutes</p>';
  let preview: string | undefined;
  const patches: boolean[] = [];
  const fetcher: typeof fetch = async (input, options) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/connectionData')) return authorized
      ? Response.json({ authenticatedUser: { id: effectiveActor } }) : new Response('private response', { status: 401 });
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    if (options?.method === 'PATCH') {
      assert.equal(url.pathname, '/sandbox/' + projectId + '/_apis/wit/workitems/4');
      assert.equal(new Headers(options.headers).get('content-type'), 'application/json-patch+json');
      const [guard, edit] = JSON.parse(String(options.body));
      assert.deepEqual(guard, { op: 'test', path: '/rev', value: revision });
      assert.equal(edit.path, '/fields/' + criteriaField);
      const validate = url.searchParams.get('validateOnly') === 'true';
      patches.push(validate);
      if (!validate) { criteria = edit.value; revision++; }
      return Response.json({ id: 4, fields: { [criteriaField]: validate ? preview : criteria } });
    }
    return Response.json({ value: [{ id: 4, rev: revision, fields: {
      'System.TeamProject': 'Lab', 'System.AreaPath': effectiveArea, 'System.ChangedBy': { id: editor }, 'System.WorkItemType': 'User Story',
      'System.Title': 'Booking', 'System.State': 'New', [criteriaField]: criteria,
    } }] });
  };
  const provider = await connectLifecycleUpdates({ ...azure, ids: ['4'] }, { AZURE_DEVOPS_PAT: 'mock' }, fetcher);
  assert.equal(provider.accountId, actor);
  const field = provider.snapshot.items[0].fields[2];
  assert.ok(field.coverage === 'observed');
  const op = { target: { itemId: '4', fieldId: criteriaField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: '<p>60 minutes</p>' } };
  const outside = { ...op, target: { ...op.target, itemId: '999' } };
  assert.equal(await provider.capability(outside), 'unknown');
  assert.equal(await provider.verify(outside), false);
  await assert.rejects(provider.apply(outside), /Unsupported/);
  assert.deepEqual(patches, []);
  effectiveActor = '51186335-61ee-46a1-b5af-6f7a244add04';
  await assert.rejects(provider.apply(op), /account changed/);
  effectiveActor = actor;
  effectiveArea = 'Lab\\OtherArea';
  await assert.rejects(provider.apply(op), /source changed/);
  effectiveArea = azure.area;
  assert.deepEqual(patches, []);
  assert.equal(await provider.capability(op), 'unknown');
  preview = '<p>60 minutes with extra content</p>';
  assert.equal(await provider.capability(op), 'blocked');
  preview = op.after.original;
  assert.equal(await provider.capability(op), 'direct');
  authorized = false;
  await assert.rejects(provider.apply(op), /^Error: Lifecycle provider returned HTTP 401\.$/);
  assert.deepEqual(patches, [true, true, true]);
  authorized = true;
  assert.equal(await provider.verify(op), false);
  await provider.apply(op);
  // A concurrent edit by this account can match even when our PATCH failed.
  assert.equal(await provider.verify(op, false), false);
  assert.equal(await provider.verify(op, true), true);
  editor = '51186335-61ee-46a1-b5af-6f7a244add04';
  assert.equal(await provider.verify(op, true), false);
  editor = undefined;
  assert.equal(await provider.verify(op, true), false);
  editor = actor;
  revision++;
  assert.equal(await provider.verify(op, true), false);
  assert.equal(await provider.capability(op), 'blocked');
  await assert.rejects(provider.apply(op), /source changed/);
  assert.deepEqual(patches, [true, true, true, false]);
});

test('Jira requires edit metadata and independently reads the manually changed field', async () => {
  const adf = (text: string) => ({ version: 1, type: 'doc', content: [{ type: 'paragraph',
    content: [{ type: 'text', text }] }] });
  let text = '30 minutes';
  let editable = false;
  let authorized = true;
  let historyActor = 'account-7';
  let extraChange = false;
  let sameTimestamp = false;
  let completeHistory = true;
  let lateInterference = false;
  let historyReads = 0;
  let baselineCount = 1;
  const baselineHistory = { id: 'baseline', created: '2026-12-17T10:00:00.000+0000', author: { accountId: 'other' }, items: [{ fieldId: jira.criteriaField }] };
  const fetcher: typeof fetch = async (input, options) => {
    assert.equal(options?.method, 'GET');
    const url = new URL(String(input));
    if (url.pathname.endsWith('/changelog') && text === '30 minutes') return Response.json({ startAt: 0, total: baselineCount, isLast: true, values: Array.from({ length: baselineCount }, (_, index) => ({ ...baselineHistory, id: index === 0 ? 'baseline' : 'baseline-' + index })) });
    if (url.pathname.endsWith('/changelog') && lateInterference && ++historyReads >= 3) return Response.json({ startAt: 0, total: 3, isLast: true, values: [baselineHistory,
      { id: 'new', created: '2026-12-17T10:01:00.000+0000', author: { accountId: 'account-7' }, items: [{ fieldId: jira.criteriaField }] },
      { id: 'interference', created: '2026-12-17T10:01:00.000+0000', author: { accountId: 'other' }, items: [{ fieldId: jira.criteriaField }] },
    ] });
    if (url.pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: extraChange ? 3 : 2, isLast: completeHistory, values: [baselineHistory,
      ...(extraChange ? [{ id: 'old', created: sameTimestamp ? '2026-12-17T10:00:00.000+0000' : '2026-12-17T10:00:30.000+0000', author: { accountId: 'other' }, items: [{ fieldId: jira.criteriaField }] }] : []),
      { id: 'new', created: '2026-12-17T10:01:00.000+0000', author: { accountId: historyActor }, items: [{ fieldId: jira.criteriaField }] },
    ] });
    if (url.pathname.endsWith('/myself')) return authorized
      ? Response.json({ accountId: 'account-7' }) : new Response('private response', { status: 401 });
    if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (url.pathname.endsWith('/123/editmeta')) return Response.json({
      fields: editable ? { customfield_10042: { operations: ['set'] } } : {},
    });
    return Response.json({ id: '123', key: 'LAB-2', fields: {
      project: { id: '10' }, issuetype: { subtask: false, name: 'Story' }, summary: 'Booking', status: { name: 'To Do' },
      updated: text === '30 minutes' ? '2026-12-17T10:00:00.000+0000' : '2026-12-17T10:01:00.000+0000', issuelinks: [], customfield_10042: adf(text),
    } });
  };
  const provider = await connectLifecycleUpdates({ ...jira, ids: ['123'] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  const field = provider.snapshot.items[0].fields[2];
  assert.ok(field.coverage === 'observed');
  const op = { target: { itemId: '123', fieldId: jira.criteriaField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: JSON.stringify({content: adf('60 minutes').content, type: 'doc', version: 1}, null, 2) } };
  assert.equal(await provider.capability(op), 'blocked');
  editable = true;
  assert.equal(await provider.capability(op), 'assisted');
  baselineCount = 100;
  const capacityProvider = await connectLifecycleUpdates({ ...jira, ids: ['123'] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  const capacityField = capacityProvider.snapshot.items[0].fields[2];
  assert.ok(capacityField.coverage === 'observed');
  assert.equal(capacityField.evidence.historyIds?.length, 100);
  assert.equal(await capacityProvider.capability({ ...op, before: capacityField.evidence }), 'unknown');
  baselineCount = 1;
  assert.equal(await provider.verify(op), false);
  assert.deepEqual(op.before.historyIds, ['baseline']);
  text = '60 minutes';
  assert.equal(await provider.verify(op), true);
  authorized = false;
  await assert.rejects(provider.verify(op), /^Error: Lifecycle provider returned HTTP 401\.$/);
  authorized = true;
  const { historyIds: _historyIds, ...legacyBefore } = op.before;
  assert.equal(await provider.verify({ ...op, before: legacyBefore }), false);
  assert.equal(await provider.verify({ ...op, before: { ...op.before, historyIds: ['wrong-boundary'] } }), false);
  extraChange = true;
  assert.equal(await provider.verify(op), false);
  sameTimestamp = true;
  assert.equal(await provider.verify(op), false);
  extraChange = false;
  historyActor = 'other';
  assert.equal(await provider.verify(op), false);
  historyActor = 'account-7';
  lateInterference = true;
  historyReads = 0;
  assert.equal(await provider.verify(op), false);
  lateInterference = false;
  completeHistory = false;
  assert.equal(await provider.verify(op), false);
});
