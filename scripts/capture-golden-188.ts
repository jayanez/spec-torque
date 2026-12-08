/**
 * #188: writes the golden outputs whose text changed when the decision count was labelled as recognized markers (the
 * summary line, the Markdown report's decisions section and their Spanish forms), per set and per output: only the
 * outputs that differ from the earlier pins. fixtures/golden/98b.json keeps the bytes from before; tests/golden.test.ts
 * reads these outputs from this file instead. Run once, on the #188 commit.
 */
import { writeFile } from 'node:fs/promises';
import { normalizedCapture, readGolden, strip } from '../tests/golden-support.js';

const pinned: Record<string, unknown> = { ...readGolden('98b'), ...readGolden('165'), ...readGolden('191') };
const now = await normalizedCapture();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changed: Record<string, Record<string, unknown>> = {};
for (const [key, before] of Object.entries(pinned) as [string, Record<string, unknown>][]) {
  const after = strip(now[key]) as Record<string, unknown>;
  for (const output of Object.keys(after)) if (!same(after[output], before[output])) (changed[key] ??= {})[output] = after[output];
}
await writeFile(new URL('../fixtures/golden/188.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
