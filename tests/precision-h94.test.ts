import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import { exemptLines, judge } from '../scripts/precision/e21-judge.js';
import { exempt, flagged } from '../scripts/precision/e21-policy.js';

// H94 (#94): a coordinated noun-list subject with one modal and one predicate as one E2.1 obligation. Measured on
// 2026-12-01 and stopped at gate 4 (docs/precision-decisions.md), so the engine keeps the baseline rule: the
// always-on test pins it (it fails exactly the targets, by one E2.1 finding each), and SPECTORQUE_H94_TESTS=1
// runs the H94 expectations, which fail on the 14 targets. The judge tests below keep e21-judge.ts usable for H94a.
type Twin = { id: string; construct: 'coordinated-subject' | 'counterexample' | 'control'; language: 'en' | 'es'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const { cases: rows } = JSON.parse(readFileSync(new URL('../fixtures/precision/h94-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] };
// Versioned expectations (H152, #152): a later hypothesis that changes what an H94 row measures adds a row of its own
// with `supersedes`, and from its engine version on that row's expectation replaces the H94 row here. The H94 rows are
// never edited, and they stay the expectation for every earlier engine.
type Versioned = Twin & { supersedes: { fixture: string; id: string; from: string } };
const atOrAfter = (version: string, from: string) => {
  const [a, b] = [version, from].map(v => v.split('.').map(Number));
  return (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) >= 0;
};
const versioned = (JSON.parse(readFileSync(new URL('../fixtures/precision/h152-pairs.json', import.meta.url), 'utf8')) as { cases: Partial<Versioned>[] }).cases
  .filter((c): c is Versioned => c.supersedes?.fixture === 'fixtures/precision/h94-pairs.json' && atOrAfter(ENGINE_VERSION, c.supersedes.from));
const superseded = new Set(versioned.map(c => c.supersedes.id));
/** The H94 rows with every superseded row's expectation replaced for this engine version. */
const cases = rows.map(row => {
  const later = versioned.find(c => c.supersedes.id === row.id);
  return later ? { ...row, expected: later.expected, findings: later.findings } : row;
});
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n')) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
  };
};

test('H94 twins have unique IDs, an EN/ES twin of the same construct and all three constructs', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.match(entry.id, /-(en|es)$/u, entry.id);
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
  }
  assert.deepEqual([...new Set(cases.map(c => c.construct))].sort(), ['control', 'coordinated-subject', 'counterexample']);
});

test('the baseline meets every counterexample and control and fails each target by one E2.1 finding', async () => {
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (twin.construct !== 'coordinated-subject') {
      assert.deepEqual(status, twin.expected, twin.id);
      assert.deepEqual(findings, [...twin.findings].sort(), twin.id);
      continue;
    }
    // The status moves except where the target line is not a spec line (plan-line-*).
    assert.equal(JSON.stringify(status) === JSON.stringify(twin.expected), twin.id.startsWith('plan-line-'), twin.id);
    const extra = findings.filter(k => !twin.findings.includes(k));
    assert.equal(extra.length, 1, twin.id);
    assert.match(extra[0], /^E2\.1\|/u, twin.id);
    assert.deepEqual(findings.filter(k => k !== extra[0]), [...twin.findings].sort(), twin.id);
  }
});

test('the frozen reference policy exempts exactly the target lines, with rule 7 for continuations', async () => {
  // A superseded row now measures a later hypothesis's rule, which the H94 reference policy does not describe.
  for (const twin of cases.filter(c => !superseded.has(c.id))) {
    const a = await analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n')) });
    for (const finding of a.findings.filter(f => f.practiceId === 'E2.1')) {
      const { path, line, text } = finding.evidence[0];
      assert.equal(flagged(text), true, twin.id);
      const target = !twin.findings.includes(`E2.1|${path}|${line}`);
      // Rule 7: a hard-wrapped continuation keeps its finding, whatever its text alone would say. This
      // mirrors the engine's H5a test for the twins: an indented line after a text line that is not
      // itself a block start (list marker, heading, table, quote, fence).
      const previous = twin.files[path][line - 2] ?? '';
      const continuation = previous.trim() !== '' && !/^\s*(?:#|\||>|```|~~~)/u.test(previous) && !/^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/u.test(text);
      assert.equal(exempt(text) && !continuation, target, `${twin.id}: ${text}`);
      if (twin.construct === 'counterexample' && twin.id.startsWith('continuation-')) assert.equal(exempt(text) && continuation, true, twin.id);
    }
  }
});

test('every H94 twin meets its expected E2.1 status and complete findings', { skip: process.env.SPECTORQUE_H94_TESTS === '1' ? false : 'H94 stopped at gate 4 (not built): set SPECTORQUE_H94_TESTS=1 for the red run' }, async () => {
  const unmet = [];
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (JSON.stringify(status) !== JSON.stringify(twin.expected) || JSON.stringify(findings) !== JSON.stringify([...twin.findings].sort())) unmet.push(twin.id);
  }
  assert.deepEqual(unmet, []);
});

test('the H94 judge allows exactly the predicted changes', async () => {
  const twin = cases.find(c => c.id === 'mixed-status-en')!;
  const artifacts = Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
  const before = await analyze({ name: twin.id, artifacts });
  const exempted = exemptLines(before, artifacts);
  assert.deepEqual(exempted.map(e => `${e.path}:${e.line}:${e.spec}`), ['specs/001-demo/spec.md:5:true']);
  const copy = () => structuredClone(before);
  const target = (f: (typeof before.findings)[number]) => f.practiceId === 'E2.1' && f.evidence[0].line === 5;
  // The baseline compared with itself keeps the exempt finding.
  assert.deepEqual(judge(before, copy(), exempted).map(v => v.split(' ').slice(0, 3).join(' ')), ['exempt finding kept']);
  // The predicted change: the finding goes, E2.1 rises with the exempt line as evidence, and E2 and the total rise.
  const after = copy();
  after.findings = after.findings.filter(f => !target(f));
  const e21 = after.practices.find(p => p.id === 'E2.1')!;
  Object.assign(e21, { status: 'partial', evidence: [{ path: 'specs/001-demo/spec.md', line: 5, text: twin.files['specs/001-demo/spec.md'][4] }], reasonCode: 'reason.signals-found' });
  after.summary.missing--; after.summary.partial++;
  assert.deepEqual(judge(before, after, exempted), []);
  const broken = (change: (a: typeof before) => void) => { const a = structuredClone(after); change(a); return judge(before, a, exempted).join('; '); };
  assert.match(broken(a => a.findings.push({ ...a.findings[0], id: 'extra' })), /finding added/);
  assert.match(broken(a => { a.findings = a.findings.filter(f => f.practiceId !== 'E2.1'); }), /finding removed E2\.1\|specs\/001-demo\/spec\.md\|6/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.status = 'unknown'; a.summary.partial--; a.summary.unknown++; }), /E2\.1 missing->unknown/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.evidence = [{ path: 'specs/001-demo/spec.md', line: 6, text: '' }]; }), /not an exempt spec line/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E2.1')!.reasonCode = 'reason.no-evidence'; }), /E2\.1 reason/);
  assert.match(broken(a => { a.practices.find(p => p.id === 'E1.2')!.status = 'unknown'; }), /E1\.2 changed/);
  assert.match(broken(a => { a.decisions.push({ path: 'x', line: 1, text: '' }); }), /decisions changed/);
  assert.match(broken(a => { a.summary.missing++; }), /summary counts/);
  // Without an exempt line, any change is a violation.
  assert.deepEqual(judge(before, after, []), ['assessment changed without an exempt line']);
  assert.throws(() => exemptLines(before, []), /not in the set/);
});
