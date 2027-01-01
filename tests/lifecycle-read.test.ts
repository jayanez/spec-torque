import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { reviewLifecycleItem } from '../src/core/lifecycle-review.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { isBlank, missingFields } from '../src/web/capture-model.js';
import { azureProcess } from './azure-process.js';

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
    const process = azureProcess(input);
    if (process) return process;
    assert.equal(String(input), 'https://dev.azure.com/sandbox/' + projectId + '/_apis/wit/workitemsbatch?api-version=7.2-preview.1');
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
  assert.deepEqual(capture.items[0].fields[3], {
    id: 'Microsoft.VSTS.Common.AcceptanceCriteria', coverage: 'observed',
    evidence: { format: 'html', original: criteria, firstLine: 1, revision: { kind: 'provider', value: '7' } },
  });
});

test('criteria that Azure leaves out are empty where the type has the field, and otherwise not received', async () => {
  const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
  let answer = () => Response.json({ value: [{ referenceName: criteria, name: 'Acceptance Criteria' }] });
  let asked: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    const process = azureProcess(input);
    if (process) return process;
    if (url.pathname.includes('/workitemtypes/')) { asked.push(url.pathname); return answer(); }
    const row = (id: number, type: string) => ({ id, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': azure.area,
      'System.WorkItemType': type, 'System.Title': 'Reservas', 'System.State': 'New', 'System.Description': '<p>Texto</p>' } });
    return Response.json({ value: [row(4, 'User Story'), row(5, 'User Story'), row(6, 'Task')] });
  };
  const read = async () => {
    asked = [];
    const capture = await readLifecycleProvider({ ...azure, ids: [...azure.ids] }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, fetcher);
    return { coverage: capture.coverage, criteria: capture.items.map(item => item.fields.find(field => field.id === criteria)?.coverage) };
  };
  assert.deepEqual(await read(), { coverage: 'complete', criteria: ['absent', 'absent', undefined] });
  // One question per type, and none for a task, which has no criteria to read.
  assert.deepEqual(asked, ['/sandbox/' + projectId + '/_apis/wit/workitemtypes/User%20Story/fields']);
  // A definition that lacks the field says that it does not apply.
  answer = () => Response.json({ value: [{ referenceName: 'System.Title' }] });
  assert.deepEqual(await read(), { coverage: 'complete', criteria: ['not-applicable', 'not-applicable', undefined] });
  // A refusal or another answer never turns into "empty", nor stops the read.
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
      customfield_10042: booking ? adf : null, description: null,
    } });
  };
  const capture = await readLifecycleProvider({ ...jira, ids: [...jira.ids] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  assert.equal(capture.coverage, 'complete');
  assert.deepEqual(capture.items.map(item => [item.id, item.key, item.dependencies]),
    [['111', 'LAB-1', ['123']], ['123', 'LAB-2', []]]);
  const criteria = capture.items[0].fields[3];
  assert.ok(criteria.coverage === 'observed');
  assert.deepEqual(JSON.parse(criteria.evidence.original), adf);
  const readStory = () => readLifecycleProvider({ ...jira, ids: ['LAB-1'] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  parentOnly = true;
  const withParent = await readStory();
  assert.deepEqual(withParent.items[0].dependencies, ['123']);
  assert.deepEqual([withParent.items[0].parent, withParent.items[0].coverage], [{ coverage: 'observed', id: '456' }, 'observed']);
  unknownType = true;
  const withoutKind = await readStory();
  assert.deepEqual(withoutKind.items, []);
  assert.notEqual(withoutKind.coverage, 'complete');
});

test('Jira reads stories, bugs and tasks by their English or Spanish type name, and no other type without its level', async () => {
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
    ['LAB-3', 'requirement'], ['LAB-4', 'task'], ['LAB-5', 'task'], ['LAB-6', 'task'], ['LAB-7', 'requirement'], ['LAB-9', 'task']]);
  assert.equal(capture.coverage, 'partial');
});

/** One story that depends on another item, read from a mocked provider. `own` and `other` are what each item's description holds. */
const texts = { en: 'The system MUST NOT charge an expired booking.', es: 'El sistema NO DEBE cobrar una reserva caducada.' };
const document = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
interface Pair { type?: 'story' | 'task'; own?: object; other?: object; definition?: () => Response; language?: 'en' | 'es' }
const described = {
  'azure-devops': {
    field: 'Microsoft.VSTS.Common.AcceptanceCriteria', format: 'html', text: (text: string) => '<p>' + text + '</p>',
    with: (value: unknown) => ({ 'System.Description': value }), captured: (value: unknown) => value,
    async read({ type = 'story', own = {}, other = {}, definition = () => new Response(null, { status: 404 }), language = 'en' }: Pair, asked: string[] = []) {
      const row = (id: number, name: string, more: object, relations: object[]) => ({ id, rev: 3, relations, fields: { 'System.TeamProject': 'Lab',
        'System.AreaPath': azure.area, 'System.WorkItemType': name, 'System.Title': 'Booking', 'System.State': 'New',
        ...(name === 'Task' ? {} : { [this.field]: '<p>30 minutes</p>' }), ...more } });
      return readLifecycleProvider({ ...azure, ids: ['4', '5'], language }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, async input => {
        const url = String(input);
        if (url.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
        const process = azureProcess(url);
        if (process) return process;
        if (url.includes('/workitemtypes/')) { asked.push(decodeURIComponent(url.split('/workitemtypes/')[1])); return definition(); }
        return Response.json({ value: [
          row(4, 'User Story', own, [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'https://example.invalid/_apis/wit/workItems/5' }]),
          row(5, type === 'task' ? 'Task' : 'User Story', other, [])] });
      });
    },
  },
  'jira-cloud': {
    field: 'customfield_10042', format: 'adf-json', text: document,
    with: (value: unknown) => ({ description: value }), captured: (value: unknown) => JSON.stringify(value),
    async read({ type = 'story', own = {}, other = {}, language = 'en' }: Pair, asked: string[] = []) {
      return readLifecycleProvider({ ...jira, ids: ['4', '5'], language }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, async input => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
        const id = /\/issue\/(\d)$/.exec(url.pathname)?.[1];
        if (!id) return new Response(null, { status: 404 });
        asked.push(url.searchParams.get('fields')!);
        return Response.json({ id, key: 'LAB-' + id, fields: { project: { id: '10' }, issuetype: { name: id === '5' && type === 'task' ? 'Task' : 'Story', subtask: false },
          summary: 'Booking', status: { name: 'To Do' }, updated: '2026-12-17T10:00:00.000+0000', customfield_10042: document('30 minutes'),
          issuelinks: id === '4' ? [{ type: { name: 'Blocks' }, inwardIssue: { id: '5' } }] : [], ...(id === '4' ? own : other) } });
      });
    },
  },
} as const;

for (const provider of ['azure-devops', 'jira-cloud'] as const) {
  const source = described[provider];
  const body = (capture: SourceSnapshotV1, id = '4') => capture.items.find(item => item.id === id)?.fields.find(field => field.id === 'body');
  for (const language of ['en', 'es'] as const) {
    test(provider + ' ' + language + ' reads the description of stories and tasks as it was written', async () => {
      const value = source.text(texts[language]);
      const capture = await source.read({ type: 'task', own: source.with(value), other: source.with(value), language });
      assert.equal(capture.coverage, 'complete');
      for (const id of ['4', '5']) {
        const field = body(capture, id);
        assert.ok(field?.coverage === 'observed', 'the description of ' + id + ' is read');
        assert.equal(field.evidence.format, source.format);
        assert.equal(field.evidence.original, source.captured(value));
        // The description shares the revision of its item.
        assert.deepEqual(field.evidence.revision, capture.items.flatMap(item => item.id === id && item.fields[0].coverage === 'observed' ? [item.fields[0].evidence.revision] : [])[0]);
      }
    });
  }

  test(provider + ' keeps an empty, a missing and an unreadable description apart', async () => {
    const other = source.with(source.text('Text'));
    const empty = await source.read({ own: source.with(null), other });
    assert.deepEqual([body(empty), empty.coverage], [{ id: 'body', coverage: 'absent' }, 'complete']);
    assert.equal(isBlank(empty.items[0]), true);
    const missing = await source.read({ other });
    assert.deepEqual([body(missing), missing.items[0].coverage, missing.items[1].coverage], [{ id: 'body', coverage: 'unknown' }, 'partial', 'observed']);
    // Never called empty: it is named as text that did not arrive.
    assert.equal(isBlank(missing.items[0]), false);
    assert.deepEqual(missingFields(missing.items[0]).map(field => field.id), ['body']);
    const unreadable = await source.read({ own: source.with(source.text('x'.repeat(100_001))), other });
    assert.deepEqual([body(unreadable), unreadable.items[0].coverage], [{ id: 'body', coverage: 'unsupported' }, 'partial']);
  });

  for (const type of ['story', 'task'] as const) {
    test(provider + ' plans the same criteria update after a ' + type + ' whether descriptions hold text or are empty', async () => {
      const plan = async (external: SourceSnapshotV1) => {
        const local: SourceSnapshotV1 = { ...external, mode: 'hybrid', items: external.items.map(item => ({ ...item, fields: item.fields.map(field =>
          item.id === '4' && field.id === source.field && field.coverage === 'observed'
            ? { ...field, evidence: { ...field.evidence, original: field.evidence.original.replace('30', '60') } } : field) })) };
        return planFieldUpdates({ schemaVersion: '1.0', mode: 'hybrid', source: external.source, scope: external.scope,
          fields: [{ itemKind: 'requirement', fieldId: source.field, role: 'criteria' }], bindings: [{ itemId: '4' }] }, local, external, external,
        { accountId: 'operator', workspace: '/lab' });
      };
      const text = source.with(source.text('Text'));
      for (const other of [text, source.with(null)]) {
        const planned = await plan(await source.read({ type, own: text, other }));
        assert.deepEqual([planned.operations.length, planned.blockers], [1, []]);
      }
      // Its own missing description does not block an item. That of a predecessor does, as any other text that was not received.
      assert.equal((await plan(await source.read({ type, other: text }))).operations.length, 1);
      assert.deepEqual((await plan(await source.read({ type, own: text }))).blockers, [{ itemId: '4', reason: 'unobserved-predecessor' }]);
    });
  }

  test(provider + ' compares descriptions with a base capture, and an older base without them reports no change', async () => {
    const before = await source.read({ own: source.with(source.text('30 minutes')), other: source.with(source.text('Text')) });
    const after = await source.read({ own: source.with(source.text('60 minutes')), other: source.with(source.text('Text')) });
    assert.deepEqual(lifecycleImpact(after, before).fields, [{ itemId: '4', fieldId: 'body', state: 'changed' }]);
    const old = { ...before, items: before.items.map(item => ({ ...item, dependencies: [], fields: item.fields.filter(field => field.id !== 'body') })) };
    const impact = lifecycleImpact(after, old);
    assert.deepEqual(impact.fields.map(field => [field.itemId, field.fieldId, field.state]), [['4', 'body', 'unknown'], ['5', 'body', 'unknown']]);
    // A dependency that changed is still reported.
    assert.deepEqual(impact.dependencyChanges, [{ itemId: '4', before: [], after: ['5'] }]);
  });

  test(provider + ' reviews the wording of a description only when the profile maps it', async () => {
    const capture = await source.read({ own: source.with(source.text('The system should be fast.')), other: source.with(null) });
    const review = async (fieldId: string) => (await reviewLifecycleItem(capture, { schemaVersion: '1.0', mode: 'external-only', source: capture.source,
      scope: capture.scope, bindings: [], fields: [{ itemKind: 'requirement', fieldId, role: 'requirement' }] }, '4'));
    assert.deepEqual((await review(source.field)).coverage.map(field => field.fieldId), [source.field]);
    const mapped = await review('body');
    assert.deepEqual(mapped.coverage.map(({ fieldId, state }) => [fieldId, state]), [['body', 'reviewed']]);
    assert.notEqual(mapped.findings.length, 0);
  });
}

test('an Azure description that is left out is empty only where its type has the field, asked once per type', async () => {
  const source = described['azure-devops'];
  const asked: string[] = [];
  const capture = await source.read({ type: 'task', definition: () => Response.json({ value: [{ referenceName: 'System.Description' }] }) }, asked);
  assert.deepEqual(capture.items.map(item => item.fields.find(field => field.id === 'body')?.coverage), ['absent', 'absent']);
  assert.equal(capture.coverage, 'complete');
  assert.deepEqual(asked, ['User Story', 'Task'].map(type => type + '/fields?api-version=7.1'));
});

test('an Azure description written in Markdown is kept as Markdown', async () => {
  const source = described['azure-devops'];
  const flag = (value: unknown) => ({ 'System.Description': value });
  // Without the mark, or with a value that is not known, HTML is the default.
  for (const [declared, format] of [[flag('Markdown'), 'markdown'], [flag('markdown'), 'markdown'], [flag('html'), 'html'],
    [flag(null), 'html'], [flag('bad'), 'html'], [null, 'html'], ['bad', 'html'], [undefined, 'html']] as const) {
    const rows = { 'System.Description': '**MUST** hold' };
    const capture = await readLifecycleProvider({ ...azure, ids: ['4'] }, { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' }, async input => String(input).includes('/_apis/projects/')
      ? Response.json({ id: projectId, name: 'Lab' }) : azureProcess(input) ?? Response.json({ value: [{ id: 4, rev: 1, multilineFieldsFormat: declared,
        fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': azure.area, 'System.WorkItemType': 'User Story', 'System.Title': 'Booking', 'System.State': 'New', [source.field]: '<p>Text</p>', ...rows } }] }));
    const field = capture.items[0].fields.find(entry => entry.id === 'body');
    assert.ok(field?.coverage === 'observed', 'the description is read');
    assert.equal(field.evidence.format, format);
  }
});

test('Jira asks for the description with the item and not to confirm the history of the criteria', async () => {
  const asked: string[] = [];
  await described['jira-cloud'].read({}, asked);
  assert.equal(asked.filter(fields => fields.split(',').includes('description')).length, 2);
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
    : azureProcess(input) ?? Response.json({ value: ids.map(id => ({ id: Number(id), rev: 1, fields: { 'System.TeamProject': 'Lab',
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
  await assert.rejects(readLifecycleProvider({ ...azure, ids }, env, fetcher), { code: 'capture-too-large' });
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
    const process = azureProcess(input);
    if (process) return process;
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
  const field = provider.snapshot.items[0].fields[3];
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
  const field = provider.snapshot.items[0].fields[3];
  assert.ok(field.coverage === 'observed');
  const op = { target: { itemId: '123', fieldId: jira.criteriaField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: JSON.stringify({content: adf('60 minutes').content, type: 'doc', version: 1}, null, 2) } };
  assert.equal(await provider.capability(op), 'blocked');
  editable = true;
  assert.equal(await provider.capability(op), 'assisted');
  baselineCount = 100;
  const capacityProvider = await connectLifecycleUpdates({ ...jira, ids: ['123'] },
    { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  const capacityField = capacityProvider.snapshot.items[0].fields[3];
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
