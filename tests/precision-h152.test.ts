import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { documentsOf, failingLines, judge } from '../scripts/precision/h152-judge.js';
import { newlyFailing, newlyPassing } from '../scripts/precision/h152-policy.js';
import { newlyFailing as newlyFailingH152a } from '../scripts/precision/h152a-policy.js';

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
  // From engine 0.1.24 on, H152a (#152) meets H152's expectation on the twins its policy changes (two obligatory
  // modals); tests/precision-h152a.test.ts asserts that, so they leave this B152 pin.
  const pinned = cases.filter(t => !Object.values(t.files).flat().some(newlyFailingH152a));
  assert.equal(cases.length - pinned.length, 8);
  for (const twin of pinned) {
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

test('every H152 twin meets its expected E2.1 status and complete findings', { skip: process.env.SPECTORQUE_H152_TESTS === '1' ? false : 'H152 stopped at gate 4 (reverted): set SPECTORQUE_H152_TESTS=1 for the red run' }, async () => {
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
  const failing = failingLines(artifacts);
  const docs = documentsOf(artifacts);
  assert.deepEqual(failing.map(e => `${e.path}:${e.line}:${e.spec}:${e.flagged}`), ['specs/001-demo/spec.md:6:true:true']);
  // Both arms are built from one assessment, so the test does not depend on the engine's E2.1 rule: B152 reports no
  // finding on line 6 and E2.1 supported with both lines as evidence; H152 adds the finding (the English twin's, on the
  // Spanish line) and E2.1 falls to partial. The twin is too small to be scored, so E2 and the total get set scores.
  const lines = twin.files['specs/001-demo/spec.md'];
  const spec = (line: number) => ({ path: 'specs/001-demo/spec.md', line, text: lines[line - 1] });
  const before = await analyze({ name: twin.id, artifacts });
  before.findings = before.findings.filter(f => f.practiceId !== 'E2.1');
  Object.assign(before.practices.find(p => p.id === 'E2.1')!, { status: 'supported', reasonCode: 'reason.check-satisfied', evidence: [spec(5), spec(6)] });
  before.dimensions.find(d => d.id === 'E2')!.score = 2;
  before.summary.score = 20;
  const english = await analyze({ name: 'en', artifacts: artifactsOf(cases.find(c => c.id === 'mixed-status-en')!) });
  const finding = { ...english.findings.find(f => f.practiceId === 'E2.1')!, evidence: [spec(6)] };
  const after = structuredClone(before);
  after.findings.push(finding);
  Object.assign(after.practices.find(p => p.id === 'E2.1')!, { status: 'partial', reasonCode: 'reason.signals-found', evidence: [spec(5)] });
  after.dimensions.find(d => d.id === 'E2')!.score = 1;
  after.summary.score = 19;
  const counts = (a: typeof after) => Object.assign(a.summary, Object.fromEntries((['supported', 'partial', 'missing', 'unknown'] as const).map(s => [s, a.practices.filter(p => p.status === s).length])));
  counts(before); counts(after);
  assert.deepEqual(judge(before, structuredClone(before), failing, docs), []);
  // The predicted change, as the candidate makes it: one finding on the newly flagged line, E2.1 falls, E2 and the total fall.
  assert.deepEqual(judge(before, after, failing, docs), []);
  const broken = (change: (a: typeof after) => void, from = before, lines = failing) => { const a = structuredClone(after); change(a); return judge(from, a, lines, docs); };
  const e21 = (a: typeof after) => a.practices.find(p => p.id === 'E2.1')!;
  const added = after.findings.find(f => f.practiceId === 'E2.1')!;
  assert.deepEqual(broken(a => { a.findings.push({ ...added, id: 'extra', evidence: [{ ...added.evidence[0], line: 5 }] }); }), ['finding added E2.1|specs/001-demo/spec.md|5|E2.1.compound-obligation']);
  assert.match(broken(a => { a.findings.find(f => f.practiceId === 'E2.1')!.code = 'E1.2.unbounded-wording'; }).join(), /finding added/);
  // Status: only down, and only with a newly failing spec line.
  assert.deepEqual(broken(a => { Object.assign(e21(a), { status: 'unknown', reasonCode: 'reason.signals-found' }); a.summary.partial--; a.summary.unknown++; }), ['E2.1 supported->unknown']);
  assert.deepEqual(broken(a => a, before, failing.map(e => ({ ...e, spec: false }))), ['E2.1 supported->partial without a newly failing spec line', 'E2.1 evidence specs/001-demo/spec.md:6 left without being a newly failing spec line']);
  // Evidence: lost only on newly failing spec lines, gained only to replace them, kept lines unchanged.
  assert.deepEqual(broken(a => { e21(a).evidence = []; }), ['E2.1 evidence specs/001-demo/spec.md:5 left without being a newly failing spec line', 'E2.1 reason reason.signals-found']);
  assert.deepEqual(broken(a => { e21(a).evidence.push({ path: 'specs/001-demo/tasks.md', line: 99, text: '' }); }), ['E2.1 evidence specs/001-demo/tasks.md:99 gained is not a passing spec line']);
  assert.deepEqual(broken(a => { e21(a).evidence.push({ path: 'specs/001-demo/spec.md', line: 2, text: '' }, { path: 'specs/001-demo/spec.md', line: 3, text: '' }); }), ['E2.1 evidence gained 2 lines for 1 lost']);
  assert.deepEqual(broken(a => { e21(a).evidence[0].text = 'changed'; }), ['E2.1 evidence kept a line with a different text']);
  const sameStatus = structuredClone(before);
  e21(sameStatus).evidence = [{ path: 'specs/001-demo/spec.md', line: 5, text: lines[4] }];
  assert.deepEqual(judge(sameStatus, (() => { const a = structuredClone(sameStatus); e21(a).evidence[0].line = 4; e21(a).evidence[0].text = lines[3]; return a; })(), failing, docs),
    ['E2.1 evidence specs/001-demo/spec.md:5 left without being a newly failing spec line']);
  assert.deepEqual(broken(a => { e21(a).reasonCode = 'reason.no-evidence'; }), ['E2.1 reason reason.no-evidence']);
  // Scores: E2 and the total only fall.
  assert.deepEqual(broken(a => { a.dimensions.find(d => d.id === 'E2')!.score = 3; }), ['dimension E2 2->3']);
  assert.deepEqual(broken(a => { a.summary.score = 21; }), ['total 20->21']);
  assert.deepEqual(broken(a => { a.dimensions.find(d => d.id === 'E1')!.score = 0; }).filter(v => v.startsWith('dimension')), [`dimension E1 ${before.dimensions.find(d => d.id === 'E1')!.score}->0`]);
  // Everything else is identical.
  assert.deepEqual(broken(a => { a.practices.find(p => p.id === 'E1.2')!.evidence.push({ path: 'x', line: 1, text: '' }); }), ['E1.2 changed']);
  assert.deepEqual(broken(a => { a.decisions.push({ path: 'x', line: 1, text: '' }); }), ['decisions changed']);
  assert.deepEqual(broken(a => { a.summary.partial++; }), ['summary counts']);
  assert.deepEqual(broken(a => { a.practices.pop(); }).at(-1), 'practice or dimension set changed');
  // The reverse direction (a finding removed, E2.1 rising) is never predicted.
  const reverse = judge(after, before, failing, docs).join('; ');
  assert.match(reverse, /finding removed/);
  assert.match(reverse, /E2\.1 partial->supported/);
  // Without a newly failing line, any change is a violation.
  assert.deepEqual(judge(before, after, [], docs), ['assessment changed without a newly failing line']);
});
