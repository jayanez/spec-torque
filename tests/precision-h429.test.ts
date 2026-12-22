import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { check, citedCriteria, criteriaIn, judgeH429 } from '../scripts/precision/h429-judge.js';

// H429 (#429, follow-up to H366 and H366a): a success criterion `SC-<digits>` with a normative modal is a unit of C1.3 that a tasks
// document must cite; one without a modal neither counts nor blocks (docs/precision-h429.md). Frozen before the candidate. Every twin
// also pins what B429 (d4eafb3, engine 0.1.39) says; that pin runs with SPECTORQUE_H429_BASELINE=1 on a B429 engine.
type Lang = 'en' | 'es';
type Reason = 'check-satisfied' | 'signals-found' | 'no-evidence' | readonly ['unrecognized' | 'uncited', count: number, ids: string];
type Reading = readonly [Status, Reason];
interface Twin { id: string; files: Record<string, string>; want: Reading; was: Reading; c23: Status }

const v = {
  en: { req: 'FR', show: 'The system MUST show the summary.', fast: '95% of responses MUST arrive in under 2 seconds.', plain: 'Users complete sign-up in under 2 minutes.', lead: 'Responses, at the 95th percentile,', rest: 'MUST arrive in under 2 seconds.', name: 'Speed', see: 'Sign-up works', task: 'Do', secure: 'The system MUST check access.', lower: 'a response may take 2 seconds.' },
  es: { req: 'RF', show: 'El sistema DEBE mostrar el resumen.', fast: 'El 95 % de las respuestas DEBE llegar en menos de 2 segundos.', plain: 'El registro se completa en menos de 2 minutos.', lead: 'Las respuestas, en el percentil 95,', rest: 'DEBEN llegar en menos de 2 segundos.', name: 'Velocidad', see: 'El registro funciona', task: 'Hacer', secure: 'El sistema DEBE comprobar el acceso.', lower: 'una respuesta puede tardar 2 segundos.' },
} as const;
const req = (l: Lang, n = 1) => `${v[l].req}-00${n}`;
const dir = 'specs/001-summary/';
/** One requirement and these success criteria; one task per entry of `tasks`, with the IDs it cites. */
const files = (l: Lang, criteria: string[], tasks: string[], more: string[] = [], plan = '') => ({
  [dir + 'spec.md']: ['# Summary', '', '## Requirements', '', `- ${req(l)}: ${v[l].show}`, ...more, '', '## Success Criteria', '', ...criteria, ''].join('\n'),
  [dir + 'tasks.md']: ['# Tasks', '', ...tasks.map((refs, i) => `- [ ] T00${i + 1} ${v[l].task} (${refs})`), ''].join('\n'), ...plan ? { [dir + 'plan.md']: plan } : {},
});
/** One criterion with a modal, and a tasks document with this text. */
const tasksText = (l: Lang, text: string) => ({ ...files(l, one(l), [req(l)]), [dir + 'tasks.md']: `# Tasks\n\n${text}\n` });
const ARCHIVED = dir + 'archive/';
const met: Reading = ['supported', 'check-satisfied'], signals: Reading = ['partial', 'signals-found'];
const blocked = (...ids: string[]): Reading => ['partial', ['unrecognized', ids.length, ids.slice(0, 5).join(', ')]];
const uncited = (...ids: string[]): Reading => ['partial', ['uncited', ids.length, ids.slice(0, 5).join(', ')]];

// [construct, files, expected C1.3, C1.3 on B429, C2.3 on both]
type Construct = [string, (l: Lang) => Record<string, string>, Reading, Reading | ((l: Lang) => Reading), Status];
const one = (l: Lang) => [`- SC-001: ${v[l].fast}`];
const many = (l: Lang, n: number) => Array.from({ length: n }, (_, i) => `- SC-00${i + 1}: ${v[l].fast}`);
const constructs: Construct[] = [
  // The example of #429: SC-001 is a unit, SC-002 does not count.
  ['issue-uncited', l => files(l, [...one(l), `- SC-002: ${v[l].plain}`], [req(l)]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['issue-cited', l => files(l, [...one(l), `- SC-002: ${v[l].plain}`], [req(l), 'SC-001']), met, blocked('SC-001'), 'partial'],
  ['one-task-cites-both', l => files(l, one(l), [`${req(l)}, SC-001`]), met, blocked('SC-001'), 'supported'],
  ['lower-case-citation', l => files(l, one(l), [`${req(l)}, sc-001`]), met, blocked('SC-001'), 'supported'],
  ['range', l => files(l, many(l, 3), [`${req(l)}, SC-001..SC-003`]), met, blocked('SC-001', 'SC-002', 'SC-003'), 'supported'],
  ['range-gap', l => files(l, many(l, 3), [`${req(l)}, SC-001–SC-002`]), uncited('SC-003'), blocked('SC-001', 'SC-002', 'SC-003'), 'supported'],
  ['six-uncited', l => files(l, many(l, 6), [req(l)]), uncited(...many('en', 6).map((_, i) => `SC-00${i + 1}`)), blocked(...many('en', 6).map((_, i) => `SC-00${i + 1}`)), 'supported'],
  ['other-number', l => files(l, one(l), [`${req(l)}, SC-1`]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['bold', l => files(l, [`- **SC-001**: ${v[l].fast}`], [`${req(l)}, SC-001`]), met, blocked('SC-001'), 'supported'],
  ['wrapped-uncited', l => files(l, [`- SC-001: ${v[l].lead}`, `  ${v[l].rest}`], [req(l)]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['wrapped-cited', l => files(l, [`- SC-001: ${v[l].lead}`, `  ${v[l].rest}`], [`${req(l)}, SC-001`]), met, blocked('SC-001'), 'supported'],
  ['heading-with-modal', l => files(l, [`### SC-001: ${v[l].fast}`], [req(l)]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['heading-with-modal-cited', l => files(l, [`### SC-001: ${v[l].fast}`], [`${req(l)}, SC-001`]), met, blocked('SC-001'), 'supported'],
  ['heading-no-modal', l => files(l, [`### SC-001: ${v[l].name}`, '', v[l].plain], [req(l)]), met, blocked('SC-001'), 'supported'],
  // A recorded limit: the modal is below the heading, not on its line.
  ['heading-modal-below', l => files(l, [`### SC-001: ${v[l].name}`, '', v[l].fast], [req(l)]), met, blocked('SC-001'), 'supported'],
  // An FR mention admits the line on B429; an RF mention does not (H171b).
  ['mention-no-modal', l => files(l, [`- SC-001: ${v[l].see} (${req(l)}).`], [req(l)]), met, l => l === 'en' ? blocked('SC-001') : met, 'supported'],
  ['twice-one-modal', l => files(l, [`- SC-001: ${v[l].plain}`, `- SC-001: ${v[l].fast}`], [req(l)]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['plan-only-citation', l => files(l, one(l), [req(l)], [], `# Plan\n\n- SC-001 (${req(l)})\n`), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['with-unrecognized', l => files(l, one(l), [req(l)], [`- PERF-1: ${v[l].secure}`]), blocked('PERF-1'), blocked('PERF-1', 'SC-001'), 'supported'],
  ['requirement-uncited-too', l => files(l, one(l), [req(l)], [`- ${req(l, 2)}: ${v[l].secure}`]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['only-requirement-uncited', l => files(l, one(l), [`${req(l)}, SC-001`], [`- ${req(l, 2)}: ${v[l].secure}`]), signals, blocked('SC-001'), 'supported'],
  ['sorted-ids', l => files(l, [`- SC-010: ${v[l].fast}`, `- SC-9: ${v[l].fast}`, `- SC-002: ${v[l].fast}`], [req(l)]), uncited('SC-002', 'SC-010', 'SC-9'), blocked('SC-002', 'SC-010', 'SC-9'), 'supported'],
  ['range-word', l => files(l, many(l, 3), [`${req(l)}, SC-001 ${l === 'en' ? 'to' : 'a'} SC-003`]), met, blocked('SC-001', 'SC-002', 'SC-003'), 'supported'],
  ['range-bare', l => files(l, many(l, 3), [`${req(l)}, SC-001..003`]), met, blocked('SC-001', 'SC-002', 'SC-003'), 'supported'],
  // The criteria have a range budget of their own: the 150 requirements before them take nothing from it.
  ['range-budget', l => files(l, Array.from({ length: 60 }, (_, i) => `- SC-${String(i + 1).padStart(3, '0')}: ${v[l].fast}`), [`${v[l].req}-001..${v[l].req}-150, SC-001..SC-060`]), met, blocked(...Array.from({ length: 60 }, (_, i) => `SC-${String(i + 1).padStart(3, '0')}`)), 'supported'],
  ['cited-in-heading', l => tasksText(l, `## SC-001\n\n- [ ] T001 ${v[l].task} (${req(l)})`), met, blocked('SC-001'), 'supported'],
  ['cited-in-fence', l => tasksText(l, `- [ ] T001 ${v[l].task} (${req(l)})\n\n\`\`\`\nSC-001\n\`\`\``), met, blocked('SC-001'), 'supported'],
  ['other-feature-tasks', l => ({ ...files(l, one(l), [req(l)]), 'specs/002-other/tasks.md': `# Tasks\n\n- [ ] T001 ${v[l].task} (${req(l)}, SC-001)\n` }), uncited('SC-001'), blocked('SC-001'), 'partial'],
  ['archived-tasks', l => ({ ...files(l, one(l), [req(l)]), [ARCHIVED + 'tasks.md']: `# Tasks\n\n- [ ] T001 ${v[l].task} (${req(l)}, SC-001)\n` }), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['code-dash-lower-case', l => files(l, [`- \`SC-001\` — ${v[l].lower}`], [req(l)]), uncited('SC-001'), blocked('SC-001'), 'supported'],
  ['crlf', l => Object.fromEntries(Object.entries(files(l, [`- SC-001: ${v[l].lead}`, `  ${v[l].rest}`], [req(l)])).map(([path, text]) => [path, text.replaceAll('\n', '\r\n')])), uncited('SC-001'), blocked('SC-001'), 'supported'],
  // No recognized requirement is defined: citing the criteria is not enough, as before H366.
  ['criteria-only-spec', l => ({ [dir + 'spec.md']: `# Summary\n\n${one(l)[0]}\n`, [dir + 'tasks.md']: `# Tasks\n\n- [ ] T001 ${v[l].task} (SC-001, FR-009)\n` }), signals, blocked('SC-001'), 'partial'],
  // Controls: the same on B429 and on the candidate.
  ['no-modal', l => files(l, [`- SC-001: ${v[l].plain}`], [req(l)]), met, met, 'supported'],
  ['fenced', l => files(l, ['```', ...one(l), '```'], [req(l)]), met, met, 'supported'],
  ['no-separator', l => files(l, [`- SC-001 ${v[l].fast}`], [req(l)]), met, met, 'supported'],
  ['month-of-may', l => files(l, ['- SC-001: Released in May 2026.'], [req(l)]), met, met, 'supported'],
  ['criterion-in-plan', l => files(l, [], [req(l)], [], `# Plan\n\n${one(l)[0]}\n`), met, met, 'supported'],
  ['archived-spec', l => ({ ...files(l, [], [req(l)]), [ARCHIVED + 'spec.md']: `# Summary\n\n${one(l)[0]}\n` }), met, met, 'supported'],
  ['dotted', l => files(l, [`- SC-1.2: ${v[l].fast}`], [`${req(l)}, SC-1.2`]), blocked('SC-1.2'), blocked('SC-1.2'), 'supported'],
  ['worded', l => files(l, [`- SC-AUTH-001: ${v[l].fast}`], [`${req(l)}, SC-AUTH-001`]), blocked('SC-AUTH-001'), blocked('SC-AUTH-001'), 'supported'],
  ['namespaced', l => files(l, [`- APP-SC-001: ${v[l].fast}`], [`${req(l)}, APP-SC-001`]), blocked('APP-SC-001'), blocked('APP-SC-001'), 'supported'],
  ['only-criteria-cited', l => files(l, one(l), ['SC-001']), ['missing', 'no-evidence'], ['missing', 'no-evidence'], 'missing'],
];
const twins: Twin[] = constructs.flatMap(([name, make, want, was, c23]) => (['en', 'es'] as const).map(l => ({ id: `${name}-${l}`, files: make(l), want, was: typeof was === 'function' ? was(l) : was, c23 })));
const run = (set: Record<string, string>) => analyze({ name: 'h429', artifacts: Object.entries(set).map(([path, text]) => classifyArtifact(path, text)) });
const CODES: Record<string, 'unrecognized' | 'uncited'> = { 'reason.unrecognized-requirements': 'unrecognized', 'reason.uncited-success-criteria': 'uncited' };
const observed = (a: Assessment) => {
  const p = a.practices.find(x => x.id === 'C1.3')!, kind = CODES[p.reasonCode];
  return { c13: [p.status, kind ? [kind, p.reasonParams.count, p.reasonParams.ids] : p.reasonCode.slice('reason.'.length)], c23: a.practices.find(x => x.id === 'C2.3')!.status };
};
const mismatches = async (side: 'want' | 'was') => {
  const out: string[] = [];
  for (const twin of twins) { const got = observed(await run(twin.files)); if (JSON.stringify(got) !== JSON.stringify({ c13: twin[side], c23: twin.c23 })) out.push(`${twin.id}: ${JSON.stringify(got)}`); }
  return out;
};
const onBaseline = (ENGINE_VERSION as string) === '0.1.39';

test('B429 reads every H429 twin as its pin says', { skip: process.env.SPECTORQUE_H429_BASELINE === '1' || onBaseline ? false : 'the B429 pin: set SPECTORQUE_H429_BASELINE=1 on a B429 engine' }, async () => {
  assert.deepEqual(await mismatches('was'), []);
});

test('every H429 twin has the expected C1.3 status and reason, and C2.3', { skip: onBaseline && process.env.SPECTORQUE_H429_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  assert.deepEqual(await mismatches('want'), []);
});

// ---- The judge ---------------------------------------------------------------------------------------------------------
test('the judge reads the criteria of a specification', () => {
  const lines = ['- SC-001: It MUST load.', '- SC-002: It loads.', '- **SC-3**: Wrapped, it', '  SHOULD load.', '### SC-004: Speed', 'It MUST load.', '## SC-005: It DEBE cargar', '- SC-006: see FR-001', '- SC-1.2: It MUST load.',
    '- SC-A-1: It MUST load.', '- sc-007: It MUST load.', '- SC-008 It MUST load.', '```', '- SC-009: It MUST load.', '```', '- SC-010: Released May 2026.', '- see SC-011: It MUST load.', 'SC-012 — it may load'];
  assert.deepEqual(criteriaIn(lines.join('\n')), ['SC-001', 'SC-3', 'SC-005', 'SC-012']);
  assert.deepEqual(criteriaIn(lines.join('\r\n')), ['SC-001', 'SC-3', 'SC-005', 'SC-012']);
});

test('the judge reads the criteria a line cites', () => {
  for (const [text, want] of [['(SC-001, sc-2)', 'SC-001 SC-2'], ['SC-001..SC-003', 'SC-001 SC-002 SC-003'], ['SC-001 to SC-003', 'SC-001 SC-002 SC-003'], ['SC-1 a SC-2', 'SC-1 SC-2'], ['SC-001–003', 'SC-001 SC-002 SC-003'],
    ['SC-001..3', 'SC-001'], ['SC-001-003', 'SC-001'], ['SC-002 to 95%', 'SC-002'], ['SC-003..SC-001', 'SC-003 SC-001'], ['SC-1..SC-900', 'SC-1 SC-900'], ['SC-001..SC-003.5', 'SC-001 SC-003'], ['XSC-001 SC-001x SC-', ''],
    ['APP-SC-001..SC-003', 'SC-001 SC-003'], ['SC-001-SC-002', 'SC-001 SC-002'], ['FR-001..FR-150, SC-1..SC-3', 'SC-1 SC-2 SC-3'], ['SPEC-9/SC-001', 'SC-001'], ['SC-1.2', 'SC-1'], ['', '']] as const) assert.equal(citedCriteria(text).join(' '), want, text);
});

test('the judge rejects a reading that breaks a prediction or a bound', async () => {
  const set = twins.find(t => t.id === 'issue-uncited-en')!, selection = { name: 'h429', artifacts: Object.entries(set.files).map(([path, text]) => classifyArtifact(path, text)) };
  const { lineScope, definitionsIn } = await import('../src/core.js').then(async () => ({ ...await import('../src/core/artifacts.js'), ...await import('../src/core/analyze.js') }));
  const engine = { lineScope, definitionsIn } as unknown as Parameters<typeof judgeH429>[0];
  const text = 'Success criteria with a normative modal that no task cites: 1 (up to five shown: SC-001). Cite them in the tasks that meet or verify them.';
  const as = (a: Assessment, engineVersion: string, c13: object): Assessment => ({ ...a, engineVersion, practices: a.practices.map(p => p.id === 'C1.3' ? { ...p, ...c13 } : p) }) as Assessment;
  const raw = await run(set.files);
  const partial = { status: 'partial', reasonCode: 'reason.uncited-success-criteria', reasonParams: { count: 1, ids: 'SC-001' }, reason: text };
  const today = as(raw, '0.1.39', { status: 'partial', reasonCode: 'reason.unrecognized-requirements', reasonParams: { count: 1, ids: 'SC-001' } }), after = as(raw, '0.1.40', partial);
  const judged = (before: Assessment, then: Assessment) => check.judge!(engine, selection, before, then, check.predict(engine, selection, before));
  assert.deepEqual(judged(today, after), []);
  // Before H366 the same scope read `partial` or `supported`; from `partial` only the reason moves.
  assert.deepEqual(judged(as(today, '0.1.37', { reasonCode: 'reason.signals-found', reasonParams: {} }), after), []);
  assert.match(judged(as(today, '0.1.39', { reasonParams: { count: 1, ids: 'SC-002' } }), after).join('\n'), /J0: the baseline says/);
  assert.match(judged(today, { ...after, engineVersion: '0.1.39' }).join('\n'), /P1: the candidate is engine 0\.1\.39/);
  assert.match(judged(today, as(after, '0.1.40', { status: 'supported' })).join('\n'), /P2: C1\.3 supported \(predicted partial/);
  assert.match(judged(today, as(after, '0.1.40', { reasonCode: 'reason.signals-found' })).join('\n'), /P2: C1\.3 reason/);
  assert.match(judged(today, as(after, '0.1.40', { reason: 'Other.' })).join('\n'), /P2: C1\.3 reason/);
  assert.match(judged(today, as(after, '0.1.40', { evidence: [] })).join('\n'), /P1: C1\.3 evidence/);
  // The two bounds: nothing supported today is lost, and nothing gains over the engine before H366.
  assert.match(judged(as(today, '0.1.39', { status: 'supported' }), after).join('\n'), /P3: C1\.3 supported → partial against 0\.1\.39/);
  assert.match(judged(as(today, '0.1.37', {}), as(after, '0.1.40', { status: 'supported' })).join('\n'), /P3: C1\.3 partial → supported against 0\.1\.37/);
  assert.match(judged(today, { ...after, summary: { ...after.summary, score: 30 } }).join('\n'), /P3: total moved/);
  assert.match(judged(today, { ...after, practices: after.practices.map(p => p.id === 'C2.3' ? { ...p, status: 'partial' as const } : p) }).join('\n'), /P1: practice C2\.3 changed/);
  assert.throws(() => judged(as(today, '0.1.38', {}), after), /0\.1\.37 or 0\.1\.39/);
});
