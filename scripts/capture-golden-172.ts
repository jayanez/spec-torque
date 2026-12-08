/**
 * #172: writes the golden outputs that rubric `epic-heuristic-2` changes on purpose (dimension scores, totals, the
 * reachable maximum and the segmented dimension bars). Only the sets whose bytes differ from the earlier goldens are
 * written, in the form tests/golden.test.ts compares (versions read as the captured ones, 98b fields stripped);
 * fixtures/golden/98b.json, 165.json and 191.json keep the bytes from before. Run once, on the #172 commit.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { capture, CAPTURED_ENGINE, CAPTURED_PRODUCT, strip } from '../tests/golden-support.js';
import { ENGINE_VERSION } from '../src/core/analyze.js';
import { PRODUCT_VERSION } from '../src/version.js';

const read = async (name: string) => JSON.parse(await readFile(new URL(`../fixtures/golden/${name}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
const before = { ...await read('98b'), ...await read('165'), ...await read('191') };
const now = JSON.parse(JSON.stringify(await capture()).replaceAll(ENGINE_VERSION, CAPTURED_ENGINE).replaceAll(PRODUCT_VERSION, CAPTURED_PRODUCT)) as Record<string, unknown>;
const changed = Object.fromEntries(Object.keys(now).map(key => [key, strip(now[key])] as const).filter(([key, value]) => !isDeepStrictEqual(value, before[key])));
await writeFile(new URL('../fixtures/golden/172.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
console.log(Object.keys(changed).join(' '));
