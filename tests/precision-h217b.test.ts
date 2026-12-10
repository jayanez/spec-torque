import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope } from '../scripts/precision/h217.js';
import { check, listItems } from '../scripts/precision/h217b-judge.js';
import { asBefore217b, asBefore217c } from '../scripts/precision/rubric.js';

// H217b (#217): C2.2 (task organization) is `supported` when every top-level item of the tasks documents is a checkbox task
// (docs/precision-h217b.md). Frozen before the candidate with the B217b pin: on B217b (develop 958f6c4, engine 0.1.32) the cases a
// baseline `meets` pass and the others fail; from the candidate on every case passes. The pin runs with SPECTORQUE_H217B_BASELINE=1.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Status }

const words = {
  en: { title: '# Tasks', phase: '## Phase 1', tasks: ['Implement the booking confirmation', 'Implement the booking list', 'Implement the cancellation rule'], note: 'Remember to review the notes', plain: 'Implement', prose: 'Work through the phases in order.', notes: '## Notes', head: '| Task | Owner |', wrap: 'confirmation' },
  es: { title: '# Tareas', phase: '## Fase 1', tasks: ['Implementar la confirmación de reservas', 'Implementar el listado de reservas', 'Implementar la regla de cancelación'], note: 'Recordar revisar las notas', plain: 'Implementar', prose: 'Trabajar las fases en orden.', notes: '## Notas', head: '| Tarea | Responsable |', wrap: 'de reservas' },
} as const;
const dir = 'specs/001-booking/';
const doc = (...lines: string[]) => lines.join('\n') + '\n';

// [construct, expected C2.2, B217b result, tasks.md for a language]
const constructs: [string, Status, 'met' | 'unmet', (l: Lang) => string][] = [
  ['every-task', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `- [ ] T002 ${words[l].tasks[1]}`)],
  ['plain-bullet', 'partial', 'met', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `- ${words[l].note}`)],
  ['numbered-plain', 'partial', 'met', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `1. ${words[l].note}`)],
  ['plain-sub-bullet', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `  - ${words[l].note}`, `- [ ] T002 ${words[l].tasks[1]}`)],
  ['nested-checkbox', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `  - [ ] T001a ${words[l].tasks[1]}`)],
  ['checked-mix', 'supported', 'unmet', l => doc(words[l].title, `- [x] T001 ${words[l].tasks[0]}`, `- [ ] T002 ${words[l].tasks[1]}`, `* [X] T003 ${words[l].tasks[2]}`)],
  ['markers-mix', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `+ [ ] T002 ${words[l].tasks[1]}`, `1. [ ] T003 ${words[l].tasks[2]}`)],
  ['fenced-plain', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, '', '```', `- ${words[l].note}`, '```')],
  ['headings-and-prose', 'supported', 'unmet', l => doc(words[l].title, '', words[l].prose, '', words[l].phase, '', `- [ ] T001 ${words[l].tasks[0]}`, '', words[l].notes, '', words[l].prose)],
  ['table-with-tasks', 'supported', 'unmet', l => doc(words[l].title, words[l].head, '| --- | --- |', `| T002 | ${words[l].plain} |`, '', `- [ ] T001 ${words[l].tasks[0]}`)],
  ['table-only', 'missing', 'met', l => doc(words[l].title, words[l].head, '| --- | --- |', `| T001 | ${words[l].plain} |`)],
  ['indented-list', 'supported', 'unmet', l => doc(words[l].title, `  - [ ] T001 ${words[l].tasks[0]}`, `  - [ ] T002 ${words[l].tasks[1]}`)],
  ['indented-plain', 'partial', 'met', l => doc(words[l].title, `  - [ ] T001 ${words[l].tasks[0]}`, `  - ${words[l].note}`)],
  ['wrapped-task', 'supported', 'unmet', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`, `  ${words[l].wrap}`, `- [ ] T002 ${words[l].tasks[1]}`)],
  ['plus-only', 'missing', 'met', l => doc(words[l].title, `+ [ ] T001 ${words[l].tasks[0]}`, `+ [ ] T002 ${words[l].tasks[1]}`)],
  ['plain-list', 'missing', 'met', l => doc(words[l].title, `- T001 ${words[l].plain} A`, `- T002 ${words[l].plain} B`)],
  // The only checkbox lines are inside a fence: B217b's signal counts them, but there is no top-level item, so no vacuous credit.
  ['fenced-only', 'partial', 'met', l => doc(words[l].title, '```', `- [ ] T001 ${words[l].tasks[0]}`, '```')],
  ['two-documents', 'partial', 'met', l => doc(words[l].title, `- [ ] T001 ${words[l].tasks[0]}`)],
];
const cases: Twin[] = constructs.flatMap(([name, expected, baseline, tasks]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected,
  files: { [dir + 'tasks.md']: tasks(language), ...name === 'two-documents' ? { [dir + 'tasks-extra.md']: `- ${words[language].note}\n` } : {} },
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const status = (a: Assessment) => a.practices.find(p => p.id === 'C2.2')?.status;
const onBaseline = (ENGINE_VERSION as string) === '0.1.32';

test('H217b twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.equal(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
});

test('B217b meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H217B_BASELINE === '1' || onBaseline ? false : 'the B217b pin: set SPECTORQUE_H217B_BASELINE=1 on a B217b engine' }, async () => {
  for (const twin of cases) assert.equal(status(await run(twin)) === twin.expected, twin.baseline === 'met', twin.id);
});

test('every H217b twin has the expected C2.2 status', { skip: onBaseline && process.env.SPECTORQUE_H217B_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (status(await run(twin)) !== twin.expected) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('a supported C2.2 is shown as the check being satisfied, with the evidence of its checkbox lines', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const p = (await run(cases.find(c => c.id === 'every-task-en')!)).practices.find(x => x.id === 'C2.2')!;
  assert.equal(p.status, 'supported');
  assert.equal(p.reasonCode, 'reason.check-satisfied');
  assert.deepEqual(p.evidence.map(e => `${e.path}:${e.line}`), [`${dir}tasks.md:2`, `${dir}tasks.md:3`]);
});

test('only the registered practices are supportable', () => {
  assert.deepEqual([...check.supportable].sort(), ['C1.3', 'C2.2', 'C2.3', 'E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);
  // Later checks add practices to the catalog (H217c: I1.1); this check's set is the one it registered.
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge reads list items with their indentation, outside fences, wrapped lines and thematic breaks', () => {
  const lines = ['# T', '- [ ] one', '  wrapped', '  - nested', '1. numbered', '* [X] star', '---', '- - -', '```', '- fenced', '```', '+ plus', '-', '\t- tab', '- [ ]'];
  assert.deepEqual(listItems(lines.join('\n')), [
    { line: 2, indent: 0, task: true }, { line: 4, indent: 2, task: false }, { line: 5, indent: 0, task: false }, { line: 6, indent: 0, task: true },
    { line: 12, indent: 0, task: false }, { line: 13, indent: 0, task: false }, { line: 14, indent: 4, task: false }, { line: 15, indent: 0, task: false }]);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  // This checkout read as engine 0.1.33 (before H217c's I1.1) is the candidate; read as 0.1.32 it is the baseline.
  const after = asBefore217c(await run(cases.find(c => c.id === 'every-task-en')!));
  const before = asBefore217b(after);
  assert.equal(before.practices.find(p => p.id === 'C2.2')!.status, 'partial');
  const predicted = { 'C2.2': 'supported' } as const;
  assert.deepEqual(judgeScope(check, before, after, predicted), []);
  assert.ok(judgeScope(check, before, after, { 'C2.2': 'partial' }).some(v => v.startsWith('P2')), 'a wrong prediction is a violation');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported';
  assert.ok(judgeScope(check, before, moved, predicted).some(v => v.startsWith('P1')), 'another practice moved');
  const lowered = structuredClone(after); lowered.summary.score = (after.summary.score ?? 1) - 1;
  assert.ok(judgeScope(check, after, lowered, { 'C2.2': 'supported' }).some(v => v.startsWith('P3')));
});
