/**
 * #217 (H217d): writes the golden outputs that C1.1 becoming supportable changes on purpose (the reachable maximum is 22.8 in
 * every assessment, report and summary, and a set whose specification documents all state required behavior and a user story or
 * scenario reads C1.1 supported), per set and per output: only the outputs that differ from the earlier pins (98b, 165, 191, 188, 172,
 * 217a, 217b and 217c). Those files keep the bytes from before; tests/golden.test.ts reads these outputs from this file last. Run once,
 * on the H217d commit, after seeding fixtures/golden/217d.json with `{}`.
 */
import { writeFile } from 'node:fs/promises';
import { normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, Record<string, unknown>> = {};
for (const file of ['98b', '165', '191', '188', '172', '217a', '217b', '217c']) for (const [key, outputs] of Object.entries(readGolden(file))) pinned[key] = { ...pinned[key], ...outputs as object };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changed: Record<string, Record<string, unknown>> = {};
for (const [key, before] of Object.entries(pinned)) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) (changed[key] ??= {})[output] = after[output];
}
const missing = Object.keys(pinned).filter(key => !(key in now)), added = Object.keys(now).filter(key => !(key in pinned));
if (missing.length || added.length || !Object.keys(changed).length) throw new Error(`Cannot pin #217d: sets missing ${missing}, sets without a pin ${added}, sets changed ${Object.keys(changed).length}`);
await writeFile(new URL('../fixtures/golden/217d.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
console.log(Object.keys(changed).join(' '));
