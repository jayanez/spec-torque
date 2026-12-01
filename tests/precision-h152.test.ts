import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { failingLines, judge } from '../scripts/precision/h152-judge.js';
import { newlyFailing, newlyPassing } from '../scripts/precision/h152-policy.js';

// H152 (#152): the Spanish obligatory modals DEBEN, DEBERÁ and DEBERÁN in E2.1 (docs/precision-h152.md). Frozen
// before the candidate with a pin of B152 (every English case, control and limit met, exactly the Spanish targets and
// the versioned row failed); since the candidate (engine 0.1.24) the H152 expectations replace that pin. On B152
// they fail on exactly those 10 cases.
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

test('the frozen reference policy finds a newly failing line exactly in the Spanish targets', () => {
  for (const twin of cases) {
    const lines = Object.values(twin.files).flat();
    assert.equal(lines.some(newlyFailing), spanishTarget(twin) || twin.construct === 'versioned', twin.id);
    assert.equal(lines.some(newlyPassing), false, twin.id);
  }
});

test('every H152 twin meets its expected E2.1 status and complete findings', async () => {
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
  assert.deepEqual(failing.map(e => `${e.path}:${e.line}:${e.spec}:${e.flagged}`), ['specs/001-demo/spec.md:6:true:true']);
  // The candidate's own assessment of the twin, and B152's derived from it: no finding on line 6, E2.1 supported with
  // both lines as evidence, and E2 and the total one point higher when scored (the judge checks direction, not the exact score).
  const after = await analyze({ name: twin.id, artifacts });
  const before = structuredClone(after);
  before.findings = before.findings.filter(f => f.practiceId !== 'E2.1');
  const lines = twin.files['specs/001-demo/spec.md'];
  Object.assign(before.practices.find(p => p.id === 'E2.1')!, { status: 'supported', reasonCode: 'reason.check-satisfied',
    evidence: [5, 6].map(line => ({ path: 'specs/001-demo/spec.md', line, text: lines[line - 1] })) });
  const e2 = before.dimensions.find(d => d.id === 'E2')!;
  if (e2.score !== null) e2.score += 1;
  if (before.summary.score !== null) before.summary.score += 1;
  before.summary.supported++; before.summary.partial--;
  assert.equal(after.practices.find(p => p.id === 'E2.1')!.status, 'partial');
  assert.deepEqual(judge(before, structuredClone(before), failing), []);
  // The predicted change, as the candidate makes it: one finding on the newly flagged line, E2.1 falls, E2 and the total fall.
  assert.deepEqual(judge(before, after, failing), []);
  const broken = (change: (a: typeof after) => void) => { const a = structuredClone(after); change(a); return judge(before, a, failing).join('; '); };
  const added = after.findings.find(f => f.practiceId === 'E2.1')!;
  assert.match(broken(a => { a.findings.push({ ...added, id: 'extra', evidence: [{ ...added.evidence[0], line: 5 }] }); }), /finding added E2\.1\|specs\/001-demo\/spec\.md\|5/);
  assert.match(broken(a => { a.findings.find(f => f.practiceId === 'E2.1')!.code = 'E1.2.unbounded-wording'; }), /finding added/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.evidence = []; }), /left without being a newly failing spec line/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.reasonCode = 'reason.no-evidence'; }), /E2\.1 reason/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E1.2')!.status = 'unknown'; }), /E1\.2 changed/);
  assert.match(broken(a => { a.decisions.push({ path: 'x', line: 1, text: '' }); }), /decisions changed/);
  assert.match(broken(a => { a.summary.partial++; }), /summary counts/);
  // The reverse direction (a finding removed, E2.1 rising) is never predicted.
  const reverse = judge(after, before, failing).join('; ');
  assert.match(reverse, /finding removed/);
  assert.match(reverse, /E2\.1 partial->supported/);
  // Without a newly failing line, any change is a violation.
  assert.deepEqual(judge(before, after, []), ['assessment changed without a newly failing line']);
});
