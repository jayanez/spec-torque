import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope, summarize } from '../scripts/precision/h217.js';
import { BASE_SUPPORTABLE, check, taskItems } from '../scripts/precision/h217a-judge.js';
import { asBefore217a, asBefore217b } from '../scripts/precision/rubric.js';

// H217a (#217): C2.3 (tasks cite requirements) and C1.3 (requirements are reached by tasks) are `supported` when every unit
// holds (docs/precision-h217a.md). Frozen before the candidate with the B217a pin: on B217a (develop 10e4a6c, engine 0.1.31)
// the cases a baseline `meets` pass and the others fail; from the candidate on every case passes. The B217a pin runs with
// SPECTORQUE_H217A_BASELINE=1 on a B217a engine.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: { 'C1.3': Status; 'C2.3': Status } }

// One vocabulary per language; the notation (FR/NFR, RF/RNF) never decides credit, so every case runs in both.
const vocabulary = {
  en: { fr: 'FR', nfr: 'NFR', title: '# Booking', must: 'MUST', confirm: 'The system MUST confirm a booking within 2 seconds.', list: 'The system MUST list bookings sorted by date.',
    avail: 'The system MUST keep availability at 99.9% per month.', cancel: 'The system MUST refuse a cancellation after the start time.', task: ['Implement the booking confirmation', 'Implement the booking list', 'Implement the cancellation rule'],
    cover: 'Cover', to: 'to', phase: '## Phase 1', plan: '# Plan', planLine: 'Use the booking list', wrapped: ['Implement the booking', 'confirmation'], plain: 'Implement' },
  es: { fr: 'RF', nfr: 'RNF', title: '# Reservas', must: 'DEBE', confirm: 'El sistema DEBE confirmar una reserva en menos de 2 segundos.', list: 'El sistema DEBE listar las reservas ordenadas por fecha.',
    avail: 'El sistema DEBE mantener la disponibilidad en 99,9% al mes.', cancel: 'El sistema DEBE rechazar una cancelación después de la hora de inicio.', task: ['Implementar la confirmación de reservas', 'Implementar el listado de reservas', 'Implementar la regla de cancelación'],
    cover: 'Cubrir', to: 'a', phase: '## Fase 1', plan: '# Plan', planLine: 'Usar el listado de reservas', wrapped: ['Implementar la confirmación', 'de reservas'], plain: 'Implementar' },
} as const;
const id = (l: Lang, n: number, family: 'fr' | 'nfr' = 'fr') => `${vocabulary[l][family]}-${String(n).padStart(3, '0')}`;
const dir = 'specs/001-booking/';
const spec = (l: Lang, rows: readonly (readonly [string, 'fr' | 'nfr', number])[] = [['confirm', 'fr', 1], ['list', 'fr', 2]]) =>
  [vocabulary[l].title, '', ...rows.map(([key, family, n]) => `- ${id(l, n, family)}: ${vocabulary[l][key as 'confirm']}`), ''].join('\n');
const tasks = (...lines: string[]) => lines.join('\n') + '\n';

// [construct, expected C1.3, expected C2.3, B217a result, files for a language]
const constructs: [string, Status, Status, 'met' | 'unmet', (l: Lang) => Record<string, string>][] = [
  ['every-unit', 'supported', 'supported', 'unmet', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 2)})`) })],
  ['task-uncited', 'supported', 'partial', 'unmet', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)}, ${id(l, 2)})`, `- [ ] T002 ${vocabulary[l].task[2]}`) })],
  ['requirement-unreached', 'partial', 'supported', 'unmet', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 1)})`) })],
  ['range', 'supported', 'supported', 'unmet', l => ({
    'spec.md': spec(l, [['confirm', 'fr', 1], ['list', 'fr', 2], ['cancel', 'fr', 3]]),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].cover} ${id(l, 1)} ${vocabulary[l].to} ${id(l, 3)}`) })],
  ['nonfunctional-unreached', 'partial', 'supported', 'unmet', l => ({ 'spec.md': spec(l, [['confirm', 'fr', 1], ['avail', 'nfr', 1]]), 'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`) })],
  ['nonfunctional-reached', 'supported', 'supported', 'unmet', l => ({
    'spec.md': spec(l, [['confirm', 'fr', 1], ['avail', 'nfr', 1]]),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].cover} ${id(l, 1, 'nfr')}`) })],
  ['undefined-citation', 'supported', 'partial', 'unmet', l => ({
    'spec.md': spec(l, [['confirm', 'fr', 1]]),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 9)})`) })],
  ['plan-citation', 'partial', 'supported', 'unmet', l => ({
    'spec.md': spec(l), 'plan.md': `${vocabulary[l].plan}\n\n${vocabulary[l].planLine} (${id(l, 2)}).\n`,
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`) })],
  ['not-a-checkbox', 'supported', 'partial', 'unmet', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- T001 ${vocabulary[l].plain} ${id(l, 1)}`, `- T002 ${vocabulary[l].plain} ${id(l, 2)}`) })],
  ['wrapped-task', 'supported', 'supported', 'unmet', l => ({
    'spec.md': spec(l),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].wrapped[0]}`, `  ${vocabulary[l].wrapped[1]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 2)})`) })],
  ['fenced-checkbox', 'supported', 'supported', 'unmet', l => ({
    'spec.md': spec(l),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 2)})`, '', '```', `- [ ] T999 ${vocabulary[l].task[2]}`, '```') })],
  ['heading-citation', 'supported', 'partial', 'unmet', l => ({
    'spec.md': spec(l), 'tasks.md': tasks(`${vocabulary[l].phase}: ${id(l, 1)}, ${id(l, 2)}`, '', `- [ ] T001 ${vocabulary[l].task[0]}`, `- [ ] T002 ${vocabulary[l].task[1]}`) })],
  ['child-citation', 'supported', 'partial', 'unmet', l => ({
    'spec.md': spec(l),
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]}`, `  - ${id(l, 1)}`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 2)})`) })],
  // The ID is only mentioned on a specification line, never defined: nothing to reach, so C1.3 has no unit (and no vacuous credit).
  ['mentioned-only', 'partial', 'supported', 'unmet', l => ({
    'spec.md': `${vocabulary[l].title}\n\n- ${vocabulary[l].confirm.replace('.', '')} (${id(l, 1)}).\n`,
    'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`) })],
  ['no-citation', 'missing', 'missing', 'met', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- [ ] T001 ${vocabulary[l].task[0]}`, `- [ ] T002 ${vocabulary[l].task[1]}`) })],
  ['checked-task', 'supported', 'supported', 'unmet', l => ({ 'spec.md': spec(l), 'tasks.md': tasks(`- [x] T001 ${vocabulary[l].task[0]} (${id(l, 1)})`, `- [ ] T002 ${vocabulary[l].task[1]} (${id(l, 2)})`) })],
];
const cases: Twin[] = constructs.flatMap(([name, c13, c23, baseline, files]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected: { 'C1.3': c13, 'C2.3': c23 },
  files: Object.fromEntries(Object.entries(files(language)).map(([name, text]) => [dir + name, text])),
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const statuses = (a: Assessment) => ({ 'C1.3': a.practices.find(p => p.id === 'C1.3')?.status, 'C2.3': a.practices.find(p => p.id === 'C2.3')?.status });
const onBaseline = (ENGINE_VERSION as string) === '0.1.31';

test('H217a twins have unique IDs, an EN/ES twin of the same construct, and cover every unit rule', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.deepEqual(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
  const text = (name: string, language: Lang) => Object.values(cases.find(c => c.id === `${name}-${language}`)!.files).join('\n');
  assert.match(text('range', 'es'), /RF-001 a RF-003/u);
  assert.match(text('range', 'en'), /FR-001 to FR-003/u);
  assert.match(text('nonfunctional-reached', 'es'), /RNF-001/u);
});

test('B217a meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H217A_BASELINE === '1' || onBaseline ? false : 'the B217a pin: set SPECTORQUE_H217A_BASELINE=1 on a B217a engine' }, async () => {
  for (const twin of cases) assert.equal(JSON.stringify(statuses(await run(twin))) === JSON.stringify(twin.expected), twin.baseline === 'met', twin.id);
});

test('every H217a twin has the expected C1.3 and C2.3 statuses', { skip: onBaseline && process.env.SPECTORQUE_H217A_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (JSON.stringify(statuses(await run(twin))) !== JSON.stringify(twin.expected)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('a supported trace check is shown as the check being satisfied, with the evidence of the cited lines', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const twin = cases.find(c => c.id === 'every-unit-en')!;
  const a = await run(twin);
  for (const practiceId of ['C1.3', 'C2.3']) {
    const p = a.practices.find(x => x.id === practiceId)!;
    assert.equal(p.status, 'supported');
    assert.equal(p.reasonCode, 'reason.check-satisfied');
    assert.deepEqual(p.evidence.map(e => `${e.path}:${e.line}`), [`${dir}tasks.md:1`, `${dir}tasks.md:2`]);
  }
});

test('only the targets become supportable, and each check registers its own set', () => {
  assert.deepEqual([...BASE_SUPPORTABLE].sort(), ['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);
  assert.deepEqual([...check.supportable].sort(), [...BASE_SUPPORTABLE, 'C1.3', 'C2.3'].sort());
  // Later checks add practices to the catalog (H217b: C2.2); this check's set is the one it registered.
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge reads a task item with its wrapped lines, outside fences, and nothing else as a task', () => {
  const lines = ['# Tasks', '- [ ] T001 One', '  wrapped (FR-001)', '- [x] T002 Two', '  - FR-002', '- T003 not a task', '```', '- [ ] T004 fenced', '```', '1. [ ] T005 numbered', '* [X] T006 star', '- [ ]', '- [ ] T007 after a break', '', '  indented after blank'];
  assert.deepEqual(taskItems(lines.join('\n')), [[2, 3], [4], [10], [11], [13]]);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const twin = cases.find(c => c.id === 'task-uncited-en')!;
  // This checkout read as engine 0.1.32 (before H217b's C2.2) is the candidate; read as 0.1.31 it is the baseline.
  const after = asBefore217b(await run(twin));
  const before = asBefore217a(after);
  assert.equal(before.practices.find(p => p.id === 'C1.3')!.status, 'partial');
  const predicted = { 'C1.3': 'supported', 'C2.3': 'partial' } as const;
  assert.deepEqual(judgeScope(check, before, after, predicted), []);
  assert.ok(judgeScope(check, before, after, { ...predicted, 'C2.3': 'supported' }).some(v => v.startsWith('P2')), 'a wrong prediction is a violation');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported';
  assert.ok(judgeScope(check, before, moved, predicted).some(v => v.startsWith('P1')), 'another practice moved');
  const found = structuredClone(after); found.findings.push({ ...(after.findings[0] ?? { id: 'x', practiceId: 'I2.3', dimension: 'I2', severity: 'error', code: 'I2.3.undefined-reference', params: {}, message: '', suggestion: '', evidence: [], source: 'rule' }) });
  assert.ok(judgeScope(check, before, found, predicted).some(v => v.startsWith('P1')), 'a finding appeared');
  const lowered = structuredClone(after); lowered.summary.score = (after.summary.score ?? 1) - 1;
  assert.ok(judgeScope(check, after, lowered, { 'C1.3': 'supported', 'C2.3': 'partial' }).some(v => v.startsWith('P3')));
  const demoted = structuredClone(after); demoted.practices.find(p => p.id === 'C1.3')!.status = 'missing';
  assert.ok(judgeScope(check, after, demoted, { 'C1.3': 'missing', 'C2.3': 'partial' }).some(v => /supported → missing|P2/.test(v)));
});

test('summarize counts moves, changed scopes and distinct totals', () => {
  const r = (scope: string, before: number | null, after: number | null, changed: string[] = [], violations: string[] = []) => ({ scope, before, after, changed, violations });
  const s = summarize([r('a', 7, 7.3, ['C2.3 partial→supported']), r('b', null, 5), r('c', 3, 3), r('d', 4, 4.6, ['C1.3 partial→supported', 'C2.3 partial→supported'], ['P2: x'])]);
  assert.equal(s.scopes, 4); assert.equal(s.scopesChanged, 2); assert.equal(s.totalsRaised, 2); assert.equal(s.totalsFromNone, 1);
  assert.deepEqual(s.moves, { 'C2.3 partial→supported': 2, 'C1.3 partial→supported': 1 });
  assert.deepEqual(s.violations, ['d: P2: x']);
  assert.deepEqual(s.distinctTotals, { before: 3, after: 4 });
});
