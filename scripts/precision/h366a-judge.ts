/**
 * H366a (#366, follow-up to H366) judge, frozen with docs/precision-h366a.md before the candidate: when the engine decides whether
 * a line led by an unrecognized ID is a requirement, it reads the normative modal over the line's whole unit (the line and the
 * indented continuations directly after it), not over the line alone; nothing else moves.
 *
 * The judge has its own reader. It does not copy the engine's patterns: it splits a document into units first, scans the ID by
 * hand and looks modals up word by word. The same reader without the unit rule (`unit: false`) must reproduce what the baseline
 * engine (H366, 0.1.38) names in its reason, so the reader itself is checked on every scope where the baseline shows its IDs (J0).
 *
 * C1.3 in the candidate: `partial` where the baseline says `supported` and some ID is unrecognized, otherwise the baseline status.
 * Its reason: `reason.unrecognized-requirements` with `count` and `ids` (the first five, sorted) where the baseline had a signal
 * (`partial` or `supported`) and some ID is unrecognized; otherwise the baseline reason. Scores follow the formula and may fall, by
 * C1.3 only (harness: h217.ts). Besides the harness's report, the judge prints the power the harness does not count: the scopes
 * where only the reason changed, and the families of the newly read IDs. Amendment H366a-2 (after H366-3): a recognized family behind a
 * hyphen-joined namespace (`VPC-REQ-01`) is recognized, and the English text of the reason is judged with its code and params.
 * Amendment H366a-3: P1 also judges the schema and rubric versions, and P3 `summary.notApplicable`. The reader's block starts, scenario steps and
 * FR/NFR/REQ mentions follow the engine's closely, so it cannot show a line both misread (HTML comments, a line that starts with `>=`).
 *
 *   node --import tsx scripts/precision/h366a-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import { DIMENSIONS } from '../../src/core/catalog.js';
import { render } from '../../src/core/i18n.js';
import type { Assessment, Status } from '../../src/core/types.js';
import { predictedTenths } from './h172-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';
import { SUPPORTABLE_0_1_37 } from './h366-judge.js';

type Engine = Parameters<Check['predict']>[0];

// ---- The judge's own reading of a specification document ------------------------------------------------------------
type Kind = 'blank' | 'fence' | 'break' | 'heading' | 'closed' | 'item' | 'text';
const isGap = (c: string | undefined) => c === ' ' || c === '\t';
/** What a line outside a fence is, from its first characters. `closed` cannot be continued (a table row, a quote, HTML). */
function kindOf(text: string): Kind {
  const t = text.trimStart();
  if (!t) return 'blank';
  if (t.startsWith('```') || t.startsWith('~~~')) return 'fence';
  const bare = [...t].filter(c => !isGap(c));
  if (bare.length >= 3 && bare.every(c => '-*_='.includes(c))) return 'break';
  if ('|><'.includes(t[0])) return 'closed';
  let n = 0;
  while (t[n] === '#') n++;
  if (n >= 1 && n <= 6 && (n === t.length || isGap(t[n]))) return n === t.length ? 'closed' : 'heading';
  n = 0;
  if ('-*+'.includes(t[0])) n = 1;
  else {
    while (t[n] >= '0' && t[n] <= '9') n++;
    n = n && (t[n] === '.' || t[n] === ')') ? n + 1 : 0;
  }
  return n && (n === t.length || isGap(t[n])) ? 'item' : 'text';
}
/** A leading line and the indented lines that continue it. */
export interface Unit { kind: Kind; lines: string[] }
/** Every line outside fences leads a unit, unless it is an indented text line right after an item or a text line. */
export function unitsOf(content: string): Unit[] {
  const units: Unit[] = [];
  let fenced = false, previous: Kind = 'blank';
  for (const text of content.split('\n').map(l => l.endsWith('\r') ? l.slice(0, -1) : l)) {
    const kind = kindOf(text);
    if (kind === 'fence') fenced = !fenced;
    if (fenced || kind === 'fence') { previous = 'fence'; continue; }
    if (kind === 'text' && text !== text.trimStart() && (previous === 'item' || previous === 'text')) units[units.length - 1].lines.push(text);
    else units.push({ kind, lines: [text] });
    previous = kind;
  }
  return units;
}

const MODALS = new Set(['must', 'shall', 'should', 'may', 'deberían', 'debería', 'deberán', 'deberá', 'deben', 'debe', 'pueden', 'puede']);
const QUOTES: Record<string, string> = { '`': '`', '"': '"', "'": "'", '“': '”', '‘': '’' };
/** The text after an optionally quoted month name at the start of `text`, or undefined when none of the names is there. */
function afterMonth(text: string, names: string[]): string | undefined {
  const close = QUOTES[text[0]] ?? '', open = close ? 1 : 0;
  for (const name of names) if (text.startsWith(name + close, open)) return text.slice(open + name.length + close.length);
  return undefined;
}
/** Whether the word at `at` is the month: a date (`May 2026.`, `May 3 is`), `in May`, or between April and June in a list. */
function isMonth(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 30), at), after = text.slice(at + 3, at + 43);
  if (text.slice(at, at + 3) === 'May') {
    if (/(?:^|[^\p{L}\p{N}\p{M}_])(?:[Ii]n|[Dd]uring|[Ss]ince|[Uu]ntil|[Oo]f)[ \t]+$/u.test(before)) return true;
    if (/^[ \t]+(?:\d{4}|(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?)(?:[,.]|[ \t]+(?:is|was)(?![A-Za-z0-9_]))/.test(after)) return true;
  }
  // `April, May, June`: walk the three items from the first one.
  const start = Math.max(before.toLowerCase().lastIndexOf('apr'), 0);
  const list = (before.slice(start) + text.slice(at, at + 43)).toLowerCase();
  const quoted = QUOTES[before[start - 1]] ? before[start - 1] : '';
  if (!list.startsWith('apr')) return false;
  let rest: string | undefined = quoted + list;
  for (const names of [['april', 'apr'], ['may'], ['june', 'jun']]) {
    rest = afterMonth(rest, names);
    if (rest === undefined) return false;
    if (names[0].startsWith('jun')) return !/^[\p{L}\p{N}\p{M}_]/u.test(rest);
    if (!/^[ \t]*,/.test(rest)) return false;
    rest = rest.slice(rest.indexOf(',') + 1).replace(/^[ \t]+/, '');
  }
  return false;
}
/** Whether a text has a normative modal as a whole word, the month of May aside. */
export function hasModal(raw: string): boolean {
  const text = raw.normalize('NFC');
  for (const word of text.matchAll(/[\p{L}\p{N}\p{M}_]+/gu)) {
    const name = word[0].toLowerCase();
    if (MODALS.has(name) && !(name === 'may' && isMonth(text, word.index))) return true;
  }
  return false;
}
const RECOGNIZED = new Set(['FR', 'NFR', 'REQ', 'R', 'RF', 'RNF']);
const digits = (s: string) => s !== '' && [...s].every(c => c >= '0' && c <= '9');
const isUpper = (c: string | undefined) => c !== undefined && c >= 'A' && c <= 'Z';
/** The unrecognized ID in a line's defining position: the markup is peeled off one part at a time, then the token is read by hand. */
export function leadingUnrecognizedId(text: string): string | undefined {
  let t = text.trimStart();
  const drop = (n: number) => { while (isGap(t[n])) n++; t = t.slice(n); };
  if (kindOf(t) === 'heading') drop(t.length - t.replace(/^#+/, '').length);
  const marker = /^(?:[-*+]|\d+[.)])(?=[ \t])/.exec(t);
  if (marker) drop(marker[0].length);
  if (/^\[[ xX]\][ \t]/.test(t)) drop(3);
  if (t.startsWith('**') || t.startsWith('__')) drop(2);
  else if (t[0] === '`') drop(1);
  let end = 0;
  while (end < t.length && (t[end] === '-' || t[end] === '.' || digits(t[end]) || isUpper(t[end]))) end++;
  // `PERF-1- text`: the last hyphen is the separator.
  if (t[end - 1] === '-' && isGap(t[end])) end--;
  const id = t.slice(0, end), parts = id.split('-'), number = parts.pop()!;
  if (!parts.length || !number.split('.').every(digits) || !isUpper(parts[0][0]) || parts.some(p => p === '' || p.includes('.'))) return undefined;
  // Recognized: the family comes first, or (Amendment H366a-2) last before the number, behind a namespace.
  if ((RECOGNIZED.has(parts[0]) && digits((parts[1] ?? number)[0])) || RECOGNIZED.has(parts.at(-1)!)) return undefined;
  let rest = t.slice(end);
  if (rest.startsWith('**') || rest.startsWith('__')) rest = rest.slice(2);
  else if (rest[0] === '`') rest = rest.slice(1);
  rest = rest.replace(/^[ \t]+/, '');
  return rest[0] === ':' || (['-', '–', '—'].includes(rest[0]) && isGap(rest[1])) ? id : undefined;
}

/**
 * The unrecognized requirement IDs one specification document defines, in line order. `all`: its lines count for requirements.
 * `unit`: the modal is read over the unit (H366a); without it, over the leading line alone (H366).
 */
export function unrecognizedIds(content: string, all = true, unit = true): string[] {
  const ids: string[] = [];
  for (const { kind, lines } of unitsOf(content)) {
    const id = leadingUnrecognizedId(lines[0]);
    if (!id) continue;
    // A scenario step needs a modal; any other line is also admitted by an FR, NFR or REQ ID on the leading line itself (H366 R1).
    const step = /^(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)\b/i.test(lines[0].trimStart());
    const mention = !step && /\b(?:FR|NFR|REQ)-\d+\b/i.test(lines[0]);
    if (kind === 'heading' || (all && (mention || hasModal(lines[0]) || (unit && hasModal(lines.map(l => l.trim()).join(' ')))))) ids.push(id);
  }
  return ids;
}

/** The unrecognized IDs of a scope with one feature: unique, sorted by code point. */
export function scopeUnrecognized(engine: Engine, selection: Selection, unit = true): string[] {
  const ids = selection.artifacts.filter(a => a.role === 'spec' && !a.archived).flatMap(a => unrecognizedIds(a.content, engine.lineScope(a.path) === 'all', unit));
  return [...new Set(ids)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

/** C1.3 in the candidate, from the baseline status and the documents of a scope. */
export function predictC13(engine: Engine, selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C1.3')!.status;
  return { 'C1.3': status === 'supported' && scopeUnrecognized(engine, selection).length ? 'partial' : status };
}

/** The power the harness does not report: what changed in C1.3 beyond its status, and the families of the newly read IDs. */
export const power = { statusMoved: 0, reasonOnly: 0, listGrown: 0, baselineReadingsChecked: 0, newIds: 0, idsByFamily: {} as Record<string, number>, scopesByFamily: {} as Record<string, number> };
const UNRECOGNIZED = 'reason.unrecognized-requirements';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const paramsOf = (ids: string[]) => ({ count: ids.length, ids: ids.slice(0, 5).join(', ') });

/** The violations of J0 and P1–P3 for one scope. */
export function judgeH366a(engine: Engine, selection: Selection, before: Assessment, after: Assessment, predicted: Record<string, Status>): string[] {
  const violations: string[] = [];
  const v = (text: string) => violations.push(text);
  const stable = (a: Assessment) => ({ artifacts: a.artifacts, findings: a.findings, traceability: a.traceability, decisions: a.decisions, id: a.id, name: a.name,
    schemaVersion: a.schemaVersion, rubricVersion: a.rubricVersion, dimensions: a.dimensions.map(({ score: _s, ...d }) => d) });
  if (!same(stable(before), stable(after))) v('P1: schema, rubric, artifacts, findings, traceability, decisions or dimension shape changed');
  if (!same(before.practices.map(p => p.id), after.practices.map(p => p.id))) v('P1: the practices or their order changed');
  before.practices.forEach((p, i) => { if (p.id !== 'C1.3' && !same(p, after.practices[i])) v(`P1: practice ${p.id} changed`); });
  const [q, p] = [before, after].map(a => a.practices.find(x => x.id === 'C1.3')!);
  const rest = (x: typeof p) => ({ ...x, status: 0, reason: 0, reasonCode: 0, reasonParams: 0 });
  if (!same(rest(p), rest(q))) v('P1: C1.3 evidence, title or suggestion changed');
  const ids = scopeUnrecognized(engine, selection), was = scopeUnrecognized(engine, selection, false);
  // J0: the reader without the unit rule names what the baseline names.
  const signal = q.status === 'partial' || q.status === 'supported';
  if (signal) {
    power.baselineReadingsChecked++;
    if (was.length ? q.reasonCode !== UNRECOGNIZED || !same(q.reasonParams, paramsOf(was)) : q.reasonCode === UNRECOGNIZED) v(`J0: the baseline names ${JSON.stringify(q.reasonParams)}, the judge reads ${was.length}: ${was.slice(0, 5).join(', ')}`);
  }
  if (p.status !== predicted['C1.3']) v(`P2: C1.3 ${p.status} (predicted ${predicted['C1.3']}, baseline ${q.status})`);
  const fell = q.status === 'supported' && p.status === 'partial';
  if (q.status !== p.status && !fell) v(`P2: C1.3 ${q.status} → ${p.status}`);
  if (signal && ids.length) {
    if (p.reasonCode !== UNRECOGNIZED || !same(p.reasonParams, paramsOf(ids)) || p.reason !== render('en', UNRECOGNIZED, paramsOf(ids))) v(`P2: C1.3 reason ${p.reasonCode} ${JSON.stringify(p.reasonParams)} (predicted ${ids.length}: ${ids.slice(0, 5).join(', ')})`);
  } else if (!same([p.reasonCode, p.reasonParams, p.reason], [q.reasonCode, q.reasonParams, q.reason])) v(`P2: C1.3 reason ${p.reasonCode}`);
  if (fell) power.statusMoved++;
  else if (p.reasonCode !== q.reasonCode) power.reasonOnly++;
  else if (!same(p.reasonParams, q.reasonParams)) power.listGrown++;
  if (signal) {
    const added = ids.filter(id => !was.includes(id)).map(id => id.replace(/-\d.*$/, ''));
    power.newIds += added.length;
    for (const f of added) power.idsByFamily[f] = (power.idsByFamily[f] ?? 0) + 1;
    for (const f of new Set(added)) power.scopesByFamily[f] = (power.scopesByFamily[f] ?? 0) + 1;
  }
  // P3: the scores follow from the candidate's statuses; only C1 and the total may fall, and only where C1.3 fell.
  const tenths = after.dimensions.map(d => predictedTenths(after.practices.filter(x => x.dimension === d.id).map(x => x.status)));
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  after.dimensions.forEach((d, i) => {
    const want = tenths[i] === null ? null : tenths[i]! / 10, old = before.dimensions[i]?.score;
    if (d.score !== want) v(`P3: dimension ${d.id} ${d.score} (predicted ${want})`);
    if (d.score !== old && !(fell && d.id === 'C1' && d.score !== null && old !== null && d.score < old)) v(`P3: dimension ${d.id} moved ${old} → ${d.score}`);
  });
  if (after.dimensions.length !== DIMENSIONS.length) v(`P3: ${after.dimensions.length} dimensions`);
  if (after.summary.score !== total) v(`P3: total ${after.summary.score} (predicted ${total})`);
  const [oldTotal, newTotal] = [before.summary.score, after.summary.score];
  if (newTotal !== oldTotal && !(fell && newTotal !== null && oldTotal !== null && newTotal < oldTotal)) v(`P3: total moved ${oldTotal} → ${newTotal}`);
  for (const key of ['maximum', 'assessedDimensions', 'reachable', 'notApplicable'] as const) if (after.summary[key] !== before.summary[key]) v(`P3: summary.${key} ${after.summary[key]}`);
  for (const status of ['supported', 'partial', 'missing', 'unknown'] as const) {
    if (after.summary[status] !== after.practices.filter(x => x.status === status).length) v(`P3: summary.${status} ${after.summary[status]}`);
  }
  return violations;
}

/** The supportable set does not change after engine 0.1.37. */
export const check: Check = { id: 'h366a', targets: ['C1.3'], supportable: SUPPORTABLE_0_1_37, predict: predictC13, judge: judgeH366a };

if (isMain(import.meta.url)) {
  await runCheck(check, 'Use: h366a-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
  console.log(JSON.stringify({ kind: 'h366a-power', ...power }, null, 2));
}
