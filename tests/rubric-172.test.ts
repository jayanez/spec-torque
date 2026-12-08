import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, markdownReport } from '../src/core.js';
import { dimensionScore, RUBRIC_VERSION } from '../src/core/analyze.js';
import { BAR, dimensionBar, dimensionSegments, presentation } from '../src/core/presentation.js';
import { terminalSummary } from '../src/integration.js';
import type { Assessment, Status } from '../src/core/types.js';
import { judge, predictedTenths } from '../scripts/precision/h172-judge.js';
import { asRubric1 } from '../scripts/precision/rubric.js';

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
