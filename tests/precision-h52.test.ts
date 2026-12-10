import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze, classifyArtifact } from '../src/core.js';
import { archiveEngine, git } from '../scripts/precision/engines.js';
import { definingHeadings, judge, sectionOf } from '../scripts/precision/heading-judge.js';

// H52 (#52): defining ID headings count as identified requirement units for I1.2 and I2.2.
type Twin = { id: string; files: Record<string, string[]>; expected: string[]; status: Record<string, string> };
const { cases } = JSON.parse(readFileSync(new URL('../fixtures/precision/h52-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] };
const setOf = (twin: Twin) => ({ name: twin.id, artifacts: Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n')) });
const keyOf = (f: { practiceId: string; message: string; evidence: { path: string; line: number }[] }) => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${f.message}`;

// H52c (#52, Amendment H52c-1): a scenario step with a modal is now a requirement line, so the steps of these
// twins enter, and, under no defining heading, are unidentified. Every other H52 twin keeps its pins.
const afterH52c: Record<string, { status: string; line: number }> = Object.fromEntries(['en', 'es'].flatMap(l => [
  ...['heading-without-id', 'id-late-in-title', 'non-family-user-story', 'dotted-sub-id'].map(id => [`${id}-${l}`, { status: 'missing', line: 7 }]),
  [`content-under-subheading-${l}`, { status: 'partial', line: 8 }],
]));
// H52d (#52, engine 0.1.37): the paragraph under a heading that names a range or a removed requirement inherits the heading's first ID (docs/precision-h52d.md, Unit),
// so it is an identified unit (the heading itself is still no unit).
const afterH52d = ['range-heading', 'removed-heading'].flatMap(id => [`${id}-en`, `${id}-es`]);
test('every H52 twin meets its pinned I1.2/I2.2 status and findings (with the H52c-1 and H52d changes)', async () => {
  for (const twin of cases) {
    const a = await analyze(setOf(twin));
    const changed = afterH52c[twin.id];
    const status = changed ? { 'I1.2': changed.status, 'I2.2': changed.status } : afterH52d.includes(twin.id) ? { 'I1.2': 'supported', 'I2.2': 'supported' } : twin.status;
    const expected = changed ? [...twin.expected, `I1.2|specs/001-demo/spec.md|${changed.line}|Requirement has no stable identifier.`] : twin.expected;
    for (const [id, value] of Object.entries(status)) assert.equal(a.practices.find(p => p.id === id)?.status, value, `${twin.id} ${id}`);
    assert.deepEqual(a.findings.filter(f => ['I1.2', 'I2.3'].includes(f.practiceId)).map(keyOf).sort(), [...expected].sort(), twin.id);
  }
});

test('a defining heading is cited as I1.2 evidence when no admitted line carries an ID', async () => {
  const a = await analyze(setOf(cases.find(c => c.id === 'gwt-only-en')!));
  assert.deepEqual(a.practices.find(p => p.id === 'I1.2')!.evidence.map(e => e.line), [3]);
});

test('definingHeadings follows the pre-registered definition', () => {
  // Every twin is checked: the targets and controls with a requirement heading, and nothing elsewhere.
  const expected: Record<string, number[]> = { 'gwt-plus-unidentified': [3], 'gwt-only': [3], 'prose-without-modal': [3], 'duplicate-headings': [3, 7], 'content-under-subheading': [3], 'heading-with-modal-body': [3] };
  for (const twin of cases) assert.deepEqual(definingHeadings(setOf(twin).artifacts).map(e => e.line), expected[twin.id.replace(/-(?:en|es)$/, '')] ?? [], twin.id);
});

// The 0.1.19 comparator is needed in full. A shallow CI clone lacks it and skips visibly; any other git failure fails.
const COMPARATOR = 'a4e1d388229a0c48975e526f52a49f47a91c3966';
// The judge measures H52 itself: its candidate is the engine as merged (0.1.20), before H52c.
const H52_ENGINE = '297b7ed2c71b38955e9995f696d4e16cad6ee9e5';
const comparator = (() => {
  if (git('rev-parse', '--is-shallow-repository') !== 'true') return true;
  try { for (const c of [COMPARATOR, H52_ENGINE]) git('cat-file', '-e', `${c}^{commit}`); return true; } catch { return false; }
})();
test('the judge accepts every twin against 0.1.19 and counts violations', { skip: comparator ? false : 'comparator 0.1.19 is not in this shallow clone' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-h52-'));
  try {
    const baseline = await archiveEngine(COMPARATOR, join(directory, 'engine'));
    const analyze = (await archiveEngine(H52_ENGINE, join(directory, 'h52'))).analyze;
    for (const twin of cases) {
      const set = setOf(twin);
      assert.deepEqual(judge(await baseline.analyze(set), await analyze(set), definingHeadings(set.artifacts)), [], twin.id);
    }
    const set = setOf(cases.find(c => c.id === 'gwt-plus-unidentified-en')!);
    const [before, after] = [await baseline.analyze(set), await analyze(set)];
    const headings = definingHeadings(set.artifacts);
    assert.deepEqual(judge(before, { ...after, findings: [] }, headings), ['findings changed']);
    const promoted = { ...after, practices: after.practices.map(p => p.id === 'I1.2' ? { ...p, status: 'supported' as const } : p) };
    assert.deepEqual(judge(before, promoted, headings), ['I1.2 missing->supported', 'I1.2 reason', 'summary counts']);
    assert.deepEqual(judge(before, after, []), ['assessment changed without a requirement heading']);
    const withPractice = (id: string, patch: object) => ({ ...after, practices: after.practices.map(p => p.id === id ? { ...p, ...patch } : p) });
    const evidence = after.practices.find(p => p.id === 'I1.2')!.evidence;
    assert.deepEqual(judge(before, withPractice('I1.2', { evidence: [...evidence].reverse().concat(evidence).slice(0, 2) }), headings), ['I1.2 evidence']);
    assert.deepEqual(judge(before, withPractice('E1.4', { status: 'missing' }), headings), ['practices changed', 'summary counts']);
    const control = setOf(cases.find(c => c.id === 'heading-with-modal-body-en')!);
    const [was, now, controlHeadings] = [await baseline.analyze(control), await analyze(control), definingHeadings(control.artifacts)];
    const patched = (id: string, patch: object) => ({ ...now, practices: now.practices.map(p => p.id === id ? { ...p, ...patch } : p) });
    assert.deepEqual(judge(was, now, controlHeadings), []);
    assert.ok(judge(was, patched('I2.2', { status: 'partial' }), controlHeadings).includes('I2.2 supported->partial'));
    assert.deepEqual(judge(was, patched('I1.2', { reason: 'other' }), controlHeadings), ['I1.2 reason']);
    assert.deepEqual(judge(was, { ...now, summary: { ...now.summary, supported: now.summary.supported + 1 } }, controlHeadings), ['summary counts']);
    const fell = { ...after, dimensions: after.dimensions.map(d => d.id === 'I1' ? { ...d, score: (d.score ?? 0) - 1 } : d) };
    assert.ok(judge(before, fell, headings).includes('dimension I1'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('identifiers on four or more lines keep their evidence; headings come after them', async () => {
  const spec = ['# Demo', '', '### REQ-001 — Drafts', '', ...[2, 3, 4, 5].map(n => `- REQ-00${n}: The export MUST hold rule ${n}.`)];
  const a = await analyze({ name: 'four', artifacts: [classifyArtifact('specs/001-demo/spec.md', spec.join('\n'))] });
  assert.deepEqual(a.practices.find(p => p.id === 'I1.2')!.evidence.map(e => e.line), [5, 6, 7, 8]);
});

test('sectionOf: the chain, a same-level stop, fenced headings and the 30-line cap', () => {
  const lines = ['# Spec', '## Requirements', '### FR-001 — Drafts', 'Body', '#### Detail', '```', '## not a heading', '```', 'tail', '', '### FR-002 — Next'];
  assert.deepEqual(sectionOf(lines, 3), { chain: ['# Spec', '## Requirements'], section: lines.slice(2, 9) });
  const long = ['### FR-001 — Long', ...Array.from({ length: 40 }, (_, i) => `line ${i}`)];
  assert.equal(sectionOf(long, 1).section.length, 30);
  assert.throws(() => sectionOf(lines, 4), /not a heading/);
});
