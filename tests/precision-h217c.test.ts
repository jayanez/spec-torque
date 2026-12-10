import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope } from '../scripts/precision/h217.js';
import { check, readHeadings, regular } from '../scripts/precision/h217c-judge.js';
import { asBefore217c, asBefore217d } from '../scripts/precision/rubric.js';

// H217c (#217): I1.1 (standardized document structure) is `supported` when every work document has a title, sections and headings in
// order (docs/precision-h217c.md). Frozen before the candidate with the B217c pin: on B217c (develop 590282c, engine 0.1.33) the cases a
// baseline `meets` pass and the others fail; from the candidate on every case passes. The pin runs with SPECTORQUE_H217C_BASELINE=1.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Status }

const words = {
  en: { title: '# Booking', sections: '## Behavior', sub: '### Details', deep: '#### Notes', intro: 'The system MUST confirm a booking within 2 seconds.', plan: '# Plan', task: '# Tasks', item: '- [ ] T001 Implement the booking confirmation', prose: 'Use the booking list.', other: '## Other' },
  es: { title: '# Reservas', sections: '## Comportamiento', sub: '### Detalles', deep: '#### Notas', intro: 'El sistema DEBE confirmar una reserva en menos de 2 segundos.', plan: '# Plan', task: '# Tareas', item: '- [ ] T001 Implementar la confirmación de reservas', prose: 'Usar el listado de reservas.', other: '## Otra' },
} as const;
const dir = 'specs/001-booking/';
const doc = (...lines: string[]) => lines.join('\n') + '\n';
type Files = Record<string, string>;
const spec = (l: Lang, ...body: string[]) => doc(...body, '', words[l].intro);
const tasksDoc = (l: Lang) => doc(words[l].task, '', words[l].sections, '', words[l].item);

// [construct, expected I1.1, B217c result, files for a language]
const constructs: [string, Status, 'met' | 'unmet', (l: Lang) => Files][] = [
  ['regular', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections), 'tasks.md': tasksDoc(l) })],
  ['no-title', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].sections) })],
  ['no-sections', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].title) })],
  ['level-skipped', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sub) })],
  ['level-three-section', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections, '', words[l].sub, '', words[l].deep) })],
  ['return-to-higher', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections, '', words[l].sub, '', words[l].other) })],
  ['skip-to-four', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections, '', words[l].deep) })],
  ['plain-plan', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections), 'plan.md': doc(words[l].prose) })],
  ['fenced-heading', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections, '', '```', '#### not a heading', '```') })],
  ['fenced-title', 'partial', 'met', l => ({ 'spec.md': doc('```', words[l].title, '```', '', words[l].intro) })],
  ['leading-blank-lines', 'supported', 'unmet', l => ({ 'spec.md': spec(l, '', '', words[l].title, '', words[l].sections) })],
  ['front-matter', 'partial', 'met', l => ({ 'spec.md': spec(l, '---', 'status: draft', '---', words[l].title, '', words[l].sections) })],
  ['instructions-ignored', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].title, '', words[l].sections), '../../AGENTS.md': doc(words[l].prose) })],
  // Only an instructions document has headings: B217c's signal counts them, but there is no work document, so no vacuous credit.
  ['no-work-document', 'partial', 'met', l => ({ '../../AGENTS.md': doc(words[l].title, '', words[l].sections) })],
  ['empty-title', 'partial', 'met', l => ({ 'spec.md': spec(l, '# ', '', words[l].sections) })],
];
const cases: Twin[] = constructs.flatMap(([name, expected, baseline, files]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected,
  files: Object.fromEntries(Object.entries(files(language)).map(([path, text]) => [path.startsWith('../') ? path.slice(6) : dir + path, text])),
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const status = (a: Assessment) => a.practices.find(p => p.id === 'I1.1')?.status;
const onBaseline = (ENGINE_VERSION as string) === '0.1.33';

test('H217c twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.equal(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
});

test('B217c meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H217C_BASELINE === '1' || onBaseline ? false : 'the B217c pin: set SPECTORQUE_H217C_BASELINE=1 on a B217c engine' }, async () => {
  for (const twin of cases) assert.equal(status(await run(twin)) === twin.expected, twin.baseline === 'met', twin.id);
});

test('every H217c twin has the expected I1.1 status', { skip: onBaseline && process.env.SPECTORQUE_H217C_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (status(await run(twin)) !== twin.expected) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('a supported I1.1 is shown as the check being satisfied, with the evidence of its headings', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const p = (await run(cases.find(c => c.id === 'regular-en')!)).practices.find(x => x.id === 'I1.1')!;
  assert.equal(p.status, 'supported');
  assert.equal(p.reasonCode, 'reason.check-satisfied');
  assert.ok(p.evidence.length > 0 && p.evidence.every(e => e.text.startsWith('#')));
});

test('only the registered practices are supportable', () => {
  assert.deepEqual([...check.supportable].sort(), ['C1.3', 'C2.2', 'C2.3', 'E1.2', 'E1.4', 'E2.1', 'I1.1', 'I1.2', 'I2.2']);
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge reads headings outside fences, with their levels, and a title only as the first non-blank line', () => {
  assert.deepEqual(readHeadings('\n# T\n## A\n```\n# no\n```\n### B\n####\n'), { levels: [1, 2, 3], titled: true });
  assert.deepEqual(readHeadings('text\n# T\n'), { levels: [1], titled: false });
  assert.deepEqual(readHeadings('# \n## A\n'), { levels: [1, 2], titled: false });
  assert.deepEqual(readHeadings('```\n# T\n```\n'), { levels: [], titled: false });
  assert.equal(regular('# T\n## A\n### B\n## C\n'), true);
  assert.equal(regular('# T\n### B\n'), false);
  assert.equal(regular('# T\n'), false);
  assert.equal(regular('## A\n'), false);
  assert.equal(regular(''), false);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  // This checkout read as engine 0.1.34 (before H217d's C1.1) is the candidate; read as 0.1.33 it is the baseline.
  const after = asBefore217d(await run(cases.find(c => c.id === 'regular-en')!));
  const before = asBefore217c(after);
  assert.equal(before.practices.find(p => p.id === 'I1.1')!.status, 'partial');
  const predicted = { 'I1.1': 'supported' } as const;
  assert.deepEqual(judgeScope(check, before, after, predicted), []);
  assert.ok(judgeScope(check, before, after, { 'I1.1': 'partial' }).some(v => v.startsWith('P2')), 'a wrong prediction is a violation');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported';
  assert.ok(judgeScope(check, before, moved, predicted).some(v => v.startsWith('P1')), 'another practice moved');
  const lowered = structuredClone(after); lowered.summary.score = (after.summary.score ?? 1) - 1;
  assert.ok(judgeScope(check, after, lowered, { 'I1.1': 'supported' }).some(v => v.startsWith('P3')));
});
