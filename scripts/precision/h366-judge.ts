/**
 * H366 (#366, follow-up to H217a) judge, frozen with docs/precision-h366.md before the candidate: C1.3 (requirements are reached
 * by tasks) is no longer `supported` while the specification defines a requirement whose ID is outside the recognized families, and
 * then says so in its reason; nothing else moves. The judge reads the specification documents with its own code:
 *
 *   unrecognized  a line of an active specification document, outside fences, that is a heading or would be admitted as a
 *                 requirement (a normative modal or an FR, NFR or REQ ID, in a document whose lines count for requirements), that
 *                 is not an indented continuation of the item or paragraph above it, and whose defining position (after a heading
 *                 marker, a list marker, a checkbox and bold or code markup) holds an ID-shaped token (`PERF-1`, `SEC-1`, `NF-2.1`)
 *                 outside FR, NFR, REQ, R, RF and RNF, followed by a separator (`:`, or a dash followed by a space or tab).
 *                 Amendment H366-3: a recognized family behind a hyphen-joined namespace (`VPC-REQ-01`) is recognized.
 *
 * C1.3 in the candidate: `partial` where the baseline says `supported` and some ID is unrecognized, otherwise the baseline status.
 * Its reason: `reason.unrecognized-requirements` with `count` and `ids` (the first five, sorted) where the candidate is not
 * `supported`, the baseline had a signal (`partial`, or `supported`) and some ID is unrecognized; `reason.check-satisfied` where
 * it is `supported`; otherwise the baseline reason. Scores follow the formula and may fall, by C1.3 only (harness: h217.ts).
 *
 *   node --import tsx scripts/precision/h366-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import { DIMENSIONS } from '../../src/core/catalog.js';
import { render } from '../../src/core/i18n.js';
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { predictedTenths } from './h172-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

// ---- The judge's own reading of a specification document ------------------------------------------------------------
const fence = /^\s*(?:```|~~~)/;
const heading = /^\s*#{1,6}[ \t]/;
const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/iu;
const recognizedMention = /\b(?:FR|NFR|REQ)-\d+\b/i;
const position = /^\s*(?:#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|`)?[ \t]*/;
const token = /^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+(?:\.\d+)*)(?:\*\*|__|`)?[ \t]*(?::|[-–—][ \t])/;
// Amendment H366-3: the family at the start, or after a hyphen-joined namespace at the end of the token.
const recognized = /^(?:FR|NFR|REQ|R|RF|RNF)-\d|-(?:FR|NFR|REQ|R|RF|RNF)-\d+(?:\.\d+)*$/i;

/** The unrecognized requirement IDs one specification document defines, upper-cased, in line order; `all`: its lines count for requirements. */
export function unrecognizedIds(content: string, all = true): string[] {
  const ids: string[] = [];
  let fenced = false, continuable = false;
  for (const text of content.split(/\r?\n/)) {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    const textLine = !fenced && !run && text.trim() !== '' && !thematicBreak.test(text);
    const continuation = continuable && textLine && !blockStart.test(text);
    continuable = textLine && !closedBlock.test(text);
    if (fenced || run || (continuation && /^\s/.test(text))) continue;
    const isHeading = heading.test(text);
    // Admission, as far as a line led by an unrecognized ID can meet it: a modal or an FR, NFR or REQ ID anywhere on the line.
    const admitted = all && !/^\s*(?:#|>)/.test(text) && (modal.test(text.normalize('NFC')) || recognizedMention.test(text));
    if (!isHeading && !admitted) continue;
    const id = token.exec(text.slice(position.exec(text)![0].length))?.[1];
    if (id && !recognized.test(id)) ids.push(id.toUpperCase());
  }
  return ids;
}

/** The unrecognized IDs of a scope with one feature: unique, sorted by code point. */
export function scopeUnrecognized(engine: Parameters<Check['predict']>[0], selection: Selection): string[] {
  const ids = selection.artifacts.filter(a => a.role === 'spec' && !a.archived).flatMap(a => unrecognizedIds(a.content, engine.lineScope(a.path) === 'all'));
  return [...new Set(ids)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

/** C1.3 in the candidate, from the baseline status and the documents of a scope. */
export function predictC13(engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C1.3')!.status;
  return { 'C1.3': status === 'supported' && scopeUnrecognized(engine, selection).length ? 'partial' : status };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The violations of P1–P3 for one scope (H366): as h217.ts, but the only move is C1.3 supported → partial, the reason is predicted, and a fall by C1.3 is allowed. */
export function judgeC13(engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment, after: Assessment, predicted: Record<string, Status>): string[] {
  const violations: string[] = [];
  const v = (text: string) => violations.push(text);
  const stable = (a: Assessment) => ({ artifacts: a.artifacts, findings: a.findings, traceability: a.traceability, decisions: a.decisions, id: a.id, name: a.name,
    dimensions: a.dimensions.map(({ score: _s, ...d }) => d) });
  if (!same(stable(before), stable(after))) v('P1: artifacts, findings, traceability, decisions or dimension shape changed');
  if (after.practices.length !== before.practices.length) v(`P1: ${after.practices.length} practices, not ${before.practices.length}`);
  const was = new Map(before.practices.map(p => [p.id, p]));
  for (const p of after.practices) {
    const q = was.get(p.id);
    if (!q) { v(`P1: practice ${p.id} is new`); continue; }
    if (p.id !== 'C1.3') { if (!same(p, q)) v(`P1: practice ${p.id} changed`); continue; }
    if (!same({ ...p, status: 0, reason: 0, reasonCode: 0, reasonParams: 0 }, { ...q, status: 0, reason: 0, reasonCode: 0, reasonParams: 0 })) v('P1: C1.3 evidence, title or suggestion changed');
    if (p.status !== predicted['C1.3']) v(`P2: C1.3 ${p.status} (predicted ${predicted['C1.3']}, baseline ${q.status})`);
    if (q.status !== p.status && !(q.status === 'supported' && p.status === 'partial')) v(`P2: C1.3 ${q.status} → ${p.status}`);
    const ids = scopeUnrecognized(engine, selection);
    const signal = q.status === 'partial' || q.status === 'supported';
    // Amendment H366-3: the params and the English text are judged with the code, as judgeScope's P1 judged them.
    if (p.status === 'supported') {
      if (p.reasonCode !== 'reason.check-satisfied' || !same(p.reasonParams, {}) || p.reason !== render('en', 'reason.check-satisfied')) v(`P2: C1.3 reason ${p.reasonCode} ${JSON.stringify(p.reasonParams)}`);
    } else if (signal && ids.length) {
      const params = { count: ids.length, ids: ids.slice(0, 5).join(', ') };
      if (p.reasonCode !== 'reason.unrecognized-requirements' || !same(p.reasonParams, params) || p.reason !== render('en', 'reason.unrecognized-requirements', params)) v(`P2: C1.3 reason ${p.reasonCode} ${JSON.stringify(p.reasonParams)} (predicted ${ids.length}: ${params.ids})`);
    } else if (!same([p.reasonCode, p.reasonParams, p.reason], [q.reasonCode, q.reasonParams, q.reason])) v(`P2: C1.3 reason ${p.reasonCode}`);
  }
  // P3: the scores follow from the candidate's statuses; a dimension or the total may fall only where C1.3 fell.
  const fell = was.get('C1.3')?.status === 'supported' && after.practices.find(p => p.id === 'C1.3')?.status === 'partial';
  const tenths: (number | null)[] = [];
  for (const d of after.dimensions) {
    const want = predictedTenths(after.practices.filter(p => p.dimension === d.id).map(p => p.status));
    tenths.push(want);
    if ((want === null ? null : want / 10) !== d.score) v(`P3: dimension ${d.id} ${d.score} (predicted ${want === null ? null : want / 10})`);
    const old = before.dimensions.find(x => x.id === d.id)?.score;
    if (old !== null && old !== undefined && (d.score === null || d.score < old) && !(fell && d.id === 'C1')) v(`P3: dimension ${d.id} fell ${old} → ${d.score}`);
  }
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.score !== total) v(`P3: total ${after.summary.score} (predicted ${total})`);
  if (before.summary.score !== null && (after.summary.score === null || after.summary.score < before.summary.score) && !fell) v(`P3: total fell ${before.summary.score} → ${after.summary.score}`);
  const best = after.dimensions.map(d => predictedTenths(after.practices.filter(p => p.dimension === d.id && p.status !== 'not_applicable')
    .map(p => check.supportable.has(p.id) ? 'supported' : 'partial')));
  const reachable = best.every(t => t !== null) ? best.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.reachable !== reachable) v(`P3: reachable ${after.summary.reachable} (predicted ${reachable})`);
  if (after.dimensions.length !== DIMENSIONS.length) v(`P3: ${after.dimensions.length} dimensions`);
  for (const key of ['maximum', 'assessedDimensions'] as const) if (after.summary[key] !== before.summary[key]) v(`P3: summary.${key} ${after.summary[key]}`);
  for (const status of ['supported', 'partial', 'missing', 'unknown'] as const) {
    if (after.summary[status] !== after.practices.filter(p => p.status === status).length) v(`P3: summary.${status} ${after.summary[status]}`);
  }
  return violations;
}

/** Every supportable practice at engine 0.1.37: the five of #172 and the six practices the checks of #217 verify. H366 adds none. */
export const SUPPORTABLE_0_1_37 = new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2', 'I1.1', 'C1.1', 'C2.1']);
export const check: Check = { id: 'h366', targets: ['C1.3'], supportable: SUPPORTABLE_0_1_37, predict: predictC13,
  judge: (engine, selection, before, after, predicted) => judgeC13(engine, selection, before, after, predicted) };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h366-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
