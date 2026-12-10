/**
 * H172 (#172, rubric `epic-heuristic-2`) score judge, frozen with docs/precision-h172.md before the final run: whether a
 * candidate assessment differs from the baseline only as the rubric change predicts. Prediction (P1): statuses, evidence,
 * findings, traceability, decisions and artifacts are unchanged; (P2) each dimension score is the judge's own copy of the
 * levels formula applied to the baseline statuses; (P3) the total is their sum and `reachable` follows the same formula
 * with every applicable practice at its best catalog status. Anything else that differs is a violation.
 *
 *   h172-judge.ts --baseline <ref> [--candidate <ref>] [--out <file.json>]
 *
 * Scopes: every root of fixtures/calibration and each of its features, and every golden set (tests/golden-support.ts).
 * A violation, a run that judged nothing or a comparison of an engine with itself fails the run.
 */
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DIMENSIONS } from '../../src/core/catalog.js';
import type { Assessment, Status } from '../../src/core/types.js';

// ---- The levels formula, the judge's own copy (frozen) -----------------------------------------------------------
/** Tenths of a dimension score: `2 × s / n` while `s < n`, then `2 + v / n`; null with an unknown or no applicable practice. */
export function predictedTenths(statuses: readonly Status[]): number | null {
  const rows = statuses.filter(status => status !== 'not_applicable');
  if (!rows.length || rows.includes('unknown')) return null;
  const n = rows.length;
  const s = rows.filter(status => status === 'supported' || status === 'partial').length;
  const v = rows.filter(status => status === 'supported').length;
  return s < n ? Math.round(20 * s / n) : 20 + Math.round(10 * v / n);
}
/** The five catalog practices with a deterministic check (`supportable`), frozen with the pre-registration; a later check passes its own set to `judge`. */
export const SUPPORTABLE = new Set(['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);

/** Everything P1 holds constant: the assessment without versions, time and the scored fields. */
function constant(a: Assessment) {
  const { engineVersion: _e, rubricVersion: _r, createdAt: _c, dimensions, summary, ...rest } = a;
  const { score: _s, reachable: _x, ...counts } = summary;
  return { ...rest, dimensions: dimensions.map(({ score: _d, ...d }) => d), summary: counts };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The violations of P1–P3 for one scope; empty when the candidate differs only as predicted. */
export function judge(before: Assessment, after: Assessment, supportable: ReadonlySet<string> = SUPPORTABLE): string[] {
  const violations: string[] = [];
  if (!same(constant(before), constant(after))) violations.push('P1: an unscored field changed');
  if (after.dimensions.length !== DIMENSIONS.length) violations.push(`P2: ${after.dimensions.length} dimensions, not ${DIMENSIONS.length}`);
  const tenths: (number | null)[] = [];
  for (const d of after.dimensions) {
    const want = predictedTenths(before.practices.filter(p => p.dimension === d.id).map(p => p.status));
    tenths.push(want);
    if ((want === null ? null : want / 10) !== d.score) violations.push(`P2: dimension ${d.id} ${d.score} (predicted ${want === null ? null : want / 10})`);
  }
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.score !== total) violations.push(`P3: total ${after.summary.score} (predicted ${total})`);
  const best = after.dimensions.map(d => predictedTenths(before.practices.filter(p => p.dimension === d.id && p.status !== 'not_applicable')
    .map(p => supportable.has(p.id) ? 'supported' : 'partial')));
  const reachable = best.every(t => t !== null) ? best.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.reachable !== reachable) violations.push(`P3: reachable ${after.summary.reachable} (predicted ${reachable})`);
  return violations;
}

export interface ScopeResult { scope: string; before: number | null; after: number | null; dimensionsChanged: number; violations: string[] }

/** Counts for the record: changed totals, direction, distinct totals and the extremes on each side. */
export function summarize(results: readonly ScopeResult[]) {
  const totals = (side: 'before' | 'after') => results.map(r => r[side]).filter((t): t is number => t !== null).sort((x, y) => x - y);
  const stats = (side: 'before' | 'after') => {
    const t = totals(side);
    return { scored: t.length, distinct: new Set(t).size, median: t.length ? (t.length % 2 ? t[(t.length - 1) / 2] : (t[t.length / 2 - 1] + t[t.length / 2]) / 2) : null, max: t.at(-1) ?? null };
  };
  const changed = results.filter(r => r.before !== r.after);
  return {
    scopes: results.length, totalsChanged: changed.length, raised: changed.filter(r => r.before !== null && r.after !== null && r.after > r.before).length,
    lowered: changed.filter(r => r.before !== null && r.after !== null && r.after < r.before).length,
    dimensionsChanged: results.reduce((n, r) => n + r.dimensionsChanged, 0), before: stats('before'), after: stats('after'),
    violations: results.flatMap(r => r.violations.map(v => `${r.scope}: ${v}`)),
  };
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { values } = parseArgs({ options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, out: { type: 'string' } } });
  if (!values.baseline) throw new Error('Use: h172-judge.ts --baseline <ref> [--candidate <ref>] [--out <file.json>]');
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  if (revisions.baseline === revisions.candidate) throw new Error('The baseline and the candidate are the same revision.');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h172-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  if (arms.baseline.RUBRIC_VERSION === arms.candidate.RUBRIC_VERSION) throw new Error('Both revisions use the same rubric.');
  const results: ScopeResult[] = [];
  const compare = async (scope: string, read: (engine: typeof arms.baseline) => Promise<Parameters<typeof arms.baseline.analyze>[0]>) => {
    const [before, after] = [await arms.baseline.analyze(await read(arms.baseline)), await arms.candidate.analyze(await read(arms.candidate))];
    results.push({ scope, before: before.summary.score, after: after.summary.score,
      dimensionsChanged: after.dimensions.filter((d, i) => d.score !== before.dimensions[i]?.score).length, violations: judge(before, after) });
  };
  // Calibration fixtures: each root, then each of its features, read by each arm's own discovery.
  const manifest = JSON.parse(await readFile(join(repository, 'fixtures/calibration/manifest.json'), 'utf8')) as { cases: { id: string; root: string }[] };
  for (const entry of manifest.cases) {
    const root = join(repository, 'fixtures/calibration', entry.root);
    await compare(`calibration/${entry.id}`, engine => engine.discoverWorkspace(root));
    const set = await arms.baseline.discoverWorkspace(root);
    for (const feature of arms.baseline.listFeatures(set.artifacts)) {
      await compare(`calibration/${entry.id}#${feature.id}`, async engine => engine.selectFeature(await engine.discoverWorkspace(root), feature.id));
    }
  }
  // Golden sets: the same documents, classified by each arm.
  const { goldenSets } = await import('../../tests/golden-support.js');
  for (const set of await goldenSets()) {
    await compare(`golden/${set.name}`, async engine => ({ name: set.name, artifacts: set.artifacts.map(a => engine.classifyArtifact(a.path, a.content)) }));
  }
  const report = { kind: 'h172-scores', revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION },
    rubrics: { baseline: arms.baseline.RUBRIC_VERSION, candidate: arms.candidate.RUBRIC_VERSION }, ...summarize(results), results };
  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + '\n');
  const { results: _r, ...printed } = report;
  console.log(JSON.stringify(printed, null, 2));
  process.exit(!results.length || report.violations.length ? 1 : 0);
}
