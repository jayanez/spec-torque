import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyze, classifyArtifact } from '../src/core.js';

// #352: `analyze` must grow about linearly with the size of one artifact. Quadratic growth gives about 16 times the time for
// 4 times the text, linear about 4; the limit sits between them. Three measures keep load spikes from failing the check:
// the small and large runs alternate (n, 4n, n, 4n ...) so a spike hits both sides and each side keeps its minimum; a failing
// shape is measured again up to twice more and fails only if every attempt fails; and a ratio is judged only when the 4n time
// is at least 5 ms, because every superlinear shape found for #352 takes more than 40 ms at 32 KB, so below 5 ms timer noise decides the ratio.
const SMALL = 8 * 1024, LARGE = 32 * 1024, LIMIT = 8, FLOOR_MS = 5, ROUNDS = 5, ATTEMPTS = 3;

const fill = (unit: string, length: number) => unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
const line = (unit: string) => (length: number) => `# Spec\n\n- ${fill(unit, length)}\n`;

/** Fastest of five warm runs of `analyze` on each size, alternating the sizes: the test files run in parallel, so a slow run says little about growth. */
async function fastestPair(small: string, large: string): Promise<[number, number]> {
  const sets = [small, large].map(text => ({ name: 'growth', artifacts: [classifyArtifact('specs/001-growth/spec.md', text)] }));
  for (const set of sets) await analyze(set);
  const best = [Infinity, Infinity];
  for (let i = 0; i < ROUNDS; i++) {
    for (let side = 0; side < 2; side++) {
      const start = performance.now();
      await analyze(sets[side]);
      best[side] = Math.min(best[side], performance.now() - start);
    }
  }
  return [best[0], best[1]];
}

async function assertLinear(name: string, make: (length: number) => string) {
  const small = make(SMALL), large = make(LARGE), attempts: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const [fast, slow] = await fastestPair(small, large);
    if (slow < FLOOR_MS || slow <= LIMIT * fast) return;
    attempts.push(`${fast.toFixed(1)} ms at ${SMALL / 1024} KB, ${slow.toFixed(1)} ms at ${LARGE / 1024} KB`);
  }
  assert.fail(`${name}: ${attempts.map((text, i) => `attempt ${i + 1}: ${text}`).join('; ')}`);
}

test('analyze grows linearly on the inputs of #352 and on one long line of every term of the practice patterns', async () => {
  const shapes: Record<string, (length: number) => string> = {
    modalLine: line('FR-001 MUST '), newlines: length => '# Spec\n\n- FR-001: The system MUST log.\n' + '\n'.repeat(length), mustLines: length => '# Spec\n\n' + fill('MUST\n', length),
    // The catalog patterns with two or three gaps (E1.3, E2.4, E2.5, E3.1, E3.3, P1.1, P1.4).
    given: line('GIVEN WHEN '), givenLower: line('given when '), dado: line('DADO CUANDO '), types: line('types: '), test: line('test '), prueba: line('prueba '),
    dependency: line('dependency '), assumption: line('assumption '), api: line('API '), retry: line('retry '), debe: line('DEBE '), idsAndModals: line('SHALL '),
  };
  for (const [name, make] of Object.entries(shapes)) await assertLinear(name, make);
});

test('analyze grows linearly on generated documents of other shapes', async () => {
  const lines = (unit: string) => (length: number) => fill(unit, length);
  const shapes: Record<string, (length: number) => string> = {
    longToken: line('a'), digits: line('1'), spaces: length => '# S\n\n- x' + ' '.repeat(length) + 'y\n', hyphens: line('-'), pipes: line('| a '), links: line('[a]('), clarifications: line('[NEEDS CLARIFICATION: '),
    headings: lines('## H\n'), deepList: lines('    '.repeat(20) + '- x\n'), fences: lines('```\n'), quotes: lines('> '),
    identifiers: length => Array.from({ length: length / 20 }, (_, i) => `- FR-${i}: MUST x`).join('\n'),
    references: length => '- FR-1: MUST x\n' + lines('- see FR-1\n')(length), table: length => '| a | b |\n|---|---|\n' + lines('| FR-1 | MUST x |\n')(length),
    stories: lines('As a user, I want x\n'), roles: lines('The developer MUST x\n'), tasks: lines('- [ ] T001 do FR-001\n'), carriageReturns: lines('- FR-1 MUST x\r'),
  };
  for (const [name, make] of Object.entries(shapes)) await assertLinear(name, make);
  // Seeded random documents: lines of 1 to 6 words drawn from the vocabulary of the engine, so that the generated mix is repeatable.
  const words = ['MUST', 'SHALL', 'DEBE', 'and', 'y', ';', 'FR-001', 'NFR-2', 'T001', '- ', '## ', '| ', '```', '[NEEDS CLARIFICATION: x]', 'given', 'when', 'then', 'GIVEN', 'types:', 'test',
    'dependency', 'API', 'retry', 'the user', 'the system', 'within 5 seconds', 'privacy', 'x', '1', ':', '\r'];
  for (const seed of [1, 2, 3]) {
    let state = seed * 0x9e3779b1;
    const next = () => (state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 2 ** 32;
    await assertLinear(`random ${seed}`, length => {
      const out: string[] = [];
      for (let size = 0; size < length;) {
        let text = '';
        for (let n = 1 + Math.floor(next() * 6); n > 0; n--) text += words[Math.floor(next() * words.length)] + ' ';
        out.push(text);
        size += text.length + 1;
      }
      return out.join('\n');
    });
  }
});
