/**
 * #191: writes the builder documents after template prompts were marked apart from the user's own questions.
 * fixtures/golden/165.json keeps the bytes from before; tests/golden.test.ts reads `builder` from this file instead. Run
 * once, on the #191 commit.
 */
import { writeFile } from 'node:fs/promises';
import { capture } from '../tests/golden-support.js';

const { builder } = await capture();
await writeFile(new URL('../fixtures/golden/191.json', import.meta.url), JSON.stringify({ builder }, null, 2) + '\n');
