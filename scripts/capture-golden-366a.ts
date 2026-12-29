/**
 * #366 (H366a): writes the golden outputs that H366a adds or changes on purpose: the `unrecognized-wrapped` set (a requirement with an
 * unrecognized ID whose modal is on a hard-wrapped continuation line), and any output of an earlier set that differs from the
 * earlier pins (98b, 165, 191, 188, 172, 217a–217e and 366). Those files keep the bytes from before; tests/golden.test.ts reads these
 * outputs from this file last. Run once, on the H366a commit.
 */
import { writeFile } from 'node:fs/promises';
import { normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, Record<string, unknown>> = {};
for (const file of ['98b', '165', '191', '188', '172', '217a', '217b', '217c', '217d', '217e', '366']) for (const [key, outputs] of Object.entries(readGolden(file))) pinned[key] = { ...pinned[key], ...outputs as object };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changed: Record<string, Record<string, unknown>> = {};
for (const [key, before] of Object.entries(pinned)) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) (changed[key] ??= {})[output] = after[output];
}
const missing = Object.keys(pinned).filter(key => !(key in now)), added = Object.keys(now).filter(key => !(key in pinned));
if (missing.length || !same(added, ['unrecognized-wrapped'])) throw new Error(`Cannot pin H366a: sets missing ${missing}, sets without a pin ${added}`);
for (const key of added) changed[key] = strip(now[key]) as Record<string, unknown>;
await writeFile(new URL('../fixtures/golden/366a.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
console.log(Object.keys(changed).join(' '));
