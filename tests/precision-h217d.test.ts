import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope } from '../scripts/precision/h217.js';
import { check, namesActor, units } from '../scripts/precision/h217d-judge.js';
import { asBefore217d, asBefore217e } from '../scripts/precision/rubric.js';

// H217d (#217): C1.1 (behavioral product specification) is `supported` when every normative specification line names who acts
// (docs/precision-h217d.md). Frozen before the candidate with the B217d pin: on B217d (develop 59125af, engine 0.1.34) the cases a
// baseline `meets` pass and the others fail; from the candidate on every case passes. The pin runs with SPECTORQUE_H217D_BASELINE=1.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Status }

const words = {
  en: { title: '# Booking', section: '## Behavior', context: 'The user opens the booking list.', system: 'The system MUST confirm a booking within 2 seconds.', user: 'A user SHOULD see the booking list.',
    bare: 'Passwords MUST be hashed.', passive: 'Errors MUST be shown to the user.', outside: 'The buyer MUST confirm the order.', plural: 'Users MUST be able to cancel a booking.',
    inside: 'Usernames MUST be unique.', lower: 'The system must confirm a booking.', lowerBare: 'Passwords must be hashed.', calendar: 'The release is due in May 2026.',
    idLine: 'FR-002: Hashed passwords', decomposed: 'The application MUST confirm a booking.', wrapped: ['Passwords MUST be hashed', 'by the system.'], plan: '# Plan' },
  es: { title: '# Reservas', section: '## Comportamiento', context: 'El usuario abre el listado de reservas.', system: 'El sistema DEBE confirmar una reserva en menos de 2 segundos.', user: 'Un usuario DEBERÍA ver el listado de reservas.',
    bare: 'Las contraseñas DEBEN cifrarse.', passive: 'Los errores DEBEN mostrarse al usuario.', outside: 'El comprador DEBE confirmar el pedido.', plural: 'Los usuarios DEBEN poder cancelar una reserva.',
    inside: 'Los superusuarios DEBEN ser únicos.', lower: 'El sistema debe confirmar una reserva.', lowerBare: 'Las contraseñas deben cifrarse.', calendar: 'La versión sale en mayo de 2026.',
    idLine: 'RF-002: Contraseñas cifradas', decomposed: 'La aplicacio\u0301n DEBE confirmar una reserva.', wrapped: ['Las contraseñas DEBEN cifrarse', 'por el sistema.'], plan: '# Plan' },
} as const;
const dir = 'specs/001-booking/';
const doc = (...lines: string[]) => lines.join('\n') + '\n';
type Files = Record<string, string>;
/** A specification with a context sentence that names an actor (B217d's signal) followed by the given lines. */
const spec = (l: Lang, ...body: string[]) => doc(words[l].title, '', words[l].section, '', words[l].context, '', ...body);

// [construct, expected C1.1, B217d result, files for a language]
const constructs: [string, Status, 'met' | 'unmet', (l: Lang) => Files][] = [
  ['every-line-names-actor', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].user) })],
  ['one-line-without-actor', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].bare) })],
  ['actor-only-in-context', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].bare) })],
  ['passive-with-actor-word', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].passive) })],
  ['role-outside-the-list', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].outside) })],
  ['plural-actor', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].plural) })],
  ['actor-inside-a-longer-word', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].inside) })],
  ['lowercase-modal-with-actor', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].lower) })],
  ['lowercase-modal-without-actor', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].lowerBare) })],
  ['modal-inside-a-fence', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system, '', '```', words[l].bare, '```') })],
  ['modal-in-heading-and-quote', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system, '', `## ${words[l].bare}`, '', `> ${words[l].bare}`) })],
  ['identifier-line-without-modal', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].idLine) })],
  // Only an identifier line carries the requirement: B217d reads it as a requirement (the signal), but it has no modal, so there is no unit to credit.
  ['identifier-only', 'partial', 'met', l => ({ 'spec.md': spec(l, words[l].idLine) })],
  // The Spanish line spells its accent as a letter plus a combining mark; the actor word is still read.
  ['decomposed-accent', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].decomposed) })],
  ['calendar-month', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system, '', words[l].calendar) })],
  ['wrapped-obligation', 'partial', 'met', l => ({ 'spec.md': spec(l, ...words[l].wrapped) })],
  ['obligation-only-in-a-plan', 'supported', 'unmet', l => ({ 'spec.md': spec(l, words[l].system), 'plan.md': doc(words[l].plan, '', words[l].bare) })],
  // No obligation at all: B217d has no requirement, so the practice is missing and stays so.
  ['no-obligation', 'missing', 'met', l => ({ 'spec.md': spec(l) })],
];
const cases: Twin[] = constructs.flatMap(([name, expected, baseline, files]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected,
  files: Object.fromEntries(Object.entries(files(language)).map(([path, text]) => [dir + path, text])),
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const status = (a: Assessment) => a.practices.find(p => p.id === 'C1.1')?.status;
const onBaseline = (ENGINE_VERSION as string) === '0.1.34';

test('H217d twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.equal(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
});

test('B217d meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H217D_BASELINE === '1' || onBaseline ? false : 'the B217d pin: set SPECTORQUE_H217D_BASELINE=1 on a B217d engine' }, async () => {
  for (const twin of cases) assert.equal(status(await run(twin)) === twin.expected, twin.baseline === 'met', twin.id);
});

test('every H217d twin has the expected C1.1 status', { skip: onBaseline && process.env.SPECTORQUE_H217D_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (status(await run(twin)) !== twin.expected) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('a supported C1.1 is shown as the check being satisfied, with its requirement evidence', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const p = (await run(cases.find(c => c.id === 'every-line-names-actor-en')!)).practices.find(x => x.id === 'C1.1')!;
  assert.equal(p.status, 'supported');
  assert.equal(p.reasonCode, 'reason.check-satisfied');
  assert.ok(p.evidence.length > 0 && p.evidence.every(e => /MUST|SHOULD/.test(e.text)));
});

test('only the registered practices are supportable', () => {
  assert.deepEqual([...check.supportable].sort(), ['C1.1', 'C1.3', 'C2.2', 'C2.3', 'E1.2', 'E1.4', 'E2.1', 'I1.1', 'I1.2', 'I2.2']);
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge reads normative lines outside fences, headings and quotes, and not calendar months', () => {
  assert.deepEqual(units('# A MUST\n> B MUST\nThe system MUST x.\n```\nC MUST\n```\nD may be in May 2026.\nIn May we ship.\nE debe y.\nF must z.\n'), ['The system MUST x.', 'D may be in May 2026.', 'E debe y.', 'F must z.']);
  assert.deepEqual(units('Release in April, May, June.\n'), []);
  assert.deepEqual(units('Plain text.\n'), []);
});

test('the judge reads actors as whole words of its list, in both languages', () => {
  for (const text of ['The System MUST x', 'Users MUST x', 'the API MUST x', 'Un administradora DEBE x', 'Las aplicaciones DEBEN x', 'El servidor DEBE x']) assert.equal(namesActor(text), true, text);
  for (const text of ['Passwords MUST be hashed', 'Usernames MUST be unique', 'Los superusuarios DEBEN x', 'The buyer MUST x', 'Systematic MUST x']) assert.equal(namesActor(text), false, text);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const after = asBefore217e(await run(cases.find(c => c.id === 'every-line-names-actor-en')!));
  const before = asBefore217d(after);
  assert.equal(before.practices.find(p => p.id === 'C1.1')!.status, 'partial');
  const predicted = { 'C1.1': 'supported' } as const;
  assert.deepEqual(judgeScope(check, before, after, predicted), []);
  assert.ok(judgeScope(check, before, after, { 'C1.1': 'partial' }).some(v => v.startsWith('P2')), 'a wrong prediction is a violation');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported';
  assert.ok(judgeScope(check, before, moved, predicted).some(v => v.startsWith('P1')), 'another practice moved');
  const lowered = structuredClone(after); lowered.summary.score = (after.summary.score ?? 1) - 1;
  assert.ok(judgeScope(check, after, lowered, { 'C1.1': 'supported' }).some(v => v.startsWith('P3')));
});
