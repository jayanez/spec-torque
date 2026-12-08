import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';

// H173b (#173): ID ranges cited by plan and tasks lines resolve every ID they cover (docs/precision-h173b.md). Frozen before
// the candidate with the B173b pin: on B173b (develop 85d1bdca0e16e98ac424a185f3d2a30b690025c1, engine 0.1.29) the H173b expectations run only with SPECTORQUE_H173B_TESTS=1
// (and fail there); from the candidate on they are always on, and the B173b pin runs with SPECTORQUE_H173B_BASELINE=1 on a
// B173b engine. The twins are H173a's, unchanged (fixtures/precision/h173a-pairs.json); its judge and packet are reused as they are.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>;
  expected: Record<string, string>; findings: string[]; traceability: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h173a-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const onBaseline = (ENGINE_VERSION as string) === '0.1.29';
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

test('H173b twins have unique IDs and an EN/ES twin of the same construct; targets are unmet and the others met on B173b', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(cases.length, 36);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
    assert.equal(entry.baseline, entry.construct === 'target' ? 'unmet' : 'met', entry.id);
  }
  const text = (id: string) => Object.values(cases.find(c => c.id === id)!.files).flat().join('\n');
  assert.match(text('bare-en-dash-es'), /RF-001–004/u);
  assert.match(text('hyphen-prefixed-en'), /FR-001-FR-003/u);
  assert.match(text('word-es'), /RF-001 a RF-003/u);
  // H173's failure: the range qualified by another specification removes the endpoint's undefined-reference error.
  assert.match(text('other-spec-en'), /SPEC-002 FR-001-FR-003/u);
  assert.deepEqual(cases.find(c => c.id === 'other-spec-en')!.findings, []);
  assert.match(text('underscore-es'), /x_RF-001-RF-003/u);
});

test('B173b meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H173B_BASELINE === '1' || onBaseline ? false : 'the B173b pin: set SPECTORQUE_H173B_BASELINE=1 on a B173b engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin), twin.baseline === 'met', twin.id);
});

test('every H173b twin meets its expected statuses, complete findings and traceability', { skip: !onBaseline || process.env.SPECTORQUE_H173B_TESTS === '1' ? false : 'H173b expectations: on B173b set SPECTORQUE_H173B_TESTS=1 (they fail there by design)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});
