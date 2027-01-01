/**
 * #367 (H367): writes the golden outputs of the `kiro-*` sets: Kiro criteria and the annotations that cite them. H367 changes no
 * output of an earlier set, and this script stops if one differs from the earlier pins. Run once, on the H367 commit.
 */
import { writeFile } from 'node:fs/promises';
import { KIRO_SETS, normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, Record<string, unknown>> = {};
for (const file of ['98b', '165', '191', '188', '172', '217a', '217b', '217c', '217d', '217e', '366', '366a', '429']) for (const [key, outputs] of Object.entries(readGolden(file))) pinned[key] = { ...pinned[key], ...outputs as object };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
for (const [key, before] of Object.entries(pinned)) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) throw new Error(`Cannot pin H367: ${key}.${output} changed`);
}
const added = Object.keys(now).filter(key => !(key in pinned));
if (!same(added, KIRO_SETS)) throw new Error(`Cannot pin H367: sets without a pin ${added}`);
await writeFile(new URL('../fixtures/golden/367.json', import.meta.url), JSON.stringify(Object.fromEntries(added.map(key => [key, strip(now[key])])), null, 2) + '\n');
console.log(added.join(' '));
