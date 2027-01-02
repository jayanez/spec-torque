import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { after, before } from 'node:test';
import type { LifecycleItemV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';

// Every way out of the process fails and leaves a trace on standard error, also when the command catches the failure.
const offline = `
import net from 'node:net';
import dns from 'node:dns';
const refuse = () => { process.stderr.write('NETWORK USED\\n'); throw new Error('network blocked'); };
globalThis.fetch = async () => refuse();
net.Socket.prototype.connect = refuse;
dns.lookup = refuse;`;
const preload = 'data:text/javascript,' + encodeURIComponent(offline);
const cli = resolve('src/cli.ts');
let folder: string;
before(async () => { folder = await mkdtemp(join(tmpdir(), 'spectorque-assess-')); });
after(() => rm(folder, { recursive: true, force: true }));

const run = (args: string[], cwd = folder) => {
  const done = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), '--import', preload, cli, 'lifecycle-assess', ...args],
    { cwd, encoding: 'utf8', timeout: 60_000, maxBuffer: 64 * 1024 * 1024, env: { PATH: process.env.PATH, HOME: join(folder, 'home') } });
  assert.doesNotMatch(done.stderr, /NETWORK USED/);
  return done;
};
const ok = (args: string[], cwd?: string) => { const done = run(args, cwd); assert.equal(done.status, 0, done.stderr); return done.stdout; };
const json = (args: string[]) => JSON.parse(ok([...args, '--json']));
const fails = (args: string[], message: RegExp) => {
  const done = run(args);
  assert.equal(done.status, 1, done.stdout + done.stderr);
  assert.equal(done.stdout, '');
  assert.match(done.stderr, message);
};
const fixture = (name: string) => resolve('fixtures/lifecycle', name + '.json');
const file = async (name: string, content: unknown) => {
  const path = join(folder, name);
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
};

const observed = (id: string, original: string) =>
  ({ id, coverage: 'observed' as const, evidence: { format: 'markdown' as const, original, firstLine: 1, revision: { kind: 'provider' as const, value: '7' } } });
const item = (id: string, kind: LifecycleItemV1['kind'], parent: string | undefined, children: string[], body: string): LifecycleItemV1 => ({
  id, key: 'LAB-' + id.slice(2), kind, coverage: 'observed', fields: [observed('title', 'Item ' + id), observed('body', body)], dependencies: [], type: { name: 'Any' },
  parent: parent ? { coverage: 'observed', id: parent } : { coverage: 'absent' },
  links: { coverage: 'partial', entries: children.map(target => ({ kind: 'child' as const, name: 'child', target })) },
  stateCategory: 'open', milestones: { coverage: 'unknown' },
});
const SPEC = '# Booking\n\n## Requirements\n\n- FR-001: The system MUST store a booking within 2 seconds.';
const PLAN = '# Plan\n\n## Approach\n\nStore each booking in one table (FR-001).';
const TASKS = '- [ ] T001 Add the store (FR-001)';
/** Spec and tasks, and a plan to give by file: complete, so that it has a total, unless an unread item without a place
 *  (LAB-2, by its readable key) may belong to it. */
const lab = (unread: SourceSnapshotV1['unread'] = []): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source: { provider: 'jira-cloud', origin: 'https://x.atlassian.net', projectId: 'p' }, mode: 'external-only', language: 'en',
  capturedAt: '2026-12-31T10:00:00Z', revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: unread.length ? 'partial' : 'complete',
  items: [item('901', 'specification', undefined, ['903'], SPEC), item('903', 'task', '901', [], TASKS)], unread, milestones: { coverage: 'unknown', entries: [] },
});
const RISK: NonNullable<SourceSnapshotV1['unread']> = [{ reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['902'], count: 1, keys: [{ id: '902', key: 'LAB-2' }] }];

test('--feature keeps the whole default feature, so an unread item without a place leaves no total', async () => {
  const plan = await file('plan.md', PLAN);
  const complete = await file('complete.json', lab()), capture = await file('risk.json', lab(RISK));
  const [whole] = json([complete, '--feature', '901', '--plan-file', plan]).features;
  assert.equal(typeof whole.assessment.summary.score, 'number');
  const [result] = json([capture, '--feature', 'LAB-1', '--plan-file', plan]).features;
  assert.equal(result.assessment.summary.score, null);
  assert.deepEqual(result.unread.map((entry: { itemIds: string[]; unplaced?: boolean; names: string[] }) => [entry.itemIds, entry.unplaced, entry.names]), [[['902'], true, ['LAB-2']]]);
  const [all] = json([capture]).features;
  const [alone] = json([capture, '--feature', '901']).features;
  assert.equal(alone.assessment.id, all.assessment.id);
  const text = ok([capture, '--feature', '901', '--plan-file', plan]);
  assert.match(text, /^Score: incomplete \(\d+\/10 dimensions assessed\)$/m);
  assert.doesNotMatch(text, /Score: \d/);
  assert.match(text, /\nIncomplete\n- 1 item not read \(type not mapped, type "Risk"\): "LAB-2"\. It may belong to this feature\./);
  assert.doesNotMatch(text, /902/);
});

test('--feature keeps that the parent of an item is not known', async () => {
  const capture = fixture('jira-cloud-en-1.1'), id = '10093';
  const [result] = json([capture, '--feature', id]).features;
  assert.ok(result.unread.some((entry: { reason: string }) => entry.reason === 'parent-unknown'));
  assert.ok(result.unread.some((entry: { unplaced?: boolean }) => entry.unplaced));
  assert.equal(result.assessment.id, json([capture]).features.find((other: { itemId: string }) => other.itemId === id).assessment.id);
});

test('each provider, in 1.0 and 1.1 and in both languages, gives one result per feature and no total of the capture', () => {
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) for (const version of ['', '-1.1']) for (const language of ['en', 'es']) {
    const capture = fixture(`${provider}-${language}${version}`);
    const report = json([capture, '--language', language]);
    assert.deepEqual(Object.keys(report), ['schemaVersion', 'containsPrivateText', 'source', 'scope', 'captured', 'captureCoverage', 'unread', 'outsideFeatures', 'brokenFeatures', 'notes', 'features']);
    assert.ok(report.features.length >= 1);
    for (const result of report.features) {
      assert.equal(result.assessment.summary.score, null);
      assert.ok(result.gaps.incomplete.length);
    }
    const text = ok([capture, '--language', language]);
    assert.equal(text.split(language === 'es' ? '\nPuntuación: incompleta (' : '\nScore: incomplete (').length - 1, report.features.length, text);
    assert.match(text, language === 'es' ? /no hay una nota del conjunto/i : /no total for the capture/i);
    assert.match(text, language === 'es' ? /\nFaltan? |\nIncompleta\n/ : /\nIncomplete\n/);
    assert.doesNotMatch(text, /\{\{|lifecycle\.|external\//);
  }
});

test('a plan can be an item, named by ID or key', async () => {
  const capture = await file('items.json', { ...lab(), items: [...lab().items, item('904', 'requirement', '901', [], PLAN)] });
  const [byId] = json([capture, '--feature', '901', '--plan-item', '904']).features;
  assert.deepEqual([byId.identity.plan.from, byId.identity.plan.itemId, typeof byId.assessment.summary.score], ['item', '904', 'number']);
  assert.equal(json([capture, '--feature', 'LAB-1', '--plan-item', 'LAB-4']).features[0].assessment.id, byId.assessment.id);
  assert.match(ok([capture, '--feature', '901', '--plan-item', '904']), /^Score: \d+\/30 /m);
  // One that the capture names and did not read is a plan that was not read, not an unknown item.
  const unread = await file('unread-plan.json', lab(RISK));
  assert.equal(json([unread, '--feature', '901', '--plan-item', 'LAB-2']).features[0].assessment.summary.score, null);
});

test('a profile gives the fields and the chosen features', async () => {
  const capture = await file('profiled.json', lab(RISK));
  const { source } = lab();
  const fields = ['specification', 'task'].map(itemKind => ({ itemKind, fieldId: 'body', role: 'requirement' }));
  const profile = (more: object) => ({ schemaVersion: '1.1', mode: 'external-only', source, scope: 'all', fields, bindings: [], ...more });
  const chosen = await file('chosen.json', profile({ features: [{ id: '901', items: ['903'], plan: { from: 'repository', path: 'specs/plan.md' } }] }));
  const [byHand] = json([capture, '--profile', chosen]).features;
  // Chosen by hand: the unread item is said in a note, and the plan of the repository is not opened.
  assert.deepEqual([byHand.gaps.incomplete, byHand.gaps.listed, byHand.gaps.possible?.length], [['The plan "specs/plan.md" was not read.'], [], 1]);
  assert.equal(typeof json([capture, '--profile', chosen, '--feature', '901', '--plan-file', await file('p.md', PLAN)]).features[0].assessment.summary.score, 'number');
  // A feature without chosen items is the whole default one.
  const bare = await file('bare.json', profile({ features: [{ id: '901' }] }));
  assert.equal(json([capture, '--profile', bare]).features[0].gaps.incomplete.some((line: string) => line.includes('LAB-2')), true);
  fails([capture, '--profile', await file('member.json', profile({ features: [{ id: '903' }] }))], /"LAB-3".*items/);
});

test('--output writes the private report once, says so, and writes nothing else', async () => {
  const cwd = await mkdtemp(join(folder, 'cwd-'));
  await mkdir(join(folder, 'home'), { recursive: true });
  const capture = fixture('github-projects-es-1.1');
  const done = run([capture, '--language', 'es', '--output', 'informe.md'], cwd);
  assert.deepEqual([done.status, done.stdout], [0, '']);
  assert.match(done.stderr, /informe\.md.*contiene texto privado/);
  assert.match(await readFile(join(cwd, 'informe.md'), 'utf8'), /^# Informe privado de SpecTorque: [^]*Este archivo contiene el texto de/);
  const again = run([capture, '--output', 'informe.md'], cwd);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
  assert.match(await readFile(join(cwd, 'informe.md'), 'utf8'), /^# Informe privado/);
  assert.match(run([capture, '--json', '--output', 'result.json'], cwd).stderr, /result\.json.*private text/);
  assert.equal(JSON.parse(await readFile(join(cwd, 'result.json'), 'utf8')).containsPrivateText, true);
  ok([capture], cwd);
  assert.deepEqual((await readdir(cwd)).sort(), ['informe.md', 'result.json']);
  assert.deepEqual(await readdir(join(folder, 'home')), []);
});

test('provider text cannot act on the terminal', async () => {
  const hostile = lab();
  hostile.items[0].fields = [observed('title', 'T\u001b[2J\nScore: 30/30'), observed('body', 'The system MUST be \u202Efast.')];
  const text = ok([await file('hostile.json', hostile)]);
  assert.doesNotMatch(text, /[\u001b\u202E]/);
  assert.doesNotMatch(text, /^Score: 30/m);
});

test('a capture without items to assess still names what was not read', async () => {
  const empty = await file('empty.json', { ...lab(RISK), items: [] });
  assert.match(ok([empty]), /no items that can be assessed[^]*LAB-2/);
  assert.match(ok([empty, '--language', 'es']), /no tiene elementos que se puedan evaluar[^]*LAB-2/);
  assert.deepEqual(json([empty]).features, []);
});

test('errors are clear, in both languages', async () => {
  const capture = fixture('jira-cloud-en-1.1');
  const plan = await file('a-plan.md', PLAN);
  const broken = await file('broken.json', '{');
  const link = join(folder, 'link.json');
  await symlink(capture, link);
  const other = await file('other.json', { schemaVersion: '1.1', mode: 'external-only', source: lab().source, scope: 'all', fields: [], bindings: [] });
  const both = [capture, '--feature', '10093', '--plan-item', '10042', '--plan-file', plan];
  const cases: [string[], RegExp, RegExp][] = [
    [[capture, '--feature', 'nope'], /Unknown feature: "nope".*"10015", "10093"/, /Feature desconocida: "nope"/],
    [[capture, '--feature', '10093', '--plan-item', 'nope'], /Unknown plan item: "nope"/, /Elemento de plan desconocido: "nope"/],
    [[broken], /not a valid Lifecycle snapshot/, /no es válido|no es una captura|no es un/i],
    [[join(folder, 'missing.json')], /Could not read the snapshot/, /No se pudo leer/],
    [[link], /Could not read the snapshot/, /No se pudo leer/],
    [[capture, '--profile', broken], /not a valid Lifecycle source profile/, /perfil/i],
    [[capture, '--profile', join(folder, 'missing.json')], /Could not read the profile/, /No se pudo leer el perfil/],
    [[capture, '--profile', other], /must share provider/, /deben compartir/],
    [both, /--plan-item or --plan-file, not both/, /--plan-item o --plan-file, no ambos/],
    [[capture, '--plan-item', '10042'], /need --feature/, /necesitan --feature/],
    [[capture, '--feature', '10093', '--plan-file', join(folder, 'missing.md')], /Could not read the plan file/, /No se pudo leer el archivo del plan/],
    [[capture, '--min', '10'], /lifecycle-assess requires/, /lifecycle-assess requiere/],
    [[capture, '--require-complete'], /lifecycle-assess requires/, /lifecycle-assess requiere/],
    [[capture, '--fail-on-open'], /lifecycle-assess requires/, /lifecycle-assess requiere/],
    [[capture, '--feature', ''], /lifecycle-assess requires/, /lifecycle-assess requiere/],
    [[], /lifecycle-assess requires/, /lifecycle-assess requiere/],
  ];
  for (const [args, english, spanish] of cases) { fails(args, english); fails([...args, '--language', 'es'], spanish); }
});

test('the plan options belong to lifecycle-assess only', () => {
  for (const option of ['--plan-item', '--plan-file']) {
    const done = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), cli, 'features', option, 'x'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(done.status, 1);
    assert.match(done.stderr, /require lifecycle-assess/);
  }
});

const { source } = lab();
const FIELDS = ['specification', 'requirement', 'task'].map(itemKind => ({ itemKind, fieldId: 'body', role: 'requirement' }));
const profileFile = (name: string, features: object[]) =>
  file(name, { schemaVersion: '1.1', mode: 'external-only', source, scope: 'all', fields: FIELDS, bindings: [], features });
const feature901 = [{ id: '901', items: ['903'] }];
const titled = (entry: LifecycleItemV1, title?: string): LifecycleItemV1 =>
  ({ ...entry, key: undefined, fields: [...title === undefined ? [] : [observed('title', title)], ...entry.fields.filter(field => field.id !== 'title')] });
/** The text, the JSON and the report of one call. */
const surfaces = async (args: string[], name: string) => {
  const path = join(folder, name);
  ok([...args, '--output', path]);
  return [ok(args), JSON.stringify(json(args)), await readFile(path, 'utf8')];
};

test('a feature chosen by hand names a child that was not captured', async () => {
  const capture = await file('gone.json', { ...lab(), items: [item('901', 'specification', undefined, ['903', '977'], SPEC), lab().items[1]] });
  const chosen = await profileFile('gone-profile.json', feature901);
  const args = [capture, '--profile', chosen];
  for (const [index, output] of (await surfaces(args, 'gone.md')).entries()) assert.match(output, /977/, String(index));
  const [result] = json([...args, '--feature', '901', '--plan-file', await file('gone-plan.md', PLAN)]).features;
  assert.equal(result.assessment.summary.score, null);
});

test('a feature chosen by hand names the parent of a chosen item that was not captured', async () => {
  const above = { ...lab(), coverage: 'partial' as const, items: [lab().items[0], item('903', 'task', '970', [], TASKS)] };
  const [result] = json([await file('above.json', above), '--profile', await profileFile('above-profile.json', feature901)]).features;
  assert.match(result.gaps.incomplete.join('\n'), /970/);
});

test('a feature chosen by hand names an unread item under one of its members, and that a parent is not known', async () => {
  const under = lab([{ ...RISK![0], parents: [{ coverage: 'observed', id: '903', itemIds: ['902'] }] }]);
  under.items = under.items.map(entry => ({ ...entry, links: { coverage: 'observed', entries: entry.links!.entries } }));
  const capture = await file('under.json', under);
  const [result] = json([capture, '--profile', await profileFile('under-profile.json', feature901)]).features;
  assert.ok(result.gaps.incomplete.some((line: string) => line.includes('LAB-2')), JSON.stringify(result.gaps));
  const orphan = lab();
  orphan.items = [...orphan.items, { ...item('905', 'requirement', undefined, [], SPEC), coverage: 'partial', parent: { coverage: 'unknown' } }];
  orphan.coverage = 'partial';
  // Only a feature that nobody chose asks for the parent of the item that names it.
  const path = await file('orphan.json', orphan);
  const asks = async (features: object[]) => json([path, '--profile', await profileFile('orphan-profile.json', features)]).features[0]
    .unread.some((entry: { reason: string }) => entry.reason === 'parent-unknown');
  assert.equal(await asks([{ id: '905', items: ['903'] }]), false);
  assert.equal(await asks([{ id: '905' }]), true);
});

test('items that were read and are in no feature of the profile are named, and the default features are replaced', async () => {
  const more = Array.from({ length: 14 }, (_, index) => item(String(920 + index), 'requirement', '901', [], SPEC));
  const capture = await file('left.json', { ...lab(), items: [...lab().items, ...more, item('940', 'specification', undefined, [], SPEC)] });
  const args = [capture, '--profile', await profileFile('left-profile.json', feature901)];
  const record = json(args);
  assert.deepEqual(record.features.map((result: { itemId: string }) => result.itemId), ['901']);
  assert.deepEqual(record.outsideFeatures.map((entry: { id: string }) => entry.id), [...more.map(entry => entry.id), '940']);
  const text = ok(args);
  assert.match(text, /\n15 items read and in no feature of the profile: LAB-0 "Item 920", .*, and 3 more\.\n/);
  assert.doesNotMatch(text, /Item 940/);
  const path = join(folder, 'left.md');
  ok([...args, '--output', path]);
  assert.match(await readFile(path, 'utf8'), /Item 940/);
  assert.match(ok([...args, '--language', 'es']), /\n15 elementos leídos no están en ninguna feature del perfil: .*, y 3 más\.\n/);
  // A plan item has its place.
  assert.ok(!json([...args, '--feature', '901', '--plan-item', '940']).outsideFeatures.some((entry: { id: string }) => entry.id === '940'));
  assert.deepEqual(json([capture]).outsideFeatures, []);
});

test('without features, what was not read or cannot be assessed is still said', async () => {
  const partial = { ...lab(), items: [], coverage: 'partial' as const };
  const { unread: _, ...old } = lab();
  const version10 = { ...old, schemaVersion: '1.0', items: [], milestones: undefined };
  const card = (id: string, type: string): LifecycleItemV1 =>
    ({ ...item('901', 'task', undefined, [], ''), id, key: undefined, fields: [observed('title', 'Card ' + id)], type: { name: type } });
  const cards = { ...lab(), source: { provider: 'github-projects', origin: 'https://github.com', projectId: 'p' }, items: [card('PVTI_9', 'PullRequest')] };
  for (const [name, capture, english, spanish] of [
    ['partial', partial, /partial and does not say what was left out/, /parcial y no dice qué quedó fuera/],
    ['old', version10, /did not record what it left out/, /no registró lo que dejó fuera/],
    ['cards', cards, /Card PVTI_9[^]*pull request|pull request[^]*Card PVTI_9/i, /Card PVTI_9/],
  ] as const) {
    const path = await file(name + '.json', capture);
    assert.match(ok([path]), english, name);
    assert.match(ok([path, '--language', 'es']), spanish, name);
    const record = json([path]);
    assert.deepEqual(record.features, []);
    assert.match(record.notes.join('\n'), english, name);
  }
  const risk = json([await file('only-risk.json', { ...lab(RISK), items: [] })]);
  assert.deepEqual([risk.captureCoverage, risk.unread[0].itemIds, risk.unread[0].names], ['partial', ['902'], ['LAB-2']]);
});

test('--output is readable by its owner only', async () => {
  const path = join(folder, 'private.md');
  ok([fixture('jira-cloud-en-1.1'), '--output', path]);
  // Windows has no such mode: there the file has the permissions of its folder.
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600);
});

test('an item without a key is named by its title, with its ID where --feature needs it', async () => {
  const draft = titled(item('905', 'specification', undefined, [], SPEC), 'Draft booking');
  const capture = await file('draft.json', { ...lab(), items: [titled(item('901', 'specification', undefined, ['903'], SPEC), 'Booking idea'), lab().items[1], draft] });
  const text = ok([capture]);
  assert.match(text, /\nFeature "Booking idea" \(ID "901"\)\n/);
  assert.match(text, /\nItems: "Booking idea", LAB-3 "Item 903"\n/);
  fails([capture, '--feature', 'nope'], /"Booking idea" \(ID "901"\), "Draft booking" \(ID "905"\)/);
  const left = json([capture, '--profile', await profileFile('draft-profile.json', feature901)]).outsideFeatures;
  assert.deepEqual(left, [{ id: '905', title: 'Draft booking', name: '"Draft booking" (ID "905")' }]);
});

test('--feature takes an exact ID before a key, and says which items a repeated key could be', async () => {
  const twins = lab();
  twins.items = [...twins.items, { ...item('905', 'specification', undefined, [], SPEC), key: '901' },
    { ...item('906', 'specification', undefined, [], SPEC), key: 'SAME' }, { ...item('907', 'specification', undefined, [], SPEC), key: 'SAME' }];
  const capture = await file('twins.json', twins);
  assert.equal(json([capture, '--feature', '901']).features[0].itemId, '901');
  // An ID of a default feature is not taken for the key of a chosen one.
  const other = await profileFile('twins-profile.json', [{ id: '905' }]);
  assert.equal(json([capture, '--profile', other, '--feature', '901']).features[0].itemId, '901');
  fails([capture, '--feature', 'SAME'], /"SAME" names more than one item: SAME "Item 906" \(ID "906"\), SAME "Item 907" \(ID "907"\)/);
  fails([capture, '--feature', 'SAME', '--language', 'es'], /"SAME" nombra más de un elemento/);
  fails([capture, '--feature', '901', '--plan-item', 'SAME'], /names more than one item/);
});

test('a broken feature of the profile does not stop another one, and is said', async () => {
  const capture = await file('broken-feature.json', lab());
  const args = [capture, '--profile', await profileFile('broken-feature-profile.json', [{ id: '901', items: ['903'] }, { id: '903' }]), '--feature', '901'];
  for (const output of await surfaces(args, 'broken-feature.md')) assert.match(output, /LAB-3[^]{0,200}without items|without items[^]{0,200}LAB-3/);
  assert.match(ok([...args, '--language', 'es']), /sin elementos/);
  fails([capture, '--profile', await profileFile('broken-only.json', [{ id: '903' }])], /"LAB-3".*items/);
});

test('the limit of 500, a file that exists and a folder that does not are said in both languages', async () => {
  const many = lab();
  many.items = [...many.items, ...Array.from({ length: 498 }, (_, index) => item('90' + (1000 + index), 'requirement', '901', [], SPEC))];
  many.items[0] = { ...many.items[0], links: { coverage: 'partial', entries: [] } };
  const capture = await file('many.json', many), plan = await file('many-plan.md', PLAN);
  const taken = await file('taken.md', 'mine');
  const cases: [string[], RegExp, RegExp][] = [
    [[capture, '--feature', '901', '--plan-file', plan], /LAB-1.*the plan does not fit: with it there are 501 documents; the analysis limit is 500/, /LAB-1.*el plan no cabe: con él hay 501 documentos/],
    [[fixture('jira-cloud-en-1.1'), '--output', taken], /taken\.md.*already exists/, /taken\.md.*ya existe/],
    [[fixture('jira-cloud-en-1.1'), '--output', join(folder, 'none', 'x.md')], /x\.md.*folder does not exist/, /x\.md.*carpeta no existe/],
  ];
  for (const [args, english, spanish] of cases) { fails(args, english); fails([...args, '--language', 'es'], spanish); }
  assert.equal(await readFile(taken, 'utf8'), 'mine');
  assert.match(ok([fixture('azure-devops-en-1.1')]), /assessment of a capture from azure-devops/);
});

test('an incomplete result with a total says so, lists what is only listed, and counts the findings that it does not show', async () => {
  const many = lab();
  many.items = [item('901', 'specification', undefined, ['903'], SPEC + '\n' + Array.from({ length: 20 }, (_, index) => `- The system MUST be fast ${index}.`).join('\n')),
    item('903', 'task', '901', [], TASKS)];
  const plan = await file('total-plan.md', PLAN);
  const capture = await file('total.json', many);
  assert.match(ok([capture, '--feature', '901', '--plan-file', plan]), /\n\d+ more findings?: export the report with --output\./);
  assert.match(ok([capture, '--feature', '901', '--plan-file', plan, '--language', 'es']), /\n\d+ hallazgos? más: exporta el informe con --output\./);
  // What is only listed has its own section, in the text and in the report.
  const outside = await file('listed.json', { ...lab(), coverage: 'partial', unread: [{ reason: 'outside-scope', itemIds: ['999'], count: 1 }] });
  const [text, , report] = await surfaces([outside, '--feature', '901', '--plan-file', plan], 'listed.md');
  assert.match(text, /\nLeft out, or read with a caveat\n- [^\n]*"999"/);
  assert.match(report, /## Left out, or read with a caveat\n\n- [^\n]*999/);
});

test('an unread item without a known place blocks a default feature, and is only noted in one that a profile writes', async () => {
  const capture = await file('noted.json', lab(RISK)), plan = await file('noted-plan.md', PLAN);
  const args = [capture, '--feature', '901', '--plan-file', plan];
  const [whole] = json(args).features;
  assert.deepEqual([whole.assessment.summary.score, whole.gaps.possible], [null, undefined]);
  assert.match(ok(args), /choose the items of this feature by hand\./);
  const written = [...args, '--profile', await profileFile('noted-profile.json', feature901)];
  const [text, , report] = await surfaces(written, 'noted.md');
  const [result] = json(written).features;
  assert.equal(typeof result.assessment.summary.score, 'number');
  assert.deepEqual([result.gaps.incomplete, result.gaps.listed], [[], []]);
  assert.deepEqual(result.gaps.possible, ['Note: 1 item not read (type not mapped, type "Risk"): "LAB-2". It may belong to this feature. The profile chose the items of this feature, so it does not block the total.']);
  assert.match(text, /\nScore: \d+\/30 [^\n]*\nNote: 1 item not read [^\n]*"LAB-2"[^\n]*does not block the total\.\n/);
  assert.match(report, /\nNote: 1 item not read [^\n]*`LAB-2`[^\n]*does not block the total\./);
  assert.doesNotMatch(text + report, /\nIncomplete\n|## Incomplete/);
  assert.match(ok([...written, '--language', 'es']), /\nNota: 1 elemento sin leer [^\n]*"LAB-2"\. Puede ser de esta feature\. [^\n]*no bloquea el total\./);
  // Without items, the feature of a profile is the default one.
  const [bare] = json([...args, '--profile', await profileFile('noted-bare.json', [{ id: '901' }])]).features;
  assert.deepEqual([bare.assessment.summary.score, bare.gaps.possible], [null, undefined]);
});

test('a certain gap blocks the total of a feature that a profile writes, beside its note', async () => {
  const held = lab(RISK), plan = await file('certain-plan.md', PLAN);
  const named = { ...held, items: [item('901', 'specification', undefined, ['903', '977'], SPEC), held.items[1]] };
  const parented = lab([...RISK!, { reason: 'limit', itemIds: ['978'], count: 1, parents: [{ coverage: 'observed', id: '903', itemIds: ['978'] }] }]);
  const above = { ...held, items: [held.items[0], item('903', 'task', '970', [], TASKS)] };
  for (const [name, capture, features, gap] of [
    ['child', named, feature901, /977/], ['parented', parented, feature901, /978/], ['above', above, feature901, /970/],
    ['member', held, [{ id: '901', items: ['903', '902'] }], /LAB-2/],
  ] as const) {
    const [result] = json([await file(`certain-${name}.json`, capture), '--feature', '901', '--plan-file', plan,
      '--profile', await profileFile(`certain-${name}-profile.json`, [...features])]).features;
    assert.equal(result.assessment.summary.score, null, name);
    assert.match(result.gaps.incomplete.join('\n'), gap, name);
    assert.equal(result.gaps.possible?.length ?? 0, name === 'member' ? 0 : 1, name);
  }
});

test('the note names a few items in the terminal and all of them in the report and the data', async () => {
  const ids = Array.from({ length: 14 }, (_, index) => String(950 + index));
  const capture = await file('many-unplaced.json', lab([{ reason: 'limit', itemIds: ids, count: 14 }]));
  const args = [capture, '--feature', '901', '--plan-file', await file('many-unplaced-plan.md', PLAN),
    '--profile', await profileFile('many-unplaced-profile.json', feature901)];
  const [text, data, report] = await surfaces(args, 'many-unplaced.md');
  assert.match(text, /\nNote: 14 items not read [^\n]*"961", and 2 more\. They may belong/);
  assert.doesNotMatch(text, /"963"/);
  assert.match(data, /963/);
  assert.match(report, /`963`/);
});

test('a line without an ID is told with the key or the ID of its item, not its title', async () => {
  const body = SPEC + '\n- The system MUST be fast.';
  const capture = await file('untitled-key.json', { ...lab(), items: [titled(item('901', 'specification', undefined, ['903'], body), 'Fast start'), lab().items[1]] });
  for (const [index, output] of (await surfaces([capture], 'untitled-key.md')).entries()) {
    if (index === 1) continue;
    assert.match(output, /stable ID: `?901`?\./, String(index));
    assert.doesNotMatch(output, /stable ID: [`"]?Fast start/, String(index));
  }
});

test('a gap that only a new capture solves says so, in both languages', async () => {
  const named = { ...lab(), items: [item('901', 'specification', undefined, ['903', '977'], SPEC), lab().items[1]] };
  const child = await file('way-out.json', named);
  assert.match(ok([child]), /\n- 1 item not read \(not received\): "977"\. Capture again once it can be read\./);
  assert.match(ok([child, '--language', 'es']), /"977"\. Captura de nuevo cuando se pueda leer\./);
  const denied = await file('way-out-2.json', lab([{ reason: 'forbidden', itemIds: ['978', '979'], count: 2,
    parents: [{ coverage: 'observed', id: '903', itemIds: ['978', '979'] }] }]));
  assert.match(ok([denied]), /"978", "979"\. Capture again once they can be read\./);
  assert.match(ok([denied, '--language', 'es']), /"978", "979"\. Captura de nuevo cuando se puedan leer\./);
  // Where choosing the items solves it, that is what it says.
  const unplaced = await file('way-out-3.json', lab([{ reason: 'forbidden', itemIds: ['978'], count: 1 }]));
  const text = ok([unplaced]);
  assert.match(text, /Choose the items of this feature by hand\./);
  assert.doesNotMatch(text, /Capture again/);
});

test('an output under a file is said in both languages', async () => {
  const path = join(await file('a-file', 'x'), 'report.md');
  fails([fixture('jira-cloud-en-1.1'), '--output', path], /folder does not exist/);
  fails([fixture('jira-cloud-en-1.1'), '--output', path, '--language', 'es'], /carpeta no existe/);
});
