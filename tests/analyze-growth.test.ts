import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyze, classifyArtifact } from '../src/core.js';

// #352: `analyze` must grow about linearly with the size of one artifact. Quadratic growth gives about 16 times the time for
// 4 times the text, linear about 4; the limit sits between them. Three measures keep load spikes from failing the check:
// the small and large runs alternate (n, 4n, n, 4n ...) so a spike hits both sides and each side keeps its minimum; a failing
// shape is measured again up to twice more and fails only if every attempt fails; and a ratio is judged only when the 4n time
// is at least 5 ms, because every superlinear shape found for #352 takes more than 40 ms at 32 KB, so below 5 ms timer noise decides the ratio
// (a diagnostic says when the floor decided). A first run of the 8 KB input over 250 ms (a second at 32 KB) ends the attempt before the large input runs, and a later run bound to take over a second counts the same; either is one failed attempt, and the measurement stops at once when it is bound to take over ten seconds,
// which a lost cubic evaluator reaches (the E2.4 and E3.1 regexes take minutes at 32 KB); an attempt whose ratio is over 4 times the limit is not retried.
const SMALL = 8 * 1024, LARGE = 32 * 1024, LIMIT = 8, FLOOR_MS = 5, ROUNDS = 5, ATTEMPTS = 3, ABORT_MS = 1_000;

const fill = (unit: string, length: number) => unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
const line = (unit: string) => (length: number) => `# Spec\n\n- ${fill(unit, length)}\n`;

/** Fastest of five warm runs of `analyze` on each size (a specification, or the tasks of `spec`), alternating the sizes: the test files run in parallel, so a slow run says little about growth. */
async function fastestPair(small: string, large: string, spec?: string, folder = 'specs/001-growth/', specName = 'spec.md'): Promise<[number, number, string?]> {
  const sets = [small, large].map(text => ({ name: 'growth', artifacts: spec === undefined ? [classifyArtifact(folder + specName, text)]
    : [classifyArtifact(folder + specName, spec), classifyArtifact(folder + 'tasks.md', text)] }));
  const best = [Infinity, Infinity];
  // The small input runs alone first: if even that run is over the small threshold, the large input is not run in this attempt (a lost cubic evaluator takes about 40 s on it).
  const probeStart = performance.now();
  await analyze(sets[0]);
  const probe = performance.now() - probeStart;
  if (probe * (LARGE / SMALL) > ABORT_MS) {
    return [best[0], best[1], `one run at ${SMALL / 1024} KB took ${probe.toFixed(0)} ms, over the ${ABORT_MS * SMALL / LARGE} ms allowed for ${SMALL / 1024} KB (a linear evaluator is lost?)${probe * (LARGE / SMALL) > 10 * ABORT_MS ? ' [far over]' : ''}`];
  }
  for (let i = -1; i < ROUNDS; i++) { // the first round is the warm-up
    for (let side = 0; side < 2; side++) {
      const start = performance.now();
      await analyze(sets[side]);
      const elapsed = performance.now() - start;
      // A run of 8 KB that takes over a quarter of the limit means 32 KB takes over the limit even if linear, and minutes if quadratic or worse: stop before it.
      // The warm-up pays the compilation, so only a run over ten times the limit aborts there; later an abort is one failed attempt, not the end, unless the run is over ten times the limit.
      const projected = elapsed * (side ? 1 : LARGE / SMALL);
      if (projected > 10 * ABORT_MS || (i >= 0 && projected > ABORT_MS)) {
        return [best[0], best[1], `one run at ${(side ? LARGE : SMALL) / 1024} KB took ${elapsed.toFixed(0)} ms, over the ${ABORT_MS} ms allowed for ${LARGE / 1024} KB (a linear evaluator is lost?)${projected > 10 * ABORT_MS ? ' [far over]' : ''}`];
      }
      if (i >= 0) best[side] = Math.min(best[side], elapsed);
    }
  }
  return [best[0], best[1]];
}

/** The failure of one shape, or undefined when it grows about linearly. */
async function growthFailure(name: string, make: (length: number) => string, floored: string[], spec?: string, folder?: string, specName?: string): Promise<string | undefined> {
  const small = make(SMALL), large = make(LARGE), attempts: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const [fast, slow, aborted] = await fastestPair(small, large, spec, folder, specName);
    if (aborted) {
      attempts.push(aborted);
      if (aborted.endsWith('[far over]')) break;
      continue;
    }
    if (slow < FLOOR_MS) {
      floored.push(`${name} ${slow.toFixed(1)} ms`);
      return;
    }
    if (slow <= LIMIT * fast) return;
    attempts.push(`${fast.toFixed(1)} ms at ${SMALL / 1024} KB, ${slow.toFixed(1)} ms at ${LARGE / 1024} KB`);
    if (slow > 4 * LIMIT * fast) break;
  }
  return `${name}: ${attempts.map((text, i) => `attempt ${i + 1}: ${text}`).join('; ')}`;
}

/** Measures every shape and fails once with all the failures, so that one run shows which shapes grow. */
async function assertLinear(t: TestContext, shapes: Record<string, (length: number) => string>, spec?: string, folder?: string, specName?: string) {
  const failures: string[] = [], floored: string[] = [];
  for (const [name, make] of Object.entries(shapes)) {
    const failure = await growthFailure(name, make, floored, spec, folder, specName);
    if (failure) failures.push(failure);
  }
  if (floored.length) t.diagnostic(`under the ${FLOOR_MS} ms floor at ${LARGE / 1024} KB, so the ratio was not judged: ${floored.join(', ')}`);
  assert.ok(!failures.length, failures.join('\n'));
}

test('analyze grows linearly on the inputs of #352 and on one long line per practice pattern', { timeout: 120_000 }, async t => {
  const shapes: Record<string, (length: number) => string> = {
    modalLine: line('FR-001 MUST '), newlines: length => '# Spec\n\n- FR-001: The system MUST log.\n' + '\n'.repeat(length), mustLines: length => '# Spec\n\n' + fill('MUST\n', length),
    // The catalog patterns with two or three gaps (E1.3, E2.4, E2.5, E3.1, E3.3, P1.1, P1.4).
    given: line('GIVEN WHEN '), givenLower: line('given when '), dado: line('DADO CUANDO '), types: line('types: '), test: line('test '), prueba: line('prueba '),
    dependency: line('dependency '), assumption: line('assumption '), api: line('API '), retry: line('retry '), debe: line('DEBE '), idsAndModals: line('SHALL '),
  };
  await assertLinear(t, shapes);
});

test('analyze grows linearly on generated documents of other shapes', { timeout: 120_000 }, async t => {
  const lines = (unit: string) => (length: number) => fill(unit, length);
  const shapes: Record<string, (length: number) => string> = {
    longToken: line('a'), digits: line('1'), spaces: length => '# S\n\n- x' + ' '.repeat(length) + 'y\n', hyphens: line('-'), pipes: line('| a '), links: line('[a]('), clarifications: line('[NEEDS CLARIFICATION: '),
    headings: lines('## H\n'), deepList: lines('    '.repeat(20) + '- x\n'), fences: lines('```\n'), quotes: lines('> '),
    identifiers: length => Array.from({ length: length / 20 }, (_, i) => `- FR-${i}: MUST x`).join('\n'),
    references: length => '- FR-1: MUST x\n' + lines('- see FR-1\n')(length), table: length => '| a | b |\n|---|---|\n' + lines('| FR-1 | MUST x |\n')(length),
    stories: lines('As a user, I want x\n'), roles: lines('The developer MUST x\n'), tasks: lines('- [ ] T001 do FR-001\n'), carriageReturns: lines('- FR-1 MUST x\r'),
    // H366a (#366): the modal of an unrecognized ID is read over its unit: one long unit, and many short ones.
    wrappedUnit: length => '- PERF-1: x\n' + lines('  wrapped text\n')(length), wrappedUnits: lines('- PERF-1: x\n  wrapped\n  text\n'),
    // H429 (#429): the same for success criteria, one long unit and many criteria.
    criterionUnit: length => '- SC-1: x\n' + lines('  wrapped text\n')(length), criteria: length => Array.from({ length: length / 20 }, (_, i) => `- SC-${i}: MUST x`).join('\n'),
  };
  await assertLinear(t, shapes);
  // H429 (#429): the citations of success criteria in a tasks document; the criterion is cited by none, so every line is read.
  await assertLinear(t, {
    criterionCitations: line('SC-2 '), criterionRanges: line('SC-3..SC-9, '), criterionRangeStarts: line('SC-3 to '), criterionDigits: length => `- SC-${'1'.repeat(length)}\n`,
    criterionSpaces: length => `- SC-3${' '.repeat(length)}x\n`, criterionTasks: lines('- [ ] T001 do SC-3\n'),
  }, '# Spec\n\n- FR-1: The system MUST log.\n- SC-1: It MUST take 1 s.\n');
  // Seeded random documents: lines of 1 to 6 words drawn from the vocabulary of the engine, so that the generated mix is repeatable.
  const words = ['MUST', 'SHALL', 'DEBE', 'and', 'y', ';', 'FR-001', 'NFR-2', 'T001', '- ', '## ', '| ', '```', '[NEEDS CLARIFICATION: x]', 'given', 'when', 'then', 'GIVEN', 'types:', 'test',
    'dependency', 'API', 'retry', 'the user', 'the system', 'within 5 seconds', 'privacy', 'x', '1', ':', '\r'];
  const random: Record<string, (length: number) => string> = {};
  for (const seed of [1, 2, 3]) {
    let state = seed * 0x9e3779b1;
    const next = () => (state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 2 ** 32;
    random[`random ${seed}`] = length => {
      const out: string[] = [];
      for (let size = 0; size < length;) {
        let text = '';
        for (let n = 1 + Math.floor(next() * 6); n > 0; n--) text += words[Math.floor(next() * words.length)] + ' ';
        out.push(text);
        size += text.length + 1;
      }
      return out.join('\n');
    };
  }
  await assertLinear(t, random);
});

// H367 (#367): the Kiro criteria, annotations and their tasks.
test('analyze grows linearly on Kiro criteria, annotations and deep nesting', { timeout: 120_000 }, async t => {
  const lines = (unit: string, head = '') => (length: number) => head + fill(unit, length);
  const numbered = (head: string, item: (i: number) => string) => (length: number) => head + Array.from({ length: length / 16 }, (_, i) => item(i + 1)).join('\n');
  const requirement = '# R\n\n## Requirement 1\n\n### Acceptance Criteria\n\n';
  await assertLinear(t, {
    criteria: numbered(requirement, i => `${i}. WHEN x ${i}`), repeatedCriteria: lines('1. WHEN x\n', requirement), drifted: lines('  2. x\n- y\n', requirement),
    requirements: numbered('# R\n', i => `## Requirement ${i}`), criteriaHeadings: lines('## Acceptance Criteria\n- x\n', '# R\n'),
    nestedHeadings: lines('## Acceptance Criteria\n### Requirement 1\n#### Acceptance Criteria\n##### Notes\n- x\n', '# R\n'),
    deepItems: numbered(requirement, i => `${' '.repeat(i % 64)}1. x`), longHeading: length => '# R\n\n## Requirement' + ' '.repeat(length) + 'x\n',
    longNumber: length => '# R\n\n## Requirement ' + '1'.repeat(length) + 'x\n', closingMarks: length => '# R\n\n## ' + '#'.repeat(length) + 'x\n',
  }, undefined, '.kiro/specs/growth/', 'requirements.md');
  const spec = requirement + Array.from({ length: 200 }, (_, i) => `${i + 1}. WHEN x`).join('\n') + '\n';
  const note = (parts: (length: number) => string) => (length: number) => `- [ ] 1. x\n  - _Requirements: ${parts(length)}_\n`;
  await assertLinear(t, {
    annotations: lines('  - _Requirements: 1.1, 1.999_\n', '- [ ] 1. x\n'), looseAnnotations: lines('- _Requirements: 1.1_\n'),
    deepTasks: numbered('', i => `${' '.repeat(i % 200)}- [ ] x\n${' '.repeat(i % 200 + 2)}- _Requirements: 1.1_`), deepening: numbered('', i => `${' '.repeat(Math.min(i, 400))}- x`),
    manyParts: note(length => fill('1.1, ', length)), ranges: note(length => fill('1.1-1.200, ', length)), longPart: note(length => fill('a ', length)),
    idParts: note(length => fill('FR-1, ', length)), idsInOnePart: note(length => fill('FR-1 ', length)), shapeToken: note(length => 'A' + fill('-1', length) + 'x'),
    rangeSpaces: note(length => '1.1' + ' '.repeat(length) + 'x'), rangeDigits: note(length => '1.' + '1'.repeat(length)), idRanges: note(length => fill('FR-1..FR-9 ', length)),
    qualified: note(length => fill('SPEC-2 FR-7, OTHER-FR-8 ', length)), leadingSpaces: length => ' '.repeat(length) + 'x\n', underscores: note(length => fill('_', length)),
  }, spec, '.kiro/specs/growth/', 'requirements.md');
});
