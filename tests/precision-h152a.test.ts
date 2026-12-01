import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, classifyArtifact } from '../src/core.js';
import { failingLines } from '../scripts/precision/h152a-judge.js';
import { baselineCompound, baselineFlagged, candidateCompound, candidateFlagged, newlyFailing, newlyPassing, obligatoryModals } from '../scripts/precision/h152a-policy.js';

// H152a (#152): DEBEN, DEBERÁ and DEBERÁN count in E2.1 only on lines with two or more obligatory modals
// (docs/precision-h152a.md). Frozen before the candidate: the always-on tests pin B152a (every English case, control and
// limit met, exactly the Spanish targets failed) and SPECTORQUE_H152A_TESTS=1 runs the H152a expectations.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const read = (name: string) => (JSON.parse(readFileSync(new URL(`../fixtures/precision/${name}`, import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const cases = read('h152a-pairs.json');
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
    codes: a.findings.filter(f => f.practiceId === 'E2.1').map(f => f.code),
  };
};
const spanishTarget = (twin: Twin) => twin.construct === 'target' && twin.language === 'es';
const meets = async (twin: Twin) => {
  const { status, findings, codes } = await run(twin);
  return JSON.stringify(status) === JSON.stringify(twin.expected) && JSON.stringify(findings) === JSON.stringify([...twin.findings].sort())
    && codes.every(code => code === 'E2.1.compound-obligation');
};

test('H152a twins have unique IDs and an EN/ES twin of the same construct, with the owner\'s two examples', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
  }
  const text = (id: string) => Object.values(cases.find(c => c.id === id)!.files).flat().join('\n');
  assert.match(text('two-modals-es'), /El sistema DEBERÁ registrar el pedido y DEBERÁ enviar un correo/u);
  assert.match(text('one-modal-subject-es'), /Los administradores y los auditores DEBEN poder consultar el historial/u);
  // Limits keep the Spanish case unflagged while the English case is flagged.
  for (const twin of cases.filter(c => c.construct === 'limit')) assert.equal(twin.findings.length, twin.language === 'en' ? 1 : 0, twin.id);
});

test('B152a meets every English case, control and limit, and fails each Spanish target by one E2.1 finding or its status alone', async () => {
  for (const twin of cases) {
    const { status, findings } = await run(twin);
    if (!spanishTarget(twin)) {
      assert.deepEqual(status, twin.expected, twin.id);
      assert.deepEqual(findings, [...twin.findings].sort(), twin.id);
      continue;
    }
    assert.deepEqual(findings, [], twin.id);
    assert.deepEqual(status, { 'E2.1': 'supported' }, twin.id);
  }
});

test('the frozen reference policy finds a newly failing line exactly in the Spanish targets', () => {
  for (const twin of cases) {
    const lines = Object.values(twin.files).flat();
    assert.equal(lines.some(newlyFailing), spanishTarget(twin), twin.id);
    assert.equal(lines.some(newlyPassing), false, twin.id);
  }
  const twin = cases.find(c => c.id === 'mixed-status-es')!;
  assert.deepEqual(failingLines(artifactsOf(twin)).map(e => `${e.path}:${e.line}:${e.spec}:${e.flagged}`), ['specs/001-demo/spec.md:6:true:true']);
});

test('the H152a policy keeps the B152a rule for MUST, SHALL and DEBE: it only adds lines with two obligatory modals and an added form after the lead', () => {
  const parts = ['and', 'y', 'Y', ';', 'MUST', 'shall', 'DEBE', 'DEBEN', 'deben', 'DEBERÁ', 'DEBERÁN', 'DEBERA\u0301', 'DEBERÍAN', 'DEBERES', 'x', ' ', '\n', 'é', '_'];
  let seed = 0x152a;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < 100_000; i++) {
    let text = '';
    for (let n = Math.floor(next() * 10); n > 0; n--) text += parts[Math.floor(next() * parts.length)];
    const added = /(?<![\p{L}\p{N}\p{M}_])(?:DEBER(?:Á|A\u0301)N?|DEBEN)(?![\p{L}\p{N}\p{M}_])/iu.test(text);
    const two = text.split(/[\n\r\u2028\u2029]/u).some(s => obligatoryModals(s) >= 2);
    assert.equal(newlyPassing(text), false, JSON.stringify(text));
    if (!added || !two) {
      assert.equal(candidateFlagged(text), baselineFlagged(text), JSON.stringify(text));
      assert.equal(candidateCompound(text), baselineCompound(text), JSON.stringify(text));
    }
  }
});

test('every H152a twin meets its expected E2.1 status and complete findings', { skip: process.env.SPECTORQUE_H152A_TESTS === '1' ? false : 'before the H152a candidate: set SPECTORQUE_H152A_TESTS=1 for the red run' }, async () => {
  const unmet = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('on the H152 twins, H152a meets the H152 expectation exactly where its policy finds a newly failing line', { skip: process.env.SPECTORQUE_H152A_TESTS === '1' ? false : 'before the H152a candidate: set SPECTORQUE_H152A_TESTS=1 for the red run' }, async () => {
  const h152 = read('h152-pairs.json');
  const flips = h152.filter(twin => Object.values(twin.files).flat().some(newlyFailing)).map(twin => twin.id);
  assert.deepEqual(flips, ['plural-es', 'future-es', 'future-plural-es', 'lowercase-es', 'mixed-status-es', 'plan-line-es', 'semicolon-es', 'nfd-es']);
  for (const twin of h152.filter(t => flips.includes(t.id))) assert.equal(await meets(twin), true, twin.id);
});
