import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { assessLifecycle, type FeatureChoice } from '../src/core/lifecycle-assessment.js';
import { formatFieldId, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { defaultProfile } from '../src/core/lifecycle-defaults.js';
import {
  assessLifecycleDrafts, checkLifecycleDraft, createLifecycleDraft, LifecycleDraftError, parseLifecycleDraft, type LifecycleDraftV1,
} from '../src/core/lifecycle-draft.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { projectLifecycle, projectPlan } from '../src/core/lifecycle-projection.js';
import { REPRO_STEPS } from '../src/core/lifecycle-provider.js';
import { SPLICE_REASONS } from '../src/core/lifecycle-splice.js';
import { LimitError } from '../src/core/limits.js';
import { applyProposal, createProposal, PreservationError } from '../src/core/refine.js';
import { written, type Format } from './lifecycle-written.js';

// An analysis records when it ran, which is the only thing that two equal ones differ in.
mock.timers.enable({ apis: ['Date'], now: 0 });

type Field = LifecycleItemV1['fields'][number];
const sources = {
  'azure-devops': { provider: 'azure-devops', origin: 'https://dev.azure.com', projectId: 'p1' },
  'jira-cloud': { provider: 'jira-cloud', origin: 'https://x.atlassian.net', projectId: '10000' },
  'github-projects': { provider: 'github-projects', origin: 'https://github.com', projectId: 'PVT_x' },
} as const;
const value = (id: string, format: SourceEvidenceV1['format'], original: string, revision = '7', firstLine = 1): Field =>
  ({ id, coverage: 'observed', evidence: { format, original, revision: { kind: 'provider', value: revision }, firstLine } });
const item = (id: string, kind: LifecycleItemV1['kind'], ...fields: Field[]): LifecycleItemV1 => ({ id, kind, coverage: 'partial', fields, dependencies: [],
  type: { name: 'Story' }, parent: { coverage: 'absent' }, links: { coverage: 'observed', entries: [] }, stateCategory: 'open', milestones: { coverage: 'unknown' } });
const capture = (provider: keyof typeof sources, ...items: LifecycleItemV1[]): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source: sources[provider], mode: 'external-only', language: 'en', capturedAt: '2026-12-31T10:00:00Z',
  revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: 'partial', items, unread: [], milestones: { coverage: 'unknown', entries: [] },
});

const english = {
  body: '# Booking\n\n## Requirements\n\n- FR-001: The system MUST answer quickly.\n- FR-002: The system MUST NOT charge a user twice & "again" 😀.\n\nUsers see their bookings.',
  plan: '# Plan\n\n## Technical context\n\nThe architecture has one service.\n\n- Phase 1: FR-001 and FR-002.',
  tasks: '# Tasks\n\n## Work\n\n- [ ] T001 Store bookings (FR-001)\n- [ ] T002 Refuse a second charge (FR-002)',
};
const spanish = {
  ...english,
  body: '# Reservas\n\n## Requisitos\n\n- RF-001: El sistema DEBE responder rápido.\n- RF-002: El sistema NO DEBE cobrar dos veces a un usuario.\n\nLos usuarios ven sus reservas.',
};
const formats = [['azure-devops', 'html'], ['jira-cloud', 'adf-json'], ['github-projects', 'markdown']] as const;
const booking = (provider: keyof typeof sources, format: Format, words = english) => capture(provider,
  item('1', 'requirement', value('body', format, written(format, words.body.split('\n\n')))),
  item('2', 'requirement', value('body', format, written(format, words.plan.split('\n\n')))),
  item('3', 'task', value('body', format, written(format, words.tasks.split('\n\n')))));
const feature: FeatureChoice = { id: '1', items: ['3'], plan: { from: 'item', itemId: '2' } };

const at = (snapshot: SourceSnapshotV1, line: string, itemId = '1', profile = defaultProfile(snapshot), nth = 0) => {
  const [document] = projectLifecycle(snapshot, profile, [itemId]);
  const found = document.content.split('\n').flatMap((text, index) => text === line ? [index + 1] : [])[nth];
  assert.ok(found, `${line} is not in ${document.content}`);
  return { itemId, path: document.path, line: found };
};
const draftOf = (snapshot: SourceSnapshotV1, before: string, after: string, nth = 0, profile = defaultProfile(snapshot)) =>
  createLifecycleDraft(snapshot, profile, at(snapshot, before, '1', profile, nth), after);
const original = (snapshot: SourceSnapshotV1, fieldId = 'body') => {
  const field = snapshot.items[0].fields.find(entry => entry.id === fieldId);
  assert.ok(field?.coverage === 'observed');
  return field.evidence.original;
};
const edited = (snapshot: SourceSnapshotV1, text: string, fieldId = 'body'): SourceSnapshotV1 => ({ ...snapshot, items: snapshot.items.map((entry, index) => index ? entry
  : { ...entry, fields: entry.fields.map(field => field.id === fieldId && field.coverage === 'observed' ? { ...field, evidence: { ...field.evidence, original: text } } : field) }) });
const refused = (code: LifecycleDraftError['code']) => (error: unknown) => error instanceof LifecycleDraftError && error.code === code;

test('a draft of each provider is bound to its place, and its projected result is the one of the edited text', async () => {
  for (const [provider, format] of formats) for (const [words, before, after] of [
    [english, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST answer [NEEDS CLARIFICATION: within what time?] & a <b.'],
    [spanish, '- RF-001: El sistema DEBE responder rápido.', '- RF-001: El sistema DEBE responder [NEEDS CLARIFICATION: ¿en cuánto tiempo?].'],
  ] as const) {
    const snapshot = booking(provider, format, words), profile = defaultProfile(snapshot);
    const draft = await draftOf(snapshot, before, after);
    assert.deepEqual([draft.source, draft.itemId, draft.fieldId, draft.format, draft.revision, draft.before, draft.after, draft.use],
      [sources[provider], '1', 'body', format, { kind: 'provider', value: '7' }, before, after, { mode: 'applicable' }]);
    assert.deepEqual(parseLifecycleDraft(JSON.stringify(draft)), draft);
    // The same words written again from nothing give the same value and the same result, identity included.
    const again = edited(snapshot, written(format, words.body.replace(before, after).split('\n\n')));
    const projected = await assessLifecycleDrafts(snapshot, profile, [feature], [draft]);
    assert.deepEqual(projected, await assessLifecycle(again, profile, [feature]), provider);
    const [now] = await assessLifecycle(snapshot, profile, [feature]);
    assert.notEqual(projected[0].assessment.id, now.assessment.id);
    assert.equal(now.assessment.findings.some(finding => finding.code === 'E1.2.unbounded-wording'), true);
    assert.equal(projected[0].assessment.findings.some(finding => finding.code === 'E1.2.unbounded-wording'), false);
    // And no draft gives the current one.
    assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [feature], []), [now]);
  }
});

test('the guard is the one of a local file: the same refusal, in both languages and every format', async () => {
  for (const [provider, format] of formats) for (const [words, before, after] of [
    [english, '- FR-002: The system MUST NOT charge a user twice & "again" 😀.', '- FR-002: The system MUST charge a user twice & "again" 😀.'],
    [english, '- FR-002: The system MUST NOT charge a user twice & "again" 😀.', '- FR-002: The system avoids a second charge.'],
    [spanish, '- RF-002: El sistema NO DEBE cobrar dos veces a un usuario.', '- RF-002: El sistema DEBE cobrar dos veces a un usuario.'],
    [spanish, '- RF-002: El sistema NO DEBE cobrar dos veces a un usuario.', '- RF-002: El sistema evita cobrar dos veces.'],
    [english, '- FR-001: The system MUST answer quickly.', '- The system MUST answer quickly.'],
    [english, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST answer in 2 seconds.'],
    [english, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST answer quickly and MUST log.'],
    [english, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST\u00a0NOT answer quickly.'],
    [english, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST answer quickly\n- x'],
    [english, '- FR-001: The system MUST answer quickly.', ' '],
  ] as const) {
    const line = words.body.split('\n').indexOf(before) + 1;
    const local = await createProposal('spec.md', words.body, line, after, '').catch((error: unknown) => error);
    assert.ok(local instanceof PreservationError, after);
    await assert.rejects(draftOf(booking(provider, format, words), before, after), (error: unknown) => error instanceof PreservationError && error.code === local.code);
  }
  // An identifier that another line of the item defines can be cited, and an unknown one cannot.
  const snapshot = booking('github-projects', 'markdown');
  assert.equal((await draftOf(snapshot, 'Users see their bookings.', 'Users see their bookings (FR-001).')).use.mode, 'applicable');
  await assert.rejects(draftOf(snapshot, 'Users see their bookings.', 'Users see their bookings (FR-001, FR-009).'), PreservationError);
  await assert.rejects(draftOf(snapshot, 'Users see their bookings.', 'x'.repeat(20_001)), LimitError);
  // The guard also reads the line as the field would hold it, where a hard space does not hide a second definition.
  await assert.rejects(draftOf(capture('azure-devops', item('1', 'requirement', value('body', 'html', '<p>FR-001: It works.</p><p>Bookings.</p>'))), 'Bookings.', '\u00a0FR-001: Bookings.'),
    (error: unknown) => error instanceof PreservationError && error.code === 'identifierDuplicate');
  // A Markdown draft gives the bytes that the same proposal gives a local file.
  const proposal = await createProposal('spec.md', english.body, 8, 'Users see & share their bookings.', '');
  const draft = await draftOf(snapshot, 'Users see their bookings.', 'Users see & share their bookings.');
  const profile = defaultProfile(snapshot);
  assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [feature], [draft]),
    await assessLifecycle(edited(snapshot, await applyProposal(english.body, proposal)), profile, [feature]));
});

test('a draft never goes to another text: a changed field, source or passage refuses it', async () => {
  const snapshot = booking('azure-devops', 'html'), profile = defaultProfile(snapshot);
  const draft = await draftOf(snapshot, 'Users see their bookings.', 'Users see all their bookings.');
  const change = (fields: (field: Field) => Field[], from = snapshot): SourceSnapshotV1 => ({ ...from, items: [{ ...from.items[0], fields: from.items[0].fields.flatMap(fields) }, ...from.items.slice(1)] });
  const evidence = (next: Partial<SourceEvidenceV1>) => change(field => field.coverage === 'observed' ? [{ ...field, evidence: { ...field.evidence, ...next } }] : [field]);
  assert.deepEqual(await checkLifecycleDraft(snapshot, profile, draft), draft);
  for (const [name, now] of Object.entries({
    revision: evidence({ revision: { kind: 'provider', value: '8' } }),
    'kind of revision': evidence({ revision: { kind: 'sha256', value: '7' } }),
    value: evidence({ original: original(snapshot) + ' ' }),
    format: evidence({ format: 'markdown' }),
    'first line': evidence({ firstLine: 2 }),
    'no field': change(() => []),
    unread: change(() => [{ id: 'body', coverage: 'forbidden' }]),
    'no item': { ...snapshot, items: snapshot.items.slice(1) },
  })) {
    await assert.rejects(checkLifecycleDraft(now, profile, draft), refused('out-of-date'), name);
    await assert.rejects(assessLifecycleDrafts(now, profile, [], [draft]), refused('out-of-date'), name);
  }
  for (const other of [{ provider: 'jira-cloud' }, { origin: 'https://x.test' }, { projectId: 'p2' }] as const) {
    await assert.rejects(checkLifecycleDraft(snapshot, profile, { ...draft, source: { ...draft.source, ...other } }), refused('source-mismatch'));
  }
  // Markdown and plain text give the same lines, and still are not the same value.
  const github = booking('github-projects', 'markdown');
  const line = await draftOf(github, 'Users see their bookings.', 'Users see bookings.');
  await assert.rejects(checkLifecycleDraft(change(field => field.coverage === 'observed' ? [{ ...field, evidence: { ...field.evidence, format: 'text' } }] : [field], github),
    defaultProfile(github), line), refused('out-of-date'));
  for (const passage of [{ startOffset: 1 }, { endOffset: 1 }, { firstLine: 1 }, { lastLine: 99 }, { pointer: '/content/0' }, { lineInBlock: 1 }]) {
    await assert.rejects(checkLifecycleDraft(snapshot, profile, { ...draft, passage: { ...draft.passage, ...passage } }), refused('out-of-date'), JSON.stringify(passage));
  }
  await assert.rejects(checkLifecycleDraft(snapshot, profile, { ...draft, before: 'Users see my bookings.' }), refused('out-of-date'));
  // What a stored draft says of itself is not trusted: the guard and its use are worked out again.
  await assert.rejects(checkLifecycleDraft(snapshot, profile, { ...draft, after: 'Users MUST see their bookings.' }), PreservationError);
  assert.deepEqual(await checkLifecycleDraft(snapshot, profile, { ...draft, use: { mode: 'copy-only', reason: 'markup' } }), draft);
  // No line, a line that no one wrote, another document and another item.
  const target = at(snapshot, 'Users see their bookings.');
  for (const wrong of [{ line: 0 }, { line: 2 }, { line: 999 }, { path: 'spec.md' }]) {
    await assert.rejects(createLifecycleDraft(snapshot, profile, { ...target, ...wrong }, 'x'), refused('no-passage'), JSON.stringify(wrong));
  }
});

test('two equal paragraphs: the draft changes the one that was chosen', async () => {
  for (const [provider, format] of formats) {
    const words = { ...english, body: 'Same text.\n\nSame text.\n\nEnd.' };
    const snapshot = booking(provider, format, words), profile = defaultProfile(snapshot);
    for (const nth of [0, 1]) {
      const draft = await draftOf(snapshot, 'Same text.', 'Other text.', nth);
      const blocks = ['Same text.', 'Same text.', 'End.'];
      blocks[nth] = 'Other text.';
      assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [feature], [draft]),
        await assessLifecycle(edited(snapshot, written(format, blocks)), profile, [feature]), `${provider} ${nth}`);
    }
  }
});

test('several drafts of a field and of other items go together, each one from the original', async () => {
  for (const [provider, format] of formats) {
    const snapshot = booking(provider, format), profile = defaultProfile(snapshot);
    const first = await draftOf(snapshot, '- FR-001: The system MUST answer quickly.', '- FR-001: The system MUST answer every request that a user sends.');
    const last = await draftOf(snapshot, 'Users see their bookings.', 'Users see bookings.');
    const plan = projectPlan(snapshot, profile, '2');
    const other = await createLifecycleDraft(snapshot, profile, { itemId: '2', path: plan.path, line: plan.content.split('\n').indexOf('The architecture has one service.') + 1 }, 'The architecture has a service.');
    const expected = edited(snapshot, written(format, english.body.replace(first.before, first.after).replace(last.before, last.after).split('\n\n')));
    const field = expected.items[1].fields[0];
    assert.ok(field.coverage === 'observed');
    expected.items = [expected.items[0], { ...expected.items[1], fields: [{ ...field, evidence: { ...field.evidence,
      original: written(format, english.plan.replace('has one service', 'has a service').split('\n\n')) } }] }, expected.items[2]];
    for (const drafts of [[first, last, other], [other, last, first]]) {
      assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [feature], drafts), await assessLifecycle(expected, profile, [feature]), provider);
    }
    await assert.rejects(assessLifecycleDrafts(snapshot, profile, [feature], [first, { ...first, after: first.before }]), refused('same-passage'));
  }
});

test('a field that is only read, an unproven format and an excerpt are only for copying; the first two can still be projected', async () => {
  const text = '<p>Steps are short.</p>', next = '<p>Steps are clear.</p>';
  const repro = capture('azure-devops', item('1', 'requirement', value('body', 'html', text), value(REPRO_STEPS, 'html', text)));
  const unproven = capture('azure-devops', item('1', 'requirement', value('body', 'html', text), { id: formatFieldId('body'), coverage: 'unknown' }));
  const excerpt = capture('azure-devops', item('1', 'requirement', value('body', 'html', text, '7', 2)));
  for (const [snapshot, nth, fieldId, reason] of [[repro, 0, 'body', undefined], [repro, 1, REPRO_STEPS, 'read-only'], [unproven, 0, 'body', 'unproven-format'], [excerpt, 0, 'body', 'excerpt']] as const) {
    const draft = await draftOf(snapshot, 'Steps are short.', 'Steps are clear.', nth);
    assert.deepEqual([draft.fieldId, draft.use], [fieldId, reason ? { mode: 'copy-only', reason } : { mode: 'applicable' }]);
    const profile = defaultProfile(snapshot);
    assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [{ id: '1' }], [draft]),
      await assessLifecycle(edited(snapshot, next, fieldId), profile, [{ id: '1' }]));
  }
});

test('a passage with formatting keeps the text for copying, gives no projected result and is still guarded', async () => {
  const body = '<p>The <b>system</b> MUST act.</p><table><tr><td>FR-001</td><td>The system MUST NOT stop.</td><td>old</td></tr></table>';
  const snapshot = capture('azure-devops', item('1', 'requirement', value('body', 'html', body))), profile = defaultProfile(snapshot);
  const bold = await draftOf(snapshot, 'The **system** MUST act.', 'The **system** MUST act now.  ');
  assert.deepEqual([bold.after, bold.use], ['The **system** MUST act now.  ', { mode: 'copy-only', reason: 'markup' }]);
  const row = await draftOf(snapshot, '| FR-001 | The system MUST NOT stop. | old |', '| FR-001 | The system MUST NOT stop. | new |');
  assert.deepEqual(row.use, { mode: 'copy-only', reason: 'table-row' });
  await assert.rejects(draftOf(snapshot, '| FR-001 | The system MUST NOT stop. | old |', '| FR-001 | The system MUST stop. | old |'), PreservationError);
  for (const draft of [bold, row]) await assert.rejects(assessLifecycleDrafts(snapshot, profile, [], [draft]), refused('not-placeable'));
  await assert.rejects(assessLifecycleDrafts(snapshot, profile, [], [{ ...bold, use: { mode: 'applicable' } }]), refused('not-placeable'));
});

test('a heading that would move another field of the item is only for copying', async () => {
  const snapshot = capture('github-projects', item('1', 'requirement', value('body', 'markdown', 'Intro.\n\nScope.\n\nEnd.'), value('criteria', 'markdown', 'It works.')));
  const profile: SourceProfileV1 = { ...defaultProfile(snapshot), fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'requirement' }, { itemKind: 'requirement', fieldId: 'criteria', role: 'criteria' }] };
  const draft = await draftOf(snapshot, 'Scope.', '## Scope', 0, profile);
  assert.deepEqual(draft.use, { mode: 'copy-only', reason: 'projection' });
  await assert.rejects(assessLifecycleDrafts(snapshot, profile, [], [draft]), refused('not-placeable'));
  const alone: SourceProfileV1 = { ...profile, fields: profile.fields.slice(0, 1) };
  assert.equal((await draftOf(snapshot, 'Scope.', '## Scope', 0, alone)).use.mode, 'applicable');
});

test('a line of a plan goes to the field of the plan, also beside a draft of the description', async () => {
  const snapshot = capture('github-projects', item('1', 'requirement', value('body', 'markdown', 'One.\n\nTwo.'), value('design', 'markdown', 'One.\n\nThree.')));
  const profile: SourceProfileV1 = { ...defaultProfile(snapshot), fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'requirement' }, { itemKind: 'requirement', fieldId: 'design', role: 'design' }] };
  const plan = await createLifecycleDraft(snapshot, profile, { itemId: '1', path: projectPlan(snapshot, profile, '1').path, line: 1 }, 'Plan.');
  assert.deepEqual([plan.fieldId, plan.use], ['design', { mode: 'applicable' }]);
  const body = await draftOf(snapshot, 'One.', 'Body.', 0, profile);
  const choice: FeatureChoice = { id: '1', plan: { from: 'item', itemId: '1' } };
  assert.deepEqual(await assessLifecycleDrafts(snapshot, profile, [choice], [plan, body]),
    await assessLifecycle(edited(edited(snapshot, 'Plan.\n\nThree.', 'design'), 'Body.\n\nTwo.'), profile, [choice]));
});

test('a draft says the line as the field will hold it', async () => {
  for (const [provider, format] of formats) {
    const snapshot = booking(provider, format), profile = defaultProfile(snapshot);
    const draft = await draftOf(snapshot, 'Users see their bookings.', 'Users  see\u00a0bookings. ');
    assert.deepEqual([draft.after, draft.use], [format === 'markdown' ? 'Users  see\u00a0bookings. ' : 'Users see bookings.', { mode: 'applicable' }]);
    assert.deepEqual(await checkLifecycleDraft(snapshot, profile, draft), draft);
  }
});

test('the contract is strict', async () => {
  const snapshot = booking('jira-cloud', 'adf-json');
  const draft = await draftOf(snapshot, 'Users see their bookings.', 'Users see bookings.');
  assert.deepEqual(draft.passage, { firstLine: 1, lastLine: 1, pointer: '/content/3', lineInBlock: 1 });
  const wrong: object[] = [{ schemaVersion: '1.1' }, { extra: 1 }, { originalHash: 'A'.repeat(64) }, { originalHash: 'a'.repeat(63) }, { after: '' }, { after: 'x'.repeat(20_001) },
    { before: 'x'.repeat(1_000_001) }, { itemId: '' }, { use: { mode: 'copy-only' } }, { use: { mode: 'copy-only', reason: 'other' } }, { use: { mode: 'applicable', reason: 'markup' } },
    { format: 'rtf' }, { source: { ...draft.source, origin: 'http://x.test' } }, { passage: { ...draft.passage, pointer: '/attrs/title' } },
    { originalHash: 'x' + 'a'.repeat(64) }, { originalHash: 'a'.repeat(64) + 'x' }, { passage: { ...draft.passage, pointer: 'x/content/1' } }, { passage: { ...draft.passage, pointer: '/content/1/text' } },
    { passage: { ...draft.passage, firstLine: 1.5 } }, { passage: { ...draft.passage, lastLine: 0 } }, { passage: { ...draft.passage, lineInBlock: 0 } },
    { passage: { ...draft.passage, firstLine: 0 } }, { passage: { ...draft.passage, startOffset: -1 } }, { passage: { ...draft.passage, x: 1 } },
    { passage: { ...draft.passage, endOffset: -1 } }, { fieldId: '' }, { revision: { kind: 'other', value: '7' } }, { use: { mode: 'copy-only', reason: 'markup', x: 1 } }];
  for (const change of wrong) assert.throws(() => parseLifecycleDraft(JSON.stringify({ ...draft, ...change })), refused('draft-invalid'), JSON.stringify(change).slice(0, 80));
  for (const reason of ['read-only', 'unproven-format', 'excerpt', ...SPLICE_REASONS] as const) {
    const kept: LifecycleDraftV1 = { ...draft, after: 'x', use: { mode: 'copy-only', reason } };
    assert.deepEqual(parseLifecycleDraft(JSON.stringify(kept)), kept);
  }
  assert.throws(() => parseLifecycleDraft('{'), refused('draft-invalid'));
  const { use: _use, ...without } = draft as LifecycleDraftV1;
  assert.throws(() => parseLifecycleDraft(JSON.stringify(without)), refused('draft-invalid'));
});

test('each refusal says what happened', () => {
  for (const [code, said] of [['draft-invalid', /^This is not a Lifecycle draft/], ['source-mismatch', /^The draft belongs to another provider, origin or project/], ['no-passage', /^This line only shapes the document/],
    ['out-of-date', /^The field changed after this draft/], ['same-passage', /^Two drafts change the same passage/], ['not-placeable', /^The draft is only for copying/]] as const) {
    assert.match(new LifecycleDraftError(code).message, said);
  }
});

test('the guard also reads the line as the field would hold it, where collapsed spaces make a question out of a quantity', async () => {
  const snapshot = capture('azure-devops', item('1', 'requirement', value('body', 'html', '<p>Answer in 5 seconds.</p>')));
  await assert.rejects(draftOf(snapshot, 'Answer in 5 seconds.', 'Answer in [NEEDS  CLARIFICATION: 5 seconds?].'),
    (error: unknown) => error instanceof PreservationError && error.code === 'quantityRemoved');
});

test('nothing that a draft reads is changed', async () => {
  for (const [provider, format] of formats) {
    const snapshot = booking(provider, format), profile = defaultProfile(snapshot), copy = structuredClone({ snapshot, profile });
    const draft = await draftOf(snapshot, 'Users see their bookings.', 'Users see bookings.'), saved = structuredClone(draft);
    await assessLifecycleDrafts(snapshot, profile, [feature], [draft]);
    assert.deepEqual([{ snapshot, profile }, draft], [copy, saved]);
  }
});
