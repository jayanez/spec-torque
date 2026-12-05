import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { analyze, classifyArtifact } from '../src/core.js';

// H63 (#63): the twins and the intake record were frozen before any candidate existed (docs/precision-h63.md). H63 stopped
// before the candidate (Amendment H63-1: Spanish power below the floor), so the engine is unchanged and the comparator outcome
// stays pinned here. A failure after an engine change means the twins no longer describe the engine.
const outcome = z.strictObject({ status: z.strictObject({ 'E3.3': z.enum(['missing', 'partial']) }), evidence: z.strictObject({ 'E3.3': z.array(z.number().int().positive()).max(4) }) });
const twins = z.strictObject({ version: z.literal(1), description: z.string(), cases: z.array(z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+-(?:en|es)$/u), construct: z.enum(['target', 'counterexample', 'control']), language: z.enum(['en', 'es']),
  files: z.record(z.string(), z.array(z.string())), findings: z.array(z.string()), ...outcome.shape, baseline: outcome, note: z.string().min(1),
})) }).parse(JSON.parse(readFileSync(new URL('../fixtures/precision/h63-pairs.json', import.meta.url), 'utf8'))).cases;
const sources = z.strictObject({ version: z.literal(1), recordedAt: z.string(), purpose: z.string(), rule: z.string(), sources: z.array(z.strictObject({
  kind: z.enum(['intake', 'corroborating']), language: z.enum(['en', 'es']), repository: z.string().regex(/^github\.com\/[\w.-]+\/[\w.-]+$/u),
  commit: z.string().regex(/^[a-f0-9]{40}$/u), path: z.string().min(1), lines: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  license: z.enum(['MIT', 'Apache-2.0']), sha256: z.string().regex(/^[a-f0-9]{64}$/u), observed: z.string().min(1), predicted: z.string().regex(/^(?:counted|not counted): /u),
  passageLineSha256: z.array(z.string().regex(/^[a-f0-9]{64}$/u)).min(1),
})) }).parse(JSON.parse(readFileSync(new URL('../fixtures/precision/h63-dev-sources.json', import.meta.url), 'utf8'))).sources;

type Twin = (typeof twins)[number];
const keyOf = (f: { practiceId: string; message: string; evidence: { path: string; line: number }[] }) => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${f.message}`;
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n')) });
  const e33 = a.practices.find(p => p.id === 'E3.3')!;
  return { status: { 'E3.3': e33.status }, evidence: { 'E3.3': e33.evidence.map(e => e.line) }, findings: a.findings.map(keyOf).sort() };
};
const stem = (id: string) => id.replace(/-(?:en|es)$/u, '');

test('every H63 twin meets its comparator outcome and its pinned findings', async () => {
  for (const twin of twins) {
    const got = await run(twin);
    assert.deepEqual({ status: got.status, evidence: got.evidence }, twin.baseline, twin.id);
    assert.deepEqual(got.findings, [...twin.findings].sort(), twin.id);
  }
});

test('H63 twins: EN/ES pairs, only targets move, and only missing to partial or by appended evidence', () => {
  const pairs = new Map<string, Twin[]>();
  for (const twin of twins) pairs.set(stem(twin.id), [...(pairs.get(stem(twin.id)) ?? []), twin]);
  for (const [id, pair] of pairs) {
    assert.deepEqual(pair.map(t => t.language).sort(), ['en', 'es'], id);
    assert.equal(new Set(pair.map(t => JSON.stringify([t.construct, t.status, t.evidence, t.baseline]))).size, 1, `${id}: EN and ES pin the same outcome`);
  }
  for (const twin of twins) {
    const moves = JSON.stringify({ status: twin.status, evidence: twin.evidence }) !== JSON.stringify(twin.baseline);
    assert.equal(moves, twin.construct === 'target', twin.id);
    if (!moves) continue;
    const [before, after] = [twin.baseline.evidence['E3.3'], twin.evidence['E3.3']];
    assert.equal(twin.status['E3.3'], 'partial', twin.id);
    assert.deepEqual(after.slice(0, before.length), before, `${twin.id}: earlier evidence keeps its place`);
    assert.ok(after.length > before.length, `${twin.id}: evidence is appended`);
  }
  // The counterexample families #63 asks for, each with its twin.
  for (const family of ['empty-heading', 'generic-heading', 'normal-scenario', 'neighbouring-sections', 'fenced-example', 'quoted-template', 'non-observable']) {
    assert.equal(pairs.get(family)?.[0].construct, 'counterexample', family);
  }
});

test('H63 intake record: pinned locators, licences and the hashes quoted in #63', () => {
  const intake = Object.fromEntries(sources.filter(s => s.kind === 'intake').map(s => [s.language, s.sha256]));
  assert.deepEqual(intake, { en: '80337b80d4a8973b681c553d85aecaf4dd655152dc7037f1e90ae634a7c239e2', es: '2e876515a900c7f0337aeba257797f663759ea433aff95ff997d4b9caf7d4e72' });
  assert.equal(new Set(sources.map(s => s.repository)).size, 2, 'two lineages');
  for (const s of sources) {
    assert.ok(s.lines[0] <= s.lines[1], s.path);
    assert.equal(s.passageLineSha256.length, s.lines[1] - s.lines[0] + 1, `${s.path}: one hash per cited line`);
  }
  // No third-party text enters the twins: no non-blank twin line equals a cited line, and no distinctive intake term appears.
  const cited = new Set(sources.flatMap(s => s.passageLineSha256));
  for (const twin of twins) for (const [path, lines] of Object.entries(twin.files)) for (const line of lines) {
    const normalized = line.normalize('NFC').trimEnd();
    if (normalized) assert.ok(!cited.has(createHash('sha256').update(normalized).digest('hex')), `${twin.id} ${path}: ${line}`);
  }
  const text = JSON.stringify(twins);
  for (const term of ['syncthing', 'NixOS', 'anime', 'cairn', 'APP_CONFIG']) assert.ok(!text.toLowerCase().includes(term.toLowerCase()), term);
});

// No candidate was built (H63 stopped). With SPECTORQUE_H63_CANDIDATE=1 this test shows the red state: it fails on exactly the
// targets. A later attempt that builds the rule removes the flag and replaces the comparator pin above.
test('the H63 candidate meets every twin', { skip: process.env.SPECTORQUE_H63_CANDIDATE === '1' ? false : 'H63 stopped before the candidate (Amendment H63-1)' }, async () => {
  const unmet: string[] = [];
  for (const twin of twins) {
    const got = await run(twin);
    if (JSON.stringify({ status: got.status, evidence: got.evidence }) !== JSON.stringify({ status: twin.status, evidence: twin.evidence })) unmet.push(twin.id);
  }
  assert.deepEqual(unmet, []);
});

// Amendment H63-1: the stop rests on the committed selection. Pin its counts, its one-owner rule and the power claim.
test('H63 selection: 300 EN and 34 ES repositories, one per owner, so Spanish cannot reach 100 lineages', () => {
  const selection = z.object({
    counts: z.strictObject({ en: z.number().int(), es: z.number().int() }),
    queries: z.array(z.strictObject({ language: z.enum(['en', 'es']), query: z.string(), totalCount: z.number().int(), seen: z.number().int(), kept: z.number().int(), stoppedAtCap: z.boolean() })),
    caps: z.strictObject({ en: z.literal(300), es: z.literal(600) }),
    incompleteResults: z.array(z.unknown()).length(0),
    skippedRepositories: z.record(z.string(), z.string()),
    sources: z.array(z.strictObject({ language: z.enum(['en', 'es']), repository: z.string().regex(/^github\.com\/[\w.-]+\/[\w.-]+$/u), commit: z.string().regex(/^[a-f0-9]{40}$/u), license: z.enum(['MIT', 'Apache-2.0']), query: z.string(), rank: z.number().int().positive() })),
  }).parse(JSON.parse(readFileSync(new URL('../fixtures/precision/h63-sources.json', import.meta.url), 'utf8')));
  const of = (language: 'en' | 'es') => selection.sources.filter(s => s.language === language).length;
  assert.deepEqual(selection.counts, { en: of('en'), es: of('es') });
  assert.deepEqual(selection.counts, { en: 300, es: 34 });
  assert.ok(selection.counts.es < 100, 'one repository per owner: at most 34 Spanish lineages, below the floor of 100');
  const owners = selection.sources.map(s => s.repository.split('/')[1].toLowerCase());
  assert.equal(new Set(owners).size, owners.length, 'one repository per owner');
  assert.equal(selection.queries.length, 8, 'every frozen query ran: the file is not a partial progress save');
  assert.deepEqual(Object.values(selection.skippedRepositories).filter(r => r.startsWith('gh failed')), [], 'no metadata call failed');
  for (const q of selection.queries) assert.equal(selection.sources.filter(s => s.query === q.query).length, q.kept, q.query);
  for (const s of selection.sources) assert.ok(!(s.repository.slice('github.com/'.length).toLowerCase() in selection.skippedRepositories), s.repository);
});
