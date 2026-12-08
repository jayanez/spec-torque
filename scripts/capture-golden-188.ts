/**
 * #188: writes the golden outputs whose text changed when the decision count was labelled as recognized markers (the
 * summary line, the Markdown report's decisions section and their Spanish forms). fixtures/golden/98b.json keeps the
 * bytes from before; tests/golden.test.ts reads these keys from this file instead. Run once, on the #188 commit.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { capture } from '../tests/golden-support.js';
import { ENGINE_VERSION } from '../src/core/analyze.js';
import { PRODUCT_VERSION } from '../src/version.js';

const golden = (name: string) => readFile(new URL(`../fixtures/golden/${name}.json`, import.meta.url), 'utf8').then(text => JSON.parse(text) as Record<string, unknown>);
const pinned = { ...await golden('98b'), ...await golden('165'), ...await golden('191') };
// The same version normalization as tests/golden.test.ts, so the file pins message bytes only.
const now = JSON.parse(JSON.stringify(await capture()).replaceAll(ENGINE_VERSION, '0.1.22').replaceAll(PRODUCT_VERSION, '0.3.1')) as Record<string, unknown>;
const old = /\d+ open decisions?|\d+ decisi(?:ón pendiente|ones pendientes)|Open decisions|No explicit clarification markers detected; this does not establish completeness\./g;
// The golden files hold the output without the additive 98b fields, as tests/golden.test.ts compares it.
const ADDED = new Set(['code', 'params', 'reasonCode', 'reasonParams']);
const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([k]) => !ADDED.has(k)).map(([k, v]) => [k, k === 'schemaVersion' ? '1.0' : strip(v)])) : value;
const changed = Object.fromEntries(Object.keys(pinned).filter(key => JSON.stringify(pinned[key]).match(old)).map(key => [key, strip(now[key])]));
await writeFile(new URL('../fixtures/golden/188.json', import.meta.url), JSON.stringify(changed, null, 2) + '\n');
