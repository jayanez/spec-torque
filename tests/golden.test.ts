import test from 'node:test';
import assert from 'node:assert/strict';
import { goldenSets, normalizedCapture, readGolden, strip } from './golden-support.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import { analyze, FINDING_CODES, REASON_CODES } from '../src/core/analyze.js';
import en from '../src/locales/en.json' with { type: 'json' };

// 98b (#98): engine output, reports, presentation and clarification text stay byte-identical to the golden outputs
// captured from engine 0.1.22 before message codes. Only the additive 98b fields may differ.
// #165 translated the Spanish builder text on purpose: its documents are pinned by 165.json (scripts/capture-golden-165.ts);
// 98b.json keeps the earlier bytes as the record of that change. #191 marked the template prompts in every draft: 191.json
// (scripts/capture-golden-191.ts) pins them, and 165.json keeps the bytes from before. #188 labelled the decision count as
// recognized markers: 188.json (scripts/capture-golden-188.ts) pins, per set, only the outputs that show it.
// #172 (rubric epic-heuristic-2) changed scores, totals and dimension bars on purpose: 172.json
// (scripts/capture-golden-172.ts) pins, per set, only the outputs it changed, and the earlier files keep the bytes from before.
// #217 (H217a, C1.3 and C2.3 supportable) moved the reachable maximum to 21.8: 217a.json (scripts/capture-golden-217a.ts) pins what it changed.
// #217 (H217b, C2.2 supportable) moved it to 22.0: 217b.json (scripts/capture-golden-217b.ts) pins what that changed.
// #217 (H217c, I1.1 supportable) moved it to 22.4: 217c.json (scripts/capture-golden-217c.ts) pins what that changed.
// #217 (H217d, C1.1 supportable) moved it to 22.8: 217d.json (scripts/capture-golden-217d.ts) pins what that changed.
// #217 (H217e, C2.1 supportable) moved it to 23.1: 217e.json (scripts/capture-golden-217e.ts) pins what that changed.
// #367 (H367, Kiro criteria) adds four sets: 367.json (scripts/capture-golden-367.ts) pins them.
const golden98b = readGolden('98b'), golden165 = readGolden('165'), golden191 = readGolden('191');
const golden: Record<string, unknown> = { ...golden98b, ...golden165, ...golden191 };
for (const file of ['188', '172', '217a', '217b', '217c', '217d', '217e', '366', '366a', '429', '367']) for (const [key, outputs] of Object.entries(readGolden(file))) golden[key] = { ...golden[key] as object, ...outputs as object };

test('every golden output is reproduced byte for byte', async () => {
  const now = await normalizedCapture();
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
  // The golden sets reach every finding code and every reason except the caller's non-applicability and H189's
  // defined-outside-scope, which needs a scope of a larger set: tests/precision-h189.test.ts pins its params.
  assert.deepEqual([...FINDING_CODES, ...REASON_CODES].filter(c => !seen.has(c)), ['I2.3.defined-outside-scope', 'reason.not-applicable']);
});

test('a duplicate keeps its ID as written; an undefined reference is uppercased', async () => {
  const a = await analyze((await goldenSets()).find(s => s.name === 'errors-en')!);
  assert.deepEqual(a.findings.find(f => f.code === 'I1.2.duplicate-identifier')?.params, { id: 'fr-001' });
  assert.deepEqual(a.findings.find(f => f.code === 'I2.3.undefined-reference')?.params, { id: 'FR-009' });
});

// #165 changed only the Spanish draft: the English builder documents in 165.json still equal the 98b record.
test('the English builder documents are unchanged since 98b', () => {
  const before = golden98b.builder as unknown[], after = golden165.builder as unknown[];
  assert.equal(after.length, before.length);
  for (const i of [0, 2]) assert.deepEqual(after[i], before[i], `builder[${i}]`);
  assert.notDeepEqual(after[1], before[1]);
});

type Drafts = { path: string; content: string }[][];
const assess = async (docs: { path: string; content: string }[]) => {
  const a = await analyze({ name: 'builder', artifacts: docs.map(d => classifyArtifact(d.path, d.content)) });
  return { findings: a.findings.map(f => [f.code, f.params, f.evidence.map(e => [e.path, e.line])]), scores: a.dimensions.map(d => [d.id, d.score]), practices: a.practices.map(p => [p.id, p.status, p.reasonCode]) };
};

// #165 changes generated bytes only: the Spanish draft before and after the translation gets the same assessment.
test('the translated Spanish builder draft gets the same findings and practice results', async () => {
  const [before, after] = [golden98b, golden165].map(g => (g.builder as Drafts)[1]);
  assert.deepEqual(await assess(after), await assess(before));
});

// #191 changes generated bytes only: each template prompt gains its label, nothing else moves, and every draft gets the
// same assessment as before.
test('the marked template prompts change no other byte and no finding of a builder draft', async () => {
  const [before, after] = [golden165, golden191].map(g => g.builder as Drafts);
  const unlabeled = (docs: Drafts) => JSON.stringify(docs).replace(/\[NEEDS CLARIFICATION: (?:Template prompt|Pregunta de la plantilla): /g, '[NEEDS CLARIFICATION: ');
  assert.equal(unlabeled(after), JSON.stringify(before));
  assert.notEqual(JSON.stringify(after), JSON.stringify(before));
  for (const [i, docs] of after.entries()) assert.deepEqual(await assess(docs), await assess(before[i]), `builder[${i}]`);
});
