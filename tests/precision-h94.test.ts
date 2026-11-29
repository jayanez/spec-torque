import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { exempt, flagged } from '../scripts/precision/e21-policy.js';

// H94 (#94), pre-registered and not yet built: a coordinated noun-list subject with one modal and one
// predicate is one obligation for E2.1. The twins are the future failing tests. Until the candidate
// lands, the always-on test pins the baseline (it fails exactly the targets, by one E2.1 finding each);
// SPECTORQUE_H94_TESTS=1 runs the H94 expectations, which fail on the 14 targets today.
type Twin = { id: string; construct: 'coordinated-subject' | 'counterexample' | 'control'; language: 'en' | 'es'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const { cases } = JSON.parse(readFileSync(new URL('../fixtures/precision/h94-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] };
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
  for (const twin of cases) {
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

test('every H94 twin meets its expected E2.1 status and complete findings', { skip: process.env.SPECTORQUE_H94_TESTS === '1' ? false : 'H94 is pre-registered, not built: set SPECTORQUE_H94_TESTS=1 for the red run' }, async () => {
  const unmet = [];
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (JSON.stringify(status) !== JSON.stringify(twin.expected) || JSON.stringify(findings) !== JSON.stringify([...twin.findings].sort())) unmet.push(twin.id);
  }
  assert.deepEqual(unmet, []);
});
