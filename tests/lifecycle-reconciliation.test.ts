import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileField, reconcileSnapshots, type FieldObservation } from '../src/core/lifecycle-reconciliation.js';

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';

const value = (text: string): FieldObservation => ({ state: 'observed', value: text });

test('reconciliation distinguishes agreement, conflicts, and field authority', () => {
  const base = value('5');
  assert.equal(reconcileField(undefined, value('3'), value('2'), 'external').state, 'unbound');
  assert.equal(reconcileField(base, value('3'), value('2'), 'external').state, 'conflict');
  assert.equal(reconcileField(base, value('3'), value('3'), 'external').state, 'equal-change');
  assert.equal(reconcileField(base, base, base, 'external').state, 'unchanged');
  assert.deepEqual(reconcileField(base, value('3'), base, 'external'),
    { state: 'local-change', authority: 'external', proposalTo: 'external' });
  assert.deepEqual(reconcileField(base, base, value('2'), 'local'),
    { state: 'external-change', authority: 'local', proposalTo: 'local' });
  assert.equal(reconcileField(base, { state: 'unknown' }, base, 'external').state, 'unknown');
  assert.equal(reconcileField(base, { state: 'retired' }, base, 'external').state, 'retired');
});


test('snapshot reconciliation uses stable IDs and never infers retirement from omissions', () => {
  const fixture = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
  const profile = { ...parseSourceProfile(fixture('jira-profile.json')), mode: 'hybrid' as const };
  const base = { ...parseSourceSnapshot(fixture('jira-cloud-base.json')), mode: 'hybrid' as const };
  const external = parseSourceSnapshot(fixture('jira-cloud-en.json'));
  const report = reconcileSnapshots(profile, base, external, base);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, language: base.language === 'en' ? 'es' : 'en' }, base), /language and provenance/);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, origin: base.origin === 'synthetic' ? 'export' : 'synthetic' }, base), /language and provenance/);
  const ambiguous = { ...profile, bindings: ['10042', '10093'].map(itemId => ({ itemId, localPath: 'specs/booking.md' })) };
  assert.throws(() => reconcileSnapshots(ambiguous, base, external, base), /unique local path bindings/);
  const booking = report.items.find(item => item.id === '10042');
  assert.equal(booking?.key, external.items.find(item => item.id === '10042')?.key);
  assert.equal(booking?.fields.find(field => field.fieldId === 'customfield_10032')?.state, 'external-change');
  const reversed = { ...profile, bindings: [...profile.bindings].reverse(), fields: [...profile.fields].reverse() };
  assert.deepEqual(reconcileSnapshots(reversed, base, external, base), report);
  const omitted = { ...external, coverage: 'partial' as const, items: external.items.filter(item => item.id !== '10042') };
  assert.equal(reconcileSnapshots(profile, base, omitted, base).items[0].fields
    .find(field => field.fieldId === 'customfield_10032')?.state, 'unknown');
  assert.throws(() => reconcileSnapshots(profile, base, omitted, base, { itemId: '10042', fieldId: 'customfield_10032' }), /Retirement requires/);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, scope: 'different' }, base), /profile-scope-mismatch/);
});


test('field update plans retain the exact values, scope, and account and have deterministic digests', async () => {
  const fixture = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
  const profile = { ...parseSourceProfile(fixture('jira-profile.json')), mode: 'hybrid' as const };
  const common = parseSourceSnapshot(fixture('jira-cloud-base.json'));
  const local = { ...parseSourceSnapshot(fixture('jira-cloud-en.json')), mode: 'hybrid' as const };
  const context = { accountId: 'lab-operator', workspace: '/lab' };
  const blocked = await planFieldUpdates(profile, local, common, common, context);
  assert.ok(blocked.blockers.some(blocker => blocker.itemId === '10093' && blocker.reason === 'unknown'));
  assert.ok(blocked.blockers.some(blocker => blocker.itemId === '10042' && blocker.reason === 'unobserved-predecessor'));
  assert.equal(blocked.operations.some(op => op.target.itemId === '10042'), false);
  profile.bindings = profile.bindings.filter(binding => binding.itemId === '10042');
  const unmapped = await planFieldUpdates(profile, local, common, common, context);
  assert.ok(unmapped.blockers.some(blocker => blocker.reason === 'unobserved-predecessor'));
  for (const snapshot of [common, local]) {
    const child = snapshot.items.find(item => item.id === '10042')!;
    child.dependencies = child.dependencies.filter(id => id !== '10093');
  }
  const plan = await planFieldUpdates(profile, local, common, common, context);
  const op = plan.operations.find(entry => entry.target.fieldId === 'customfield_10032');
  assert.equal(op?.target.itemId, '10042');
  assert.equal(op?.target.destination, 'external');
  assert.equal(op?.proposalTo, 'external');
  assert.equal(op?.mode, 'unknown');
  assert.match(op?.before.original ?? '', /30 minutes/);
  assert.match(op?.after.original ?? '', /60 minutes/);
  const reordered = { ...profile, fields: [...profile.fields].reverse(), bindings: [...profile.bindings].reverse() };
  assert.deepEqual(await planFieldUpdates(reordered, local, common, common, context), plan);
  for (const changed of [{ ...context, accountId: 'other-operator' }, { ...context, workspace: '/another-lab' }]) {
    assert.notEqual((await planFieldUpdates(profile, local, common, common, changed)).digest, plan.digest);
  }
  assert.equal((await planFieldUpdates(profile, local, local, common, context)).operations.length, 0);
  const withParent = (snapshot: typeof common) => {
    const child = snapshot.items.find(item => item.id === '10042')!;
    return { ...snapshot, items: [
      { ...child, dependencies: ['parent'] },
      { ...child, id: 'parent', dependencies: [] },
    ] };
  };
  const full = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withParent(local), withParent(common), withParent(common), context);
  const updatedChild = full.operations.find(operation => operation.target.itemId === '10042');
  const parentOps = full.operations.filter(operation => operation.target.itemId === 'parent');
  assert.ok(parentOps.length && updatedChild);
  assert.deepEqual(updatedChild.dependencies, parentOps.map(operation => operation.id));
  const missingParent = withParent(common);
  missingParent.items = missingParent.items.filter(item => item.id !== 'parent');
  const withUnmappedParent = (snapshot: typeof common) => {
    const capture = withParent(snapshot);
    const parent = capture.items.find(item => item.id === 'parent')!;
    parent.kind = 'decision';
    return capture;
  };
  const absentPlan = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withUnmappedParent(local), missingParent, withUnmappedParent(common), context);
  assert.equal(absentPlan.operations.length, 0);
  assert.ok(absentPlan.blockers.some(blocker => blocker.itemId === '10042' && blocker.reason === 'unobserved-predecessor'));
  const noLocalTarget = await planFieldUpdates(profile, { ...common, mode: 'hybrid' }, local, common, context);
  assert.ok(noLocalTarget.blockers.some(blocker => blocker.reason === 'missing-local-path'));
  assert.equal(noLocalTarget.operations.some(operation => operation.target.destination === 'local'), false);
  const cyclic = withParent(common);
  cyclic.items.find(item => item.id === 'parent')!.dependencies = ['10042'];
  const cyclePlan = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withParent(local), cyclic, cyclic, context);
  assert.deepEqual(cyclePlan.operations, []);
  assert.deepEqual(cyclePlan.blockers.map(blocker => blocker.reason), ['unresolved-predecessor', 'unresolved-predecessor']);
});

const fixtureText = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
type Json = any;
const parse = (capture: Json) => parseSourceSnapshot(JSON.stringify(capture));
const criteria = 'customfield_10032';
const retirement = { itemId: '10042', fieldId: criteria };

/** One Jira story: a common 1.0 capture, the same values in the local files, and a profile bound to it. */
function story() {
  const capture: Json = JSON.parse(fixtureText('jira-cloud-base.json'));
  const booking = capture.items.find((item: Json) => item.id === '10042');
  booking.dependencies = [];
  capture.items = [booking];
  const profile = { ...parseSourceProfile(fixtureText('jira-profile.json')), mode: 'hybrid' as const,
    bindings: [{ itemId: '10042' }] };
  const change = (edit: (item: Json, copy: Json) => void = () => {}) => {
    const copy = structuredClone(capture);
    edit(copy.items[0], copy);
    return parse(copy);
  };
  const local = (edit: (item: Json) => void = () => {}) => change((item, copy) => { copy.mode = 'hybrid'; edit(item); });
  return { profile, common: change(), local, change };
}
const fieldOf = (item: Json, id = criteria) => item.fields.find((field: Json) => field.id === id);
const setCoverage = (coverage: string) => (item: Json) => {
  item.fields = item.fields.map((field: Json) => field.id === criteria ? { id: criteria, coverage } : field);
  if (coverage !== 'absent') item.coverage = 'partial';
};
const setValue = (text: string) => (item: Json) => { fieldOf(item).evidence.original = text; };
const stateOf = (report: ReturnType<typeof reconcileSnapshots>, id = criteria) =>
  report.items[0].fields.find(field => field.fieldId === id)?.state;
/** The capture as 1.1, where `forbidden` exists. */
const asVersion11 = (edit: (item: Json) => void = () => {}) => (item: Json, copy: Json) => {
  copy.schemaVersion = '1.1';
  copy.unread = [];
  copy.milestones = { coverage: 'unknown', entries: [] };
  for (const entry of copy.items) {
    Object.assign(entry, { type: { name: 'Story' }, parent: { coverage: 'unknown' }, links: { coverage: 'unknown', entries: [] },
      stateCategory: 'unknown', milestones: { coverage: 'unknown' } });
    if (entry.coverage === 'observed') entry.coverage = 'partial';
  }
  edit(item);
};
const context = { accountId: 'lab-operator', workspace: '/lab' };

test('a first binding compares without a baseline, and leaves unread fields unknown', () => {
  const { profile, local, change } = story();
  // The sides differ in one field and agree in the other: with either side as the baseline, neither would stay unbound.
  const edited = local(setValue('3'));
  const report = reconcileSnapshots(profile, edited, change());
  assert.deepEqual(report.items[0].fields, [
    { fieldId: criteria, state: 'unbound', authority: 'external' },
    { fieldId: 'state', state: 'unbound', authority: 'external' },
  ]);
  assert.equal(report.revisions.base, undefined);
  const unread = change(setCoverage('unknown'));
  for (const sides of [[edited, unread], [local(setCoverage('unknown')), change()]] as const) {
    const partial = reconcileSnapshots(profile, ...sides);
    assert.equal(stateOf(partial), 'unknown');
    assert.equal(stateOf(partial, 'state'), 'unbound');
  }
});

test('the CLI compares a first binding without a baseline, and plans nothing from it', t => {
  const directory = mkdtempSync(join(tmpdir(), 'st-first-binding-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { profile, local, change } = story();
  const write = (name: string, data: unknown) => writeFileSync(join(directory, name), JSON.stringify(data));
  write('profile.json', profile);
  write('local.json', local(setValue('3')));
  const run = (...extra: string[]) => spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'),
    'lifecycle-reconcile', 'local.json', 'external.json', '--profile', 'profile.json', '--first-binding', ...extra],
  { cwd: directory, encoding: 'utf8' });
  for (const [external, expected] of [[change(), 'unbound'], [change(setCoverage('unknown')), 'unknown']] as const) {
    write('external.json', external);
    const compared = run();
    assert.equal(compared.status, 0, compared.stderr);
    const report = JSON.parse(compared.stdout);
    assert.deepEqual(report.items[0].fields.map((field: Json) => [field.fieldId, field.state]),
      [[criteria, expected], ['state', 'unbound']]);
    assert.ok(!('base' in report.revisions), compared.stdout);
    const refused = run('--plan-for', 'lab-operator');
    assert.equal(refused.status, 1, refused.stderr);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, /lifecycle-reconcile --help/);
  }
});

test('missing access is its own state, ahead of unknown, on every side', () => {
  const base = value('5');
  const forbidden: FieldObservation = { state: 'forbidden' };
  for (const authority of ['local', 'external'] as const) {
    assert.deepEqual(reconcileField(base, base, forbidden, authority), { state: 'forbidden', authority });
    assert.deepEqual(reconcileField(base, forbidden, base, authority), { state: 'forbidden', authority });
    assert.deepEqual(reconcileField(forbidden, base, base, authority), { state: 'forbidden', authority });
    assert.deepEqual(reconcileField(undefined, base, forbidden, authority), { state: 'forbidden', authority });
    assert.deepEqual(reconcileField(base, { state: 'unknown' }, forbidden, authority), { state: 'forbidden', authority });
    assert.deepEqual(reconcileField(base, { state: 'retired' }, forbidden, authority), { state: 'forbidden', authority });
  }
});

test('a permission loss blocks the operation with its own reason', async () => {
  const { profile, common, local, change } = story();
  const edited = local(setValue('3'));
  const lost = change(asVersion11(setCoverage('forbidden')));
  assert.equal(stateOf(reconcileSnapshots(profile, edited, lost, common)), 'forbidden');
  const plan = await planFieldUpdates(profile, edited, lost, common, context);
  assert.deepEqual(plan.blockers, [{ itemId: '10042', fieldId: criteria, reason: 'forbidden' }]);
  assert.deepEqual(plan.operations, []);
  const unread = change(setCoverage('unknown'));
  assert.equal(stateOf(reconcileSnapshots(profile, edited, unread, common)), 'unknown');
  // Without the access of a different format comparison, it stays missing access.
  const reformatted = local(item => { fieldOf(item).evidence.format = 'markdown'; });
  assert.equal(stateOf(reconcileSnapshots(profile, reformatted, lost, common)), 'forbidden');
});

test('a retirement needs a field recorded as empty: a Jira capture without the item proves nothing', () => {
  const { profile, common, local, change } = story();
  const current = local();
  const confirm = (external: ReturnType<typeof change>) =>
    stateOf(reconcileSnapshots(profile, current, external, common, retirement));
  for (const external of [
    change(asVersion11(setCoverage('forbidden'))),
    change(setCoverage('unknown')),
    change(setCoverage('unsupported')),
    change(asVersion11(setCoverage('not-applicable'))),
    change((item, copy) => { item.fields = item.fields.filter((field: Json) => field.id !== criteria); copy.coverage = 'partial'; }),
    change((_item, copy) => { copy.items = []; copy.coverage = 'partial'; }),
    change((_item, copy) => { copy.items = []; copy.coverage = 'unknown'; }),
  ]) assert.throws(() => confirm(external), /Retirement requires/);
  assert.equal(confirm(change(setCoverage('absent'))), 'retired');
  // Complete only says that every requested ID arrived: the item may simply not have been requested.
  assert.throws(() => confirm(change((_item, copy) => { copy.items = []; copy.coverage = 'complete'; })), /Retirement requires/);
});

test('only an unfiltered GitHub Project capture proves a retirement by leaving the item out', () => {
  const confirm = (scope: string, coverage: string, provider = 'github-projects') => {
    const capture: Json = JSON.parse(fixtureText('github-projects-en-1.1.json'));
    const card = capture.items.find((item: Json) => item.id === 'PVTI_booking');
    card.dependencies = [];
    Object.assign(capture, { mode: 'hybrid', scope, items: [card], unread: [] });
    capture.source.provider = provider;
    const profile = parseSourceProfile(JSON.stringify({ schemaVersion: '1.0', mode: 'hybrid', source: capture.source, scope,
      fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'criteria' }], bindings: [{ itemId: 'PVTI_booking' }] }));
    const common = parse(capture);
    return stateOf(reconcileSnapshots(profile, common, parse({ ...capture, items: [], coverage }), common,
      { itemId: 'PVTI_booking', fieldId: 'body' }), 'body');
  };
  assert.equal(confirm('octocat#3', 'complete'), 'retired');
  assert.throws(() => confirm('octocat#3', 'partial'), /Retirement requires/);
  // A closed card is missing from a filtered read without being gone.
  assert.throws(() => confirm('octocat#3 is:open', 'complete'), /Retirement requires/);
  assert.throws(() => confirm('booking-and-billing', 'complete'), /Retirement requires/);
  assert.throws(() => confirm('octocat#3', 'complete', 'azure-devops'), /Retirement requires/);
});

test('a redacted card is missing access, not another kind of item', async () => {
  const capture: Json = JSON.parse(fixtureText('github-projects-en-1.1.json'));
  const card = capture.items.find((item: Json) => item.id === 'PVTI_booking');
  card.dependencies = [];
  capture.items = [card];
  capture.mode = 'hybrid';
  const common = parse(capture);
  const profile = parseSourceProfile(JSON.stringify({ schemaVersion: '1.0', mode: 'hybrid', source: capture.source,
    scope: capture.scope, fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'criteria' },
      { itemKind: 'requirement', fieldId: 'state', role: 'state' }], bindings: [{ itemId: 'PVTI_booking' }] }));
  const hidden = structuredClone(capture);
  Object.assign(hidden.items[0], { kind: 'task', coverage: 'unknown', key: undefined, type: { name: 'REDACTED' },
    fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }],
    parent: { coverage: 'forbidden' }, milestones: { coverage: 'forbidden' }, stateCategory: 'unknown' });
  const report = reconcileSnapshots(profile, common, parse(hidden), common);
  assert.equal(report.items[0].coverage, 'mapped');
  // `state` is not listed on the redacted card: nothing of it was read.
  assert.deepEqual(report.items[0].fields.map(field => field.state), ['forbidden', 'forbidden']);
  assert.throws(() => reconcileSnapshots(profile, common, parse(hidden), common,
    { itemId: 'PVTI_booking', fieldId: 'body' }), /Retirement requires/);
  // With no other capture to say what it is, the item itself is what cannot be read.
  const alone = await planFieldUpdates(profile, parse(hidden), parse(hidden), parse(hidden), context);
  assert.deepEqual(alone.blockers, [{ itemId: 'PVTI_booking', reason: 'forbidden' }]);
});

test('only a GitHub card is redacted as a whole', () => {
  const { profile, common, local, change } = story();
  const hidden = change(asVersion11(item => { Object.assign(item, { coverage: 'unknown', fields: [{ id: criteria, coverage: 'forbidden' }] }); }));
  const report = reconcileSnapshots(profile, local(), hidden, common);
  assert.equal(stateOf(report), 'forbidden');
  // Jira says nothing about a field that it did not list.
  assert.equal(stateOf(report, 'state'), 'unknown');
});

test('second edits, equal edits, moved keys and missing IDs keep their own states in any input order', async () => {
  const { profile, common, local, change } = story();
  const withValue = (text: string) => ({ local: local(setValue(text)), external: change(setValue(text)) });
  const five = withValue('5');
  const state = (localText: string, externalText: string) => stateOf(reconcileSnapshots(profile,
    withValue(localText).local, withValue(externalText).external, five.external));
  assert.equal(state('3', '2'), 'conflict');
  assert.equal(state('3', '3'), 'equal-change');
  assert.equal(state('5', '5'), 'unchanged');
  assert.equal(state('3', '5'), 'local-change');
  assert.equal(state('5', '2'), 'external-change');

  const moved = change(item => { item.key = 'MOVED-7'; });
  const report = reconcileSnapshots(profile, local(), moved, common);
  assert.equal(report.items[0].key, 'MOVED-7');
  assert.equal(stateOf(report), 'unchanged');

  const gone = change((_item, copy) => { copy.items = []; copy.coverage = 'partial'; });
  assert.equal(stateOf(reconcileSnapshots(profile, local(), gone, common)), 'unknown');

  const shuffle = (snapshot: ReturnType<typeof change>) => ({ ...snapshot,
    items: [...snapshot.items].reverse().map(item =>
      ({ ...item, fields: [...item.fields].reverse(), dependencies: [...item.dependencies].reverse() })) });
  const full = { ...parseSourceProfile(fixtureText('jira-profile.json')), mode: 'hybrid' as const };
  const capture: Json = JSON.parse(fixtureText('jira-cloud-base.json'));
  const everyLocal = parse({ ...capture, mode: 'hybrid' });
  const lost: Json = structuredClone(capture);
  asVersion11(setCoverage('forbidden'))(lost.items[0], lost);
  const reversed = { ...full, bindings: [...full.bindings].reverse(), fields: [...full.fields].reverse() };
  const expected = await planFieldUpdates(full, everyLocal, parse(lost), parse(capture), context);
  assert.ok(expected.blockers.some(blocker => blocker.reason === 'forbidden'), 'no forbidden blocker');
  assert.deepEqual(await planFieldUpdates(reversed, shuffle(everyLocal), shuffle(parse(lost)), shuffle(parse(capture)), context), expected);

  // An update that waits for those of two predecessors: the order in which a capture lists them must not reach the plan.
  const readable: Json = structuredClone(capture);
  const byId = (copy: Json, id: string) => copy.items.find((item: Json) => item.id === id);
  Object.assign(byId(readable, '10093'), { coverage: 'observed', fields: structuredClone(byId(readable, '10043').fields) });
  const edits: Json = structuredClone(readable);
  edits.mode = 'hybrid';
  for (const id of ['10042', '10043', '10093']) fieldOf(byId(edits, id)).evidence.original = '3';
  const criteriaOnly = { ...full, fields: full.fields.filter(field => field.fieldId === criteria) };
  const ordered = await planFieldUpdates(criteriaOnly, parse(edits), parse(readable), parse(readable), context);
  assert.equal(ordered.operations.find(operation => operation.target.itemId === '10042')?.dependencies.length, 2);
  assert.deepEqual(await planFieldUpdates(criteriaOnly, shuffle(parse(edits)), shuffle(parse(readable)), shuffle(parse(readable)), context), ordered);
});

test('a 1.0 capture against a 1.1 one reports nothing new as changed', () => {
  const { profile, common, local, change } = story();
  const report = reconcileSnapshots(profile, local(), change(asVersion11()), common);
  assert.deepEqual(report.items[0].fields.map(field => field.state), ['unchanged', 'unchanged']);
});

test('the CLI says why missing access blocks, in the language of the capture', t => {
  const directory = mkdtempSync(join(tmpdir(), 'st-reconcile-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { profile, common, local, change } = story();
  for (const [language, message] of [
    ['en', /"10042" · "customfield_10032": No access: a capture records no permission to read it\. Restore access and capture again\./],
    ['es', /"10042" · "customfield_10032": Sin acceso: una captura indica que no había permiso para leerlo\. Recupera el acceso y vuelve a capturar\./],
  ] as const) {
    const files = { 'profile.json': profile, 'base.json': { ...common, language }, 'local.json': { ...local(), language },
      'external.json': { ...change(asVersion11(setCoverage('forbidden'))), language } };
    for (const [name, data] of Object.entries(files)) writeFileSync(join(directory, name), JSON.stringify(data));
    for (const extra of [[], ['--plan-for', 'lab-operator']]) {
      const run = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'lifecycle-reconcile',
        'local.json', 'external.json', '--profile', 'profile.json', '--base-snapshot', 'base.json', ...extra],
      { cwd: directory, encoding: 'utf8' });
      assert.equal(run.status, 0, run.stderr);
      assert.match(run.stderr, message);
      JSON.parse(run.stdout);
    }
    // A forbidden field has no operation to select: the reason is still said before the refusal.
    const refused = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'lifecycle-reconcile',
      'local.json', 'external.json', '--profile', 'profile.json', '--base-snapshot', 'base.json', '--plan-for', 'lab-operator',
      '--select-operation', JSON.stringify(['10042', criteria])], { cwd: directory, encoding: 'utf8' });
    assert.equal(refused.status, 1, refused.stderr);
    assert.match(refused.stderr, message);
  }
});
