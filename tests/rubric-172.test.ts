import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, markdownReport } from '../src/core.js';
import { dimensionScore, RUBRIC_VERSION } from '../src/core/analyze.js';
import { BAR, dimensionBar, dimensionSegments, presentation } from '../src/core/presentation.js';
import { terminalSummary } from '../src/integration.js';
import type { Assessment, Status } from '../src/core/types.js';
import { judge as judgeWith, predictedTenths, SUPPORTABLE, summarize } from '../scripts/precision/h172-judge.js';
import { asBefore217a, asRubric1, scoreUnder, SUPPORTABLE_0_1_31, totalUnder } from '../scripts/precision/rubric.js';
import { PRACTICES } from '../src/core/catalog.js';
import { normalizedCapture, readGolden } from './golden-support.js';

const repeat = (status: Status, n: number) => Array<Status>(n).fill(status);

test('epic-heuristic-2: signal share below 2, verified share above it (#172)', () => {
  assert.equal(RUBRIC_VERSION, 'epic-heuristic-2');
  // s < n: 2 × s / n, one decimal; a supported practice counts only as a signal while another has none.
  assert.equal(dimensionScore(repeat('missing', 4)), 0);
  assert.equal(dimensionScore(['partial', 'missing', 'missing', 'missing']), 0.5);
  assert.equal(dimensionScore(['partial', 'missing', 'missing']), 0.7);
  assert.equal(dimensionScore(['supported', 'supported', 'missing']), 1.3);
  assert.equal(dimensionScore(['supported', 'partial', 'partial', 'partial', 'missing']), 1.6);
  // s = n with v = 0: exactly 2.0.
  assert.equal(dimensionScore(repeat('partial', 5)), 2);
  // s = n with 0 < v < n: 2 + v / n.
  assert.equal(dimensionScore(['supported', 'partial', 'partial']), 2.3);
  assert.equal(dimensionScore(['supported', 'supported', 'partial']), 2.7);
  assert.equal(dimensionScore(['supported', 'partial', 'partial', 'partial']), 2.3);
  assert.equal(dimensionScore(['supported', 'supported', 'partial', 'partial', 'partial']), 2.4);
  // v = n: 3.0.
  assert.equal(dimensionScore(repeat('supported', 4)), 3);
});

test('a dimension with an unknown practice has no score and the assessment no total; not applicable leaves the denominator', async () => {
  // A spec alone: the companion practices are unknown, so some dimensions and the total stay unscored.
  const alone = await analyze({ name: 'alone', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST confirm within 2 seconds.\n')] });
  const unknown = alone.dimensions.filter(d => alone.practices.some(p => p.dimension === d.id && p.status === 'unknown'));
  assert.ok(unknown.length);
  for (const d of unknown) assert.equal(d.score, null, d.id);
  assert.equal(alone.summary.score, null);
  // The judge's own copy agrees: unknown and an empty dimension are null; not applicable is dropped.
  assert.equal(predictedTenths(['partial', 'unknown']), null);
  assert.equal(predictedTenths(['not_applicable']), null);
  assert.equal(predictedTenths(['supported', 'not_applicable']), 30);
});

test('the total keeps one decimal without floating-point residue', async () => {
  const docs = [['specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n'], ['specs/001-a/plan.md', '# Plan\n\nImplements FR-001 with a queue.\n'], ['specs/001-a/tasks.md', '- [ ] T001 Implement FR-001.\n']];
  const a = await analyze({ name: 'full', artifacts: docs.map(([path, text]) => classifyArtifact(path, text)) });
  assert.ok(a.summary.score !== null);
  assert.equal(a.summary.score, Math.round(a.dimensions.reduce((n, d) => n + d.score! * 10, 0)) / 10);
  assert.equal(String(a.summary.score), String(Number(a.summary.score!.toFixed(1))));
  for (const d of a.dimensions) assert.equal(d.score, Number(d.score!.toFixed(1)), d.id);
});

test('the engine and the H172 judge agree on every status combination up to five practices', () => {
  const statuses: Status[] = ['supported', 'partial', 'missing'];
  const combos = (n: number): Status[][] => n === 0 ? [[]] : combos(n - 1).flatMap(rest => statuses.map(s => [s, ...rest]));
  for (let n = 1; n <= 5; n++) for (const rows of combos(n)) assert.equal(dimensionScore(rows), predictedTenths(rows)! / 10, rows.join(','));
});

// Later checks make more practices supportable (H217a: C1.3 and C2.3); the H172 judge predicts `reachable` from the set it is given.
const judge = (before: Assessment, after: Assessment) => judgeWith(before, after, new Set(PRACTICES.filter(p => p.supportable).map(p => p.id)));
test('the H172 judge accepts the rubric change alone and rejects anything else', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n'), classifyArtifact('specs/001-a/tasks.md', '- [ ] T001 Implement FR-001.\n')] });
  const before = asRubric1(a);
  assert.deepEqual(judge(before, a), []);
  const status = structuredClone(a);
  status.practices.find(p => p.id === 'E1.4')!.status = 'missing';
  assert.ok(judge(before, status).some(v => v.startsWith('P1')));
  const score: Assessment = { ...a, dimensions: a.dimensions.map(d => d.id === 'I1' ? { ...d, score: 3 } : d) };
  assert.ok(judge(before, score).some(v => v.startsWith('P2: dimension I1')));
  assert.ok(judge(before, { ...a, summary: { ...a.summary, reachable: 20 } }).some(v => v.startsWith('P3: reachable')));
});

test('segments and the text bar split a score into signal, verified and missing', () => {
  assert.deepEqual(dimensionSegments(0), { signal: 0, verified: 0, missing: 3 });
  assert.deepEqual(dimensionSegments(1.6), { signal: 1.6, verified: 0, missing: 1.4 });
  assert.deepEqual(dimensionSegments(2), { signal: 2, verified: 0, missing: 1 });
  assert.deepEqual(dimensionSegments(2.4), { signal: 2, verified: 0.4, missing: 0.6 });
  assert.deepEqual(dimensionSegments(3), { signal: 2, verified: 1, missing: 0 });
  assert.equal(dimensionBar(2.4), BAR.signal.repeat(10) + BAR.verified.repeat(2) + BAR.missing.repeat(3));
  assert.equal(dimensionBar(0), BAR.missing.repeat(15));
  assert.equal(dimensionBar(3), BAR.signal.repeat(10) + BAR.verified.repeat(5));
  for (let tenths = 0; tenths <= 30; tenths++) assert.equal([...dimensionBar(tenths / 10)].length, 15, String(tenths));
  assert.equal(presentation('en').segmentsText(2.4), 'signal 2.0 · verified 0.4 · missing 0.6');
  assert.equal(presentation('es').segmentsText(2.4), 'señal 2.0 · verificada 0.4 · falta 0.6');
  assert.equal(presentation('en').barLegend, '▓ signal · █ verified · ░ missing');
  assert.equal(presentation('es').barLegend, '▓ señal · █ verificada · ░ falta');
});

test('the CLI and terminal hosts and the MCP export show the same segmented bar for every dimension', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n')] });
  const scored: Assessment = { ...a, dimensions: a.dimensions.map((d, i) => ({ ...d, score: i === 0 ? 2.4 : i === 1 ? null : d.score ?? 1.6 })) };
  for (const language of ['en', 'es'] as const) {
    const view = presentation(language);
    const lines = view.dimensionLines(scored);
    assert.equal(lines.length, 10);
    assert.ok(lines[0].endsWith(' ' + dimensionBar(2.4) + ' 2.4/3'), lines[0]);
    assert.ok(lines[1].endsWith(view.notAssessed), lines[1]);
    // CLI, OpenCode and Pi headless: terminalSummary carries every line and the legend.
    const terminal = terminalSummary(scored, language);
    for (const line of [...lines, view.barLegend]) assert.ok(terminal.includes(line), line);
    // MCP export_report and `spectorque report`: the Markdown report names each bar's segments.
    const report = markdownReport(scored, language);
    assert.ok(report.includes(`: 2.4/3 \`${dimensionBar(2.4)}\` (${view.segmentsText(2.4)})`), report);
    assert.ok(report.split('\n').includes(view.barLegend));
  }
});

// Literal boundaries, so a regression that moves every dimension together cannot pass (the loops above compare two copies).
test('literal scores at the edges of the formula', () => {
  const cases: [Status[], number][] = [
    [['missing'], 0], [['partial'], 2], [['supported'], 3], [['partial', 'missing'], 1], [['supported', 'missing'], 1],
    [['partial', 'partial'], 2], [['supported', 'partial'], 2.5], [['supported', 'supported'], 3],
    [['partial', 'partial', 'partial', 'missing'], 1.5], [['supported', 'partial', 'partial', 'partial'], 2.3], [['supported', 'supported', 'supported', 'partial'], 2.8],
    [['partial', 'partial', 'partial', 'partial', 'missing'], 1.6],
  ];
  for (const [rows, score] of cases) assert.equal(dimensionScore(rows), score, rows.join(','));
});

test('scoreUnder and totalUnder score each known rubric, and refuse any other', () => {
  const rows: Status[] = ['supported', 'partial', 'missing'];
  assert.equal(scoreUnder('epic-heuristic-1', rows), 2);
  assert.equal(scoreUnder('epic-heuristic-2', rows), 1.3);
  assert.equal(totalUnder('epic-heuristic-1', [2, 2, 2, 2, 2, 2, 2, 2, 2, 2]), 20);
  // 0.7 + 1.3 + 2.3 + 2.7 + 2.4 + 2.2 + 2.3 + 2.3 + 0.1 + 0.2 sums to 16.500000000000004 in floating point.
  assert.equal(totalUnder('epic-heuristic-2', [0.7, 1.3, 2.3, 2.7, 2.4, 2.2, 2.3, 2.3, 0.1, 0.2]), 16.5);
  for (const other of ['epic-heuristic-3', '', undefined as unknown as string]) {
    assert.throws(() => scoreUnder(other, rows), /epic-heuristic-1 and epic-heuristic-2/);
    assert.throws(() => totalUnder(other, [1]), /epic-heuristic-1 and epic-heuristic-2/);
  }
  assert.throws(() => scoreUnder('epic-heuristic-2', []), /no applicable practice/);
});

// 98b.json holds assessments scored under epic-heuristic-1 by engine 0.1.22: re-scoring today's statuses under that rubric
// must give the same dimension scores, total and reachable maximum, wherever the statuses have not moved since.
test('asRubric1 reproduces the pinned epic-heuristic-1 scores', async () => {
  const now = await normalizedCapture(), pinned = readGolden('98b');
  let compared = 0;
  for (const [key, outputs] of Object.entries(pinned) as [string, { assessment?: Assessment }][]) {
    const was = outputs.assessment, current = (now[key] as { assessment?: Assessment } | undefined)?.assessment;
    // H217a (engine 0.1.32) lifts C1.3 and C2.3 to supported where every unit holds: read this checkout as 0.1.31 did.
    const is = current && asBefore217a(current); // H217b (0.1.33) lifts C2.2 too: asBefore217a reads both back
    if (!was || !is || JSON.stringify(was.practices.map(p => p.status)) !== JSON.stringify(is.practices.map(p => p.status))) continue;
    const back = asRubric1(is);
    assert.equal(back.rubricVersion, 'epic-heuristic-1');
    assert.deepEqual(back.dimensions.map(d => d.score), was.dimensions.map(d => d.score), key);
    assert.equal(back.summary.score, was.summary.score, key);
    assert.equal(back.summary.reachable, was.summary.reachable, key);
    compared++;
  }
  assert.ok(compared >= 10, `only ${compared} golden sets kept their statuses`);
});

test('asRubric1 leaves an unknown practice without a score and a total, and ignores not-applicable ones', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n')] });
  const unknown = structuredClone(a);
  unknown.practices.find(p => p.dimension === 'E1')!.status = 'unknown';
  const back = asRubric1(unknown);
  assert.equal(back.dimensions.find(d => d.id === 'E1')!.score, null);
  assert.equal(back.summary.score, null);
  const skipped = structuredClone(a);
  for (const p of skipped.practices.filter(p => p.dimension === 'E1')) p.status = 'not_applicable';
  assert.equal(asRubric1(skipped).dimensions.find(d => d.id === 'E1')!.score, null);
  assert.equal(asRubric1(skipped).summary.reachable, null);
});

test('the H172 judge also rejects a wrong total, a dropped dimension and a changed finding, and ignores versions and time', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n'), classifyArtifact('specs/001-a/tasks.md', '- [ ] T001 Implement FR-001.\n')] });
  const before = asRubric1(a);
  const complete = structuredClone(a);
  assert.deepEqual(judge(before, { ...a, engineVersion: '9.9.9', rubricVersion: 'x', createdAt: 'later' }), []);
  assert.ok(judge(before, { ...a, summary: { ...a.summary, score: (a.summary.score ?? 0) + 1 } }).some(v => v.startsWith('P3')) || a.summary.score === null);
  assert.ok(judge(before, { ...a, dimensions: a.dimensions.slice(1) }).some(v => v.startsWith('P1') || v.startsWith('P2')));
  complete.findings = complete.findings.slice(1);
  assert.ok(a.findings.length === 0 || judge(before, complete).some(v => v.startsWith('P1')));
  const unknown = structuredClone(a);
  unknown.practices.find(p => p.dimension === 'E1')!.status = 'unknown';
  assert.ok(judge(asRubric1(unknown), { ...unknown, summary: { ...unknown.summary, score: 10 } }).some(v => v.startsWith('P3')));
});

test('the judge keeps its own frozen list of the five supportable practices of #172, and the catalog adds only what later checks register', () => {
  assert.deepEqual([...SUPPORTABLE].sort(), ['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);
  assert.deepEqual([...SUPPORTABLE_0_1_31].sort(), [...SUPPORTABLE].sort());
  // H217a (#217): C1.3 and C2.3; H217b: C2.2; H217c: I1.1; H217d: C1.1; H217e: C2.1. Each later check adds its practices here, with its pre-registration.
  assert.deepEqual(PRACTICES.filter(p => p.supportable).map(p => p.id).sort(), [...SUPPORTABLE, 'C1.1', 'C1.3', 'C2.1', 'C2.2', 'C2.3', 'I1.1'].sort());
});

test('summarize counts changed totals, direction, distinct totals and the median', () => {
  const r = (scope: string, before: number | null, after: number | null, violations: string[] = []) => ({ scope, before, after, dimensionsChanged: 1, violations });
  const s = summarize([r('a', 7, 7.3), r('b', 7, 6.7), r('c', null, 5), r('d', 3, 3), r('e', 4, 4.4, ['P2: x'])]);
  assert.deepEqual([s.scopes, s.totalsChanged, s.raised, s.lowered, s.dimensionsChanged], [5, 4, 2, 1, 5]);
  assert.deepEqual(s.before, { scored: 4, distinct: 3, median: 5.5, max: 7 });
  assert.deepEqual(s.after, { scored: 5, distinct: 5, median: 5, max: 7.3 });
  assert.deepEqual(s.violations, ['e: P2: x']);
  assert.deepEqual(summarize([]).before, { scored: 0, distinct: 0, median: null, max: null });
});

test('dimensionSegments clamps a score to the 0–3 scale', () => {
  assert.deepEqual(dimensionSegments(3.4), { signal: 2, verified: 1, missing: 0 });
  assert.deepEqual(dimensionSegments(-1), { signal: 0, verified: 0, missing: 3 });
});
