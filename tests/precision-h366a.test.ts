import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { leadingUnrecognizedId, unrecognizedIds } from '../scripts/precision/h366a-judge.js';

// H366a (#366, follow-up to H366): the normative modal that makes a line led by an unrecognized ID a requirement is read over its
// whole unit, the line and the indented continuations directly after it (docs/precision-h366a.md). Frozen before the candidate with
// the B366a pin: on B366a (171901b, engine 0.1.38) the cases a baseline `meets` pass and the others fail; from the candidate on every
// case passes. The B366a pin runs with SPECTORQUE_H366A_BASELINE=1 on a B366a engine.
type Lang = 'en' | 'es';
type Reason = 'check-satisfied' | 'signals-found' | 'no-evidence' | readonly [count: number, ids: string];
interface Expected { 'C1.3': Status; reason: Reason; 'C2.3': Status }
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Expected }

// One vocabulary per language. `lead` has no modal; `rest` has the only one.
const v = {
  en: { req: 'REQ', nfr: 'NFR', fr: '## Functional Requirements', nf: '## Non-Functional Requirements', show: 'The system MUST display the summary.',
    lead: 'The summary, once requested by a signed-in user,', rest: 'MUST render in less than two seconds.', middle: 'on any supported device,', secure: 'The system MUST enforce the existing access checks.',
    pageLead: 'Page load under 2s for the', pageRest: 'dashboard MUST hold at p95.', plain: 'renders in less than two seconds.', full: 'The summary MUST render in less than two seconds.',
    released: 'Released in', month: 'May 2026 to every region.', task: 'Display the summary', see: 'see', plan: '# Plan' },
  es: { req: 'RF', nfr: 'RNF', fr: '## Requisitos funcionales', nf: '## Requisitos no funcionales', show: 'El sistema DEBE mostrar el resumen.',
    lead: 'El resumen, una vez solicitado por un usuario autenticado,', rest: 'DEBE mostrarse en menos de dos segundos.', middle: 'en cualquier dispositivo compatible,', secure: 'El sistema DEBE aplicar los controles de acceso existentes.',
    pageLead: 'La carga en menos de 2 s del', pageRest: 'panel DEBE cumplirse en el p95.', plain: 'se muestra en menos de dos segundos.', full: 'El resumen DEBE mostrarse en menos de dos segundos.',
    released: 'Publicado en', month: 'mayo de 2026 en todas las regiones.', task: 'Mostrar el resumen', see: 'véase', plan: '# Plan' },
} as const;
const id = (l: Lang, n: number, family: 'req' | 'nfr' = 'req') => `${v[l][family]}-${l === 'en' ? n : String(n).padStart(3, '0')}`;
const spec = (l: Lang, ...nonFunctional: string[]) => [v[l].fr, `- [ ] ${id(l, 1)}: ${v[l].show}`, '', v[l].nf, ...nonFunctional, ''].join('\n');
const cites = (l: Lang, ...refs: string[]) => `- [ ] TASK-1: ${v[l].task} (${refs.join(', ')}).\n`;
const at = (dir: string, files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([name, text]) => [dir + name, text]));
const k = (requirements: string, tasks: string, more: Record<string, string> = {}) => at('.kiro/specs/001-summary/', { 'requirements.md': requirements, 'tasks.md': tasks, ...more });
/** The recognized requirement is cited, and these lines are the non-functional requirements. */
const kiro = (l: Lang, ...lines: string[]) => k(spec(l, ...lines), cites(l, id(l, 1)));

// [construct, expected C1.3, expected reason, expected C2.3, B366a result, files for a language]
type Construct = [string, Status, (l: Lang) => Reason, Status, 'met' | 'unmet', (l: Lang) => Record<string, string>];
const target = (name: string, files: Construct[5]): Construct => [name, 'partial', () => [1, 'PERF-1'], 'supported', 'unmet', files];
const control = (name: string, files: Construct[5]): Construct => [name, 'supported', () => 'check-satisfied', 'supported', 'met', files];
const constructs: Construct[] = [
  // Targets: the only modal of the requirement is on an indented continuation.
  target('wrapped-item', l => kiro(l, `- [ ] PERF-1: ${v[l].lead}`, `  ${v[l].rest}`)),
  target('wrapped-speckit', l => at('specs/001-summary/', { 'spec.md': spec(l, `- PERF-1: ${v[l].lead}`, `  ${v[l].rest}`), 'tasks.md': cites(l, id(l, 1)) })),
  target('wrapped-paragraph', l => kiro(l, '', `PERF-1: ${v[l].pageLead}`, `  ${v[l].pageRest}`)),
  target('third-line', l => kiro(l, `- PERF-1: ${v[l].lead}`, `  ${v[l].middle}`, `  ${v[l].rest}`)),
  target('wrapped-bold', l => kiro(l, `- **PERF-1**: ${v[l].lead}`, `  ${v[l].rest}`)),
  // Already partial: a recognized requirement is uncited. Only the reason moves.
  target('reason-only', l => kiro(l, `- ${id(l, 1, 'nfr')}: ${v[l].secure}`, `- PERF-1: ${v[l].lead}`, `  ${v[l].rest}`)),
  // H366 already names SEC-1; the wrapped requirement joins it.
  ['list-grows', 'partial', () => [2, 'PERF-1, SEC-1'], 'supported', 'unmet', l => kiro(l, `- SEC-1: ${v[l].secure}`, `- PERF-1: ${v[l].lead}`, `  ${v[l].rest}`)],
  // Controls: the unit has no modal.
  control('wrapped-no-modal', l => kiro(l, `- PERF-1: ${v[l].lead}`, `  ${v[l].plain}`)),
  control('mention-on-continuation', l => kiro(l, `- PERF-1: ${v[l].lead}`, `  ${v[l].see} ${id(l, 1)}.`)),
  // The unit is read as one text: `Released in` + `May 2026` is a date, which the second line alone does not show.
  control('split-date', l => kiro(l, `- REL-1: ${v[l].released}`, `  ${v[l].month}`)),
  // Controls: the modal is outside the unit.
  control('nested-item', l => kiro(l, `- PERF-1: ${v[l].lead}`, `  - ${v[l].full}`)),
  control('after-blank', l => kiro(l, `- PERF-1: ${v[l].lead}`, '', `  ${v[l].rest}`)),
  control('unindented', l => kiro(l, `- PERF-1: ${v[l].lead}`, v[l].rest)),
  control('after-unindented', l => kiro(l, `- PERF-1: ${v[l].lead}`, v[l].middle, `  ${v[l].rest}`)),
  control('next-item', l => kiro(l, `- PERF-1: ${v[l].lead}`, `- ${v[l].full}`)),
  // Controls: H366's other limits hold for a wrapped line too.
  control('fenced', l => kiro(l, '```', `- PERF-1: ${v[l].lead}`, `  ${v[l].rest}`, '```')),
  control('id-on-continuation', l => kiro(l, `- ${v[l].lead}`, `  PERF-1: ${v[l].rest}`)),
  control('no-separator', l => kiro(l, `- HTTP-2 ${v[l].lead}`, `  ${v[l].rest}`)),
  control('plan-only', l => k(spec(l), cites(l, id(l, 1)), { 'design.md': `${v[l].plan}\n\n- PERF-1: ${v[l].lead}\n  ${v[l].rest}\n` })),
  // A wrapped requirement in a recognized family, cited: H217a decides as before.
  control('recognized-wrapped', l => k(spec(l, `- [ ] ${id(l, 1, 'nfr')}: ${v[l].lead}`, `  ${v[l].rest}`), cites(l, id(l, 1), id(l, 1, 'nfr')))),
  // No citation at all: `missing` keeps its reason.
  ['no-citation', 'missing', () => 'no-evidence', 'missing', 'met', l => k(spec(l, `- PERF-1: ${v[l].lead}`, `  ${v[l].rest}`), `- [ ] TASK-1: ${v[l].task}.\n`)],
];
const cases: Twin[] = constructs.flatMap(([name, c13, reason, c23, baseline, files]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected: { 'C1.3': c13, reason: reason(language), 'C2.3': c23 }, files: files(language),
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const observed = (a: Assessment): Expected => {
  const c13 = a.practices.find(p => p.id === 'C1.3')!;
  const reason: Reason = c13.reasonCode === 'reason.unrecognized-requirements' ? [c13.reasonParams.count as number, c13.reasonParams.ids as string] : c13.reasonCode.slice('reason.'.length) as Reason;
  return { 'C1.3': c13.status, reason, 'C2.3': a.practices.find(p => p.id === 'C2.3')!.status };
};
const onBaseline = (ENGINE_VERSION as string) === '0.1.38';

test('H366a twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.deepEqual(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
});

test('B366a meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H366A_BASELINE === '1' || onBaseline ? false : 'the B366a pin: set SPECTORQUE_H366A_BASELINE=1 on a B366a engine' }, async () => {
  for (const twin of cases) {
    const got = observed(await run(twin));
    assert.equal(JSON.stringify(got) === JSON.stringify(twin.expected), twin.baseline === 'met', `${twin.id}: ${JSON.stringify(got)}`);
    // What the baseline says of each target: false credit, or a reason that leaves the wrapped requirement out.
    if (twin.baseline === 'unmet') assert.deepEqual([got['C1.3'], got.reason], twin.id.startsWith('reason-only') ? ['partial', 'signals-found'] : twin.id.startsWith('list-grows') ? ['partial', [1, 'SEC-1']] : ['supported', 'check-satisfied'], twin.id);
  }
});

test('every H366a twin has the expected C1.3 status and reason, and C2.3', { skip: onBaseline && process.env.SPECTORQUE_H366A_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) { const got = observed(await run(twin)); if (JSON.stringify(got) !== JSON.stringify(twin.expected)) unmet.push(`${twin.id}: ${JSON.stringify(got)}`); }
  assert.deepEqual(unmet, []);
});

// ---- The judge's reader ------------------------------------------------------------------------------------------------
test('the judge reads the modal over the unit, and over the leading line alone without the unit rule', () => {
  const lines = ['# Summary', '- AA-1: It MUST show.', '- BB-1: Wrapped, it', '  MUST show.', '- CC-1: Wrapped, it', '  shows.', '', 'DD-1: A paragraph', '\tthat MUST show.', '### EE-1: Heading',
    '- FF-1: Lazy, it', 'MUST show.', '- GG-1: Nested', '  - it MUST show.', '- HH-1: Loose', '', '  it MUST show.', '- II-1: see REQ-1', '- JJ-1: see', '  REQ-1', '- KK-1: Released in', '  May 2026 to all.',
    '```', '- LL-1: Fenced', '  MUST show.', '```', '- WHEN-1: the REQ-1 step', '  runs, it MUST show.', '- WHEN-2: the REQ-1 step', '  runs.', '- REQ-9: Wrapped, it', '  MM-1: MUST show.', '| NN-1: x | MUST |', '> - OO-1: MUST'];
  assert.deepEqual(unrecognizedIds(lines.join('\n')), ['AA-1', 'BB-1', 'DD-1', 'EE-1', 'II-1', 'WHEN-1']);
  assert.deepEqual(unrecognizedIds(lines.join('\r\n')), ['AA-1', 'BB-1', 'DD-1', 'EE-1', 'II-1', 'WHEN-1']);
  assert.deepEqual(unrecognizedIds(lines.join('\n'), true, false), ['AA-1', 'EE-1', 'II-1']);
  // A document whose lines count only as context or validation admits no requirement line; a heading still counts.
  assert.deepEqual(unrecognizedIds(lines.join('\n'), false), ['EE-1']);
});

test('the judge reads the month of May as the engine does, not as a modal', () => {
  for (const text of ['Released May 2026.', 'since May', 'May 3rd is the date', 'April, May, June', 'Apr, "May", Jun', '`April`, May, June']) assert.deepEqual(unrecognizedIds(`- AA-1: ${text}`), [], text);
  for (const text of ['It may ship', 'May 2026 to all', 'users in may', 'April, May', 'Maybe not, it should']) assert.deepEqual(unrecognizedIds(`- AA-1: ${text}`), ['AA-1'], text);
});

test('the judge reads an ID as H366 R1 describes it', () => {
  for (const [text, want] of [['- [x] PERF-1: a', 'PERF-1'], ['1. `NF-1.2` — a', 'NF-1.2'], ['  * __A-B2-3__ - a', 'A-B2-3'], ['PERF-1- a', 'PERF-1'], ['## SC-001 : a', 'SC-001'], ['R-A-1: a', 'R-A-1'],
    ['HTTP-2 a', undefined], ['perf-1: a', undefined], ['PERF-1a: a', undefined], ['PERF-1. a', undefined], ['PERF-1—a', undefined], ['PERF: a', undefined], ['1-2: a', undefined], ['RNF-1: a', undefined],
    ['FR-1-2: a', undefined], ['*PERF-1*: a', undefined], ['PERF-1 -- a', undefined], ['PERF--1: a', undefined]] as const) assert.equal(leadingUnrecognizedId(text), want, text);
});
