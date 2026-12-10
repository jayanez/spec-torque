import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Artifact, Assessment } from '../src/core.js';
import { admittedLines, judge, spanishDefinition } from '../scripts/precision/h171b-judge.js';

// H171b (#171): admission of modal-less RF-/RNF- definitions in defining position (docs/precision-h171b.md). Frozen before
// the candidate with the B171b pin: on B171b (engine 0.1.25; B171b′ 0.1.27 after Amendment H171b-4) the H171b expectations run only with SPECTORQUE_H171B_TESTS=1
// (and fail there); from the candidate on they are always on, and the B171b pin runs with SPECTORQUE_H171B_BASELINE=1 on a
// B171b engine.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h171b-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
// Amendment H171b-4: B171b re-pinned to develop at the merge of #212 (engine 0.1.27) after the rebase; it was ef275c8 (engine 0.1.25).
const B171B = '7c5c7fe6d2ac05461789eb296bdd02df03a522d1';
const onBaseline = (ENGINE_VERSION as string) === '0.1.27';
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
  };
};
// H217a (#217, engine 0.1.32): C2.3 (every task cites a requirement that resolves) and C1.3 (every requirement is named by a task) read
// `supported` where the case's tasks cover every unit (docs/precision-h217a.md); every other expectation is unchanged.
const H217A = { 'modal-less-cited-en': { 'C2.3': 'supported' }, 'modal-less-cited-es': { 'C2.3': 'supported' }, 'r-family-resolved-en': { 'C2.3': 'supported' }, 'r-family-resolved-es': { 'C2.3': 'supported' }, 'tasks-line-en': { 'C2.3': 'supported' }, 'tasks-line-es': { 'C2.3': 'supported' } } as Record<string, Record<string, string>>;
// H52d (#52, engine 0.1.37): a unit whose first line is a bare label and whose wrapped line states the requirement is one identified requirement unit
// (docs/precision-h52d.md), so `label-only-es` reads supported and without a modal; every other expectation is unchanged.
const H52D = { 'label-only-es': { 'I1.2': 'supported', 'E1.4': 'missing' } } as Record<string, Record<string, string>>;
const meets = async (twin: Twin, expected: Record<string, string> = { ...twin.expected, ...H217A[twin.id], ...H52D[twin.id] }) => {
  const { status, findings } = await run(twin);
  return isDeepStrictEqual(status, expected) && isDeepStrictEqual(findings, [...twin.findings].sort());
};

test('H171b twins have unique IDs and an EN/ES twin of the same construct, with the owner\'s pair and the radio-frequency control', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
  }
  const twin = (id: string) => cases.find(c => c.id === id)!;
  const text = (id: string) => Object.values(twin(id).files).flat().join('\n');
  // The owner's risk: a modal-less RF-001 definition cited by a task gives no undefined-reference error.
  assert.match(text('modal-less-cited-es'), /- RF-001: El servicio guardará registros\./u);
  assert.match(text('modal-less-cited-es'), /Implementar RF-001/u);
  assert.deepEqual(twin('modal-less-cited-es').findings, []);
  // The owner's control: RF as a radio-frequency label in prose is no requirement line.
  assert.match(text('radio-prose-es'), /banda RF-433 para/u);
  // Every English case but the radio label (both languages carry the RF- token there) and every Spanish control is met by B171b.
  for (const c of cases.filter(c => (c.language === 'en' && c.id !== 'radio-label-en') || c.construct === 'control')) assert.equal(c.baseline, 'met', c.id);
});

test('B171b meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H171B_BASELINE === '1' || onBaseline ? false : 'the B171b pin: set SPECTORQUE_H171B_BASELINE=1 on a B171b engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin, twin.expected), twin.baseline === 'met', twin.id);
});

test('every H171b twin meets its expected statuses and complete findings', { skip: !onBaseline || process.env.SPECTORQUE_H171B_TESTS === '1' ? false : 'H171b expectations: on B171b set SPECTORQUE_H171B_TESTS=1 (they fail there by design)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

// ---- The judge's readers and its checks ----------------------------------------------------------------------------
const doc = (path: string, role: Artifact['role'], content: string) => ({ path, role, content, archived: false, featureId: path.replace(/\/[^/]+$/, '') });
/** Sets a practice's status with the reason the engine derives from it. */
const setStatus = (a: Assessment, id: string, status: 'partial' | 'missing') => Object.assign(a.practices.find(p => p.id === id)!, { status, reasonCode: a.practices.find(p => p.id === id)!.evidence.length ? 'reason.signals-found' : 'reason.no-evidence' });

test('the judge reads a Spanish definition by its own rules: defining position, a word after the ID, any case', () => {
  const read = (text: string) => spanishDefinition(text) ?? null;
  assert.equal(read('- RF-001: El servicio guarda registros.'), 'RF-001');
  assert.equal(read('1. rnf-2 los datos se cifran.'), 'RNF-2');
  assert.equal(read('- [ ] **RF-3**: Exportar datos.'), 'RF-3');
  assert.equal(read('### RF-4 Exportar'), 'RF-4');
  for (const text of ['- RF-001, RF-002, RF-003', '- RF-004 → T003, T004', '- **RF-005**', '| RF-01 | El sistema permite |', 'Ver RF-001 para el formato.',
    '- FR-001: The service saves records.', '- RF-2.1 El sistema exporta.', '- PRF-1 El sistema exporta.', '- RF-01a El sistema exporta.', '- SRS-RF-01: El sistema exporta.']) {
    assert.equal(read(text), null, text);
  }
});

test('the judge admits only modal-less, FR-free definition lines of spec documents in full scope, outside fences, quotes and headings', () => {
  const spec = ['# Demo', '', '- RF-001: El servicio guarda registros.', '- RF-002: El servicio DEBE exportar.', '- RF-003: Cubre FR-9.', '> RF-004: Citado.',
    '```', '- RF-005: En un bloque.', '```', '### RF-006 Encabezado', '- RF-007: The report is due in May 2026.', '- RF-008: Debe ser rápido.'].join('\n');
  const docs = [doc('specs/001-a/spec.md', 'spec', spec), doc('specs/001-a/tasks.md', 'tasks', '- [ ] RF-001: Implementar el guardado.\n'),
    doc('specs/001-a/checklists/requirements.md', 'spec', '- RF-010: El sistema guarda registros.\n'), { ...doc('specs/001-b/spec.md', 'spec', '- RF-011: Archivado.\n'), archived: true }];
  assert.deepEqual(admittedLines(docs).map(l => `${l.path}:${l.line}:${l.id}`), ['specs/001-a/spec.md:3:RF-001', 'specs/001-a/spec.md:11:RF-007']);
});

test('the judge accepts an unchanged assessment and rejects changes the predictions do not allow', async () => {
  const make = (parts: ReturnType<typeof doc>[]) => analyze({ name: 'x', artifacts: parts.map(d => classifyArtifact(d.path, d.content)) });
  // A feature without an admitted line must be identical.
  const plain = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- RF-001: El servicio DEBE guardar registros.\n')];
  const before = await make(plain), moved = structuredClone(before);
  moved.practices.find(p => p.id === 'E1.4')!.status = 'partial';
  assert.deepEqual(judge(before, before, plain), []);
  assert.match(judge(before, moved, plain).join('|'), /without an admitted RF\/RNF line/);
  // With an admitted line: E1.4 must take the predicted status; I1.2 follows the finding counts; other practices stay.
  const docs = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- RF-001: El servicio DEBE guardar registros.\n- RF-002: El servicio exporta informes.\n')];
  // The B171b reading of these documents, whichever engine runs the test: E1.4 is supported (the only admitted line has a modal).
  const was = await make(docs);
  Object.assign(was.practices.find(p => p.id === 'E1.4')!, { status: 'supported', reasonCode: 'reason.check-satisfied' });
  const clone = (): Assessment => structuredClone(was);
  const e14 = clone();
  assert.match(judge(was, e14, docs).join('|'), /E1\.4 supported->supported, expected partial/);
  const other = clone();
  setStatus(e14, 'E1.4', 'partial');
  setStatus(other, 'E1.4', 'partial');
  setStatus(other, 'E1.5', 'partial');
  assert.deepEqual(judge(was, e14, docs).filter(v => !/dimension|summary/.test(v)), []);
  assert.match(judge(was, other, docs).join('|'), /E1\.5 changed/);
  // A finding of a code that reads admitted lines, on a line the rule does not admit.
  const off = clone();
  setStatus(off, 'E1.4', 'partial');
  off.findings.push({ id: 'x', practiceId: 'E1.2', dimension: 'E1', severity: 'warning', code: 'E1.2.unbounded-wording', params: { term: 'x' }, message: '', suggestion: '', source: 'rule', evidence: [{ path: 'specs/001-demo/spec.md', line: 3, text: '' }] });
  assert.match(judge(was, off, docs).join('|'), /added on a line the rule does not admit/);
  // An undefined-reference error added without a namespace an admitted line joins, and one removed for an ID no admitted line names.
  const tasks = [...docs, doc('specs/001-demo/tasks.md', 'tasks', '# Tasks\n\n- [ ] T001 Implementar RF-009.\n')];
  const t = await make(tasks), added = structuredClone(t);
  setStatus(added, 'E1.4', 'partial');
  added.findings.push({ ...t.findings.find(f => f.code === 'I2.3.undefined-reference')!, params: { id: 'RF-008' } });
  assert.match(judge(t, added, tasks).join('|'), /undefined-reference added for RF-008 without a namespace/);
  const removed = structuredClone(t);
  setStatus(removed, 'E1.4', 'partial');
  removed.findings = removed.findings.filter(f => f.code !== 'I2.3.undefined-reference');
  assert.match(judge(t, removed, tasks).join('|'), /undefined-reference removed for RF-009, which no admitted line names/);
});

test('the packet builder takes a short draw only with --allow-short and rejects bad numbers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spectorque-h171b-packet-'));
  try {
    const repo = join(dir, 'repo');
    execFileSync('git', ['init', '-q', repo]);
    mkdirSync(join(repo, 'specs/001-demo'), { recursive: true });
    const lines = ['# Demo', '', '- RF-001: El servicio guarda registros.', '- RF-002: El servicio exporta informes.'];
    writeFileSync(join(repo, 'specs/001-demo/spec.md'), lines.join('\n') + '\n');
    execFileSync('git', ['-C', repo, 'add', '.']);
    execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x']);
    const sha = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    writeFileSync(join(dir, 'roots.json'), JSON.stringify([{ id: 'r', repository: 'github.com/x/y', path: repo, ref: sha, restricted: false }]));
    const admitted = (line: number, id: string) => ({ path: 'specs/001-demo/spec.md', line, text: lines[line - 1], id });
    writeFileSync(join(dir, 'scan.json'), JSON.stringify({ detail: [{ root: 'r', sha, feature: 'specs/001-demo', admitted: [admitted(3, 'RF-001'), admitted(4, 'RF-002')] }] }));
    const run = (...extra: string[]) => execFileSync(process.execPath, ['--import', 'tsx', 'scripts/precision/h171b-packet.ts', '--detail', join(dir, 'scan.json'), '--roots', join(dir, 'roots.json'), '--out', join(dir, 'out'), ...extra],
      { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'pipe', encoding: 'utf8' });
    assert.throws(() => run('--items', '3'), /2 distinct admitted lines, fewer than 3/);
    assert.throws(() => run('--items', '3', '--allow-short', '--context=-1'), /non-negative/);
    assert.deepEqual(JSON.parse(run('--items', '3', '--allow-short')), { distinct: 2, items: 2, seed: 71174 });
    const packet = JSON.parse(readFileSync(join(dir, 'out/packet.json'), 'utf8'));
    assert.equal(packet.items.length, 2);
    assert.equal(JSON.stringify(packet).includes('specs/001-demo"'), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the judge compares B171b with this checkout on the twins without a violation', { skip: onBaseline ? 'this checkout is B171b' : (() => { try { execFileSync('git', ['cat-file', '-e', `${B171B}^{commit}`], { stdio: 'ignore' }); return false; } catch { return 'B171b is not in this clone (shallow)'; } })() }, async () => {
  const { archiveEngine } = await import('../scripts/precision/engines.js');
  // #172: B171b scores under epic-heuristic-1; this checkout is re-scored under it, so only the H171b change is judged. #217: and read as engine 0.1.31 did.
  const { asBefore217a, asRubric1 } = await import('../scripts/precision/rubric.js');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h171b-test-'));
  try {
    const before = await archiveEngine(B171B, join(temp, 'b'));
    const violations: string[] = [];
    for (const twin of cases.filter(c => !H52D[c.id])) {
      const set = { name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => before.classifyArtifact(path, lines.join('\n') + '\n')) };
      const [was, now] = [await before.analyze(set), asRubric1(asBefore217a(await analyze({ name: twin.id, artifacts: artifactsOf(twin) })))];
      violations.push(...judge(was, now, set.artifacts).map(v => `${twin.id}: ${v}`));
    }
    assert.deepEqual(violations, []);
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('the engine and the judge read the same Spanish definitions on every fixture line and the edge cases (review, after the gates)', async () => {
  const { spanishDefinition: engineDefinition } = await import('../src/core/line-start.js');
  const fixtures = ['h171b-pairs.json', 'h171a-pairs.json', 'h171-pairs.json', 'minimal-pairs.json'];
  const lines = fixtures.flatMap(name => {
    const data = JSON.parse(readFileSync(new URL(`../fixtures/precision/${name}`, import.meta.url), 'utf8')) as { cases: { files?: Record<string, string[]>; lines?: string[] }[] };
    return data.cases.flatMap(c => c.lines ?? Object.values(c.files ?? {}).flat());
  });
  const edges = ['  - RF-1 abc', '- RF-1 ab', '- RF-1 → TASK-12', '`RF-9` Exporta datos', '- [x] RNF-2: Cifra', '- RF-1 ñññ', 'RF-1\tGuardar', '- RF-1:', '- RF-1 — RF-2 — RF-3'];
  const disagreements = [...lines, ...edges].filter(text => engineDefinition(text) !== spanishDefinition(text));
  assert.deepEqual(disagreements, []);
});

test('the engine admission stays linear on long lines (review, after the gates)', async () => {
  const { spanishDefinition: engineDefinition } = await import('../src/core/line-start.js');
  const length = 200_000;
  for (const text of [' '.repeat(length) + 'x', '- RF-1 ' + 'RF-2 '.repeat(length / 5), '- RF-1 ' + 'ab '.repeat(length / 3), '- **RF-1**' + ' '.repeat(length)]) {
    const started = performance.now();
    engineDefinition(text);
    assert.ok(performance.now() - started < 1_000, text.slice(0, 20));
  }
});
