import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, clarifyE12 } from '../src/core.js';
import type { Artifact, Assessment } from '../src/core.js';
import { anyToken, definingCounts, headingCount, judge, modalLessCounts, namedInSpecs, tokenLines } from '../scripts/precision/h171-judge.js';

// H171 (#171): the Spanish requirement IDs RF- and RNF- (docs/precision-h171.md). Frozen before the candidate with the B171
// pin; from the candidate (engine 0.1.25) on, the H171 expectations are always on and the B171 pin runs with
// SPECTORQUE_H171_BASELINE=1, on a B171 engine.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h171-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const B171B_ENGINE = 'ef275c8059881a1e7c70d1738f5ff9f4a52f11e6';
const B171 = '269aa7ab856682b61f4294ddce5c830ebd9dfde7';
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
  };
};
// H171b (#171, engine 0.1.28): a modal-less `RF-001:` definition is a requirement line, so the two cases whose only spec line
// is one read I1.2 `supported` (docs/precision-h171b.md, prediction 1c). Every other expectation is unchanged.
const H171B = { 'modal-less-cited-es': { 'I1.2': 'supported' }, 'modal-less-defined-only-es': { 'I1.2': 'supported' } } as Record<string, Record<string, string>>;
// H217a (#217, engine 0.1.32): C2.3 (every task cites a requirement that resolves) and C1.3 (every requirement is named by a task) read
// `supported` where the case's tasks cover every unit (docs/precision-h217a.md); every other expectation is unchanged.
const H217A = { 'reference-resolved-en': { 'C1.3': 'supported', 'C2.3': 'supported' }, 'reference-resolved-es': { 'C1.3': 'supported', 'C2.3': 'supported' }, 'modal-less-cited-en': { 'C2.3': 'supported' }, 'modal-less-cited-es': { 'C2.3': 'supported' }, 'table-row-cited-en': { 'C2.3': 'supported' }, 'table-row-cited-es': { 'C2.3': 'supported' }, 'range-end-undefined-en': { 'C2.3': 'supported' }, 'range-end-undefined-es': { 'C2.3': 'supported' }, 'fenced-definition-es': { 'C2.3': 'supported' } } as Record<string, Record<string, string>>;
const expectedOf = (twin: Twin) => ({ ...twin.expected, ...H171B[twin.id], ...H217A[twin.id] });
const meets = async (twin: Twin, expected = expectedOf(twin)) => {
  const { status, findings } = await run(twin);
  return isDeepStrictEqual(status, expected) && isDeepStrictEqual(findings, [...twin.findings].sort());
};

test('H171 twins have unique IDs and an EN/ES twin of the same construct, with the owner\'s minimal pairs and the radio-frequency controls', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
  }
  const text = (id: string) => Object.values(cases.find(c => c.id === id)!.files).flat().join('\n');
  // The owner's modal-less pair: the definition has no modal, a task cites it, and no undefined-reference error follows.
  assert.match(text('modal-less-cited-es'), /RF-001: El servicio guardará registros\./u);
  assert.match(text('modal-less-cited-es'), /Implementar RF-001/u);
  assert.deepEqual(cases.find(c => c.id === 'modal-less-cited-es')!.findings, []);
  // RF as a radio frequency: in a task of a specification without RF IDs, and on a requirement line.
  assert.match(text('radio-reference-es'), /receptor RF-433/u);
  assert.match(text('radio-spec-line-es'), /banda RF-433/u);
  // Controls are identical in both engines; limits record a stated behavior.
  for (const twin of cases.filter(c => c.construct === 'control')) assert.equal(twin.baseline === 'met' || twin.id === 'local-label-es', true, twin.id);
});

test('B171 meets the cases its fixture says it meets: every English case but the radio line, and the Spanish controls and limits that do not change', { skip: process.env.SPECTORQUE_H171_BASELINE === '1' ? false : 'the B171 pin: set SPECTORQUE_H171_BASELINE=1 on a B171 engine (the H171a candidate, engine 0.1.25, meets every H171 twin)' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin, twin.expected), twin.baseline === 'met', twin.id);
});

test('every H171 twin meets its expected statuses and complete findings', {}, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('clarification reads an RF- definition as it reads an FR- one', {}, async () => {
  const outcome = async (spec: string, plan: string, language: 'en' | 'es') => {
    const set = { name: 'x', artifacts: [classifyArtifact('specs/indicator/spec.md', spec), classifyArtifact('specs/indicator/plan.md', plan)] };
    const assessment = await analyze(set);
    const finding = assessment.findings.find(f => f.practiceId === 'E1.2')!;
    const result = (await clarifyE12(set, assessment, finding.id, language))!;
    return [result.kind, result.focus, result.evidence.length];
  };
  const fr = await outcome('FR-008: The indicator MUST disappear as needed.', '- FR-008 Trigger event: open the settings.\n', 'en');
  assert.deepEqual(fr, ['abstain', 'already-specified', 2]);
  assert.deepEqual(await outcome('RF-008: El indicador DEBE desaparecer cuando sea necesario.', '- RF-008 Evento disparador: al abrir los ajustes.\n', 'es'), fr);
});

// ---- The judge's readers and its checks ----------------------------------------------------------------------------
const doc = (path: string, role: Artifact['role'], content: string) => ({ path, role, content, archived: false });

test('the judge reads tokens, names, defining positions and requirement headings by its own rules', () => {
  assert.equal(anyToken([doc('specs/001-a/spec.md', 'spec', 'Banda rf-433 y RNF-2.')]), true);
  assert.equal(anyToken([doc('specs/001-a/spec.md', 'spec', 'FR-1, NFR-2, REQ-3, R-4, PRF-5, RFC-6, RF-x')]), false);
  const specText = '# S\n\n- RF-001: a\n- **RNF-002**: b\n```\nRF-003: fenced\n```\n| RF-004 | c |\n- RF-001: again\n';
  const docs = [doc('specs/001-a/spec.md', 'spec', specText), doc('specs/001-a/tasks.md', 'tasks', '- [ ] RF-009\n')];
  assert.deepEqual([...namedInSpecs(docs)].sort(), ['RF-001', 'RF-003', 'RF-004', 'RNF-002']);
  assert.deepEqual([...definingCounts(docs)].sort(), [['RF-001', 2], ['RNF-002', 1]]);
  const headings = [doc('specs/001-a/spec.md', 'spec', '### RF-001: Export\n\ntext\n\n### RF-002: Import (see RF-001)\n\ntext\n\n### RF-003: Gone (removed)\n\ntext\n\n### RF-004: Empty\n')];
  assert.equal(headingCount(headings, 'FR|NFR|REQ|RF|RNF', 'FR|NFR|REQ|R|RF|RNF'), 1);
  assert.equal(headingCount(headings, 'FR|NFR|REQ', 'FR|NFR|REQ|R'), 0);
  const lines = tokenLines([...docs, doc('specs/001-a/plan.md', 'plan', 'Cubre RF-001.\n'), doc('README.md', 'context', 'RF-1\n')]);
  assert.deepEqual(lines.map(l => `${l.stratum}:${l.path}:${l.line}`), ['spec:specs/001-a/spec.md:3', 'spec:specs/001-a/spec.md:4', 'spec:specs/001-a/spec.md:8', 'spec:specs/001-a/spec.md:9', 'trace:specs/001-a/tasks.md:1', 'trace:specs/001-a/plan.md:1']);
  assert.deepEqual(modalLessCounts([doc('specs/001-a/spec.md', 'spec', '- RF-001: El sistema guardará.\n- RF-002: El sistema DEBE guardar.\n| RF-003 | guardará |\n- ver RF-001\n')]),
    { specLines: 4, withModal: 1, modalLess: 3, modalLessDefining: 1, modalLessTableRow: 1 });
});

test('the judge accepts an unchanged assessment and rejects changes the predictions do not allow', async () => {
  const docs = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- RF-001: El servicio DEBE guardar registros.\n'), doc('specs/001-demo/tasks.md', 'tasks', '# Tasks\n\n- [ ] T001 Implementar RF-001.\n')];
  const make = (parts: typeof docs) => analyze({ name: 'x', artifacts: parts.map(d => classifyArtifact(d.path, d.content)) });
  const a = await make(docs);
  assert.deepEqual(judge(a, a, docs), []);
  const clone = (): Assessment => structuredClone(a);
  // An undefined-reference error for an ID the spec names.
  const wrong = clone();
  wrong.findings.push({ ...wrong.findings[0] ?? { id: 'x', practiceId: 'I2.3', dimension: 'I2', severity: 'error', message: '', suggestion: '', source: 'rule', params: {} }, code: 'I2.3.undefined-reference', practiceId: 'I2.3', params: { id: 'RF-001' }, evidence: [{ path: 'specs/001-demo/tasks.md', line: 3, text: '- [ ] T001 Implementar RF-001.' }] });
  assert.match(judge(a, wrong, docs).join('|'), /although a spec line names it/);
  // A status outside the identification and traceability practices.
  const status = clone();
  status.practices.find(p => p.id === 'E1.4')!.status = 'missing';
  assert.match(judge(a, status, docs).join('|'), /E1\.4 changed/);
  // A feature without a token must be identical.
  const plain = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- FR-001: The service MUST save records.\n')];
  const before = await make(plain), moved = structuredClone(before);
  moved.practices.find(p => p.id === 'I1.2')!.status = 'partial';
  assert.deepEqual(judge(before, before, plain), []);
  assert.match(judge(before, moved, plain).join('|'), /without an RF\/RNF token/);
  // An added reference outside the family gate (a spec that names no RF/RNF ID).
  const radio = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- FR-001: The service MUST save records.\n'), doc('specs/001-demo/tasks.md', 'tasks', '# Tasks\n\n- RF-433\n')];
  const gated = await make(radio);
  gated.traceability.push({ from: 'specs/001-demo/tasks.md', to: 'RF-433', evidence: { path: 'specs/001-demo/tasks.md', line: 3, text: '- RF-433' }, resolved: false });
  assert.match(judge(await make(radio), gated, radio).join('|'), /outside the family gate/);
});

test('the judge reads the whole line behind an evidence item, which the engine cuts at 300 characters (Amendment H171-2)', async () => {
  const long = '- [ ] T001 ' + 'x'.repeat(320) + ' Implementar RF-001.';
  const docs = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- RF-001: El servicio DEBE guardar registros.\n'), doc('specs/001-demo/tasks.md', 'tasks', '# Tasks\n\n' + long + '\n')];
  const before = await analyze({ name: 'x', artifacts: docs.map(d => classifyArtifact(d.path, d.content)) });
  const after = structuredClone(before);
  const item = { path: 'specs/001-demo/tasks.md', line: 3, text: long.slice(0, 300) };
  assert.equal(/RF-001/.test(item.text), false);
  after.traceability.push({ from: item.path, to: 'RF-001', evidence: item, resolved: true });
  for (const id of ['I2.3', 'C1.3', 'C2.3']) Object.assign(after.practices.find(p => p.id === id)!, { status: 'partial', evidence: [item], reasonCode: 'reason.signals-found' });
  assert.deepEqual(judge(before, after, docs).filter(v => /evidence/.test(v)), []);
});

test('the judge compares B171 with the H171a engine (B171b) on the twins without a violation', { skip: (() => { try { for (const sha of [B171, B171B_ENGINE]) execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { stdio: 'ignore' }); return false; } catch { return 'B171 or B171b is not in this clone (shallow)'; } })() }, async () => {
  const { archiveEngine } = await import('../scripts/precision/engines.js');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h171-test-'));
  try {
    // H171b changes admission, which this judge forbids by design, so the comparison is with the H171a engine (prediction 1c).
    const before = await archiveEngine(B171, join(temp, 'b')), after = await archiveEngine(B171B_ENGINE, join(temp, 'c'));
    const violations: string[] = [];
    for (const twin of cases) {
      const set = { name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => before.classifyArtifact(path, lines.join('\n') + '\n')) };
      const [was, now] = [await before.analyze(set), await after.analyze(set)];
      violations.push(...judge(was, now, set.artifacts).map(v => `${twin.id}: ${v}`));
    }
    assert.deepEqual(violations, []);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
