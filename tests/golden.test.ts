import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capture, goldenSets } from './golden-support.js';
import { analyze, ENGINE_VERSION, FINDING_CODES, REASON_CODES } from '../src/core/analyze.js';
import { PRODUCT_VERSION } from '../src/version.js';
import en from '../src/locales/en.json' with { type: 'json' };

// 98b (#98): engine output, reports, presentation, builder documents and clarification text stay byte-identical to
// the golden outputs captured from engine 0.1.22 before message codes. Only the additive 98b fields may differ.
const read = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/golden/${name}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
// #165 translated the Spanish builder text on purpose: its documents are pinned by 165.json (scripts/capture-golden-165.ts);
// 98b.json keeps the earlier bytes as the record of that change.
const golden = { ...read('98b'), ...read('165') };
const ADDED = new Set(['code', 'params', 'reasonCode', 'reasonParams']);
const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([k]) => !ADDED.has(k)).map(([k, v]) => [k, k === 'schemaVersion' ? '1.0' : strip(v)])) : value;

// The engine and product versions move with every rule change and release (docs/releases.md); the golden outputs pin
// message bytes, so the running versions are read as the captured ones.
const CAPTURED_ENGINE = '0.1.22';
const CAPTURED_PRODUCT = '0.3.1';

test('every golden output is reproduced byte for byte', async () => {
  const now = JSON.parse(JSON.stringify(await capture()).replaceAll(ENGINE_VERSION, CAPTURED_ENGINE).replaceAll(PRODUCT_VERSION, CAPTURED_PRODUCT)) as Record<string, unknown>;
  assert.deepEqual(Object.keys(now), Object.keys(golden));
  for (const key of Object.keys(golden)) assert.deepEqual(strip(now[key]), golden[key], key);
});

// strip() hides the 98b fields from the byte comparison, so they are checked here: a known code, exactly the params its
// English template names, and schema 1.1 on every golden assessment.
test('every golden assessment carries schema 1.1 and known codes with exactly their template params', async () => {
  const template = (key: string) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en) as string;
  const names = (...keys: string[]) => [...new Set(keys.flatMap(k => [...template(k).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1])))].sort();
  const seen = new Set<string>();
  for (const set of await goldenSets()) {
    const a = await analyze(set);
    assert.equal(a.schemaVersion, '1.1');
    for (const f of a.findings) {
      assert.ok((FINDING_CODES as readonly string[]).includes(f.code), f.code);
      assert.ok(f.code.startsWith(f.practiceId + '.'), f.code);
      assert.deepEqual(Object.keys(f.params).sort(), names(`finding.${f.code}.message`, `finding.${f.code}.suggestion`), f.code);
      seen.add(f.code);
    }
    for (const p of a.practices) {
      assert.ok((REASON_CODES as readonly string[]).includes(p.reasonCode), p.reasonCode);
      assert.deepEqual(Object.keys(p.reasonParams).sort(), names(p.reasonCode), p.reasonCode);
      seen.add(p.reasonCode);
    }
  }
  // The golden sets reach every finding code and every reason except the caller's non-applicability.
  assert.deepEqual([...FINDING_CODES, ...REASON_CODES].filter(c => !seen.has(c)), ['reason.not-applicable']);
});

test('a duplicate keeps its ID as written; an undefined reference is uppercased', async () => {
  const a = await analyze((await goldenSets()).find(s => s.name === 'errors-en')!);
  assert.deepEqual(a.findings.find(f => f.code === 'I1.2.duplicate-identifier')?.params, { id: 'fr-001' });
  assert.deepEqual(a.findings.find(f => f.code === 'I2.3.undefined-reference')?.params, { id: 'FR-009' });
});
