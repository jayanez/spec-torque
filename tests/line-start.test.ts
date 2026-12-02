import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { analyze, classifyArtifact } from '../src/core.js';
import { afterMarkup, definedId, definingId } from '../src/core/line-start.js';

// The single regexes used up to engine 0.1.21 (with RF and RNF added by H171a): the references for identical behaviour.
const definingReference = /^\s*(?:#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|`)?[ \t]*((?:FR|NFR|REQ|R|RF|RNF)-\d+)(?!\.\d)\b/i;
const markupReference = String.raw`^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[[ xX]\]\s+)?(?:\*\*|__)?\s*`;
// The role-subject patterns of analyze.ts (H104a), English and Spanish; the drift test below checks
// that analyze.ts still builds them from these lists.
const roleSources = [
  ['given|when|then|and|but', 'the|a|an|each|every|any',
    '(?:developer|operator|maintainer|reviewer|administrator|admin|owner|engineer|author|contributor|approver|auditor|analyst)s?'],
  ['dado(?:\\s+que)?|cuando|entonces|y', 'el|la|los|las|un|una|cada',
    '(?:desarrollador|operador|mantenedor|revisor|administrador|colaborador|aprobador|autor|auditor)(?:a|es|as)?|(?:propietari|dueñ|ingenier)(?:o|a|os|as)|analistas?'],
];
const roleSubjects = roleSources.map(([keywords, determiners, roles]) => {
  const rest = String.raw`(?:(?:\*\*|__)?(?:${keywords})(?:\*\*|__)?\s+)?(?:(?:${determiners})\s+)?(?:${roles})\s+([\p{L}'’]+)`;
  return { reference: new RegExp(markupReference + rest, 'iu'), rest: new RegExp(rest, 'iuy') };
});
const roleSubject = (text: string) => roleSubjects.map(({ rest }) => {
  const match = afterMarkup(text, rest);
  return match && [match.index + match[0].length, match[1]];
});
const roleReference = (text: string) => roleSubjects.map(({ reference }) => {
  const match = reference.exec(text);
  return match && [match.index + match[0].length, match[1]];
});

/** Best of a few timed runs after a warm-up; a run far over the budget returns at once, so a quadratic match fails in one run. */
function fastest(run: () => unknown, budget = Infinity, rounds = 5): number {
  let best = Infinity;
  for (let i = 0; i <= rounds; i++) {
    const start = performance.now();
    run();
    const elapsed = performance.now() - start;
    if (elapsed > 40 * budget) return elapsed;
    if (i > 0) best = Math.min(best, elapsed);
  }
  return best;
}

const longLines = (length: number) => {
  const run = (pad: string) => pad.repeat(length / pad.length);
  return [
    run(' ') + 'x', run('\t') + 'x', run(' \t') + 'x', run('\u00a0') + 'x', run(' '), run('> ') + 'x',
    '#' + run(' ') + 'x', '- ' + run(' ') + 'x', '1. ' + run('\t') + 'x', '- [ ] ' + run(' ') + 'x', '**' + run(' ') + 'x',
    '> ' + run(' ') + 'x', 'Given' + run(' ') + 'x', run(' ') + 'REQ-' + '1'.repeat(1000) + '.5', run(' ') + 'RNF-' + '1'.repeat(1000) + '.5', 'RF-1 '.repeat(length / 5), '- ' + 'RNF-1 y '.repeat(length / 8),
  ];
};

test('line-start matching is linear on long whitespace runs', () => {
  for (const line of longLines(200_000)) {
    // A linear match takes about as long as one regex pass over the line (about 0.1 ms), so the 25 ms floor
    // usually sets the budget; the old single regexes took tens of seconds here.
    const baseline = fastest(() => /^[\s#*_`[\]xX\d.)+>-]*\S/.exec(line));
    const budget = Math.max(50 * baseline, 25);
    for (const [name, match] of [['definedId', definedId], ['roleSubject', roleSubject]] as const) {
      const elapsed = fastest(() => match(line), budget, 3);
      assert.ok(elapsed <= budget, `${name}(${JSON.stringify(line.slice(0, 8))}…): ${elapsed.toFixed(1)} ms against a ${baseline.toFixed(2)} ms linear pass`);
    }
  }
});

test('an assessment of long whitespace lines takes linear time', async () => {
  const timed = async (length: number) => {
    const artifacts = ['spec', 'plan', 'tasks'].map(role => classifyArtifact(`specs/001-demo/${role}.md`, ['# Demo', '', ...longLines(length)].join('\n')));
    const start = performance.now();
    await analyze({ name: 'demo', artifacts });
    return performance.now() - start;
  };
  await timed(500);
  const baseline = Math.min(await timed(500), await timed(500));
  // Runs of 50,000 characters keep each document under the 1 MB analysis limit.
  const elapsed = await timed(50_000);
  // Runs 100 times longer: at most about 100 times slower when linear, 10,000 times when quadratic.
  assert.ok(elapsed <= Math.max(1000 * baseline, 2000), `${elapsed.toFixed(0)} ms against ${baseline.toFixed(1)} ms for runs of 500 characters`);
});

// Each slot lists text the slot accepts and near misses that make it fail or shift the match.
const definingSlots = [
  ['', ' ', '\t ', ' ', '\r', '\n '],
  ['', '#', '## ', '###### ', '####### '],
  ['', '- ', '*  \t', '1. ', '12) ', '-', '1 '],
  ['', '[ ] ', '[X]\t', '[x]', '[y] '],
  ['', '**', '__', '`', '*', '***'],
  ['', ' ', '\t '],
  ['FR-1', 'NFR-12', 'REQ-001', 'r-2', 'Fr-7', 'R-', 'REQ1', 'XREQ-1', 'REQ-2.1', 'REQ-2.', 'RF-1', 'RNF-12', 'rf-3', 'RFC-1', 'PRF-1', 'RNF-2.1'],
  ['', ' x', '.5', 'a', '_', ':', '**', 'é'],
];
const roleSlots = [
  ['', ' ', '\t ', '\n'],
  ['', '>', '> ', '>> ', '> > '],
  ['', '- ', '*\t', '+', '1. ', '2)', '1 '],
  ['', '[ ] ', '[x]', '[X] '],
  ['', '**', '__', '*', '** '],
  ['', ' ', '**', '__ '],
  ['', 'Given ', 'when** ', '**then** ', 'dado que ', 'Cuando ', 'and', 'y '],
  ['', 'the ', 'An ', 'cada ', 'la ', 'every'],
  ['developer runs', 'operators logs are', 'Operadora aprueba', 'dueñas pueden', 'analista', 'admin  x', 'owner’s'],
];

function corpus(slots: string[][], check: (text: string) => void): number {
  let cases = 0;
  const walk = (slot: number, text: string) => {
    if (slot === slots.length) return void (cases++, check(text));
    for (const part of slots[slot]) walk(slot + 1, text + part);
  };
  walk(0, '');
  // Random lines from the same parts in any order, so a part also lands where it is not expected.
  const parts = slots.flat().filter(Boolean);
  let seed = 0x2545f491;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < 200_000; i++, cases++) {
    let text = '';
    for (let n = Math.floor(next() * 9); n > 0; n--) text += parts[Math.floor(next() * parts.length)];
    check(text);
  }
  return cases;
}

test('the defining-ID matcher returns exactly what the single regex returned', () => {
  const cases = corpus(definingSlots, text => assert.equal(definingId(text), definingReference.exec(text)?.[1], JSON.stringify(text)));
  assert.ok(cases > 1_000_000, `${cases} cases`);
});

test('the role-subject references match the patterns analyze.ts builds', () => {
  const analyze = readFileSync(new URL('../src/core/analyze.ts', import.meta.url), 'utf8').replaceAll('\\\\', '\\');
  for (const source of roleSources.flat()) assert.ok(analyze.includes(`'${source}'`), source);
  const start = "start: new RegExp(String.raw`(?:(?:\\*\\*|__)?(?:${keywords})(?:\\*\\*|__)?\\s+)?(?:(?:${determiners})\\s+)?(?:${roles})\\s+([\\p{L}'’]+)`, 'iuy')";
  assert.ok(analyze.includes(start), 'analyze.ts builds a different role-subject start pattern');
  assert.throws(() => afterMarkup('x', /x/), TypeError);
});

test('the role-subject matcher ends where the single regex ended, with the same verb', () => {
  const cases = corpus(roleSlots, text => assert.deepEqual(roleSubject(text), roleReference(text), JSON.stringify(text)));
  assert.ok(cases > 1_000_000, `${cases} cases`);
});
