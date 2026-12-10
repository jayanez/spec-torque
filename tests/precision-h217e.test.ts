import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Status } from '../src/core.js';
import { PRACTICES } from '../src/core/catalog.js';
import { judgeScope } from '../scripts/precision/h217.js';
import { check, hasSection } from '../scripts/precision/h217e-judge.js';
import { asBefore217e } from '../scripts/precision/rubric.js';

// H217e (#217): C2.1 (technical context and foundations) is `supported` when every plan document has a technical-context section
// (docs/precision-h217e.md). Frozen before the candidate with the B217e pin: on B217e (develop 52fb159, engine 0.1.35) the cases a
// baseline `meets` pass and the others fail; from the candidate on every case passes. The pin runs with SPECTORQUE_H217E_BASELINE=1.
type Lang = 'en' | 'es';
interface Twin { id: string; language: Lang; baseline: 'met' | 'unmet'; files: Record<string, string>; expected: Status }

const words = {
  en: { spec: '# Booking\n\nThe system MUST confirm a booking.', plan: '# Plan', arch: '## Architecture', archUpper: '## ARCHITECTURE', archLong: '## Architectures', level3: '### Technical context',
    decomposed: '## Technical context', other: '## Schedule', body: 'A Node 22 service with a SQL database.', prose: 'The architecture is a single service.', fenceHeading: '## Architecture' },
  es: { spec: '# Reservas\n\nEl sistema DEBE confirmar una reserva.', plan: '# Plan', arch: '## Arquitectura', archUpper: '## ARQUITECTURA', archLong: '## Arquitecturas', level3: '### Contexto técnico',
    decomposed: '## Contexto técnico', other: '## Calendario', body: 'Un servicio Node 22 con una base de datos SQL.', prose: 'La arquitectura es un servicio único.', fenceHeading: '## Arquitectura' },
} as const;
const doc = (...lines: string[]) => lines.join('\n') + '\n';
type Files = Record<string, string>;
const one = 'specs/001-booking/', two = 'specs/002-billing/';

// [construct, expected C2.1, B217e result, files for a language]
const constructs: [string, Status, 'met' | 'unmet', (l: Lang) => Files][] = [
  ['plan-with-section', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', words[l].body) })],
  ['two-plans-both-with-section', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', words[l].body), [two + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', words[l].body) })],
  ['two-plans-one-without', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', words[l].body), [two + 'plan.md']: doc(words[l].plan, '', words[l].other, '', words[l].body) })],
  ['term-only-in-prose', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].other, '', words[l].prose) })],
  ['heading-followed-by-heading', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, words[l].other, '', words[l].prose) })],
  ['heading-inside-a-fence', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].other, '', '```', words[l].fenceHeading, words[l].body, '```') })],
  ['heading-last-in-document', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].prose, '', words[l].arch) })],
  ['section-only-in-the-specification', 'partial', 'met', l => ({ [one + 'spec.md']: doc(words[l].spec, '', words[l].arch, '', words[l].body), [one + 'plan.md']: doc(words[l].plan, '', words[l].other, '', words[l].prose) })],
  ['archived-plan-without-section', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', words[l].body), 'archive/old/plan.md': doc(words[l].plan, '', words[l].other, '', words[l].body) })],
  ['term-inside-a-longer-word', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].archLong, '', words[l].body) })],
  ['unrelated-heading', 'partial', 'met', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].other, '', words[l].prose) })],
  ['level-three-heading', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].level3, '', words[l].body) })],
  ['uppercase-heading', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].archUpper, '', words[l].body) })],
  ['blank-lines-before-content', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', '', words[l].body) })],
  ['fence-as-content', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].arch, '', '```', words[l].body, '```') })],
  // The Spanish heading spells its accent as a letter plus a combining mark; a prose line gives B217e the signal either way.
  ['decomposed-accent', 'supported', 'unmet', l => ({ [one + 'plan.md']: doc(words[l].plan, '', words[l].decomposed, '', words[l].body, '', words[l].prose) })],
  // No plan at all: the practice reads plan documents only, so it is not assessed (unknown) and stays so.
  ['no-plan', 'unknown', 'met', l => ({ [one + 'spec.md']: doc(words[l].spec, '', words[l].arch, '', words[l].body) })],
];
const cases: Twin[] = constructs.flatMap(([name, expected, baseline, files]) => (['en', 'es'] as const).map(language => ({
  id: `${name}-${language}`, language, baseline, expected, files: files(language),
})));
const run = (twin: Twin) => analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, text]) => classifyArtifact(path, text)) });
const status = (a: Assessment) => a.practices.find(p => p.id === 'C2.1')?.status;
const onBaseline = (ENGINE_VERSION as string) === '0.1.35';

test('H217e twins have unique IDs and an EN/ES twin of the same construct', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  assert.equal(cases.length, 2 * constructs.length);
  for (const c of cases) assert.equal(cases.find(o => o.id === c.id.replace(/-(en|es)$/u, c.language === 'en' ? '-es' : '-en'))?.expected, c.expected, c.id);
});

test('B217e meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H217E_BASELINE === '1' || onBaseline ? false : 'the B217e pin: set SPECTORQUE_H217E_BASELINE=1 on a B217e engine' }, async () => {
  for (const twin of cases) assert.equal(status(await run(twin)) === twin.expected, twin.baseline === 'met', twin.id);
});

test('every H217e twin has the expected C2.1 status', { skip: onBaseline && process.env.SPECTORQUE_H217E_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (status(await run(twin)) !== twin.expected) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

test('a supported C2.1 is shown as the check being satisfied, with its plan evidence', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const p = (await run(cases.find(c => c.id === 'plan-with-section-en')!)).practices.find(x => x.id === 'C2.1')!;
  assert.equal(p.status, 'supported');
  assert.equal(p.reasonCode, 'reason.check-satisfied');
  assert.ok(p.evidence.length > 0 && p.evidence.every(e => e.path.endsWith('plan.md')));
});

test('only the registered practices are supportable', () => {
  assert.deepEqual([...check.supportable].sort(), ['C1.1', 'C1.3', 'C2.1', 'C2.2', 'C2.3', 'E1.2', 'E1.4', 'E2.1', 'I1.1', 'I1.2', 'I2.2']);
  if (!onBaseline) for (const id of check.supportable) assert.ok(PRACTICES.find(p => p.id === id)?.supportable, id);
});

// ---- The judge's reader and rules ---------------------------------------------------------------------------------
test('the judge reads a section as a heading with the term and content below it, outside fences', () => {
  assert.equal(hasSection('# Plan\n\n## Architecture\n\nA service.\n'), true);
  assert.equal(hasSection('# Plan\n\n#### tech stack\nNode.\n'), true);
  assert.equal(hasSection('# Plan\n\n## Arquitectura\n\nUn servicio.\n'), true);
  assert.equal(hasSection('# Plan\n\n## Architecture\n## Next\nText\n'), false);
  assert.equal(hasSection('# Plan\n\n## Architecture\n'), false);
  assert.equal(hasSection('# Plan\n\n```\n## Architecture\nText\n```\n'), false);
  assert.equal(hasSection('# Plan\n\n## Architectures\nText\n'), false);
  assert.equal(hasSection('# Plan\n\nThe architecture is simple.\n'), false);
  assert.equal(hasSection('# Plan\n\n## Contexto técnico\nTexto\n'), true);
});

test('the judge accepts the predicted change and rejects every other change', { skip: onBaseline ? 'candidate only' : false }, async () => {
  const after = await run(cases.find(c => c.id === 'plan-with-section-en')!);
  const before = asBefore217e(after);
  assert.equal(before.practices.find(p => p.id === 'C2.1')!.status, 'partial');
  const predicted = { 'C2.1': 'supported' } as const;
  assert.deepEqual(judgeScope(check, before, after, predicted), []);
  assert.ok(judgeScope(check, before, after, { 'C2.1': 'partial' }).some(v => v.startsWith('P2')), 'a wrong prediction is a violation');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported';
  assert.ok(judgeScope(check, before, moved, predicted).some(v => v.startsWith('P1')), 'another practice moved');
  const lowered = structuredClone(after); lowered.summary.score = (after.summary.score ?? 1) - 1;
  assert.ok(judgeScope(check, after, lowered, { 'C2.1': 'supported' }).some(v => v.startsWith('P3')));
});
