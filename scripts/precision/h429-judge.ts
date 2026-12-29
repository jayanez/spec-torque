/**
 * H429 (#429, follow-up to H366 and H366a) judge, frozen with docs/precision-h429.md before the candidate: a success criterion
 * `SC-<digits>` with a normative modal is a unit of C1.3 that a tasks document must cite; one without a modal neither counts nor
 * blocks; nothing else moves.
 *
 * It runs once against each of two baselines and predicts C1.3 exactly from either, with its own reading of the documents:
 *
 *   0.1.37 (B366, before H366)  the upper bound: C1.3 may only fall, so no scope has more credit than before H366;
 *   0.1.39 (B429)               the lower bound: C1.3 may only rise, so nothing supported today is lost.
 *
 * Units, modals and unrecognized IDs come from the H366a judge's reader (no engine pattern); `definitionsIn` and `traceability` of the
 * baseline engine say whether every recognized requirement is reached, as in the H217a judge; the citations of `SC-` IDs, with their
 * ranges, are scanned here by hand.
 *
 *   node --import tsx scripts/precision/h429-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import { DIMENSIONS } from '../../src/core/catalog.js';
import { render } from '../../src/core/i18n.js';
import type { Assessment, Status } from '../../src/core/types.js';
import { predictedTenths } from './h172-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';
import { predictTrace } from './h217a-judge.js';
import { SUPPORTABLE_0_1_37 } from './h366-judge.js';
import { hasModal, leadingUnrecognizedId, scopeUnrecognized, unitsOf } from './h366a-judge.js';

type Engine = Parameters<Check['predict']>[0];
const digit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
const wordChar = (c: string | undefined) => c !== undefined && /[A-Za-z0-9_]/.test(c);
/** `SC-` and digits only: `SC-1.2` and `SC-AUTH-1` stay unrecognized IDs. */
export const isCriterion = (id: string) => id.startsWith('SC-') && id.length > 3 && [...id.slice(3)].every(digit);
const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);

/** The success criteria with a normative modal in one specification document whose lines count for requirements, in line order. */
export function criteriaIn(content: string): string[] {
  return unitsOf(content).flatMap(({ lines }) => {
    const id = leadingUnrecognizedId(lines[0]);
    return id && isCriterion(id) && hasModal(lines.map(l => l.trim()).join(' ')) ? [id] : [];
  });
}

/** The digits at `at`, or ''. */
const number = (text: string, at: number) => { let end = at; while (digit(text[end])) end++; return text.slice(at, end); };
const gap = (text: string, at: number) => { while (text[at] === ' ' || text[at] === '\t') at++; return at; };
const prefixed = (text: string, at: number) => text.slice(at, at + 3).toUpperCase() === 'SC-' ? number(text, at + 3) : '';
/** A range that starts with the ID ending at `end`: its second number, whether it repeats the prefix, and where it ends. */
function rangeAfter(text: string, end: number): { high: string; bare: boolean; end: number } | undefined {
  const start = gap(text, end), spaced = start > end;
  const word = /^(?:to|a)[ \t]/i.exec(text.slice(start, start + 3))?.[0].length;
  const mark = text.startsWith('..', start) ? 2 : text[start] === '–' || text[start] === '-' ? 1 : 0;
  if (!(spaced && word) && !mark) return undefined;
  const next = gap(text, start + (mark || word!));
  let high = prefixed(text, next), stop = next + 3 + high.length;
  const bare = !high;
  if (bare) {
    if (!mark || text[start] === '-') return undefined;
    high = number(text, next); stop = next + high.length;
  }
  if (!high || wordChar(text[stop]) || text[stop] === '-' || (text[stop] === '.' && digit(text[stop + 1]))) return undefined;
  return { high, bare, end: stop };
}
/** The success criteria a line names, upper-cased: each ID at word boundaries, and every ID a range covers (H173a: fewer than 200 apart, at most 200 a line for the criteria alone). */
export function citedCriteria(text: string): string[] {
  const ids: string[] = [];
  let left = 200;
  for (let at = 0; at < text.length; at++) {
    const low = wordChar(text[at - 1]) ? '' : prefixed(text, at);
    if (!low) continue;
    const end = at + 3 + low.length;
    const range = text[at - 1] === '-' ? undefined : rangeAfter(text, end);
    if (range) {
      const span = BigInt(range.high) - BigInt(low);
      if (!(range.bare && range.high.length !== low.length) && span > 0n && span < 200n && span < BigInt(left)) {
        left -= Number(span) + 1;
        for (let n = BigInt(low); n < BigInt(range.high); n++) ids.push('SC-' + String(n).padStart(low.length, '0'));
        ids.push('SC-' + range.high);
        at = range.end - 1;
        continue;
      }
      // Not expanded: the IDs written in it still count, and it is read whole, so its second ID starts no other range.
      ids.push('SC-' + low);
      if (!range.bare) ids.push('SC-' + range.high);
      at = range.end - 1;
      continue;
    }
    if (!wordChar(text[end])) ids.push('SC-' + low);
    at = end - 1;
  }
  return ids;
}

/** What one scope with one feature holds: its criteria, those no tasks line cites, and the unrecognized IDs that remain. */
export function readScope(engine: Engine, selection: Selection) {
  const active = selection.artifacts.filter(a => !a.archived);
  const specs = active.filter(a => a.role === 'spec' && engine.lineScope(a.path) === 'all');
  const criteria = sorted(specs.flatMap(a => criteriaIn(a.content)));
  // Only the tasks documents of the feature that defines the criteria, as for a requirement.
  const features = new Set(specs.map(a => a.featureId));
  const cited = new Set(active.filter(a => a.role === 'tasks' && features.has(a.featureId)).flatMap(a => a.content.split('\n').flatMap(citedCriteria)));
  const named = scopeUnrecognized(engine, selection);
  return { criteria, uncited: criteria.filter(id => !cited.has(id)), named, unrecognized: named.filter(id => !isCriterion(id)) };
}

/** C1.3 in the candidate, from either baseline: every recognized requirement is reached, no ID is unrecognized and no criterion is uncited. */
export function predictC13(engine: Engine, selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C1.3')!.status;
  if (status !== 'partial' && status !== 'supported') return { 'C1.3': status };
  const { unrecognized, uncited } = readScope(engine, selection);
  const reached = predictTrace(engine, selection, before)['C1.3'] === 'supported';
  return { 'C1.3': reached && !unrecognized.length && !uncited.length ? 'supported' : 'partial' };
}

export const UNCITED = 'reason.uncited-success-criteria';
const TEXT = (count: number, ids: string) => `Success criteria with a normative modal that no task cites: ${count} (up to five shown: ${ids}). Cite them in the tasks that meet or verify them.`;
/** Measurements beyond the harness's: scopes with a signal by the reason the candidate gives, and what let one rise. */
export const power = { baselineReadingsChecked: 0, withCriteria: 0, uncitedReason: 0, reasonOnly: 0, statusKept: 0, roseAllCited: 0, roseNoCriterion: 0, fell: 0 };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The violations of J0 and P1–P4 for one scope. */
export function judgeH429(engine: Engine, selection: Selection, before: Assessment, after: Assessment, predicted: Record<string, Status>): string[] {
  const violations: string[] = [];
  const v = (text: string) => violations.push(text);
  const direction = before.engineVersion === '0.1.37' ? 'down' : before.engineVersion === '0.1.39' ? 'up' : undefined;
  if (!direction) throw new Error(`H429 is judged against engine 0.1.37 or 0.1.39, not ${before.engineVersion}`);
  if (after.engineVersion !== '0.1.40') v(`P1: the candidate is engine ${after.engineVersion}, not 0.1.40`);
  // P1: nothing but C1.3's status and reason moves.
  const stable = (a: Assessment) => ({ artifacts: a.artifacts, findings: a.findings, traceability: a.traceability, decisions: a.decisions, id: a.id, name: a.name,
    schemaVersion: a.schemaVersion, rubricVersion: a.rubricVersion, dimensions: a.dimensions.map(({ score: _s, ...d }) => d) });
  if (!same(stable(before), stable(after))) v('P1: schema, rubric, artifacts, findings, traceability, decisions or dimension shape changed');
  if (!same(before.practices.map(p => p.id), after.practices.map(p => p.id))) v('P1: the practices or their order changed');
  before.practices.forEach((p, i) => { if (p.id !== 'C1.3' && !same(p, after.practices[i])) v(`P1: practice ${p.id} changed`); });
  const [q, p] = [before, after].map(a => a.practices.find(x => x.id === 'C1.3')!);
  const rest = (x: typeof p) => ({ ...x, status: 0, reason: 0, reasonCode: 0, reasonParams: 0 });
  if (!same(rest(p), rest(q))) v('P1: C1.3 evidence, title or suggestion changed');
  // P2: the exact status and reason.
  if (p.status !== predicted['C1.3']) v(`P2: C1.3 ${p.status} (predicted ${predicted['C1.3']}, baseline ${q.status})`);
  const signal = q.status === 'partial' || q.status === 'supported';
  const scope = readScope(engine, selection);
  const listed = (ids: string[]) => ({ count: ids.length, ids: ids.slice(0, 5).join(', ') });
  const said = (code: 'reason.check-satisfied' | 'reason.signals-found' | 'reason.unrecognized-requirements', params = {}) => [code, params, render('en', code, params)];
  // J0: the reader names exactly the IDs 0.1.39 names in its reason.
  if (signal && direction === 'up') {
    power.baselineReadingsChecked++;
    const code = scope.named.length ? 'reason.unrecognized-requirements' : q.status === 'supported' ? 'reason.check-satisfied' : 'reason.signals-found';
    if (q.reasonCode !== code || !same(q.reasonParams, scope.named.length ? listed(scope.named) : {})) v(`J0: the baseline says ${q.reasonCode} ${JSON.stringify(q.reasonParams)}, the judge reads ${scope.named.length}: ${scope.named.slice(0, 5).join(', ')}`);
  }
  const uncited = listed(scope.uncited);
  const want = !signal ? [q.reasonCode, q.reasonParams, q.reason]
    : predicted['C1.3'] === 'supported' ? said('reason.check-satisfied')
      : scope.unrecognized.length ? said('reason.unrecognized-requirements', listed(scope.unrecognized))
        : scope.uncited.length ? [UNCITED, uncited, TEXT(uncited.count, uncited.ids)] : said('reason.signals-found');
  if (!same([p.reasonCode, p.reasonParams, p.reason], want)) v(`P2: C1.3 reason ${p.reasonCode} ${JSON.stringify(p.reasonParams)} (predicted ${JSON.stringify(want.slice(0, 2))})`);
  // P3: the bound this baseline stands for.
  const moved = q.status !== p.status;
  if (moved && !(direction === 'down' ? q.status === 'supported' && p.status === 'partial' : q.status === 'partial' && p.status === 'supported')) v(`P3: C1.3 ${q.status} → ${p.status} against ${before.engineVersion}`);
  const bounded = (name: string, was: number | null | undefined, now: number | null) => {
    if (was === now) return;
    if (!moved || (name !== 'C1' && name !== 'total') || was == null || now === null || (direction === 'down' ? now > was : now < was)) v(`P3: ${name} moved ${was} → ${now}`);
  };
  after.dimensions.forEach((d, i) => bounded(d.id, before.dimensions[i]?.score, d.score));
  bounded('total', before.summary.score, after.summary.score);
  // P4: the scores and counts follow the statuses.
  const tenths = after.dimensions.map(d => predictedTenths(after.practices.filter(x => x.dimension === d.id).map(x => x.status)));
  after.dimensions.forEach((d, i) => { const score = tenths[i] === null ? null : tenths[i]! / 10; if (d.score !== score) v(`P4: dimension ${d.id} ${d.score} (predicted ${score})`); });
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.score !== total) v(`P4: total ${after.summary.score} (predicted ${total})`);
  if (after.dimensions.length !== DIMENSIONS.length) v(`P4: ${after.dimensions.length} dimensions`);
  for (const key of ['maximum', 'assessedDimensions', 'reachable', 'notApplicable'] as const) if (after.summary[key] !== before.summary[key]) v(`P4: summary.${key} ${after.summary[key]}`);
  for (const status of ['supported', 'partial', 'missing', 'unknown'] as const) {
    if (after.summary[status] !== after.practices.filter(x => x.status === status).length) v(`P4: summary.${status} ${after.summary[status]}`);
  }
  if (signal) {
    if (scope.criteria.length) power.withCriteria++;
    if (p.reasonCode === UNCITED as string) power.uncitedReason++;
    if (!moved && p.reasonCode !== q.reasonCode) power.reasonOnly++;
    if (!moved) power.statusKept++;
    else if (p.status === 'partial') power.fell++;
    else if (scope.criteria.length) power.roseAllCited++;
    else power.roseNoCriterion++;
  }
  return violations;
}

export const check: Check = { id: 'h429', targets: ['C1.3'], supportable: SUPPORTABLE_0_1_37, predict: predictC13, judge: judgeH429 };

if (isMain(import.meta.url)) {
  await runCheck(check, 'Use: h429-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
  console.log(JSON.stringify({ kind: 'h429-power', ...power }, null, 2));
}
