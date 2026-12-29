import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { unrecognizedIds } from '../scripts/precision/h366-judge.js';

// H366 (#366, follow-up to H217a): C1.3 is not `supported` while the specification defines a requirement whose ID is outside the
// recognized families, and its reason says so (docs/precision-h366.md). Frozen before the candidate with the B366 pin: on B366
// (develop 081fa79, engine 0.1.37) the cases a baseline `meets` pass and the others fail; from the candidate on every case passes.
// The B366 pin runs with SPECTORQUE_H366_BASELINE=1 on a B366 engine.
type Lang = 'en' | 'es';
type Reason = 'check-satisfied' | 'signals-found' | 'no-evidence' | readonly [count: number, ids: string];
interface Expected { 'C1.3': Status; reason: Reason; 'C2.3': Status }
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Expected }

// One vocabulary per language; the recognized notation (REQ/NFR, RF/RNF) never decides credit, so every case runs in both.
const v = {
  en: { req: 'REQ', nfr: 'NFR', fr: '## Functional Requirements', nf: '## Non-Functional Requirements',
    show: 'The system MUST display the summary.', fast: 'The summary MUST render in less than two seconds.', secure: 'The system MUST enforce the existing access checks.',
    task: 'Display the summary', render: 'Render the summary in time', see: 'see', heading: 'Render time', plan: '# Plan', planLine: 'The plan MUST cache the summary.' },
  es: { req: 'RF', nfr: 'RNF', fr: '## Requisitos funcionales', nf: '## Requisitos no funcionales',
    show: 'El sistema DEBE mostrar el resumen.', fast: 'El resumen DEBE mostrarse en menos de dos segundos.', secure: 'El sistema DEBE aplicar los controles de acceso existentes.',
    task: 'Mostrar el resumen', render: 'Mostrar el resumen a tiempo', see: 'véase', heading: 'Tiempo de respuesta', plan: '# Plan', planLine: 'El plan DEBE guardar el resumen en caché.' },
} as const;
const id = (l: Lang, n: number, family: 'req' | 'nfr' = 'req') => `${v[l][family]}-${l === 'en' ? n : String(n).padStart(3, '0')}`;
const kiro = '.kiro/specs/001-summary/';
const spec = (l: Lang, ...nonFunctional: string[]) => [`- [ ] ${id(l, 1)}: ${v[l].show}`, '', v[l].nf, ...nonFunctional].join('\n');
const doc = (l: Lang, body: string) => `${v[l].fr}\n${body}\n`;
const tasks = (...lines: string[]) => lines.join('\n') + '\n';
const cites = (l: Lang, ...refs: string[]) => tasks(`- [ ] TASK-1: ${v[l].task} (${refs.join(', ')}).`);
const at = (dir: string, files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([name, text]) => [dir + name, text]));
const k = (files: Record<string, string>) => at(kiro, files);

// [construct, expected C1.3, expected reason, expected C2.3, B366 result, files for a language]
const constructs: [string, Status, (l: Lang) => Reason, Status, 'met' | 'unmet', (l: Lang) => Record<string, string>][] = [
  // The fixture of #366: every recognized ID is cited, two explicit requirements are in an unrecognized family.
  ['mixed', 'partial', () => [2, 'PERF-1, SEC-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, `- [ ] PERF-1: ${v[l].fast}`, `- [ ] SEC-1: ${v[l].secure}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['mixed-speckit', 'partial', () => [2, 'PERF-1, SEC-1'], 'supported', 'unmet', l => at('specs/001-summary/', {
    'spec.md': doc(l, spec(l, `- PERF-1: ${v[l].fast}`, `- SEC-1: ${v[l].secure}`)), 'tasks.md': cites(l, id(l, 1)) })],
  // The fully covered control: every requirement recognized and cited.
  ['covered', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- [ ] ${id(l, 1, 'nfr')}: ${v[l].fast}`, `- [ ] ${id(l, 2, 'nfr')}: ${v[l].secure}`)), 'tasks.md': cites(l, id(l, 1), id(l, 1, 'nfr'), id(l, 2, 'nfr')) })],
  // The same requirements in a recognized family, uncited: unreached, which is not the same as unrecognized.
  ['recognized-unreached', 'partial', () => 'signals-found', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- [ ] ${id(l, 1, 'nfr')}: ${v[l].fast}`, `- [ ] ${id(l, 2, 'nfr')}: ${v[l].secure}`)), 'tasks.md': cites(l, id(l, 1)) })],
  // Citing an unrecognized ID does not resolve it.
  ['unrecognized-cited', 'partial', () => [1, 'PERF-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, `- [ ] PERF-1: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1), 'PERF-1') })],
  ['bold', 'partial', () => [1, 'PERF-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, `- **PERF-1**: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['dash-separator', 'partial', () => [1, 'PERF-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, `- PERF-1 — ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['heading', 'partial', () => [1, 'PERF-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, '', `### PERF-1: ${v[l].heading}`, '', v[l].fast)), 'tasks.md': cites(l, id(l, 1)) })],
  ['dotted', 'partial', () => [1, 'PERF-1.1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, `- PERF-1.1: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  // One requirement per line with no list marker: the second line continues the first unit, and is still read.
  ['paragraph-lines', 'partial', () => [2, 'PERF-1, SEC-1'], 'supported', 'unmet', l => k({
    'requirements.md': `${v[l].fr}\n\n${id(l, 1)}: ${v[l].show}\nPERF-1: ${v[l].fast}\nSEC-1: ${v[l].secure}\n`, 'tasks.md': cites(l, id(l, 1)) })],
  ['many', 'partial', () => [6, 'A-1, B-1, C-1, D-1, E-1'], 'supported', 'unmet', l => k({
    'requirements.md': doc(l, spec(l, ...['F', 'E', 'D', 'C', 'B', 'A'].map(p => `- ${p}-1: ${v[l].fast}`))), 'tasks.md': cites(l, id(l, 1)) })],
  // Controls: no unrecognized requirement, so H217a decides as before.
  ['mentioned-only', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, `- [ ] ${id(l, 1)}: ${v[l].show.replace('.', '')} (${v[l].see} PERF-1).`), 'tasks.md': cites(l, id(l, 1)) })],
  ['no-separator', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- HTTP-2 ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['lowercase', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- perf-1: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['fenced', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, '```', `- PERF-1: ${v[l].fast}`, '```')), 'tasks.md': cites(l, id(l, 1)) })],
  ['indented-continuation', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, `- [ ] ${id(l, 1)}: ${v[l].show}\n  PERF-1: ${v[l].fast}`), 'tasks.md': cites(l, id(l, 1)) })],
  ['no-modal', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- PERF-1: ${v[l].heading}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['kiro-decimal', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- 1.1: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['id-less', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  ['plan-only', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l)), 'design.md': `${v[l].plan}\n\n- PERF-1: ${v[l].planLine}\n`, 'tasks.md': cites(l, id(l, 1)) })],
  ['recognized-dotted', 'supported', () => 'check-satisfied', 'supported', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- ${id(l, 1)}.1: ${v[l].fast}`)), 'tasks.md': cites(l, id(l, 1)) })],
  // No citation at all: `missing` keeps its reason, the unrecognized IDs notwithstanding.
  ['no-citation', 'missing', () => 'no-evidence', 'missing', 'met', l => k({
    'requirements.md': doc(l, spec(l, `- [ ] PERF-1: ${v[l].fast}`)), 'tasks.md': tasks(`- [ ] TASK-1: ${v[l].task}.`) })],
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
const onBaseline = (ENGINE_VERSION as string) === '0.1.37';

test('H366 twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.deepEqual(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
  const text = (name: string, language: Lang) => Object.values(cases.find(c => c.id === `${name}-${language}`)!.files).join('\n');
  assert.match(text('covered', 'es'), /RNF-002/u);
  assert.match(text('mixed', 'en'), /REQ-1: The system MUST display the summary\./u);
});

test('B366 meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H366_BASELINE === '1' || onBaseline ? false : 'the B366 pin: set SPECTORQUE_H366_BASELINE=1 on a B366 engine' }, async () => {
  for (const twin of cases) {
    const got = observed(await run(twin));
    // The baseline has no unrecognized reason: a target is met only if its status and reason both match, which B366 never does.
    assert.equal(JSON.stringify(got) === JSON.stringify(twin.expected), twin.baseline === 'met', `${twin.id}: ${JSON.stringify(got)}`);
  }
});

test('every H366 twin has the expected C1.3 status and reason, and C2.3', { skip: onBaseline && process.env.SPECTORQUE_H366_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) { const got = observed(await run(twin)); if (JSON.stringify(got) !== JSON.stringify(twin.expected)) unmet.push(`${twin.id}: ${JSON.stringify(got)}`); }
  assert.deepEqual(unmet, []);
});

test('the unrecognized reason renders in English and Spanish, with the count and the first IDs', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const a = await run(cases.find(c => c.id === 'mixed-en')!);
  const p = a.practices.find(x => x.id === 'C1.3')!;
  assert.deepEqual(p.reasonParams, { count: 2, ids: 'PERF-1, SEC-1' });
  assert.match(p.reason, /PERF-1, SEC-1/u);
  const { render } = await import('../src/core/i18n.js');
  assert.match(render('es', 'reason.unrecognized-requirements', p.reasonParams), /PERF-1, SEC-1/u);
});

// ---- The judge's reader ------------------------------------------------------------------------------------------------
test('the judge reads an unrecognized ID only in a defining position of a requirement line or heading', () => {
  const lines = ['# Summary', '- [ ] REQ-1: The system MUST display it.', '- [ ] PERF-1: It MUST render fast.', '- **SEC-1**: It MUST check access.', '### UX-2: Layout',
    '- OPS-3 — The service MUST log.', '- NF-1.2: It MUST scale.', '- HTTP-2 MUST be used.', '- LOG-4: Logs are kept.', '- see AUD-5: it MUST be audited.',
    '```', '- FEN-6: It MUST be fenced.', '```', '- [ ] RNF-001: El sistema DEBE responder.', '  IND-7: It MUST continue.', 'PAR-8: It MUST stand alone.'];
  assert.deepEqual(unrecognizedIds(lines.join('\n')), ['PERF-1', 'SEC-1', 'UX-2', 'OPS-3', 'NF-1.2', 'PAR-8']);
  // A document whose lines count only as context or validation admits no requirement line; a heading still counts.
  assert.deepEqual(unrecognizedIds(lines.join('\n'), false), ['UX-2']);
});
