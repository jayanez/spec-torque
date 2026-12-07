/**
 * #165: writes the builder documents after their Spanish text was translated. fixtures/golden/98b.json keeps the bytes
 * from before; tests/golden.test.ts reads `builder` from this file instead. Run once, on the #165 commit.
 */
import { writeFile } from 'node:fs/promises';
import { capture } from '../tests/golden-support.js';

const { builder } = await capture();
await writeFile(new URL('../fixtures/golden/165.json', import.meta.url), JSON.stringify({ builder }, null, 2) + '\n');
