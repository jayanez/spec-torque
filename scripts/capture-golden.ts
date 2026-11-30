/** 98b (#98): writes the golden outputs that every later commit must reproduce. Run once, before any 98b change. */
import { writeFile } from 'node:fs/promises';
import { capture } from '../tests/golden-support.js';

await writeFile(new URL('../fixtures/golden/98b.json', import.meta.url), JSON.stringify(await capture(), null, 2) + '\n');
