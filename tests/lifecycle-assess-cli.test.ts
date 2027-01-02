import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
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
    assert.deepEqual(Object.keys(report), ['schemaVersion', 'containsPrivateText', 'source', 'scope', 'captured', 'features']);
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
  // Chosen by hand: the unread item is listed only, and the plan of the repository is not opened.
  assert.deepEqual(byHand.gaps, { incomplete: ['The plan "specs/plan.md" was not read.'], listed: ['1 item not read (type not mapped, type "Risk"): "LAB-2"'] });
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
  assert.match(again.stderr, /EEXIST/);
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
