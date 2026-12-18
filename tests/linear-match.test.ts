import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { PRACTICES, analyze, classifyArtifact } from '../src/core.js';
import { boundedQuantity, compoundObligation, conjoinedObligation, measurementSpan, practiceSignals } from '../src/core/linear-match.js';
// The frozen H152a reference policy (engine 0.1.24 on), a reference like the 0.1.21 regexes below.
import { candidateCompound, candidateFlagged, strip } from '../scripts/precision/h152a-policy.js';

// The regexes used up to engine 0.1.21: the references for identical behaviour.
const conjoinedReference = /\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i;
const compoundReference = /;.+\b(?:MUST|SHALL|DEBE)\b|\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i;
const boundedReference = /(?:within|at most|at least|less than|more than|maximum|minimum|dentro de|como máximo|como mínimo|menos de|más de)\s+\d|\d+(?:[.,]\d+)?\s*(?:%|(?:ms|seconds?|segundos?|minutes?|minutos?|MB|GB)(?![\p{L}\p{N}\p{M}_]))/iu;
const measurementReference = /(?:^|\s)(?:measured from|medid[oa] desde)\s+([^,;]+?)\s+(?:to|until|hasta)\s+([^,;]+)(?=[,;]|$)/iu;
const measurementOf = (text: string) => {
  const match = measurementReference.exec(text);
  return match ? [match[1], match[2]] : undefined;
};

/** Best of a few timed runs after a warm-up; a run far over the budget returns at once, so a slow match fails in one run. */
function fastest(run: () => unknown, budget = Infinity, rounds = 5): number {
  let best = Infinity;
  for (let i = 0; i <= rounds; i++) {
    const start = performance.now();
    run();
    const elapsed = performance.now() - start;
    if (elapsed > 10 * budget) return elapsed;
    if (i > 0) best = Math.min(best, elapsed);
  }
  return best;
}

const matchers: [string, (text: string) => unknown, string[]][] = [
  // The first line of each took the old regex 4 to 9 s; the shorter lines come first so that it fails
  // in seconds rather than hours. The other lines guard the rewrite.
  ['measurementSpan', measurementSpan, [
    'Respond measured from ' + ' '.repeat(3_000) + 'x', 'measured from x' + ' '.repeat(50_000) + 'x',
    'medido desde ' + '\t'.repeat(200_000), 'measured from ' + 'a '.repeat(100_000) + 'to', 'measured from '.repeat(15_000),
  ]],
  ['boundedQuantity', boundedQuantity, ['The system MUST ' + '1'.repeat(50_000), '1'.repeat(100_000) + 'x', '1.'.repeat(100_000), '1' + ' '.repeat(200_000) + 'x']],
  ['conjoinedObligation', conjoinedObligation, ['- FR-001: The system MUST ' + 'and '.repeat(50_000), 'y '.repeat(100_000) + 'MUSTx',
    // H152a: Spanish runs that reach the added forms and the modal count.
    // H152a: each scans a whole Spanish run before it answers (one added form at most, or none after the lead).
    'y ' + 'DEBENx '.repeat(30_000) + 'DEBEN', 'DEBERÁ ' + 'y '.repeat(100_000) + 'DEBENx', 'y ' + 'DEBERÁx '.repeat(30_000) + 'DEBEN']],
  ['compoundObligation', compoundObligation, ['MUST ' + '; '.repeat(100_000), 'and; '.repeat(40_000), '; ' + 'DEBERÁNx '.repeat(30_000) + 'DEBERÁN', 'DEBEN ' + ';'.repeat(200_000)]],
  // #352: the catalog regexes of these practices took 45 to 130 ms (E2.4 and E3.1 minutes) on a 32 KB line of repeated terms.
  ...Object.entries({
    'E1.3': ['- types: ', 'tipos: ', '- ' + 'estados: '.repeat(4_000) + 'x'],
    'E2.4': ['- GIVEN WHEN ', '- DADO CUANDO ', '- GIVEN ' + 'WHEN '.repeat(6_000)],
    'E2.5': ['FR-001 MUST ', '- DEBE ', '- MUST ' + 'x '.repeat(16_000)],
    'E3.1': ['- given when ', '- dada cuando ', '- given ' + 'when '.repeat(6_000)],
    'E3.3': ['- test ', '- prueba ', '- GIVEN ', '- DADO ' + 'x '.repeat(16_000)],
    'P1.1': ['- dependency ', '- assumption ', '- supuesto ' + 'x '.repeat(16_000)],
    'P1.4': ['- API ', '- retry ', '- dependencia ' + 'x '.repeat(16_000)],
  }).map(([id, units]): [string, (text: string) => unknown, string[]] => [`practiceSignals[${id}]`, practiceSignals[id],
    units.map(unit => (unit.length > 30 ? unit : unit.repeat(Math.ceil(32_768 / unit.length)))).concat(units.map(unit => unit.repeat(2_000)))]),
];

for (const [name, match, lines] of matchers) {
  test(`${name} takes linear time on long runs`, () => {
    for (const line of lines) {
      // The 100 ms floor sets the budget: measurementSpan takes about 5 ms on a 200,000-character line,
      // about 100 one-pass regex scans, and the old regexes took seconds on each first line.
      const baseline = fastest(() => /^[^\n]*$/.exec(line));
      const budget = Math.max(50 * baseline, 100);
      const elapsed = fastest(() => match(line), budget, 3);
      assert.ok(elapsed <= budget, `${name}(${JSON.stringify(line.slice(0, 24))}…): ${elapsed.toFixed(1)} ms against a ${baseline.toFixed(2)} ms linear pass`);
    }
  });
}

test('an assessment of long requirement lines takes linear time', async () => {
  const lines = (length: number) => [
    'The system MUST ' + '1'.repeat(length), '- FR-001: The system MUST ' + 'and '.repeat(length / 4),
    '- FR-002: The system MUST ' + '; '.repeat(length / 2) + 'x',
  ];
  const timed = async (length: number) => {
    const artifacts = ['spec', 'plan', 'tasks'].map(role => classifyArtifact(`specs/001-demo/${role}.md`, ['# Demo', '', ...lines(length)].join('\n')));
    const start = performance.now();
    await analyze({ name: 'demo', artifacts });
    return performance.now() - start;
  };
  await timed(500);
  const baseline = Math.min(await timed(500), await timed(500));
  const elapsed = await timed(50_000);
  // Runs 100 times longer: at most about 100 times slower when linear, 10,000 times when quadratic.
  // A revert of the E2.1 call sites alone takes about 1.6 s here; the new code about 20 ms.
  assert.ok(elapsed <= Math.max(200 * baseline, 500), `${elapsed.toFixed(0)} ms against ${baseline.toFixed(1)} ms for runs of 500 characters`);
});

/** Every sequence of up to `depth` parts, then random sequences of up to 12 parts, checked with `check`. */
function corpus(parts: string[], depth: number, check: (text: string) => void): number {
  let cases = 0;
  const walk = (text: string, left: number) => {
    check(text);
    cases++;
    if (left) for (const part of parts) walk(text + part, left - 1);
  };
  walk('', depth);
  let seed = 0x2545f491;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < 300_000; i++, cases++) {
    let text = '';
    for (let n = Math.floor(next() * 13); n > 0; n--) text += parts[Math.floor(next() * parts.length)];
    check(text);
  }
  return cases;
}

test('the E2.1 checks answer exactly as the single regexes did on text without DEBEN, DEBERÁ or DEBERÁN', () => {
  const parts = ['and', 'AND', 'y', 'Y', 'sand', 'and_', 'yy', ';', 'MUST', 'must', 'SHALL', 'DEBE', 'MUSTER', 'xMUST', ' ', '\n', '\r', '\u2028', '\u2029', 'x', 'é', '1'];
  const cases = corpus(parts, 4, text => {
    assert.equal(conjoinedObligation(text), conjoinedReference.test(text), JSON.stringify(text));
    assert.equal(compoundObligation(text), compoundReference.test(text), JSON.stringify(text));
  });
  assert.ok(cases > 500_000, `${cases} cases`);
});

test('the E2.1 checks answer exactly as the frozen H152a reference policy (engine 0.1.24)', () => {
  // Spaced parts, so that four parts can reach the H152a branch (lead, modal, lead, added form).
  const parts = ['and ', 'y ', 'Y ', '; ', 'MUST ', 'shall ', 'DEBE ', 'DEBEN ', 'deben ', 'DEBERÁ ', 'deberán ', 'DEBERA\u0301 ', 'DEBERÍAN ', 'DEBERES ',
    'xDEBEN ', 'éDEBEN ', 'DEBEN_ ', 'MUſT ', 'DEBEN', 'y', '\n', '\r', '\u2028', 'x', 'é', '[NEEDS CLARIFICATION: ', ']'];
  let added = 0;
  const cases = corpus(parts, 4, text => {
    // The engine strips markers before the line rule (analyze.ts); the policy strips them itself.
    assert.equal(conjoinedObligation(strip(text)), candidateFlagged(text), JSON.stringify(text));
    assert.equal(compoundObligation(text), candidateCompound(text), JSON.stringify(text));
    if (compoundObligation(text) !== compoundReference.test(text) || conjoinedObligation(strip(text)) !== conjoinedReference.test(strip(text))) added++;
  });
  assert.ok(cases > 500_000, `${cases} cases`);
  // The corpus reaches the H152a branch often, not by chance.
  assert.ok(added > 10_000, `${added} cases change from the 0.1.21 rule`);
  for (const [text, flagged] of [
    ['El sistema DEBERÁ registrar el pedido y DEBERÁ enviar un correo.', true],
    ['El servicio DEBE validar el token y los clientes DEBEN registrar cada fallo.', true],
    ['Los administradores y los auditores DEBEN poder consultar el historial.', false],
    ['Los servicios DEBEN validar el token y DEBERÍAN registrar cada fallo.', false],
    ['Los servicios DEBEN validar el token y\nDEBEN registrar cada fallo.', false],
    ['[NEEDS CLARIFICATION: y DEBEN] El sistema DEBEN validar.', false],
  ] as const) assert.equal(conjoinedObligation(strip(text)), flagged, text);
});

test('the bounded quantity answers exactly as the old regex did', () => {
  const parts = ['1', '23', '.', ',', ' ', '\t', '%', 'ms', 'MS', 'seconds', 'segundo', 'minutos', 'MB', 'GB', 'x', '_', 'é', '\u0301', '\u0663', '\uff11', 'within', 'at most', 'Más De', 'maximum'];
  const cases = corpus(parts, 4, text => assert.equal(boundedQuantity(text), boundedReference.test(text), JSON.stringify(text)));
  assert.ok(cases > 500_000, `${cases} cases`);
});

test('the measurement span returns exactly the groups of the old regex', () => {
  const parts = ['measured from', 'Measured From', 'meaſured from', 'medido desde', 'medida desde', ' ', '  ', '\t', '\u00a0', '\n',
    'to', 'TO', 'until', 'hasta', 'tomorrow', ',', ';', 'x', 'start', 'é', '\u{1F600}', 'from'];
  let cases = corpus(parts, 4, text => assert.deepEqual(measurementSpan(text), measurementOf(text), JSON.stringify(text)));
  // Measurement-shaped lines: every combination of these slots.
  const slots = [
    ['', 'x', ' ', 'x ', '\t'],
    ['measured from', 'Medida desde', 'measured  from'],
    ['', ' ', '  ', '   ', '    ', '\u00a0 \t'],
    ['', 'a', 'to', 'a to b', ',', 'b,', ' a '],
    ['', ' ', '   '],
    ['to', 'until', 'HASTA', 'tox'],
    ['', ' ', '  ', '\n '],
    ['', 'x', ',', 'x;y', ' ', 'b c'],
    ['', ',z', ' measured from a to b', ' until c'],
  ];
  const walk = (slot: number, text: string) => {
    if (slot === slots.length) {
      cases++;
      return assert.deepEqual(measurementSpan(text), measurementOf(text), JSON.stringify(text));
    }
    for (const part of slots[slot]) walk(slot + 1, text + part);
  };
  walk(0, '');
  assert.ok(cases > 500_000, `${cases} cases`);
});

const catalogPattern = (id: string) => PRACTICES.find(practice => practice.id === id)!.pattern!;

test('the practice signals answer exactly as the catalog regexes', () => {
  // Parts that build every branch of the seven patterns, their near misses, separators and word neighbours.
  const shared = ['\n', '\r', '\u2028', '\u2029', ' ', '  ', '\t', 'x', 'é', 'í', '_', '1', '12', ':', '—', '-', ',', '|', '*', 'xtest', 'MUST', 'must', 'SHALL', 'DEBE', 'DEBEN'];
  const parts: Record<string, string[]> = {
    'E1.3': ['types:', 'Tipos:', 'states:', 'estados:', 'type:', 'glossary', 'glosario', 'allowed values', 'valores permitidos', 'means:', 'significa:', 'means'],
    'E2.4': ['GIVEN', 'dado', 'DADO', 'WHEN', 'cuando', 'CUANDO', 'THEN', 'entonces', 'ENTONCES', 'Scenario:', 'escenario:', 'Scenario'],
    'E2.5': ['FR-001', 'fr-1', 'AB-12', 'A-', '- ', '* ', '-', '-x', 'privacy', 'Personal data', 'encrypt', 'secret', 'privacidad', 'datos personales', 'cifra', 'secreto', 'personal  data', '1'],
    'E3.1': ['given', 'Dado', 'dada', 'when', 'Cuando', 'then', 'ENTONCES', 'acceptance criteria', 'criterios de aceptación', 'success criteria', 'criterios de éxito', 'acceptance scenario', 'acceptance scenarios', 'escenarios de aceptación', 'escenario de aceptación', 'givens', 'dadox', 'thenx'],
    'E3.3': ['test', 'TEST', 'prueba', 'GIVEN', 'dado', 'invalid', 'failure', 'boundary', 'edge', 'inválid', 'fallo', 'límite', 'limite', 'invalido'],
    'P1.1': ['dependenc', 'dependencia', 'dependency', 'assumption', 'Supuesto', 'no external dependencies', 'sin dependencias externas', 'no external'],
    'P1.4': ['dependency', 'provider', 'API', 'dependencia', 'proveedor', 'fail', 'timeout', 'unavailable', 'fall', 'tiempo', 'no disponible', 'no  disponible', 'retry', 'reintento', 'fallback', 'limit', 'límite', '3'],
  };
  for (const id of Object.keys(parts)) {
    const reference = catalogPattern(id), signal = practiceSignals[id];
    // The reference regexes are not global, so `test` carries no state between cases.
    const cases = corpus([...parts[id], ...shared], 3, text => assert.equal(signal(text), reference.test(text), `${id} ${JSON.stringify(text)}`));
    assert.ok(cases > 300_000, `${id}: ${cases} cases`);
  }
});

test('the practice signals read each line segment separately and keep the E2.5 anchor at the start of the text', () => {
  for (const [id, text, answer] of [
    ['E2.4', 'GIVEN a\nWHEN b\nTHEN c', false], ['E2.4', 'GIVEN a WHEN b THEN c', true], ['E2.4', 'GIVEN\u2028WHEN\rTHEN', false], ['E2.4', 'GIVENWHEN THEN', false],
    ['E3.1', 'given x when y then z', true], ['E3.1', 'given x when y then', true], ['E3.1', 'xgiven x when y then z', false],
    ['E2.5', '- The system MUST encrypt data', true], ['E2.5', '  FR-001: it MUST protect privacy', true], ['E2.5', 'x - MUST encrypt', false],
    ['E2.5', '\n- MUST encrypt', true], ['E2.5', '- MUST\nencrypt', false], ['E2.5', 'FR-: MUST privacy', false],
    ['P1.1', 'Dependency: x', true], ['P1.1', 'Dependency:', false], ['P1.1', 'Dependency - ', true], ['P1.1', 'Dependency -', false],
    ['E1.3', 'types: a, b', true], ['E1.3', 'types: ,', true], ['E1.3', 'types:,', false],
  ] as const) {
    assert.equal(practiceSignals[id](text), catalogPattern(id).test(text), `${id} ${JSON.stringify(text)}`);
    assert.equal(practiceSignals[id](text), answer, `${id} ${JSON.stringify(text)}`);
  }
});
