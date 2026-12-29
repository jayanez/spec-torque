/**
 * #429 (H429): writes the golden outputs that H429 adds or changes on purpose: the `success-criteria` set (a success criterion with a
 * normative modal that no task cites, beside one without a modal), and any output of an earlier set that differs from the
 * earlier pins (98b, 165, 191, 188, 172, 217a–217e, 366 and 366a). Those files keep the bytes from before; tests/golden.test.ts reads these
 * outputs from this file last. Run once, on the H429 commit.
 */
import { writeFile } from 'node:fs/promises';
import { normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, Record<string, unknown>> = {};
for (const file of ['98b', '165', '191', '188', '172', '217a', '217b', '217c', '217d', '217e', '366', '366a']) for (const [key, outputs] of Object.entries(readGolden(file))) pinned[key] = { ...pinned[key], ...outputs as object };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changed: Record<string, Record<string, unknown>> = {};
for (const [key, before] of Object.entries(pinned)) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) (changed[key] ??= {})[output] = after[output];
}
const missing = Object.keys(pinned).filter(key => !(key in now)), added = Object.keys(now).filter(key => !(key in pinned));
if (missing.length || !same(added, ['success-criteria'])) throw new Error(`Cannot pin H429: sets missing ${missing}, sets without a pin ${added}`);
for (const key of added) changed[key] = strip(now[key]) as Record<string, unknown>;
await writeFile(new URL('../fixtures/golden/429.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
console.log(Object.keys(changed).join(' '));
