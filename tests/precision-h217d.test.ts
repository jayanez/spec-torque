import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope } from '../scripts/precision/h217.js';
import { behavioral, check } from '../scripts/precision/h217d-judge.js';
import { asBefore217d } from '../scripts/precision/rubric.js';

// H217d (#217): C1.1 (behavioral product specification) is `supported` when every specification document has a required line and a user
// story or scenario line (docs/precision-h217d.md). Frozen before the candidate with the B217d pin: on B217d (develop 59125af, engine
// 0.1.34) the cases a baseline `meets` pass and the others fail; from the candidate on every case passes. The pin runs with SPECTORQUE_H217D_BASELINE=1.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Status }

const words = {
  en: { title: '# Booking', story: 'As a user, I want to book a room so that I can travel.', scenario: 'GIVEN a free room WHEN the user books THEN the booking is confirmed', nested: '  - WHEN the user cancels',
    must: 'The system MUST confirm a booking within 2 seconds.', should: 'The system SHOULD send a receipt.', may: 'The system MAY offer an upgrade.', actor: 'The user is a traveler.', plain: 'Bookings are stored.' },
  es: { title: '# Reservas', story: 'Como usuario, quiero reservar una habitación para poder viajar.', scenario: 'DADO una habitación libre CUANDO el usuario reserva ENTONCES la reserva se confirma', nested: '  - CUANDO el usuario cancela',
    must: 'El sistema DEBE confirmar una reserva en menos de 2 segundos.', should: 'El sistema DEBERÍA enviar un recibo.', may: 'El sistema PUEDE ofrecer una mejora.', actor: 'El usuario es un viajero.', plain: 'Las reservas se guardan.' },
} as const;
const dir = 'specs/001-booking/';
const doc = (...lines: string[]) => lines.join('\n') + '\n';
type Files = Record<string, string>;

// [construct, expected C1.1, B217d result, files for a language]
const constructs: [string, Status, 'met' | 'unmet', (l: Lang) => Files][] = [
  ['story-and-required', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].must) })],
  ['scenario-and-required', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].scenario, '', words[l].must) })],
  ['nested-scenario', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', `- ${words[l].scenario}`, words[l].nested, '', words[l].must) })],
  ['should-is-required', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].should) })],
  ['lowercase-required', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].must.replace(/MUST|DEBE/, m => m.toLowerCase())) })],
  ['plan-and-tasks-ignored', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].must), 'plan.md': doc(words[l].plain), 'tasks.md': doc('- [ ] T001 ' + words[l].plain) })],
  ['required-without-story', 'partial', 'met', l => ({ 'spec.md': doc(words[l].title, '', words[l].actor, '', words[l].must) })],
  ['permission-only', 'partial', 'met', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].may) })],
  ['story-in-fence', 'partial', 'met', l => ({ 'spec.md': doc(words[l].title, '', words[l].actor, '', '```', words[l].story, '```', '', words[l].must) })],
  ['second-spec-plain', 'partial', 'met', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].must), 'spec-extra.md': doc(words[l].title, '', words[l].actor, '', words[l].must) })],
  ['second-spec-behavioral', 'supported', 'unmet', l => ({ 'spec.md': doc(words[l].title, '', words[l].story, '', words[l].must), 'spec-extra.md': doc(words[l].title, '', words[l].scenario, '', words[l].should) })],
  ['story-only', 'missing', 'met', l => ({ 'spec.md': doc(words[l].title, '', words[l].story) })],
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

test('a supported C1.1 is shown as the check being satisfied, with the evidence of its requirement lines', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const p = (await run(cases.find(c => c.id === 'story-and-required-en')!)).practices.find(x => x.id === 'C1.1')!;
  assert.equal(p.status, 'supported');
  assert.equal(p.reasonCode, 'reason.check-satisfied');
  assert.deepEqual(p.evidence.map(e => `${e.path}:${e.line}`), [`${dir}spec.md:5`]);
});

test('only the registered practices are supportable', () => {
  assert.deepEqual([...check.supportable].sort(), ['C1.1', 'C1.3', 'C2.2', 'C2.3', 'E1.2', 'E1.4', 'E2.1', 'I1.1', 'I1.2', 'I2.2']);
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge needs a required line and a story or scenario line, outside fences', () => {
  assert.equal(behavioral('As a user, I want to book.\nThe system MUST confirm.\n'), true);
  assert.equal(behavioral('Como usuario, quiero reservar.\nEl sistema debe confirmar.\n'), true);
  assert.equal(behavioral('  - GIVEN a room\nThe system SHALL confirm.\n'), true);
  assert.equal(behavioral('The system MUST confirm.\n'), false);
  assert.equal(behavioral('As a user, I want to book.\nThe system MAY confirm.\n'), false);
  assert.equal(behavioral('As a user, I want to book.\nThe MUSTARD is yellow.\n'), false);
  assert.equal(behavioral('```\nAs a user, I want to book.\n```\nThe system MUST confirm.\n'), false);
  assert.equal(behavioral('As a user, I want to book.\n```\nThe system MUST confirm.\n```\n'), false);
  assert.equal(behavioral(''), false);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const after = await run(cases.find(c => c.id === 'story-and-required-en')!);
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
