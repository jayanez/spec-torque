import { dimensionScore, totalOf } from '../../src/core/analyze.js';
import { DIMENSIONS } from '../../src/core/catalog.js';
import { render } from '../../src/core/i18n.js';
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

/** The practices with a deterministic check up to engine 0.1.31 (#172): the set `epic-heuristic-1` and the first `epic-heuristic-2` were defined with. */
export const SUPPORTABLE_0_1_31 = new Set(['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);
/** `a` re-scored under `epic-heuristic-1`: dimension scores, total, reachable maximum and rubric version; nothing else changes. */
export function asRubric1(a: Assessment): Assessment {
  const applicable = a.practices.filter(p => p.status !== 'not_applicable');
  const dimensions = a.dimensions.map(d => {
    const rows = applicable.filter(p => p.dimension === d.id);
    return { ...d, score: !rows.length || rows.some(p => p.status === 'unknown') ? null : rubric1Score(rows.map(p => p.status)) };
  });
  const best = DIMENSIONS.map(([id]) => applicable.filter(p => p.dimension === id).map(p => SUPPORTABLE_0_1_31.has(p.id) ? 'supported' as const : 'partial' as const));
  const reachable = best.some(rows => !rows.length) ? null : best.reduce((n, rows) => n + rubric1Score(rows), 0);
  const score = dimensions.every(d => d.score !== null) ? dimensions.reduce((n, d) => n + (d.score ?? 0), 0) : null;
  return { ...a, rubricVersion: RUBRIC_1, dimensions, summary: { ...a.summary, score, reachable } };
}

/** The practices with a deterministic check up to engine 0.1.32 (#217, H217a): the five of #172 and the two trace directions. */
export const SUPPORTABLE_0_1_32 = new Set([...SUPPORTABLE_0_1_31, 'C1.3', 'C2.3']);
/**
 * `a` with the practices `lifted` `partial` again where a later check made them `supported` (the reason of a signal), the dimension
 * scores, total, reachable maximum (over `supportable`) and summary counts re-computed under the rubric the assessment names
 * (`epic-heuristic-2`). A judge pre-registered before a check compares an older engine with this checkout through it, so only its
 * own hypothesis is judged.
 */
function asBefore(a: Assessment, lifted: readonly string[], supportable: ReadonlySet<string>): Assessment {
  if (a.rubricVersion !== RUBRIC_2) throw new Error(`The judges re-score epic-heuristic-2 here, not ${JSON.stringify(a.rubricVersion)}`);
  // H366 (Amendment H366-3), H429: a lifted C1.3 that is `partial` with the reason of 0.1.38 or 0.1.40 read `reason.signals-found` before it too.
  const practices = a.practices.map(p => lifted.includes(p.id) && (p.status === 'supported' || p.reasonCode === 'reason.unrecognized-requirements' || p.reasonCode === 'reason.uncited-success-criteria')
    ? { ...p, status: 'partial' as const, reasonCode: 'reason.signals-found' as const, reasonParams: {}, reason: render('en', 'reason.signals-found') } : p);
  const applicable = practices.filter(p => p.status !== 'not_applicable');
  const dimensions = a.dimensions.map(d => {
    const rows = applicable.filter(p => p.dimension === d.id);
    return { ...d, score: !rows.length || rows.some(p => p.status === 'unknown') ? null : dimensionScore(rows.map(p => p.status)) };
  });
  const best = DIMENSIONS.map(([id]) => applicable.filter(p => p.dimension === id).map(p => supportable.has(p.id) ? 'supported' as const : 'partial' as const));
  const reachable = best.some(rows => !rows.length) ? null : totalOf(best.map(dimensionScore));
  const score = dimensions.every(d => d.score !== null) ? totalOf(dimensions.map(d => d.score ?? 0)) : null;
  const count = (status: string) => practices.filter(p => p.status === status).length;
  return { ...a, practices, dimensions, summary: { ...a.summary, score, reachable, supported: count('supported'), partial: count('partial') } };
}
/** #217 (H217a, engine 0.1.32): `a` as engine 0.1.31 read it: the trace checks and every later check are `partial` again. */
export const asBefore217a = (a: Assessment) => asBefore(a, ['C1.3', 'C2.3', 'C2.2', 'I1.1', 'C1.1', 'C2.1'], SUPPORTABLE_0_1_31);
/** #217 (H217b, engine 0.1.33): `a` as engine 0.1.32 read it: C2.2 and every later check are `partial` again. */
export const asBefore217b = (a: Assessment) => asBefore(a, ['C2.2', 'I1.1', 'C1.1', 'C2.1'], SUPPORTABLE_0_1_32);
/** The practices with a deterministic check up to engine 0.1.33 (#217, H217b): C2.2 joins the earlier seven. */
export const SUPPORTABLE_0_1_33 = new Set([...SUPPORTABLE_0_1_32, 'C2.2']);
/** #217 (H217c, engine 0.1.34): `a` as engine 0.1.33 read it: I1.1 and every later check are `partial` again. */
export const asBefore217c = (a: Assessment) => asBefore(a, ['I1.1', 'C1.1', 'C2.1'], SUPPORTABLE_0_1_33);
/** The practices with a deterministic check up to engine 0.1.34 (#217, H217c): I1.1 joins the earlier eight. */
export const SUPPORTABLE_0_1_34 = new Set([...SUPPORTABLE_0_1_33, 'I1.1']);
/** #217 (H217d, engine 0.1.35): `a` as engine 0.1.34 read it: C1.1 and every later check are `partial` again. */
export const asBefore217d = (a: Assessment) => asBefore(a, ['C1.1', 'C2.1'], SUPPORTABLE_0_1_34);
/** The practices with a deterministic check up to engine 0.1.35 (#217, H217d): C1.1 joins the earlier nine. */
export const SUPPORTABLE_0_1_35 = new Set([...SUPPORTABLE_0_1_34, 'C1.1']);
/** #217 (H217e, engine 0.1.36): `a` as engine 0.1.35 read it: C2.1 is `partial` again. */
export const asBefore217e = (a: Assessment) => asBefore(a, ['C2.1'], SUPPORTABLE_0_1_35);
