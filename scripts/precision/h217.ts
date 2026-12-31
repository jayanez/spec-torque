/**
 * H217 (#217, increment 3 of #172) shared harness: one automatic check at a time. Each check (H217a to H217e) pre-registers
 * which practices may become `supported`, and the judge computes, with its own reading of the check's units, the status
 * every target practice must have in the candidate. This file holds what every check has in common, frozen with H217a:
 *
 *   P1  nothing else moves: artifacts and their hashes, findings, traceability, decisions, the other practices, and the
 *       evidence, title and suggestion of the targets are identical;
 *   P2  each target practice has the predicted status, and only partial → supported ever happens;
 *   P3  the dimension scores, the total, `reachable` and the summary counts follow from the statuses by the levels formula
 *       (the judge's copy in h172-judge.ts), with the supportable set the check registers; no score goes down.
 *
 * A run that judges nothing, an unreadable root and a comparison of an engine with itself fail the run.
 */
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DIMENSIONS } from '../../src/core/catalog.js';
import { excludedPath } from '../../src/node/scope.js';
import type { Assessment, Status } from '../../src/core/types.js';
import { archiveEngine, commit, repository, type Engine } from './engines.js';
import { predictedTenths } from './h172-judge.js';
import { invalidEvidence } from './h187-judge.js';
import { rootSchema, snapshot } from './sources.js';

export type Selection = { name: string; artifacts: ReturnType<Engine['classifyArtifact']>[] };
/** One automatic check: the practices it may raise, the practices that are supportable once it lands, and its prediction. */
export interface Check {
  id: string;
  /** The practices this check may raise from partial to supported. */
  targets: readonly string[];
  /** Every supportable practice once this check lands: the five of #172 and each check merged before this one. */
  supportable: ReadonlySet<string>;
  /** The status each target must have in the candidate, from the baseline engine's reading of one scope. */
  predict(engine: Engine, selection: Selection, before: Assessment): Record<string, Status>;
  /** H366 (#366): a check whose moves differ from partial → supported judges a scope with its own rules; `judgeScope` otherwise. */
  judge?(engine: Engine, selection: Selection, before: Assessment, after: Assessment, predicted: Record<string, Status>): string[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The violations of P1–P3 for one scope; empty when the candidate differs only as predicted. */
export function judgeScope(check: Check, before: Assessment, after: Assessment, predicted: Record<string, Status>): string[] {
  const violations: string[] = [];
  const v = (text: string) => violations.push(text);
  const targets = new Set(check.targets);
  // P1: everything but the targets' status and reason.
  const stable = (a: Assessment) => ({ artifacts: a.artifacts, findings: a.findings, traceability: a.traceability, decisions: a.decisions, id: a.id, name: a.name,
    dimensions: a.dimensions.map(({ score: _s, ...d }) => d) });
  if (!same(stable(before), stable(after))) v('P1: artifacts, findings, traceability, decisions or dimension shape changed');
  if (after.practices.length !== before.practices.length) v(`P1: ${after.practices.length} practices, not ${before.practices.length}`);
  const was = new Map(before.practices.map(p => [p.id, p]));
  for (const p of after.practices) {
    const q = was.get(p.id);
    if (!q) { v(`P1: practice ${p.id} is new`); continue; }
    if (!targets.has(p.id)) { if (!same(p, q)) v(`P1: practice ${p.id} changed`); continue; }
    if (!same({ ...p, status: 0, reason: 0, reasonCode: 0 }, { ...q, status: 0, reason: 0, reasonCode: 0 })) v(`P1: ${p.id} evidence, title or suggestion changed`);
    // P2: the predicted status; the reason follows the status (check satisfied, or what the baseline said).
    const want = predicted[p.id];
    if (want === undefined) { v(`P2: no prediction for ${p.id}`); continue; }
    if (p.status !== want) v(`P2: ${p.id} ${p.status} (predicted ${want}, baseline ${q.status})`);
    if (q.status !== p.status && !(q.status === 'partial' && p.status === 'supported')) v(`P2: ${p.id} ${q.status} → ${p.status}`);
    if (p.status === 'supported' ? p.reasonCode !== 'reason.check-satisfied' : !same([p.reasonCode, p.reasonParams, p.reason], [q.reasonCode, q.reasonParams, q.reason])) v(`P2: ${p.id} reason ${p.reasonCode}`);
  }
  // P3: the scores follow from the candidate's statuses.
  if (after.dimensions.length !== DIMENSIONS.length) v(`P3: ${after.dimensions.length} dimensions`);
  const tenths: (number | null)[] = [];
  for (const d of after.dimensions) {
    const want = predictedTenths(after.practices.filter(p => p.dimension === d.id).map(p => p.status));
    tenths.push(want);
    if ((want === null ? null : want / 10) !== d.score) v(`P3: dimension ${d.id} ${d.score} (predicted ${want === null ? null : want / 10})`);
    const old = before.dimensions.find(x => x.id === d.id)?.score;
    if (old !== null && old !== undefined && (d.score === null || d.score < old)) v(`P3: dimension ${d.id} fell ${old} → ${d.score}`);
  }
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.score !== total) v(`P3: total ${after.summary.score} (predicted ${total})`);
  if (before.summary.score !== null && (after.summary.score === null || after.summary.score < before.summary.score)) v(`P3: total fell ${before.summary.score} → ${after.summary.score}`);
  const best = after.dimensions.map(d => predictedTenths(after.practices.filter(p => p.dimension === d.id && p.status !== 'not_applicable')
    .map(p => check.supportable.has(p.id) ? 'supported' : 'partial')));
  const reachable = best.every(t => t !== null) ? best.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.reachable !== reachable) v(`P3: reachable ${after.summary.reachable} (predicted ${reachable})`);
  if (after.summary.assessedDimensions !== after.dimensions.filter(d => d.score !== null).length) v(`P3: summary.assessedDimensions ${after.summary.assessedDimensions}`);
  if (after.summary.maximum !== before.summary.maximum) v(`P3: summary.maximum ${after.summary.maximum}`);
  const count = (a: Assessment, status: Status) => a.practices.filter(p => p.status === status).length;
  for (const status of ['supported', 'partial', 'missing', 'unknown'] as const) {
    if (after.summary[status] !== count(after, status)) v(`P3: summary.${status} ${after.summary[status]}`);
  }
  return violations;
}

export interface ScopeResult { scope: string; changed: string[]; before: number | null; after: number | null; violations: string[] }
/** Counts for the record. */
export function summarize(results: readonly ScopeResult[]) {
  const moves: Record<string, number> = {};
  for (const r of results) for (const m of r.changed) moves[m] = (moves[m] ?? 0) + 1;
  const scored = (side: 'before' | 'after') => results.map(r => r[side]).filter((t): t is number => t !== null);
  const changed = results.filter(r => r.before !== r.after);
  return { scopes: results.length, scopesChanged: results.filter(r => r.changed.length).length, moves, scoredBefore: scored('before').length, scoredAfter: scored('after').length,
    totalsRaised: changed.filter(r => r.before !== null && r.after !== null && r.after > r.before).length, totalsFromNone: changed.filter(r => r.before === null && r.after !== null).length,
    totalsLowered: changed.filter(r => r.before !== null && r.after !== null && r.after < r.before).length,
    distinctTotals: { before: new Set(scored('before')).size, after: new Set(scored('after')).size }, maxTotal: { before: Math.max(0, ...scored('before')), after: Math.max(0, ...scored('after')) },
    violations: results.flatMap(r => r.violations.map(x => `${r.scope}: ${x}`)) };
}

const LIMIT = 500;
/** The status moves of the targets in one scope, as `C2.3 partial→supported`. */
const movesOf = (check: Check, before: Assessment, after: Assessment) => check.targets.flatMap(id => {
  const [b, a] = [before.practices.find(p => p.id === id)?.status, after.practices.find(p => p.id === id)?.status];
  return b === a ? [] : [`${id} ${b}→${a}`];
});

/** Runs one check over the calibration fixtures, the golden sets and, with `--roots`, the earlier public roots. */
export async function runCheck(check: Check, usage: string) {
  const { values } = parseArgs({ options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, roots: { type: 'string' }, out: { type: 'string' } } });
  if (!values.baseline) throw new Error(usage);
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  if (revisions.baseline === revisions.candidate) throw new Error('The baseline and the candidate are the same revision.');
  const temp = await mkdtemp(join(tmpdir(), `spectorque-${check.id}-`));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const results: ScopeResult[] = [];
  const invalid = { baseline: 0, candidate: 0 };
  const overLimit: string[] = [], oversized: string[] = [];
  const compare = async (scope: string, selections: { baseline: Selection; candidate: Selection }, files?: Map<string, string>) => {
    if ([selections.baseline, selections.candidate].some(s => s.artifacts.length > LIMIT || s.artifacts.some(a => a.content.length > 1_000_000))) { overLimit.push(scope); return; }
    const [before, after] = [await arms.baseline.analyze(selections.baseline), await arms.candidate.analyze(selections.candidate)];
    const predicted = check.predict(arms.baseline, selections.baseline, before);
    const violations = check.judge ? check.judge(arms.baseline, selections.baseline, before, after, predicted) : judgeScope(check, before, after, predicted);
    if (files) {
      const [b, c] = [invalidEvidence(before, files), invalidEvidence(after, files)];
      invalid.baseline += b.length; invalid.candidate += c.length;
      violations.push(...c.map(e => `7: invalid evidence ${e}`));
    }
    results.push({ scope, changed: movesOf(check, before, after), before: before.summary.score, after: after.summary.score, violations });
  };
  const both = <T>(read: (engine: Engine) => T) => ({ baseline: read(arms.baseline), candidate: read(arms.candidate) });
  // Calibration fixtures: each root, then each of its features, read by each arm's own discovery.
  const manifest = JSON.parse(await readFile(join(repository, 'fixtures/calibration/manifest.json'), 'utf8')) as { cases: { id: string; root: string }[] };
  for (const entry of manifest.cases) {
    const root = join(repository, 'fixtures/calibration', entry.root);
    const sets = { baseline: await arms.baseline.discoverWorkspace(root), candidate: await arms.candidate.discoverWorkspace(root) };
    await compare(`calibration/${entry.id}`, sets);
    for (const feature of arms.baseline.listFeatures(sets.baseline.artifacts)) {
      await compare(`calibration/${entry.id}#${feature.id}`, { baseline: arms.baseline.selectFeature(sets.baseline, feature.id), candidate: arms.candidate.selectFeature(sets.candidate, feature.id) });
    }
  }
  // Golden sets: the same documents, classified by each arm.
  const { goldenSets } = await import('../../tests/golden-support.js');
  for (const set of await goldenSets()) {
    await compare(`golden/${set.name}`, both(engine => ({ name: set.name, artifacts: set.artifacts.map(a => engine.classifyArtifact(a.path, a.content)) })));
  }
  const roots = { read: 0, unreadable: [] as { id: string; error: string }[] };
  const calibration = results.length;
  if (values.roots) {
    for (const root of rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')))) {
      if (root.restricted) throw new Error('Restricted roots are not supported: the detail names paths.');
      let snap: ReturnType<typeof snapshot>;
      const dropped: string[] = [];
      try { snap = snapshot(root, dropped); } catch (error) { roots.unreadable.push({ id: root.id, error: error instanceof Error ? error.message.split('\n')[0] : String(error) }); continue; }
      roots.read++;
      oversized.push(...dropped.map(path => `${root.id}#${path}`));
      const discovered = (engine: Engine) => ({ name: root.id, artifacts: [...snap.files.keys()].filter(p => engine.isSpecCandidate(p, true) && !excludedPath(p)).map(p => engine.classifyArtifact(p, snap.files.get(p)!)) });
      const sets = both(discovered);
      for (const feature of arms.baseline.listFeatures(sets.baseline.artifacts)) {
        await compare(`${root.id}#${feature.id}`, { baseline: arms.baseline.selectFeature(sets.baseline, feature.id), candidate: arms.candidate.selectFeature(sets.candidate, feature.id) }, snap.files);
      }
    }
  }
  const report = { kind: `${check.id}-scopes`, revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION },
    calibrationAndGolden: calibration, roots, overLimit, invalidEvidence: invalid, ...summarize(results), results };
  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + '\n');
  const { results: _r, ...printed } = report;
  console.log(JSON.stringify(printed, null, 2));
  process.exitCode = !results.length || report.violations.length || roots.unreadable.length ? 1 : 0;
  // H367 (#367): its gate 4 also reads the unreadable roots, the scopes over the limit and the files over 1 MB; the printed report does not change.
  return { ...report, oversized };
}

/** Whether the file is the process entry point, compared as real paths. */
export const isMain = (url: string) => Boolean(process.argv[1]) && fileURLToPath(url) === realpathSync(process.argv[1]);
