import { dimensionScore } from '../../src/core/analyze.js';
import { DIMENSIONS, PRACTICES } from '../../src/core/catalog.js';
import type { Assessment, Status } from '../../src/core/types.js';

/**
 * #172: the judges were pre-registered under rubric `epic-heuristic-1`. They recompute a dimension under the rubric its
 * assessment names, and a candidate from a later rubric is re-scored under `epic-heuristic-1` before a judge compares it
 * with a baseline, so a rubric change alone is no violation of a hypothesis about statuses, findings and references.
 */
export const RUBRIC_1 = 'epic-heuristic-1';
const RUBRIC_2 = 'epic-heuristic-2';
/** A judge scores a record only under a rubric it knows: a later one is a new pre-registration, not a silent fallback. */
function known(rubric: string): void {
  if (rubric !== RUBRIC_1 && rubric !== RUBRIC_2) throw new Error(`The judges score epic-heuristic-1 and epic-heuristic-2, not ${JSON.stringify(rubric)}`);
}
const credit = (status: Status) => status === 'supported' ? 1 : status === 'partial' ? 0.5 : 0;
/** `epic-heuristic-1`, frozen: `round(3 × mean)` with supported 1, partial 0.5 and missing 0. */
const rubric1Score = (statuses: readonly Status[]) => Math.round(3 * statuses.reduce((n, status) => n + credit(status), 0) / statuses.length);

/** A dimension's score under `rubric`, from its applicable statuses (none unknown). */
export function scoreUnder(rubric: string, statuses: readonly Status[]): number {
  known(rubric);
  if (!statuses.length) throw new Error('A dimension with no applicable practice has no score');
  return rubric === RUBRIC_1 ? rubric1Score(statuses) : dimensionScore(statuses);
}
/** The total of dimension scores under `rubric`: tenths from `epic-heuristic-2` on. */
export function totalUnder(rubric: string, scores: readonly number[]): number {
  known(rubric);
  return rubric === RUBRIC_1 ? scores.reduce((n, score) => n + score, 0) : scores.reduce((n, score) => n + Math.round(score * 10), 0) / 10;
}

/** `a` re-scored under `epic-heuristic-1`: dimension scores, total, reachable maximum and rubric version; nothing else changes. */
export function asRubric1(a: Assessment): Assessment {
  const applicable = a.practices.filter(p => p.status !== 'not_applicable');
  const dimensions = a.dimensions.map(d => {
    const rows = applicable.filter(p => p.dimension === d.id);
    return { ...d, score: !rows.length || rows.some(p => p.status === 'unknown') ? null : rubric1Score(rows.map(p => p.status)) };
  });
  const supportable = new Set(PRACTICES.filter(p => p.supportable).map(p => p.id));
  const best = DIMENSIONS.map(([id]) => applicable.filter(p => p.dimension === id).map(p => supportable.has(p.id) ? 'supported' as const : 'partial' as const));
  const reachable = best.some(rows => !rows.length) ? null : best.reduce((n, rows) => n + rubric1Score(rows), 0);
  const score = dimensions.every(d => d.score !== null) ? dimensions.reduce((n, d) => n + (d.score ?? 0), 0) : null;
  return { ...a, rubricVersion: RUBRIC_1, dimensions, summary: { ...a.summary, score, reachable } };
}
