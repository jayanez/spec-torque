import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capture } from './golden-support.js';

// 98b (#98): engine output, reports, presentation, builder documents and clarification text stay byte-identical to
// the golden outputs captured from engine 0.1.22 before message codes. Only the additive 98b fields may differ.
const golden = JSON.parse(readFileSync(new URL('../fixtures/golden/98b.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const ADDED = new Set(['code', 'params', 'reasonCode', 'reasonParams']);
const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([k]) => !ADDED.has(k)).map(([k, v]) => [k, k === 'schemaVersion' ? '1.0' : strip(v)])) : value;

test('every golden output is reproduced byte for byte', async () => {
  const now = JSON.parse(JSON.stringify(await capture())) as Record<string, unknown>;
  assert.deepEqual(Object.keys(now), Object.keys(golden));
  for (const key of Object.keys(golden)) assert.deepEqual(strip(now[key]), golden[key], key);
});
