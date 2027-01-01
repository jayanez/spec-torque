/**
 * H367 (#367) judge, frozen with docs/precision-h367.md before the candidate: in a feature under `.kiro/specs/`, the numbered acceptance
 * criteria of `requirements.md` and the `_Requirements: …_` annotations of `tasks.md` are read by C1.3 and C2.3; nothing else moves.
 *
 * The judge has its own reading of R1 to R5, scanned by hand, and predicts status, reason code, params, English text and evidence of both
 * practices (R6 to R9), with amendments A1 and A2. From the baseline engine it takes the definitions (`definitionsIn`), the references and their resolution
 * (`traceability`) and `lineScope`; unrecognized IDs and uncited success criteria come from the H429 judge's reader and the H217a task
 * items from its judge. The same prediction without the Kiro reading must reproduce what the baseline says (J0).
 *
 *   node --import tsx scripts/precision/h367-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DIMENSIONS } from '../../src/core/catalog.js';
import { render } from '../../src/core/i18n.js';
import type { Assessment, Evidence, MessageParams, Status } from '../../src/core/types.js';
import { repository } from './engines.js';
import { predictedTenths } from './h172-judge.js';
import { invalidEvidence } from './h187-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';
import { taskItems } from './h217a-judge.js';
import { SUPPORTABLE_0_1_37 } from './h366-judge.js';
import { hasModal } from './h366a-judge.js';
import { readScope } from './h429-judge.js';

type Engine = Parameters<Check['predict']>[0];
type Artifact = Selection['artifacts'][number];

// ---- Characters ------------------------------------------------------------------------------------------------------
const digit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
const gap = (c: string | undefined) => c === ' ' || c === '\t';
const upper = (c: string | undefined) => c !== undefined && c >= 'A' && c <= 'Z';
const wordChar = (c: string | undefined) => c !== undefined && (digit(c) || upper(c) || (c >= 'a' && c <= 'z') || c === '_');
const skipGaps = (text: string, at: number) => { while (gap(text[at])) at++; return at; };
const digitsAt = (text: string, at: number) => { let end = at; while (digit(text[end])) end++; return text.slice(at, end); };
/** A number as written, without leading zeros. */
const plain = (n: string) => { let at = 0; while (at < n.length - 1 && n[at] === '0') at++; return n.slice(at); };
const byNumber = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
const byId = (a: string, b: string) => { const [n, k] = a.split('.'), [m, j] = b.split('.'); return byNumber(n, m) || byNumber(k, j); };
const byCode = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

// ---- Lines -----------------------------------------------------------------------------------------------------------
/** `column`: where the item's text starts (A1, indentation drift). */
interface Item { indent: number; column: number; ordered: boolean; number: string; rest: string }
/** `fenced`: in a fenced block, fence runs included. */
interface Line { text: string; fenced: boolean; blank: boolean; rule: boolean; level: number; heading: string; item: Item | undefined }
const isRule = (t: string) => { const marks = [...t].filter(c => !gap(c)); return marks.length >= 3 && marks.every(c => '-*_='.includes(c)); };
function headingOf(t: string): { level: number; text: string } | undefined {
  let level = 0;
  while (t[level] === '#') level++;
  if (level < 1 || level > 6 || !gap(t[level])) return undefined;
  let text = t.slice(skipGaps(t, level)).trimEnd();
  // Closing `#` marks, set off by a space or tab, are no part of the text.
  let end = text.length;
  while (text[end - 1] === '#') end--;
  if (end < text.length && (end === 0 || gap(text[end - 1]))) text = text.slice(0, end).trimEnd();
  return { level, text };
}
function itemOf(text: string): Item | undefined {
  let at = 0, indent = 0;
  for (; gap(text[at]); at++) indent += text[at] === '\t' ? 4 : 1;
  const number = digitsAt(text, at);
  let after: number;
  if (number) { if (text[at + number.length] !== '.' && text[at + number.length] !== ')') return undefined; after = at + number.length + 1; }
  else if ('-*+'.includes(text[at] ?? ' ')) after = at + 1;
  else return undefined;
  if (after < text.length && !gap(text[after])) return undefined;
  const start = skipGaps(text, after);
  let column = indent + after - at;
  for (const c of text.slice(after, start)) column += c === '\t' ? 4 : 1;
  return { indent, column: start > after ? column : column + 1, ordered: number !== '', number, rest: text.slice(start) };
}
export function linesOf(content: string): Line[] {
  let open = false;
  return content.split('\n').map(raw => {
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw, t = text.trimStart();
    const run = t.startsWith('```') || t.startsWith('~~~');
    if (run) open = !open;
    const fenced = open || run, rule = !fenced && isRule(t);
    const head = fenced ? undefined : headingOf(t);
    return { text, fenced, blank: t === '', rule, level: head?.level ?? 0, heading: head?.text ?? '', item: fenced || rule ? undefined : itemOf(text) };
  });
}

// ---- R2: requirements and criteria -----------------------------------------------------------------------------------
/** The number of a requirement heading's text, or undefined. */
export function requirementNumber(text: string): string | undefined {
  const word = ['requirement', 'requisito', 'requerimiento'].find(w => text.slice(0, w.length).toLowerCase() === w);
  if (!word || text[word.length] !== ' ') return undefined;
  let at = word.length;
  while (text[at] === ' ') at++;
  const number = digitsAt(text, at);
  if (!number) return undefined;
  const next = text[at + number.length];
  const ends = next === undefined || [' ', '\t', ':', '–', '—', '-'].includes(next) || (next === '.' && !digit(text[at + number.length + 1]));
  return ends ? plain(number) : undefined;
}
const CRITERIA = ['acceptance criteria', 'acceptance criterion', 'criterios de aceptación', 'criterios de aceptacion', 'criterio de aceptación', 'criterio de aceptacion'];
export const isCriteriaHeading = (text: string) => { const t = text.normalize('NFC').toLowerCase(); return CRITERIA.includes(t.endsWith(':') ? t.slice(0, -1) : t); };

export interface Criterion { line: number; id: string }
export interface Requirement { n: string; criteria: number; definitions: number; bad: boolean }
/** A criteria heading that no requirement heading holds (A1), named by the nearest heading above it of a higher level, or by its own text. */
export interface Orphan { name: string; line: number; bad: boolean }
/** The heading form of a numbered list that no requirement or criteria heading names (A1, power only). */
function formOf(heading: string | undefined): string {
  if (heading === undefined) return 'no heading';
  const t = heading.toLowerCase();
  return /^\W*(requirement|requisito|requerimiento)/u.test(t) ? 'another requirement form' : /criteri/u.test(t) ? 'another criteria form' : /^\W*\d/u.test(t) ? 'numbered heading' : 'other heading';
}
/** The criteria and requirement headings of one `requirements.md`; `defined`: its lines that are defining positions on the baseline. */
export function readRequirements(content: string, defined: ReadonlySet<number> = new Set()) {
  const criteria: Criterion[] = [], requirements: Requirement[] = [], orphans: Orphan[] = [], lists: string[] = [];
  let open: { level: number; requirement: Requirement }[] = [];
  let headings: { level: number; requirement: Requirement }[] = [];
  let outside: { level: number; orphan: Orphan }[] = [];
  let above: { level: number; text: string }[] = [];
  let current: { owner: Requirement; items: { line: number; item: Item }[] } | undefined;
  /** The text of the nearest heading when it is neither a requirement nor a criteria heading, and whether its list was counted. */
  let other: { text: string | undefined } | undefined = { text: undefined };
  let counted = false;
  /** The least text column of the earlier items under this heading: an item that reaches it is nested (A2). */
  let textColumn = Infinity;
  /** The nearest heading is a criteria heading that no requirement heading holds. */
  let ownOrphan = false;
  const flush = () => {
    if (!current) return;
    const { owner, items } = current;
    const least = Math.min(...items.map(i => i.item.indent));
    let column = Infinity;
    for (const { line, item } of items) {
      const criterion = item.ordered && item.indent === least && item.rest.trim() !== '';
      if (criterion) { criteria.push({ line, id: `${owner.n}.${plain(item.number)}` }); owner.criteria++; }
      // A1, A2: an ordered item above the least indentation that reaches no earlier item's text column is no sub-item.
      if (item.ordered && item.indent > least && item.indent < column) owner.bad = true;
      column = Math.min(column, item.column);
      // A2: the items of a criteria heading are judged there alone; no outer requirement or criteria heading is unread by them.
      if (!criterion && !defined.has(line) && item.indent === least) owner.bad = true;
    }
    current = undefined;
  };
  linesOf(content).forEach((line, index) => {
    const number = index + 1;
    if (line.fenced) return;
    if (line.level) {
      flush();
      open = open.filter(r => r.level < line.level);
      headings = headings.filter(h => h.level < line.level);
      outside = outside.filter(o => o.level < line.level);
      above = above.filter(h => h.level < line.level);
      const n = requirementNumber(line.heading);
      other = undefined;
      counted = false;
      textColumn = Infinity;
      ownOrphan = false;
      if (n !== undefined) {
        const requirement = { n, criteria: 0, definitions: 0, bad: false };
        requirements.push(requirement);
        open.push({ level: line.level, requirement });
      } else if (!isCriteriaHeading(line.heading)) other = { text: line.heading };
      else if (open.length) {
        const owner = open.at(-1)!.requirement;
        headings.push({ level: line.level, requirement: owner });
        current = { owner, items: [] };
      } else {
        const orphan = { name: above.at(-1)?.text ?? line.heading, line: number, bad: false };
        orphans.push(orphan);
        outside.push({ level: line.level, orphan });
        ownOrphan = true;
      }
      above.push({ level: line.level, text: line.heading });
    } else if (line.item) {
      const nested = line.item.indent >= textColumn;
      textColumn = Math.min(textColumn, line.item.column);
      if (current) current.items.push({ line: number, item: line.item });
      else if (!defined.has(number)) {
        for (const h of headings) h.requirement.bad = true;
        // A1, A2: a numbered item of a requirement's section, outside every criteria heading and nested under no item.
        if (line.item.ordered && !nested && !headings.length && !outside.length && open.length) open.at(-1)!.requirement.bad = true;
        // A2: among its own lines an item is this heading's alone; below a deeper heading of another kind, every one above it.
        for (const o of ownOrphan ? outside.slice(-1) : outside) o.orphan.bad = true;
      }
      if (line.item.ordered && other && !counted) { lists.push(formOf(other.text)); counted = true; }
    }
    if (defined.has(number) && open.length) open.at(-1)!.requirement.definitions++;
  });
  flush();
  return { criteria, requirements, orphans, lists };
}
export const unread = (r: Requirement) => r.bad || (!r.criteria && !r.definitions);

// ---- R4 and R5: annotations and their tasks ---------------------------------------------------------------------------
const FAMILIES = ['NFR', 'REQ', 'RNF', 'RF', 'FR', 'R'];
/** A recognized requirement ID that starts at `at`: a family, `-` and digits, at word boundaries, not a dotted sub-ID. */
function idAt(text: string, at: number): { prefix: string; number: string; end: number } | undefined {
  for (const family of FAMILIES) {
    if (text.slice(at, at + family.length).toUpperCase() !== family || text[at + family.length] !== '-') continue;
    const number = digitsAt(text, at + family.length + 1);
    const end = at + family.length + 1 + number.length;
    if (number && !wordChar(text[end]) && !(text[end] === '.' && digit(text[end + 1]))) return { prefix: text.slice(at, at + family.length + 1), number, end };
  }
  return undefined;
}
const idsIn = (text: string) => {
  const ids: { id: string; index: number }[] = [];
  for (let at = 0; at < text.length; at++) {
    if (wordChar(text[at - 1])) continue;
    const found = idAt(text, at);
    if (found) { ids.push({ id: (found.prefix + found.number).toUpperCase(), index: at }); at = found.end - 1; }
  }
  return ids;
};

/** An unindented line led by a requirement ID starts its own H5a unit. */
function idLed(text: string): boolean {
  const mark = text.startsWith('**') || text.startsWith('__') ? 2 : text[0] === '`' ? 1 : 0;
  const at = skipGaps(text, mark);
  return FAMILIES.some(f => {
    if (text.slice(at, at + f.length).toUpperCase() !== f || text[at + f.length] !== '-') return false;
    const n = digitsAt(text, at + f.length + 1), end = at + f.length + 1 + n.length;
    return n !== '' && !wordChar(text[end]) && !(text[end] === '.' && digit(text[end + 1]));
  });
}
const textLine = (l: Line) => !l.fenced && !l.blank && !l.rule;
const startsBlock = (l: Line) => { const t = l.text.trimStart(); return Boolean(l.level || itemOf(l.text) || '|><'.includes(t[0] ?? ' ') || /^#{1,6}$/.test(t) || t.startsWith('```') || t.startsWith('~~~')); };
/** A list item is a block start but can be continued; a heading, a table row, a quote, HTML and a fence cannot. */
const continuable = (l: Line) => { const t = l.text.trimStart(); return textLine(l) && !l.level && !'|><'.includes(t[0] ?? ' ') && !/^#{1,6}$/.test(t); };
const checkbox = (l: Line) => { if (!l.item) return false; const chars = [...l.item.rest.slice(0, 5)]; return chars[0] === '[' && chars[2] === ']' && [undefined, ' ', '\t', '*'].includes(chars[3]); };

export interface Annotation { line: number; body: string; item: number | undefined }
/** The body of an annotation line, or undefined. */
export function annotationBody(text: string): string | undefined {
  let t = text.trimStart();
  if ('-*+'.includes(t[0] ?? ' ') && gap(t[1])) t = t.slice(skipGaps(t, 1));
  let end = t.length;
  while (t[end - 1] === ' ') end--;
  t = t.slice(0, end);
  const head = ['_requirements:', '_requisitos:', '_requerimientos:'].find(h => t.slice(0, h.length).toLowerCase() === h);
  if (!head || t.length <= head.length || !t.endsWith('_')) return undefined;
  const body = t.slice(head.length, -1);
  return body.includes('_') ? undefined : body;
}
/** The annotations of one `tasks.md` with the line of the checkbox item each belongs to (R5). */
export function annotationsIn(content: string): Annotation[] {
  const lines = linesOf(content);
  const unit: number[] = [], continuation: boolean[] = [];
  lines.forEach((l, i) => {
    continuation[i] = i > 0 && continuable(lines[i - 1]) && textLine(l) && !startsBlock(l) && !(!gap(l.text[0]) && idLed(l.text));
    unit[i] = continuation[i] ? unit[i - 1] : i;
  });
  const indentOf = (text: string) => { let n = 0; for (let i = 0; gap(text[i]); i++) n += text[i] === '\t' ? 4 : 1; return n; };
  return lines.flatMap((l, i) => {
    const body = l.fenced ? undefined : annotationBody(l.text);
    if (body === undefined) return [];
    let item: number | undefined;
    if (continuation[i] && checkbox(lines[unit[i]])) item = unit[i] + 1;
    else {
      let depth = indentOf(l.text);
      for (let j = i - 1; j >= 0 && item === undefined; j--) {
        const above = lines[j];
        if (above.fenced || above.rule) continue;
        if (above.level) break;
        if (above.item) {
          if (above.item.indent >= depth) continue;
          depth = above.item.indent;
          if (checkbox(above)) item = j + 1;
        } else if (!above.blank && !gap(above.text[0]) && !continuation[j]) break;
      }
    }
    return [{ line: i + 1, body, item }];
  });
}

// ---- What a specification resolves and qualifies ----------------------------------------------------------------------
interface SpecIds { resolvable: Set<string>; own: Set<string> }
const isSpanish = (id: string) => id.startsWith('RF-') || id.startsWith('RNF-');
/** The namespace directly before the ID at `index`, when it is no first end of a range. */
function namespaceBefore(text: string, index: number): string | undefined {
  if (text[index - 1] !== '-') return undefined;
  let start = index - 1;
  while (start > 0 && /[\p{L}\p{N}_-]/u.test(text[start - 1])) start--;
  const name = text.slice(start, index - 1);
  return /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/.test(name) && !/(FR|NFR|REQ|R)-\d+$/i.test(name) ? name : undefined;
}
/** Whether a spec line is admitted as a requirement by the baseline, as far as resolution needs it. */
function admits(l: Line, engine: Engine, path: string): boolean {
  const t = l.text.trimStart();
  if (engine.lineScope(path) !== 'all' || l.fenced || t.startsWith('#') || t.startsWith('>')) return false;
  const step = /^([-*]\s*)?(GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)(?![A-Za-z0-9_])/i.test(t);
  if (hasModal(l.text)) return true;
  if (step) return false;
  if (idsIn(l.text).some(x => /^(FR|NFR|REQ)-/.test(x.id))) return true;
  const led = idsIn(l.text)[0];
  return Boolean(led && isSpanish(led.id) && /^\s*((#{1,6}|[-*+]|\d+[.)])[ \t]+)?(\[[ xX]\][ \t]+)?(\*\*|__|`)?[ \t]*$/.test(l.text.slice(0, led.index))
    && /\p{L}{3,}/u.test(l.text.slice(led.index + led.id.length).replace(/\b(FR|NFR|REQ|R|RF|RNF)-\d+\b/gi, ' ')));
}
function specIds(engine: Engine, artifacts: Artifact[], definitions: { feature: string; id: string }[]): SpecIds {
  const resolvable = new Set(definitions.map(d => `${d.feature}:${d.id}`)), own = new Set<string>();
  for (const a of artifacts.filter(x => x.role === 'spec' && !x.archived)) {
    for (const l of linesOf(a.content)) {
      const admitted = admits(l, engine, a.path);
      for (const { id, index } of idsIn(l.text)) {
        if (admitted || isSpanish(id)) resolvable.add(`${a.featureId}:${id}`);
        const namespace = (admitted || l.level) ? namespaceBefore(l.text, index) : undefined;
        if (namespace) own.add(`${a.featureId}:${isSpanish(id) ? 'es:' : ''}${namespace}`);
      }
    }
  }
  return { resolvable, own };
}

// ---- R4: the parts of one annotation ----------------------------------------------------------------------------------
/** A joiner of a range at `at`: `–`, `-` or `..` with optional spaces, or `to` or `a` between spaces. */
function joiner(text: string, at: number): { next: number; mark: string } | undefined {
  const start = skipGaps(text, at);
  const mark = text.startsWith('..', start) ? '..' : text[start] === '–' || text[start] === '-' ? text[start] : '';
  if (mark) return { next: skipGaps(text, start + mark.length), mark };
  if (start === at) return undefined;
  const word = ['to', 'a'].find(w => text.slice(start, start + w.length).toLowerCase() === w && gap(text[start + w.length]));
  return word ? { next: skipGaps(text, start + word.length), mark: 'word' } : undefined;
}
function criterionAt(text: string, at: number) {
  const n = digitsAt(text, at);
  if (!n || text[at + n.length] !== '.') return undefined;
  const k = digitsAt(text, at + n.length + 1);
  return k ? { n: plain(n), k: plain(k), end: at + n.length + 1 + k.length } : undefined;
}
/** A recognized ID with an optional qualifier and an optional range (the grammar the baseline expands). */
function element(text: string, at: number) {
  let qualifier: string | undefined, start = at;
  const spec = /^SPEC-(\d+)(?:['’]s)?[ \t]*(?:[/:#§][ \t]*)?/i.exec(text.slice(at));
  if (spec && idAt(text, at + spec[0].length)) { qualifier = `SPEC-${spec[1]}`; start = at + spec[0].length; }
  else {
    for (let dash = text.indexOf('-', at); dash >= 0 && !idAt(text, start); dash = text.indexOf('-', dash + 1)) {
      if (/\s/.test(text.slice(at, dash))) break;
      if (idAt(text, dash + 1) && /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/.test(text.slice(at, dash))) { qualifier = text.slice(at, dash); start = dash + 1; }
    }
  }
  const first = idAt(text, start);
  if (!first) return undefined;
  const one = { qualifier, low: first.number, high: undefined as string | undefined, prefix: first.prefix, end: first.end };
  const join = qualifier ? undefined : joiner(text, first.end);
  if (!join) return one;
  let high = '', end = join.next;
  if (text.slice(end, end + first.prefix.length).toUpperCase() === first.prefix.toUpperCase()) { high = digitsAt(text, end + first.prefix.length); end += first.prefix.length + high.length; }
  else if (join.mark === '..' || join.mark === '–') { high = digitsAt(text, end); end += high.length; if (high.length !== first.number.length) high = ''; }
  if (!high || wordChar(text[end]) || text[end] === '-' || (text[end] === '.' && digit(text[end + 1]))) return one;
  return { ...one, high, end };
}
const RECOGNIZED_START = /^(FR|NFR|REQ|R|RF|RNF)-\d/i, RECOGNIZED_END = /-(FR|NFR|REQ|R|RF|RNF)-\d+(\.\d+)*$/i;
/** An `SC-<digits>` or unrecognized (H366) ID at `at`: where it ends. */
function ignorableAt(text: string, at: number): number | undefined {
  const sc = /^SC-\d+/i.exec(text.slice(at))?.[0];
  const end = (n: number) => !wordChar(text[at + n]) && !(text[at + n] === '.' && digit(text[at + n + 1])) ? at + n : undefined;
  if (sc && end(sc.length) !== undefined) return end(sc.length);
  const token = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*-\d+(\.\d+)*/.exec(text.slice(at))?.[0];
  if (!token || RECOGNIZED_START.test(token) || RECOGNIZED_END.test(token)) return undefined;
  return end(token.length);
}

export type Form = 'whole-requirement' | 'all' | 'range' | 'missing-criterion' | 'ambiguous' | 'recognized-id' | 'no-task' | 'other';
export interface Read { unresolved: { part: string; form: Form }[]; native: string[]; ids: string[] }
export interface Context { criteria: Map<string, number>; specs: SpecIds; feature: string }
/**
 * The parts of one annotation (R4): the criteria and IDs it cites and its unresolved parts. `criteria`: how many items have each ID.
 */
export function readAnnotation(body: string, hasTask: boolean, context: Context): Read {
  const out: Read = { unresolved: [], native: [], ids: [] };
  const { criteria, specs, feature } = context;
  let nativeLeft = 200, idLeft = 200;
  const cite = (part: string, form: Form, ids: string[]) => {
    if (!hasTask) out.unresolved.push({ part, form: 'no-task' });
    else if (ids.length) out.native.push(...ids); else out.unresolved.push({ part, form });
  };
  const exists = (id: string) => criteria.get(id) === 1;
  for (const raw of body.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    // `N.k` and ranges of criteria.
    const first = criterionAt(part, 0);
    if (first && first.end === part.length) {
      const id = `${first.n}.${first.k}`;
      cite(part, criteria.has(id) ? 'ambiguous' : 'missing-criterion', exists(id) ? [id] : []);
      continue;
    }
    const join = first && joiner(part, first.end), last = join ? criterionAt(part, join.next) : undefined;
    if (first && last && last.end === part.length) {
      const span = BigInt(last.k) - BigInt(first.k);
      const ids = first.n === last.n && span > 0n && span < 200n && Number(span) + 1 <= nativeLeft
        ? Array.from({ length: Number(span) + 1 }, (_, i) => `${first.n}.${BigInt(first.k) + BigInt(i)}`) : [];
      const good = ids.length > 0 && ids.every(exists);
      if (good && hasTask) nativeLeft -= ids.length;
      cite(part, 'range', good ? ids : []);
      continue;
    }
    // Only recognized requirement IDs and their ranges, or only ignored IDs.
    const recognized: { ids: string[]; external: boolean }[] = [];
    let at = 0, ignored = 0, other = false;
    while (at < part.length && !other) {
      const found = element(part, at);
      let end: number | undefined;
      if (found) {
        const { prefix, low, high, qualifier } = found;
        const name = prefix.toUpperCase();
        let ids = [name + low];
        if (high !== undefined) {
          const span = BigInt(high) - BigInt(low);
          if (span > 0n && span < 200n && span < BigInt(idLeft)) {
            idLeft -= Number(span) + 1;
            ids = Array.from({ length: Number(span) }, (_, i) => name + String(BigInt(low) + BigInt(i)).padStart(low.length, '0'));
          }
          ids.push(name + high);
        }
        const number = /(?:^|\/)(\d+)-[^/]*$/.exec(feature)?.[1];
        const ownSpec = qualifier?.startsWith('SPEC-') && number !== undefined && Number(qualifier.slice(5)) === Number(number);
        const external = qualifier !== undefined && !ownSpec && !specs.own.has(`${feature}:${isSpanish(name) ? 'es:' : ''}${qualifier}`)
          && ids.every(id => !specs.resolvable.has(`${feature}:${id}`));
        recognized.push({ ids, external });
        end = found.end;
      } else {
        end = ignorableAt(part, at);
        if (end !== undefined) ignored++;
      }
      if (end === undefined || (end < part.length && !gap(part[end]))) other = true;
      else at = skipGaps(part, end);
    }
    const own = recognized.filter(r => !r.external), foreign = recognized.length - own.length;
    if (!other && !own.length) continue;
    if (!other && !ignored && !foreign) {
      let missed = false;
      for (const id of own.flatMap(r => r.ids)) {
        if (specs.resolvable.has(`${feature}:${id}`)) { if (hasTask) out.ids.push(id); }
        else missed = true;
      }
      if (!hasTask) out.unresolved.push({ part, form: 'no-task' });
      else if (missed) out.unresolved.push({ part, form: 'recognized-id' });
      continue;
    }
    const lower = part.toLowerCase();
    out.unresolved.push({ part, form: !hasTask ? 'no-task' : /^\d+$/.test(part) ? 'whole-requirement' : lower === 'all' || lower === 'todos' ? 'all' : 'other' });
  }
  return out;
}

// ---- R6 to R9: the prediction -----------------------------------------------------------------------------------------
export interface Reading { status: Status; reasonCode: string; reasonParams: MessageParams; reason: string; evidence: Evidence[] }
export interface Facts {
  nativeCriteria: number; annotations: number; unresolved: { part: string; form: Form }[]; unreadForms: string[]; unreadLines: Record<string, number>;
  resolution: string[]; nativeCited: boolean; otherLists: string[];
}
export interface Prediction { c13: Reading; c23: Reading; facts: Facts }

export const UNRESOLVED = 'reason.unresolved-kiro-references';
export const UNCITED = 'reason.uncited-kiro-criteria';
export const UNREAD = 'reason.unread-kiro-criteria';
const TEXT: Record<string, (count: number, ids: string) => string> = {
  [UNRESOLVED]: (count, ids) => `Kiro requirement references that resolve to no single criterion, or belong to no task: ${count} (up to five shown: ${ids}). Correct them in tasks.md.`,
  [UNCITED]: (count, ids) => `Acceptance criteria that no task cites: ${count} (up to five shown: ${ids}). Cite them in the tasks that implement them.`,
  [UNREAD]: (count, ids) => `Requirements whose acceptance criteria could not be read in full: ${count} (up to five shown: ${ids}). Number them under one Acceptance Criteria heading.`,
};
/** R9: the first five, each cut to 40 code points, with every other character than a letter, a digit, a space and `.-–_` shown as `?`. */
const shown = (value: string) => [...value].slice(0, 40).map(c => /[\p{L}\p{Nd} .\-–_]/u.test(c) ? c : '?').join('');
function reasonOf(code: string, values: string[] = []): Pick<Reading, 'reasonCode' | 'reasonParams' | 'reason'> {
  if (!values.length) return { reasonCode: code, reasonParams: {}, reason: render('en', code as 'reason.no-evidence') };
  const ids = values.slice(0, 5).map(v => TEXT[code] ? shown(v) : v).join(', ');
  return { reasonCode: code, reasonParams: { count: values.length, ids }, reason: TEXT[code]?.(values.length, ids) ?? render('en', code as 'reason.no-evidence', { count: values.length, ids }) };
}

const directly = (a: Artifact, name: string) => a.framework === 'kiro' && !a.archived && a.path.startsWith(a.featureId + '/') && a.path.slice(a.featureId.length + 1).toLowerCase() === name;

/** C1.3 and C2.3 of one scope. Without `kiro`, the baseline's own reading of the same facts (J0). */
export function readKiro(engine: Engine, selection: Selection, before: Assessment, kiro = true): Prediction {
  const active = selection.artifacts.filter(a => !a.archived);
  const byPath = new Map(active.map(a => [a.path, a]));
  const definitions = engine.definitionsIn(selection.artifacts).map(d => ({ ...d, feature: byPath.get(d.path)!.featureId }));
  const specs = specIds(engine, selection.artifacts, definitions);
  const facts: Facts = { nativeCriteria: 0, annotations: 0, unresolved: [], unreadForms: [], unreadLines: {}, resolution: [], nativeCited: false, otherLists: [] };
  // Baseline references from tasks documents, and its disagreements with the judge's own reading of what resolves.
  const references = before.traceability.filter(t => byPath.get(t.from)?.role === 'tasks');
  // Where the baseline read an ID somewhere in the feature, its resolution is the fact; the judge's own reading serves the others.
  for (const t of before.traceability) {
    const source = byPath.get(t.from);
    if (!source) continue;
    const key = `${source.featureId}:${t.to.toUpperCase()}`;
    if (specs.resolvable.has(key) !== t.resolved) facts.resolution.push(`${t.from}:${t.evidence.line} ${t.to}`);
    if (t.resolved) specs.resolvable.add(key); else specs.resolvable.delete(key);
  }
  const feature = (path: string) => byPath.get(path)!.featureId;
  const resolved = references.filter(t => t.resolved);

  // R2 and R3: criteria per feature, and the requirement headings not read in full.
  const items = new Map<string, Map<string, { path: string; line: number; defined: boolean }[]>>();
  const unreadNames = new Set<string>(), orphanNames = new Set<string>();
  for (const a of kiro ? active.filter(x => directly(x, 'requirements.md')) : []) {
    const defined = new Set(definitions.filter(d => d.path === a.path).map(d => d.line));
    const { criteria, requirements, orphans, lists } = readRequirements(a.content, defined);
    facts.otherLists.push(...lists);
    for (const o of orphans.filter(x => x.bad)) { orphanNames.add(o.name); facts.unreadForms.push('criteria heading outside a requirement'); }
    const map = items.get(a.featureId) ?? new Map();
    items.set(a.featureId, map);
    for (const c of criteria) map.set(c.id, [...map.get(c.id) ?? [], { path: a.path, line: c.line, defined: defined.has(c.line) }]);
    for (const r of requirements.filter(unread)) {
      unreadNames.add(r.n);
      facts.unreadForms.push(r.bad ? 'list item not read' : 'no criterion and no definition');
    }
  }

  // R4 and R5: the annotations.
  const cited = new Set<string>(), citedIds = new Set<string>(), citing = new Set<string>(), hitLines = new Set<string>();
  const unresolved: string[] = [];
  for (const a of kiro ? active.filter(x => x.role === 'tasks' && directly(x, 'tasks.md')) : []) {
    const counts = new Map([...items.get(a.featureId) ?? []].map(([id, list]) => [id, list.length]));
    for (const annotation of annotationsIn(a.content)) {
      facts.annotations++;
      const read = readAnnotation(annotation.body, annotation.item !== undefined, { criteria: counts, specs, feature: a.featureId });
      for (const u of read.unresolved) { unresolved.push(u.part); facts.unresolved.push(u); }
      for (const id of read.native) cited.add(`${a.featureId}:${id}`);
      if (read.native.length) facts.nativeCited = true;
      for (const id of read.ids) citedIds.add(`${a.featureId}:${id}`);
      if (read.native.length || read.ids.length) { hitLines.add(`${a.path}:${annotation.line}`); citing.add(`${a.path}:${annotation.item}`); }
    }
    for (const [i, line] of linesOf(a.content).entries()) {
      if (line.fenced || annotationBody(line.text) !== undefined) continue;
      const form = /\*\*Validates:\s*Requirements/i.test(line.text) ? 'Validates'
        : /(\*\*|__)\s*(requirements?|requisitos?|requerimientos?)\s*:?\s*(\*\*|__)\s*:?\s*\d/i.test(line.text) ? 'bold'
          : /(requirements|requisitos|requerimientos)\s*:/i.test(line.text) ? (checkbox(line) ? 'on the checkbox line' : /_(requirements|requisitos|requerimientos)\s*:/i.test(line.text) ? 'other underscores' : 'no underscores') : undefined;
      if (form) facts.unreadLines[form] = (facts.unreadLines[form] ?? 0) + 1;
    }
  }

  // R3: units.
  const nativeUnits: { key: string; id: string; reachable: boolean }[] = [];
  for (const [featureId, map] of items) for (const [id, list] of map) {
    const ambiguous = list.length > 1;
    if (list.some(i => !i.defined)) nativeUnits.push({ key: `${featureId}:${id}`, id, reachable: !ambiguous });
  }
  facts.nativeCriteria = [...items.values()].reduce((n, map) => n + map.size, 0);
  const uncitedNative = [...new Set(nativeUnits.filter(u => !u.reachable || !cited.has(u.key)).map(u => u.id))].sort(byId);
  const recognized = new Map<string, { path: string; line: number; feature: string }[]>();
  for (const d of definitions) recognized.set(`${d.feature}:${d.id}`, [...recognized.get(`${d.feature}:${d.id}`) ?? [], d]);
  const reachedByBaseline = new Set(resolved.map(t => `${feature(t.from)}:${t.to.toUpperCase()}`));
  const citedAt = new Set([...items].flatMap(([featureId, map]) => [...map].flatMap(([id, list]) => list.length === 1 && cited.has(`${featureId}:${id}`) ? [`${list[0].path}:${list[0].line}`] : [])));
  const reached = [...recognized].every(([key, lines]) => reachedByBaseline.has(key) || citedIds.has(key) || lines.every(l => citedAt.has(`${l.path}:${l.line}`)));

  // R6: hits, in the order of the lines.
  for (const t of references) hitLines.add(`${t.from}:${t.evidence.line}`);
  const hits: Evidence[] = active.filter(a => a.role === 'tasks').flatMap(a => a.content.split(/\r?\n/).flatMap((text, i) => hitLines.has(`${a.path}:${i + 1}`) ? [{ path: a.path, line: i + 1, text: text.slice(0, 300) }] : []));

  const scope = readScope(engine, selection);
  const unreadList = [...new Set([...[...unreadNames].sort(byNumber).map(n => `Requirement ${n}`), ...orphanNames])];
  const unresolvedList = [...new Set(unresolved)];
  // R8: every task holds a citation that resolves.
  const resolvedAt = new Set(resolved.map(t => `${t.from}:${t.evidence.line}`));
  const tasks = active.filter(a => a.role === 'tasks').flatMap(a => taskItems(a.content).map(lines => ({ path: a.path, lines })));
  const everyTask = tasks.length > 0 && tasks.every(task => task.lines.some(n => resolvedAt.has(`${task.path}:${n}`) || citing.has(`${task.path}:${n}`)));

  const reading = (id: 'C1.3' | 'C2.3', holds: boolean, blockers: [string, string[]][]): Reading => {
    const q = before.practices.find(p => p.id === id)!;
    if (q.status === 'unknown' || q.status === 'not_applicable') return { status: q.status, reasonCode: q.reasonCode, reasonParams: q.reasonParams, reason: q.reason, evidence: q.evidence };
    const status: Status = !hits.length ? 'missing' : holds ? 'supported' : 'partial';
    const evidence = hits.slice(0, 4);
    if (status === 'supported') return { status, ...reasonOf('reason.check-satisfied'), evidence };
    if (status === 'missing') return { status, ...unresolvedList.length ? reasonOf(UNRESOLVED, unresolvedList) : reasonOf('reason.no-evidence'), evidence };
    const [code, values] = blockers.find(([, list]) => list.length) ?? ['reason.signals-found', []];
    return { status, ...reasonOf(code, values), evidence };
  };
  const units = recognized.size + nativeUnits.length;
  const c13 = reading('C1.3', units > 0 && reached && !uncitedNative.length && !scope.unrecognized.length && !scope.uncited.length && !unresolvedList.length && !unreadList.length,
    [['reason.unrecognized-requirements', scope.unrecognized], ['reason.uncited-success-criteria', scope.uncited], [UNRESOLVED, unresolvedList], [UNREAD, unreadList], [UNCITED, uncitedNative]]);
  const c23 = reading('C2.3', everyTask && !unresolvedList.length, [[UNRESOLVED, unresolvedList]]);
  return { c13, c23, facts };
}

// ---- The judge --------------------------------------------------------------------------------------------------------
export const power = {
  moves: {} as Record<string, number>, reasons: {} as Record<string, number>, unresolvedByForm: {} as Record<string, number>,
  unreadAnnotationLines: {} as Record<string, number>, unreadHeadings: {} as Record<string, number>, movedOutsideKiro: 0,
  numberedListsUnderOtherHeadings: {} as Record<string, number>,
  gate4: { featuresWithCriterionAndAnnotation: 0, featuresWithResolvedNativeCitation: 0 },
};
/** A document that R1 reads: an active `requirements.md` or `tasks.md` directly in a Kiro feature folder. */
const readByR1 = (path: string) => /(?:^|\/)\.kiro\/specs\/[^/]+\/(requirements|tasks)\.md$/i.test(path) && !/(?:^|\/)(archive|archives|archived)\//i.test(path);
/** What gate 4 (A2) reads from a run over the fresh set: only its selected repositories count, and a document of R1 over 1 MB skips its feature. */
export function gate4Run(run: { selected: readonly string[]; roots: readonly { id: string; repository: string }[]; unreadable: readonly string[]; overLimit: readonly string[]; oversized: readonly string[] }) {
  const read = new Set(run.roots.filter(r => run.selected.includes(r.repository) && !run.unreadable.includes(r.id)).map(r => r.repository));
  const kiro = (scope: string) => /\.kiro\/specs\//i.test(scope), path = (entry: string) => entry.slice(entry.indexOf('#') + 1);
  return { repositoriesRead: read.size, absent: run.selected.filter(r => !read.has(r)),
    kiroSkipped: [...run.overLimit.filter(kiro), ...run.oversized.filter(x => readByR1(path(x)))],
    otherOversized: run.oversized.filter(x => kiro(x) && !readByR1(path(x))) };
}
/** Gate 4 (A1): what the fresh set must reach, beside 0 violations; the minimums it misses. */
export function gate4Failures(run: { repositoriesRead: number; features: number; resolved: number; kiroSkipped: string[] }): string[] {
  return [
    ...run.repositoriesRead < 15 ? [`${run.repositoriesRead} repositories read, fewer than 15`] : [],
    ...run.features < 30 ? [`${run.features} features with a native criterion and an annotation, fewer than 30`] : [],
    ...run.resolved < 20 ? [`${run.resolved} of them with a native citation that resolves, fewer than 20`] : [],
    ...run.kiroSkipped.length ? [`Kiro features skipped for size: ${run.kiroSkipped.join(', ')}`] : [],
  ];
}
/** The roots of `--roots`, whose scopes gate 4 counts. */
const rootIds = new Set<string>();
const count = (into: Record<string, number>, key: string, by = 1) => { into[key] = (into[key] ?? 0) + by; };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const FIELDS = ['status', 'reasonCode', 'reasonParams', 'reason', 'evidence'] as const;
const TARGETS = ['C1.3', 'C2.3'] as const;

/** The violations of J0 and P1–P4 for one scope. */
export function judgeH367(engine: Engine, selection: Selection, before: Assessment, after: Assessment): string[] {
  const violations: string[] = [];
  const v = (text: string) => violations.push(text);
  if (before.engineVersion !== '0.1.40') throw new Error(`H367 is judged against engine 0.1.40, not ${before.engineVersion}`);
  if (after.engineVersion !== '0.1.41') v(`P1: the candidate is engine ${after.engineVersion}, not 0.1.41`);
  // P1: nothing but the two practices' status, reason and evidence moves. Every other field is compared (A1), but the time of the run;
  // the scores and counts P3 judges are set aside.
  const stable = ({ engineVersion: _e, createdAt: _t, practices: _p, dimensions, summary, ...rest }: Assessment) => {
    const { score: _s, maximum: _m, reachable: _r, assessedDimensions: _d, supported: _a, partial: _b, missing: _c, unknown: _u, notApplicable: _n, ...more } = summary;
    return { ...rest, summary: more, dimensions: dimensions.map(({ score: _score, ...d }) => d) };
  };
  if (!same(stable(before), stable(after))) v('P1: a field beside the practices, the scores and the counts changed');
  if (!same(before.practices.map(p => p.id), after.practices.map(p => p.id))) v('P1: the practices or their order changed');
  const predicted = readKiro(engine, selection, before), today = readKiro(engine, selection, before, false);
  for (const t of predicted.facts.resolution) v(`J0: the judge and the baseline disagree on what resolves: ${t}`);
  before.practices.forEach((q, i) => {
    const p = after.practices[i];
    if (q.id !== 'C1.3' && q.id !== 'C2.3') { if (!same(q, p)) v(`P1: practice ${q.id} changed`); return; }
    const rest = (x: typeof q) => ({ ...x, status: 0, reason: 0, reasonCode: 0, reasonParams: 0, evidence: 0 });
    if (!same(rest(p), rest(q))) v(`P1: ${q.id} title or suggestion changed`);
    const key = q.id === 'C1.3' ? 'c13' : 'c23';
    // J0: without the Kiro reading the judge gives what the baseline gives. P2: with it, what the candidate gives.
    for (const field of FIELDS) {
      if (!same(today[key][field], q[field])) v(`J0: ${q.id} ${field} ${JSON.stringify(q[field])} on the baseline, the judge reads ${JSON.stringify(today[key][field])}`);
      if (!same(p[field], predicted[key][field])) v(`P2: ${q.id} ${field} ${JSON.stringify(p[field])} (predicted ${JSON.stringify(predicted[key][field])})`);
    }
  });
  // P3: the scores and counts follow the statuses.
  const moved = (id: string) => before.practices.find(p => p.id === id)!.status !== after.practices.find(p => p.id === id)!.status;
  const tenths = after.dimensions.map(d => predictedTenths(after.practices.filter(x => x.dimension === d.id).map(x => x.status)));
  after.dimensions.forEach((d, i) => {
    const score = tenths[i] === null ? null : tenths[i]! / 10;
    if (d.score !== score) v(`P3: dimension ${d.id} ${d.score} (predicted ${score})`);
    if (d.score !== before.dimensions[i]?.score && !((d.id === 'C1' && moved('C1.3')) || (d.id === 'C2' && moved('C2.3')))) v(`P3: dimension ${d.id} moved ${before.dimensions[i]?.score} → ${d.score}`);
  });
  const total = tenths.every(t => t !== null) ? tenths.reduce((n: number, t) => n + t!, 0) / 10 : null;
  if (after.summary.score !== total) v(`P3: total ${after.summary.score} (predicted ${total})`);
  if (after.summary.score !== before.summary.score && !TARGETS.some(moved)) v(`P3: total moved ${before.summary.score} → ${after.summary.score}`);
  if (after.dimensions.length !== DIMENSIONS.length) v(`P3: ${after.dimensions.length} dimensions`);
  for (const key of ['maximum', 'assessedDimensions', 'reachable', 'notApplicable'] as const) if (after.summary[key] !== before.summary[key]) v(`P3: summary.${key} ${after.summary[key]}`);
  for (const status of ['supported', 'partial', 'missing', 'unknown'] as const) if (after.summary[status] !== after.practices.filter(x => x.status === status).length) v(`P3: summary.${status} ${after.summary[status]}`);
  // P4: the candidate's evidence cites lines that exist.
  for (const e of invalidEvidence(after, new Map(selection.artifacts.map(a => [a.path, a.content])))) v(`P4: invalid evidence ${e}`);

  // Power and the gate 4 counts.
  const kiro = selection.artifacts.some(a => a.framework === 'kiro');
  for (const id of TARGETS) {
    const [q, p] = [before, after].map(a => a.practices.find(x => x.id === id)!);
    if (q.status !== p.status) { count(power.moves, `${id} ${q.status}→${p.status}`); if (!kiro) power.movedOutsideKiro++; }
    if (q.reasonCode !== p.reasonCode) count(power.reasons, `${id} ${q.reasonCode}→${p.reasonCode}`);
  }
  for (const u of predicted.facts.unresolved) count(power.unresolvedByForm, u.form);
  for (const form of predicted.facts.unreadForms) count(power.unreadHeadings, form);
  for (const [form, n] of Object.entries(predicted.facts.unreadLines)) count(power.unreadAnnotationLines, form, n);
  for (const form of predicted.facts.otherLists) count(power.numberedListsUnderOtherHeadings, form);
  if (rootIds.has(selection.name) && predicted.facts.nativeCriteria && predicted.facts.annotations) {
    power.gate4.featuresWithCriterionAndAnnotation++;
    if (predicted.facts.nativeCited) power.gate4.featuresWithResolvedNativeCitation++;
  }
  return violations;
}

export const check: Check = {
  id: 'h367', targets: TARGETS, supportable: SUPPORTABLE_0_1_37,
  predict: (engine, selection, before) => { const p = readKiro(engine, selection, before); return { 'C1.3': p.c13.status, 'C2.3': p.c23.status }; },
  judge: (engine, selection, before, after) => judgeH367(engine, selection, before, after),
};

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ strict: false, options: { roots: { type: 'string' } } });
  // The run is gate 4's when its roots are the fresh set's.
  let fresh = false, roots: { id: string; repository: string }[] = [], selected: string[] = [];
  if (typeof values.roots === 'string') {
    roots = JSON.parse(readFileSync(values.roots, 'utf8')) as typeof roots;
    const sources = join(repository, 'fixtures/precision/h367-sources.json');
    selected = existsSync(sources) ? [...new Set((JSON.parse(readFileSync(sources, 'utf8')) as { sources: { repository: string }[] }).sources.map(x => x.repository))] : [];
    fresh = values.roots.endsWith('h367-roots.json') || roots.some(r => selected.includes(r.repository));
    for (const root of roots) if (!fresh || selected.includes(root.repository)) rootIds.add(root.id);
  }
  const report = await runCheck(check, 'Use: h367-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
  console.log(JSON.stringify({ kind: 'h367-power', ...power }, null, 2));
  if (fresh) {
    const counts = { ...gate4Run({ selected, roots, unreadable: report.roots.unreadable.map(r => r.id), overLimit: report.overLimit, oversized: report.oversized }),
      features: power.gate4.featuresWithCriterionAndAnnotation, resolved: power.gate4.featuresWithResolvedNativeCitation };
    const failures = gate4Failures(counts);
    console.log(JSON.stringify({ kind: 'h367-gate4', ...counts, failures }, null, 2));
    if (failures.length) process.exitCode = 1;
  }
}
