import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { failingLines, judge } from '../scripts/precision/h152-judge.js';
import { newlyFailing, newlyPassing } from '../scripts/precision/h152-policy.js';

// H152 (#152): the Spanish obligatory modals DEBEN, DEBERÁ and DEBERÁN in E2.1 (docs/precision-h152.md). Measured on
// 2026-12-01 and stopped at gate 4 (docs/precision-decisions.md), so the engine keeps the B152 rule: the always-on test
// pins it (every English case, control and limit met, exactly the Spanish targets and the versioned row failed), and
// SPECTORQUE_H152_TESTS=1 runs the H152 expectations, which fail on those 10 cases. The versioned row never applied.
type Twin = { id: string; construct: 'target' | 'control' | 'limit' | 'versioned'; language: 'en' | 'es'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string; supersedes?: { fixture: string; id: string; from: string } };
const { cases } = JSON.parse(readFileSync(new URL('../fixtures/precision/h152-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] };
const h94 = (JSON.parse(readFileSync(new URL('../fixtures/precision/h94-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
    codes: a.findings.filter(f => f.practiceId === 'E2.1').map(f => f.code),
  };
};
const pairs = cases.filter(c => c.construct !== 'versioned');
/** Spanish targets: the cases B152 fails. Every other case (English, controls, the limit) B152 already meets. */
const spanishTarget = (twin: Twin) => twin.construct === 'target' && twin.language === 'es';

test('H152 twins have unique IDs and an EN/ES twin of the same construct; the versioned row copies its H94 row', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of pairs) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = pairs.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
  }
  assert.deepEqual([...new Set(cases.map(c => c.construct))].sort(), ['control', 'limit', 'target', 'versioned']);
  const [row] = cases.filter(c => c.construct === 'versioned');
  assert.deepEqual(row.supersedes, { fixture: 'fixtures/precision/h94-pairs.json', id: 'unmatched-modal-es', from: '0.1.24' });
  assert.deepEqual(row.files, h94.find(c => c.id === 'unmatched-modal-es')!.files);
});

test('B152 meets every English case, control and limit, and fails each Spanish target by one E2.1 finding or its status alone', async () => {
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (!spanishTarget(twin) && twin.construct !== 'versioned') {
      assert.deepEqual(status, twin.expected, twin.id);
      assert.deepEqual(findings, [...twin.findings].sort(), twin.id);
      continue;
    }
    // B152 reports nothing on the Spanish line; the status is supported except where only a plan line changes.
    assert.deepEqual(findings, [], twin.id);
    assert.deepEqual(status, { 'E2.1': 'supported' }, twin.id);
    assert.equal(twin.findings.length + Number(twin.expected['E2.1'] !== 'supported') >= 1, true, twin.id);
  }
});

test('the frozen reference policy finds a newly failing line exactly in the Spanish targets', () => {
  for (const twin of cases) {
    const lines = Object.values(twin.files).flat();
    assert.equal(lines.some(newlyFailing), spanishTarget(twin) || twin.construct === 'versioned', twin.id);
    assert.equal(lines.some(newlyPassing), false, twin.id);
  }
});

test('every H152 twin meets its expected E2.1 status and complete findings', { skip: process.env.SPECTORQUE_H152_TESTS === '1' ? false : 'H152 candidate not built yet: set SPECTORQUE_H152_TESTS=1 for the red run' }, async () => {
  const unmet = [];
  for (const twin of cases) {
    const { status, findings, codes } = await run(twin);
    if (JSON.stringify(status) !== JSON.stringify(twin.expected) || JSON.stringify(findings) !== JSON.stringify([...twin.findings].sort())
      || codes.some(code => code !== 'E2.1.compound-obligation')) unmet.push(twin.id);
  }
  assert.deepEqual(unmet, []);
});

test('the H152 judge allows exactly the predicted changes', async () => {
  const twin = cases.find(c => c.id === 'mixed-status-es')!;
  const artifacts = artifactsOf(twin);
  const before = await analyze({ name: twin.id, artifacts });
  const failing = failingLines(artifacts);
  assert.deepEqual(failing.map(e => `${e.path}:${e.line}:${e.spec}:${e.flagged}`), ['specs/001-demo/spec.md:6:true:true']);
  const copy = () => structuredClone(before);
  // B152 compared with itself is as predicted (H152 adds; it never has to).
  assert.deepEqual(judge(before, copy(), failing), []);
  // The predicted change: one finding on the newly flagged line, E2.1 falls, and E2 and the total fall.
  const after = copy();
  after.findings.push({ ...structuredClone(before.findings[0] ?? { id: 'x', practiceId: 'E2.1', severity: 'warning', message: '', evidence: [] }),
    id: 'added', practiceId: 'E2.1', code: 'E2.1.compound-obligation', evidence: [{ path: 'specs/001-demo/spec.md', line: 6, text: twin.files['specs/001-demo/spec.md'][5] }] } as never);
  const e21 = after.practices.find(p => p.id === 'E2.1')!;
  Object.assign(e21, { status: 'partial', evidence: e21.evidence.filter(e => e.line !== 6), reasonCode: 'reason.signals-found' });
  after.summary.supported--; after.summary.partial++;
  const e2 = after.dimensions.find(d => d.id === 'E2')!;
  if (e2.score !== null) e2.score -= 1;
  if (after.summary.score !== null) after.summary.score -= 1;
  assert.deepEqual(judge(before, after, failing), []);
  const broken = (change: (a: typeof before) => void) => { const a = structuredClone(after); change(a); return judge(before, a, failing).join('; '); };
  assert.match(broken(a => { a.findings.push({ ...a.findings.at(-1)!, id: 'extra', evidence: [{ path: 'specs/001-demo/spec.md', line: 5, text: '' }] }); }), /finding added E2\.1\|specs\/001-demo\/spec\.md\|5/);
  assert.match(broken(a => { a.findings.at(-1)!.code = 'E1.2.unbounded-wording'; }), /finding added/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.status = 'supported'; a.summary.partial--; a.summary.supported++; }), /E2\.1 changed beyond|E2\.1 reason|evidence/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.evidence = []; }), /left without being a newly failing spec line/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.reasonCode = 'reason.no-evidence'; }), /E2\.1 reason/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E1.2')!.status = 'unknown'; }), /E1\.2 changed/);
  assert.match(broken(a => { a.decisions.push({ path: 'x', line: 1, text: '' }); }), /decisions changed/);
  assert.match(broken(a => { a.summary.partial++; }), /summary counts/);
  if (after.summary.score !== null) assert.match(broken(a => { a.summary.score! += 2; }), /total/);
  // A removed finding is never predicted.
  const removedFrom = structuredClone(after);
  assert.match(judge(removedFrom, before, failing).join('; '), /finding removed/);
  // Without a newly failing line, any change is a violation.
  assert.deepEqual(judge(before, after, []), ['assessment changed without a newly failing line']);
});
