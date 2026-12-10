import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact, markdownReport } from '../src/core.js';
import { createConfirmation, creditFor, type Confirmation } from '../src/core/confirmation.js';
import { BAR, creditSegments, dimensionBar, presentation } from '../src/core/presentation.js';
import { terminalSummary } from '../src/integration.js';
import type { ArtifactSet } from '../src/core/types.js';

const docs: [string, string][] = [
  ['specs/001-a/spec.md', '# A\n\nTemplate: spec-kit\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n'],
  ['specs/001-a/plan.md', '# Plan\n\nImplements FR-001 with a queue.\n'],
  ['specs/001-a/tasks.md', '- [ ] T001 Implement FR-001.\n'],
];
const setOf = (edit: (path: string, text: string) => string = (_, text) => text): ArtifactSet => ({ name: 'confirm', artifacts: docs.map(([path, text]) => classifyArtifact(path, edit(path, text))) });
const confirm = (set: ArtifactSet, practiceId: string, line = 1): Promise<Confirmation> =>
  createConfirmation(set.artifacts, { practiceId, evidence: [{ path: 'specs/001-a/spec.md', line }], reviewer: 'Ana Reviewer', revision: 'c'.repeat(64), confirmedAt: '2026-12-09T10:00:00.000Z' });

test('automatic and confirmed credit are shown apart; without a confirmation every text is as before', async () => {
  const set = setOf(); const a = await analyze(set);
  const none = creditFor(a, []);
  const view = presentation('en');
  assert.equal(view.scoreText(a, none), view.scoreText(a));
  assert.equal(view.summaryLine(a, none), view.summaryLine(a));
  assert.deepEqual(view.dimensionLines(a, none), view.dimensionLines(a));
  assert.equal(markdownReport(a, 'en', none), markdownReport(a));
  const credit = creditFor(a, [await confirm(set, 'I1.1')]);
  const total = credit.total!.toFixed(1), automatic = a.summary.score!.toFixed(1);
  assert.equal(view.scoreText(a, credit), `${total}/30 (automatic ${automatic} · +0.4 confirmed · highest automatic reachable ${a.summary.reachable})`);
  assert.match(view.summaryLine(a, credit), new RegExp(`^${total}/30 \\(automatic ${automatic} · \\+0\\.4 confirmed`));
  assert.match(presentation('es').scoreText(a, credit), /\(automático .* · \+0\.4 confirmado/);
});

test('the dimension bar draws the confirmed share apart from the verified one', async () => {
  const set = setOf(); const a = await analyze(set);
  const credit = creditFor(a, [await confirm(set, 'I1.1')]);
  const line = presentation('en').dimensionLines(a, credit).find(l => l.startsWith('I1 '))!;
  // 2.3 automatic (signal 2.0, verified 0.3) plus 0.4 confirmed: 10 + 1 + 2 cells, then missing.
  assert.ok(line.includes(BAR.signal.repeat(10) + BAR.verified.repeat(2) + BAR.confirmed.repeat(2) + BAR.missing), line);
  assert.ok(line.endsWith('2.7/3'), line);
  assert.deepEqual(creditSegments(2.3, 2.7), { signal: 2, verified: 0.3, confirmed: 0.4, missing: 0.3 });
  // A confirmation too small for a whole cell still shows one.
  assert.ok(dimensionBar(2.3, 0.1).includes(BAR.confirmed));
  assert.equal(dimensionBar(2.3, 0), dimensionBar(2.3));
  assert.equal(dimensionBar(2.3, 0.4).length, dimensionBar(2.3).length);
  const names = presentation('en').segmentsText(2.3, 0.4);
  assert.equal(names, 'signal 2.0 · verified 0.3 · confirmed 0.4 · missing 0.3');
  assert.equal(presentation('es').segmentsText(2.3, 0.4), 'señal 2.0 · verificada 0.3 · confirmada 0.4 · falta 0.3');
  assert.ok(presentation('en').creditLegend.includes(BAR.confirmed + ' confirmed'));
});

test('the report and the terminal summary name each confirmation: who, when, which revision, which lines, and which are stale', async () => {
  const set = setOf(); const a = await analyze(set);
  const fresh = await confirm(set, 'I1.1'); const old = await confirm(setOf((p, t) => p.endsWith('plan.md') ? t + '\nA line.\n' : t), 'I3.1');
  const stale = { ...old, artifacts: old.artifacts.map(x => ({ ...x, hash: 'd'.repeat(64) })) };
  const credit = creditFor(a, [fresh, stale]);
  assert.deepEqual(credit.records.map(r => r.state), ['credited', 'stale']);
  const report = markdownReport(a, 'en', credit);
  assert.match(report, /## Confirmations/);
  assert.match(report, /- \*\*I1\.1\*\* · confirmed, credited · Ana Reviewer · 2026-12-09 · revision `cccccccc`/);
  assert.match(report, /- \*\*I3\.1\*\* · stale: a cited document changed, confirm again · Ana Reviewer/);
  assert.match(report, /  - specs\/001-a\/spec\.md:1: # A/);
  assert.match(report, /Score: .*\(automatic .* · \+0\.4 confirmed\)/);
  assert.match(markdownReport(a, 'es', credit), /## Confirmaciones[\s\S]*confirmada, con crédito · Ana Reviewer/);
  assert.ok(!report.split('\n').some(l => /[ \t]$/.test(l)));
  const lines = terminalSummary(a, 'en', credit);
  assert.ok(lines.some(l => l.includes('· confirmed, credited ·')) && lines.some(l => l.includes('stale: a cited document changed')));
  assert.ok(lines.join('\n').includes(BAR.confirmed + ' confirmed'));
  // The canonical assessment never carries the confirmations.
  assert.ok(!('credit' in a) && !JSON.stringify(a).includes('Ana Reviewer'));
});

test('a confirmation file that could not be read is said in every text, with the automatic credit', async () => {
  const a = await analyze(setOf());
  const credit = { ...creditFor(a, []), problem: '.spectorque/confirmations.json is not valid JSON.' };
  assert.match(markdownReport(a, 'en', credit), /Confirmations not applied: \.spectorque\/confirmations\.json is not valid JSON\./);
  assert.ok(terminalSummary(a, 'en', credit).some(l => l.startsWith('Confirmations not applied:')));
  assert.match(markdownReport(a, 'es', credit), /Confirmaciones sin aplicar:/);
});
