import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Artifact, Assessment } from '../src/core.js';
import { judge, rangeCitations, rangesIn } from '../scripts/precision/h173-judge.js';

// H173 (#173): ID ranges cited by plan and tasks lines resolve every ID they cover (docs/precision-h173.md). Frozen before
// the candidate with the B173 pin: on B173 (develop 8c5fc8a, engine 0.1.28) the H173 expectations run only with SPECTORQUE_H173_TESTS=1 (and
// fail there); from the candidate on they are always on, and the B173 pin runs with SPECTORQUE_H173_BASELINE=1 on a B173 engine.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>;
  expected: Record<string, string>; findings: string[]; traceability: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h173-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const onBaseline = (ENGINE_VERSION as string) === '0.1.28';
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
    traceability: a.traceability.map(t => `${t.to}|${t.resolved}`),
  };
};
const meets = async (twin: Twin) => {
  const { status, findings, traceability } = await run(twin);
  return isDeepStrictEqual(status, twin.expected) && isDeepStrictEqual(findings, [...twin.findings].sort()) && isDeepStrictEqual(traceability, twin.traceability);
};

test('H173 twins have unique IDs and an EN/ES twin of the same construct; targets are unmet and controls met on B173', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
    assert.equal(entry.baseline, entry.construct === 'target' ? 'unmet' : 'met', entry.id);
  }
  // The issue's forms, in both languages: `REQ-001–004`, `REQ-001-REQ-004`, `RF-001 a RF-004`.
  const text = (id: string) => Object.values(cases.find(c => c.id === id)!.files).flat().join('\n');
  assert.match(text('bare-en-dash-es'), /RF-001–004/u);
  assert.match(text('hyphen-prefixed-en'), /FR-001-FR-003/u);
  assert.match(text('word-es'), /RF-001 a RF-003/u);
});

test('B173 meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H173_BASELINE === '1' || onBaseline ? false : 'the B173 pin: set SPECTORQUE_H173_BASELINE=1 on a B173 engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin), twin.baseline === 'met', twin.id);
});

// H173 stopped at gate 1 and its candidate was reverted (docs/precision-h173.md), so no engine meets these expectations: they run only
// with SPECTORQUE_H173_TESTS=1, whatever the engine version (engine 0.1.29, H189, is no H173 candidate).
test('every H173 twin meets its expected statuses, complete findings and traceability', { skip: process.env.SPECTORQUE_H173_TESTS === '1' ? false : 'H173 stopped: its expectations run only with SPECTORQUE_H173_TESTS=1 (they fail on every engine)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

// ---- The judge's readers and its checks ----------------------------------------------------------------------------
test('the judge reads an expandable range by its own grammar', () => {
  const read = (text: string) => rangesIn(text).map(r => r.ids.join(','));
  assert.deepEqual(read('Implement REQ-001–004.'), ['REQ-001,REQ-002,REQ-003,REQ-004']);
  assert.deepEqual(read('FR-001-FR-003 and fr-7..fr-9'), ['FR-001,FR-002,FR-003', 'FR-7,FR-8,FR-9']);
  assert.deepEqual(read('Cubre RF-001 a RF-003 y RNF-01 to RNF-02.'), ['RF-001,RF-002,RF-003', 'RNF-01,RNF-02']);
  assert.deepEqual(read('FR-008 to FR-12'), ['FR-008,FR-009,FR-010,FR-011,FR-12']);
  for (const text of ['FR-003-FR-001', 'FR-001-FR-201', 'FR-001–04', 'FR-001 to 3 nodes', 'FR-001 to NFR-003', 'VPC-FR-001 to VPC-FR-003', 'FR-001 and FR-003', 'FR-001-003', 'SC-001 to SC-003', 'FR-001 to FR-001']) {
    assert.deepEqual(read(text), [], text);
  }
});

const doc = (path: string, role: Artifact['role'], content: string) => ({ path, role, content, archived: false, featureId: path.replace(/\/[^/]+$/, '') });

test('the judge reads range citations from plan and tasks lines of active documents only', () => {
  const docs = [doc('specs/001-a/spec.md', 'spec', '- FR-001 to FR-003: The system MUST log.\n'), doc('specs/001-a/tasks.md', 'tasks', '# Tasks\n\n- [ ] T001 FR-001-FR-002\n'),
    doc('specs/001-a/plan.md', 'plan', 'Covers REQ-1–3.\n'), { ...doc('specs/001-b/tasks.md', 'tasks', 'FR-001 to FR-009\n'), archived: true }];
  assert.deepEqual(rangeCitations(docs).map(c => `${c.path}:${c.line}:${c.ids.join(',')}`), ['specs/001-a/tasks.md:3:FR-001,FR-002', 'specs/001-a/plan.md:1:REQ-1,REQ-2,REQ-3']);
});

test('the judge accepts the predicted change and rejects any other', async () => {
  const docs = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- FR-001: The system MUST log.\n- FR-003: The system MUST export.\n'),
    doc('specs/001-demo/tasks.md', 'tasks', '# Tasks\n\n- [ ] T001 Implement FR-001 to FR-003.\n')];
  const before = await analyze({ name: 'x', artifacts: docs.map(d => classifyArtifact(d.path, d.content)) });
  // Whatever engine runs the test, the B173 reading cites only the endpoints.
  before.traceability = before.traceability.filter(t => t.to !== 'FR-002');
  before.findings = before.findings.filter(f => f.params.id !== 'FR-002');
  const tasksLine = { path: 'specs/001-demo/tasks.md', line: 3, text: '- [ ] T001 Implement FR-001 to FR-003.' };
  const predicted = (): Assessment => {
    const a = structuredClone(before);
    a.traceability.splice(1, 0, { from: tasksLine.path, to: 'FR-002', evidence: tasksLine, resolved: false });
    a.findings.push({ id: 'y', practiceId: 'I2.3', dimension: 'I2', severity: 'error', code: 'I2.3.undefined-reference', params: { id: 'FR-002' }, message: '', suggestion: '', source: 'rule', evidence: [tasksLine] });
    return a;
  };
  assert.deepEqual(judge(before, before, docs), []);
  assert.deepEqual(judge(before, predicted(), docs), []);
  const outside = predicted();
  outside.traceability[1].to = 'FR-004';
  assert.match(judge(before, outside, docs).join('|'), /FR-004 added .* which no range there covers/);
  const flipped = predicted();
  flipped.traceability[0].resolved = !flipped.traceability[0].resolved;
  assert.match(judge(before, flipped, docs).join('|'), /removed or changed/);
  const extra = predicted();
  extra.findings.push({ ...extra.findings.at(-1)!, code: 'E1.2.unbounded-wording', practiceId: 'E1.2', severity: 'warning' });
  assert.match(judge(before, extra, docs).join('|'), /E1\.2\.unbounded-wording added/);
  const resolvedAdded = predicted();
  resolvedAdded.traceability[1].resolved = true;
  assert.match(judge(before, resolvedAdded, docs).join('|'), /without an added unresolved entry/);
  const removed = structuredClone(before);
  removed.findings = removed.findings.slice(1);
  if (before.findings.length) assert.match(judge(before, removed, docs).join('|'), /finding was removed/);
  const practice = predicted();
  practice.practices.find(p => p.id === 'I2.3')!.status = 'missing';
  assert.match(judge(before, practice, docs).join('|'), /practices changed/);
  // A feature without a range citation must be identical.
  const plain = [docs[0], doc('specs/001-demo/tasks.md', 'tasks', '- [ ] T001 Implement FR-001.\n')];
  const p = await analyze({ name: 'x', artifacts: plain.map(d => classifyArtifact(d.path, d.content)) });
  const changed = structuredClone(p);
  changed.traceability.push({ ...changed.traceability[0], to: 'FR-002' });
  assert.match(judge(p, changed, plain).join('|'), /without a range citation/);
});
