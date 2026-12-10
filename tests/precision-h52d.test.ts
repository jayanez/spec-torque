import test from 'node:test';
import assert from 'node:assert/strict';
import { blockUnits, censusOf } from '../scripts/precision/block-units.js';

// H52d (#52): the block-unit census behind the pre-registration (docs/precision-h52d.md). Measurement only; the engine is not read.
const units = (lines: string[]) => blockUnits(lines.join('\n') + '\n');

test('a list item with wrapped continuation lines is one unit; nested items inherit the parent ID', () => {
  const found = units([
    '- FR-001: The system saves',
    '  records.',
    '  - keeps a history',
    '    - of every change',
    '- No schema change.',
  ]);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.end, u.depth, u.ownId ?? null, u.id ?? null, u.idSource]), [
    ['item', 1, 2, 0, 'FR-001', 'FR-001', 'own'],
    ['item', 3, 3, 1, null, 'FR-001', 'parent'],
    ['item', 4, 4, 2, null, 'FR-001', 'parent'],
    ['item', 5, 5, 0, null, null, 'none'],
  ]);
});

test('a heading ID is inherited by the units below it until the next heading', () => {
  const found = units(['### REQ-001 — Keep a draft', '', '- The export states its status.', '', '## Notes', '', '- Other.']);
  assert.deepEqual(found.map(u => [u.id ?? null, u.idSource]), [['REQ-001', 'heading'], [null, 'none']]);
});

test('fences, quotes, headings and separator rows are no units; table rows and paragraphs are', () => {
  const found = units(['```', '- FR-001: inside a fence', '```', '> - quoted', '| a | b |', '|---|---|', '| RF-01 | El sistema guarda |', '', 'EL SISTEMA guardará datos.', 'y más.']);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.end]), [['table-row', 5, 5], ['table-row', 7, 7], ['paragraph', 9, 10]]);
});

test('a parent without an ID passes on none; a sibling after a nested run is not nested', () => {
  const found = units(['- parent', '  - child', '- RF-2: El sistema guarda.', '  - hijo']);
  assert.deepEqual(found.map(u => [u.depth, u.id ?? null]), [[0, null], [1, null], [0, 'RF-2'], [1, 'RF-2']]);
});

test('the census counts kinds, nesting, ID sources, modals and modal-less units with no earlier admission', () => {
  const c = censusOf([{ path: 'spec.md', content: [
    '- FR-001: The system MUST save.', '  - keeps history', '- No schema change.', '- RF-9: El sistema guarda.', '| RF-1 | El sistema guarda |', '',
  ].join('\n') }]);
  assert.deepEqual(c, {
    units: 5, byKind: { item: 4, paragraph: 0, 'table-row': 1 }, nested: 1,
    byIdSource: { own: 2, parent: 1, heading: 0, none: 2 }, withModal: 1, spanishId: 1,
    // a table cell is never a defining position (H3a), so the row has no own ID. Not admitted by the engine rule (no modal, no FR/NFR/REQ ID): the units a block rule could add
    modalLessUnadmitted: 4,
  });
});

test('an unindented line led by a defining ID starts its own unit, as in the engine; a one-dash cell row is a row', () => {
  const found = units(['- parent', 'RF-2: El sistema guarda.', '| - | x |']);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.ownId ?? null]), [['item', 1, null], ['paragraph', 2, 'RF-2'], ['table-row', 3, null]]);
});

test('the census reads full-scope documents only', () => {
  const body = '- FR-001: The system MUST save.\n';
  assert.equal(censusOf([{ path: 'specs/001-a/spec.md', content: body }, { path: 'specs/001-a/checklists/requirements.md', content: body }]).units, 1);
});

// ---- Phase B: the twins, the judge, the scoring and the packet draw (Amendment H52d-3) ---------------------------------
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Artifact, Assessment } from '../src/core.js';
import { acceptanceUnits, admittedUnits, earlierAdmits, judge, proseUnits, unreadUnits } from '../scripts/precision/h52d-judge.js';
import { draw } from '../scripts/precision/h52d-packet.js';
import { languageOf, scoreBlocks, type BlockItem } from '../scripts/precision/score.js';

// Frozen before the candidate with the B52d′ pin (docs/precision-h52d.md, Amendment H52d-2): on B52d′ (engine 0.1.36) the H52d
// expectations run only with SPECTORQUE_H52D_TESTS=1 (and fail there by design); from the candidate on they are always on, and the
// B52d′ pin runs with SPECTORQUE_H52D_BASELINE=1 on a B52d′ engine.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>; expected: Record<string, string>; findings: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h52d-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const onBaseline = (ENGINE_VERSION as string) === '0.1.36';
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
  };
};
const meets = async (twin: Twin) => {
  const { status, findings } = await run(twin);
  return isDeepStrictEqual(status, twin.expected) && isDeepStrictEqual(findings, [...twin.findings].sort());
};

test('H52d twins have unique IDs, an EN/ES twin of the same construct and at least 40 cases', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(cases.length >= 40);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
    assert.equal(other?.baseline, entry.baseline, entry.id);
  }
  // Every control and limit is met by B52d′: the candidate changes nothing there; the ten target constructs of Rule A are the unmet ones.
  for (const c of cases.filter(c => c.construct !== 'target')) assert.equal(c.baseline, 'met', c.id);
  assert.equal(cases.filter(c => c.baseline === 'unmet').length, 20);
});

test('B52d′ meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H52D_BASELINE === '1' || onBaseline ? false : 'the B52d′ pin: set SPECTORQUE_H52D_BASELINE=1 on a B52d′ engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin), twin.baseline === 'met', twin.id);
});

test('every H52d twin meets its expected statuses and complete findings', { skip: process.env.SPECTORQUE_H52D_TESTS === '1' ? false : 'H52d expectations: the candidate (engine 0.1.37, branch claude/52-h52d-candidate) meets them; set SPECTORQUE_H52D_TESTS=1 there (they fail on B52d′ by design)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

// ---- The judge's readers ----------------------------------------------------------------------------------------------
const doc = (path: string, role: Artifact['role'], content: string) => ({ path, role, content, archived: false, featureId: path.replace(/\/[^/]+$/, '') });
const specText = ['# Demo', '', '### REQ-001 — Upload', '', '- Rejects oversized files.', '  Wrapped text here.', '- Is it encrypted?', '- See the limits section.', '- FR-009: Keeps history.', '- GIVEN a file',
  '- AND the system warns', '- No.', '| a | b |', '', '## Notes', '', '- Other text here.', '### Requirement: Cache', '', '- Keeps a copy of data.', '', 'Plain paragraph here.', '', '- Debe guardar datos.', '- RF-002: Guarda registros.', '  - Anidado sin modal.'].join('\n');
const specDocs = [doc('specs/001-a/spec.md', 'spec', specText), doc('specs/001-a/tasks.md', 'tasks', '### REQ-001 — Tasks\n\n- Do the work here.\n'),
  doc('specs/001-a/checklists/requirements.md', 'spec', '### REQ-002 — Check\n\n- Not in full scope here.\n'), { ...doc('specs/001-b/spec.md', 'spec', '### REQ-003 — Old\n\n- Archived unit here.\n'), archived: true }];

test('the judge admits the block units of Rule A by its own reading, and no other', () => {
  // A wrapped item is one unit under the heading ID; an item and a paragraph under a Requirement heading need no ID; a nested item inherits its parent's;
  // a question, a cross-reference, an earlier admission, a scenario step (and an AND step), a unit with no word and a unit outside any identity are left alone.
  assert.deepEqual(admittedUnits(specDocs).map(u => [u.line, u.end, u.id ?? null, u.idSource]), [[5, 6, 'REQ-001', 'heading'], [20, 20, null, 'none'], [22, 22, null, 'none'], [26, 26, 'RF-002', 'parent']]);
  assert.deepEqual(acceptanceUnits(specDocs).map(u => u.line), [10]);
  assert.deepEqual(proseUnits(specDocs).map(u => [u.line, u.predicted]), [[5, 'requirement'], [7, 'other'], [8, 'other'], [9, 'requirement'], [10, 'acceptance'], [11, 'other'], [17, 'other'], [20, 'requirement'], [22, 'requirement'], [24, 'requirement'], [25, 'requirement'], [26, 'requirement']]);
});

test('the judge reads the 0.1.36 line rule: a modal, an FR/NFR/REQ mention or a Spanish definition; a scenario step only by its modal', () => {
  for (const text of ['- The service MUST save.', '- FR-001: Saves records.', '- RF-001: Guarda registros.', '- THEN the system SHALL lock it.', '- Debe guardar.']) assert.equal(earlierAdmits(text), true, text);
  for (const text of ['- Saves records.', '- GIVEN FR-001 holds', '- WHEN it is large', '- RF-001', '- R-001: Releases happen.']) assert.equal(earlierAdmits(text), false, text);
});

test('the judge accepts an unchanged assessment where it is allowed and rejects changes the predictions do not allow', async () => {
  const make = (docs: ReturnType<typeof doc>[]) => analyze({ name: 'x', artifacts: docs.map(d => classifyArtifact(d.path, d.content)) });
  const plain = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n- RF-001: El servicio DEBE guardar registros.\n')];
  const before = await make(plain), moved = structuredClone(before);
  moved.practices.find(p => p.id === 'E1.4')!.status = 'partial';
  assert.deepEqual(judge(before, before, plain), []);
  assert.match(judge(before, moved, plain).join('|'), /without an admitted block unit/);
  // With an admitted unit: the identification and reference codes may not change, a new finding must cite the unit, and other practices stay.
  const docs = [doc('specs/001-demo/spec.md', 'spec', '# Demo\n\n### REQ-001 — Upload\n\n- Rejects files easily.\n- FR-002: Saves records quickly.\n')];
  const was = await make(docs);
  const template = was.findings.find(f => f.code === 'E1.2.unbounded-wording')!;
  const withFinding = (code: string, line: number): Assessment => { const a = structuredClone(was); a.findings.push({ ...template, code: code as typeof template.code, id: `x${line}`, evidence: [{ ...template.evidence[0], line }] }); return a; };
  assert.match(judge(was, withFinding('E1.2.unbounded-wording', 6), docs).join('|'), /E1\.2\.unbounded-wording added on a line the rule does not admit: specs\/001-demo\/spec\.md:6/);
  assert.match(judge(was, withFinding('I2.3.undefined-reference', 5), docs).join('|'), /I2\.3\.undefined-reference changed/);
  assert.match(judge(was, withFinding('I1.2.duplicate-identifier', 5), docs).join('|'), /I1\.2\.duplicate-identifier changed/);
  const other = structuredClone(was);
  other.practices.find(p => p.id === 'C2.3')!.status = 'partial';
  assert.match(judge(was, other, docs).join('|'), /C2\.3 changed/);
  const traced = structuredClone(was);
  traced.traceability.push({ from: 'x', to: 'FR-1', resolved: true, evidence: { path: 'x', line: 1, text: '' } } as Assessment['traceability'][number]);
  assert.match(judge(was, traced, docs).join('|'), /traceability entries changed/);
});

test('the probe tells which units an engine reads: none on B52d′ (read by the candidate with SPECTORQUE_H52D_TESTS=1)', async () => {
  const artifacts = specDocs.filter(d => !d.archived).map(d => classifyArtifact(d.path, d.content));
  const units = admittedUnits(specDocs);
  const unread = await unreadUnits({ analyze }, artifacts, units);
  assert.equal(unread.length, process.env.SPECTORQUE_H52D_TESTS === '1' ? 0 : units.length);
});

// ---- Scoring and the packet draw ----------------------------------------------------------------------------------------
const item = (id: string, sample: BlockItem['sample'], label: BlockItem['adjudicated'], language: 'es' | 'en' = 'es'): BlockItem => ({
  id, sample, lineages: [`l|${id}`], reviewerA: label, reviewerB: label, adjudicated: label, languages: { reviewerA: language, reviewerB: language, adjudicated: null },
});
const many = (sample: BlockItem['sample'], n: number, label: BlockItem['adjudicated'], language: 'es' | 'en' = 'es', prefix = '') => Array.from({ length: n }, (_, i) => item(`${prefix}${sample}${i}`, sample, label, language));
const predictOf = (items: BlockItem[], kindOf: (i: BlockItem) => 'requirement' | 'acceptance' | 'other') => Object.fromEntries(items.map(i => [i.id, kindOf(i)]));

test('scoreBlocks scores each sample on its own bound and counts Spanish lineages', () => {
  // Precision: the units the candidate admits (100 lineages, 1 not a requirement is tolerated); recall: a uniform sample whose
  // requirements are found (at least 100 requirement lineages); acceptance: the steps it tags.
  const make = (precisionErrors: number, missed: number) => {
    const precision = [...many('precision', precisionErrors, 'other', 'es', 'e'), ...many('precision', 100 - precisionErrors, 'requirement')];
    const recall = [...many('recall', 120, 'requirement', 'es', 'f'), ...many('recall', 80, 'other', 'en', 'o')];
    const acceptance = many('acceptance', 100, 'acceptance');
    const items = [...precision, ...recall, ...acceptance];
    // The candidate misses `missed` of the 120 requirements of the recall sample.
    const predictions = predictOf(items, i => i.sample === 'precision' ? 'requirement' : i.sample === 'acceptance' ? 'acceptance' : i.id.startsWith('frecall') && Number(i.id.slice(7)) >= missed ? 'requirement' : 'other');
    return scoreBlocks(items, predictions);
  };
  const good = make(1, 0);
  assert.equal(good.pass, true);
  assert.deepEqual([good.precision.errorLineages, good.precision.lineages, good.recall.lineages, good.acceptance.lineages], [1, 100, 120, 100]);
  assert.equal(good.spanishLineages, 100 + 120 + 100);
  // Two error lineages in 100 exceed the 5% bound; 7 of 120 requirements missed exceed the recall bound (the upper limit at 120 lineages is 3.9% for 1 missed, 5.2% for 2).
  assert.equal(make(2, 0).precision.pass, false);
  assert.equal(make(1, 1).recall.pass, true);
  assert.equal(make(1, 2).recall.pass, false);
  assert.equal(make(1, 7).recall.pass, false);
  assert.equal(make(1, 0).recall.pass, true);
});

test('a sample short of 100 lineages, and a packet with under 30 Spanish lineages, do not pass', () => {
  const items = [...many('precision', 99, 'requirement'), ...many('recall', 150, 'requirement', 'en'), ...many('acceptance', 100, 'acceptance', 'en')];
  const scored = scoreBlocks(items, predictOf(items, i => i.sample === 'acceptance' ? 'acceptance' : 'requirement'));
  assert.equal(scored.precision.pass, false);
  assert.match(scored.precision.reason ?? '', /fewer than 100 lineages/);
  assert.equal(scored.spanishPower, true);
  const english = [...many('precision', 100, 'requirement', 'en'), ...many('recall', 150, 'requirement', 'en'), ...many('acceptance', 100, 'acceptance', 'en')];
  const englishScored = scoreBlocks(english, predictOf(english, i => i.sample === 'acceptance' ? 'acceptance' : 'requirement'));
  assert.equal(englishScored.spanishPower, false);
  assert.equal(englishScored.pass, false);
  assert.equal(languageOf({ ...item('x', 'precision', 'other'), languages: { reviewerA: 'es', reviewerB: 'en', adjudicated: null } }), null);
  assert.equal(languageOf({ ...item('x', 'precision', 'other'), languages: { reviewerA: 'es', reviewerB: 'en', adjudicated: 'es' } }), 'es');
});

test('the draw takes one distinct unit per lineage, leaves out texts already taken and records a short sample', () => {
  const unit = (lineage: string, path: string, line: number, text: string) => ({ path, line, end: line, text, idSource: 'none' as const, kind: 'item' as const, root: 'r', repository: 'x', sha: 's', feature: 'f', lineage });
  const units = [unit('a', 'p1', 1, '- one'), unit('b', 'p2', 1, '- one'), unit('c', 'p3', 1, '- three'), unit('d', 'p4', 1, '- four')];
  const taken = new Set(['- four']);
  const first = draw(units, 10, 52052, taken);
  assert.deepEqual(first.picked.map(u => u.lineage).sort(), ['a', 'c']);
  assert.equal(first.short, true);
  assert.equal(first.lineages, 2);
  // The same seed draws the same units; a smaller size keeps a subset of the lineages.
  assert.deepEqual(draw(units, 10, 52052, new Set(['- four'])).picked, first.picked);
  assert.equal(draw(units, 1, 52052, new Set()).picked.length, 1);
  assert.ok(taken.has('- three'));
});
