/**
 * #366 (H366): writes the golden outputs that H366 adds or changes on purpose: the `unrecognized-requirements` set (the fixture of
 * #366, whose C1.3 is `partial` with `reason.unrecognized-requirements`), and any output of an earlier set that differs from the
 * earlier pins (98b, 165, 191, 188, 172 and 217a–217e). Those files keep the bytes from before; tests/golden.test.ts reads these
 * outputs from this file last. Run once, on the H366 commit.
 */
import { writeFile } from 'node:fs/promises';
import { normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, Record<string, unknown>> = {};
for (const file of ['98b', '165', '191', '188', '172', '217a', '217b', '217c', '217d', '217e']) for (const [key, outputs] of Object.entries(readGolden(file))) pinned[key] = { ...pinned[key], ...outputs as object };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changed: Record<string, Record<string, unknown>> = {};
for (const [key, before] of Object.entries(pinned)) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) (changed[key] ??= {})[output] = after[output];
}
const missing = Object.keys(pinned).filter(key => !(key in now)), added = Object.keys(now).filter(key => !(key in pinned));
if (missing.length || !same(added, ['unrecognized-requirements'])) throw new Error(`Cannot pin #366: sets missing ${missing}, sets without a pin ${added}`);
for (const key of added) changed[key] = strip(now[key]) as Record<string, unknown>;
await writeFile(new URL('../fixtures/golden/366.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
console.log(Object.keys(changed).join(' '));
