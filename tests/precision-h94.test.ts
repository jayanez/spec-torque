import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { continuations } from '../scripts/precision/e21-judge.js';
import { exempt, flagged } from '../scripts/precision/e21-policy.js';

// H94 (#94, engine 0.1.24): a coordinated noun-list subject with one modal and one predicate is one obligation for
// E2.1. As pre-registered, the H94 expectations replace the baseline pin now that the candidate has landed; the
// baseline (B94, engine 0.1.23) still meets 30 of the 44 twins and fails exactly the 14 targets, which
// `verification.ts synthetic --baseline <B94>` and `e21-judge.ts --baseline <B94>` show (docs/precision-h94.md).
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

test('the frozen reference policy exempts exactly the target lines, with rule 7 for continuations', async () => {
  let targets = 0;
  for (const twin of cases) {
    for (const [path, lines] of Object.entries(twin.files)) {
      // Rule 7 through the judge's copy of the engine's H5a continuation flag.
      const continued = continuations(lines.join('\n') + '\n');
      lines.forEach((text, index) => {
        if (!flagged(text)) return;
        const target = twin.construct === 'coordinated-subject' && !twin.findings.includes(`E2.1|${path}|${index + 1}`);
        if (target) targets++;
        assert.equal(exempt(text) && !continued[index], target, `${twin.id}: ${text}`);
        if (twin.id.startsWith('continuation-')) assert.equal(exempt(text) && continued[index], true, twin.id);
      });
    }
    const a = await analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n')) });
    for (const finding of a.findings.filter(f => f.practiceId === 'E2.1')) assert.equal(finding.code, 'E2.1.compound-obligation', twin.id);
  }
  assert.equal(targets, 14);
});

test('every H94 twin meets its expected E2.1 status and complete findings', async () => {
  const unmet = [];
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (JSON.stringify(status) !== JSON.stringify(twin.expected) || JSON.stringify(findings) !== JSON.stringify([...twin.findings].sort())) unmet.push(twin.id);
  }
  assert.deepEqual(unmet, []);
});
