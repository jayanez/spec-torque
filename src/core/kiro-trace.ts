/**
 * H367 (#367, docs/precision-h367.md with A1 and A2): in a feature under `.kiro/specs/`, the numbered acceptance criteria of
 * `requirements.md` and the `_Requirements: …_` annotations of `tasks.md`, for C1.3 and C2.3 alone. Every pass reads each
 * line a bounded number of times: the heading stack holds at most six levels, the list stack is searched by bisection, and
 * no pattern retries a run.
 */
import { closedBlock, headingLevel, listItem, requirementId, thematicBreak, unrecognizedId } from './line-start.js';
import { idRanges, qualifierLength, textBefore } from './references.js';

/** What this module reads of an engine line: `heading`, `fenced`, the H5a `continuation` and `unit`. */
export interface KiroLine { text: string; artifact: { path: string; featureId: string; framework: string }; heading: boolean; fenced: boolean; continuation: boolean; unit: object }
/** A recognized ID as the engine reads it (I2.3): upper-cased, resolved in the feature, or else qualified by another specification. */
export type ReadId = (featureId: string, prefix: string, id: string) => { id: string; resolved: boolean; external: boolean };
export interface KiroTrace<L extends KiroLine> {
  /** Lines with a citation that resolves: hits of C1.3 and C2.3 beside the lines with a reference. */
  cited: Set<L>;
  /** The H5a units of the checkbox items that hold a citation that resolves. */
  covered: Set<object>;
  /** Recognized requirements (`featureId:ID`) that an annotation or all their criteria reach. */
  reached: Set<string>;
  /** How many native units exist. */
  natives: number;
  /** Unique values, whole and in the order of R9: unresolved parts, uncited native criteria, unread headings. */
  unresolved: string[];
  uncited: string[];
  unread: string[];
}

interface Requirement { number: string; holds: boolean; unread: boolean }
/** A list item: its indentation and text column (a tab counts four), and the number of an ordered one. */
interface Item<L> { line: L; indent: number; column: number; ordinal?: string; hasText: boolean }
/** A criteria heading: the requirement that holds it, its name when none does, its own list items and whether one below a deeper heading is no definition. */
interface Criteria<L> { owner?: Requirement; name: string; items: Item<L>[]; below: boolean }
interface Heading<L> { level: number; text: string; requirement?: Requirement; criteria?: Criteria<L> }

const requirementHeading = /^(?:requirement|requisito|requerimiento) +(\d+)(?=$|[ \t:–—-]|\.(?!\d))/i;
const criteriaHeading = /^(?:acceptance criteri(?:a|on)|criterios? de aceptaci[oó]n):?$/i;
// R5: a checkbox item here also holds `[-]`, `[~]` and `[ ]*`.
const checkbox = /^\s*(?:[-*+]|\d+[.)])[ \t]+\[[^\n]\](?=$|[ \t*])/u;
const orderedMarker = /^\s*(\d+)[.)]/;
const annotationLead = /^_(?:requirements|requisitos|requerimientos):/i;
const nativeId = /^(\d+)\.(\d+)$/;
const nativeRange = /^(\d+)\.(\d+)(?:[ \t]*(?:–|-|\.\.)[ \t]*|[ \t]+(?:to|a)[ \t]+)(\d+)\.(\d+)$/i;
const successCriterion = /^SC-\d+$/i;
/** At most this many criteria from the ranges of one line, and fewer than this apart. */
const RANGE_BUDGET = 200;

const width = (text: string) => text.replace(/\t/g, '    ').length;
const unpadded = (digits: string) => digits.replace(/^0+(?=\d)/, '');
const byNumber = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
const byId = (a: string, b: string) => { const [n, k] = a.split('.'), [m, j] = b.split('.'); return byNumber(n, m) || byNumber(k, j); };

/** R9: an ID as a reason shows it, since it is the author's text: 40 code points of letters, digits, spaces and `.-–_`. */
export const shownId = (value: string) => [...value.slice(0, 80)].slice(0, 40).join('').replace(/[^\p{L}\p{Nd} .\-–_]/gu, '?');

/** A heading's text, without its opening and closing `#` marks. */
function headingText(text: string): string {
  const body = text.trim().replace(/^#+/, '').trim();
  let end = body.length;
  while (end > 0 && body[end - 1] === '#') end--;
  return end < body.length && (end === 0 || body[end - 1] === ' ' || body[end - 1] === '\t') ? body.slice(0, end).trimEnd() : body;
}

/** A list item of the engine's shape whose indentation is only spaces and tabs. */
function itemMatch(text: string): RegExpExecArray | null {
  const match = thematicBreak.test(text) ? null : listItem.exec(text);
  return match && /^[ \t]*$/.test(match[1]) ? match : null;
}

function itemOf<L extends KiroLine>(line: L): Item<L> | undefined {
  const match = itemMatch(line.text);
  if (!match) return undefined;
  let start = match[0].length;
  while (line.text[start] === ' ' || line.text[start] === '\t') start++;
  const hasText = line.text.slice(start).trim() !== '';
  // The text of an empty item would start after its trailing spaces, and at least one space after its marker.
  const after = width(line.text.slice(0, start));
  const column = hasText ? after : Math.max(after, width(match[1]) + match[0].trim().length + 1);
  return { line, indent: width(match[1]), column, ordinal: orderedMarker.exec(line.text)?.[1], hasText };
}

/** R2: the criteria of one `requirements.md`, added to `criteria` by `featureId:N.k`, and the headings not read in full. */
function readRequirements<L extends KiroLine>(lines: L[], defined: Set<L>, criteria: Map<string, L[]>, numbers: Set<string>, names: Set<string>): void {
  const stack: Heading<L>[] = [], requirements: Requirement[] = [], headings: Criteria<L>[] = [];
  let column = Infinity; // the least text column of the list items under the current heading
  const nearest = () => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].requirement) return i; return -1; };
  const holds = () => { const at = nearest(); if (at >= 0) stack[at].requirement!.holds = true; };
  for (const line of lines) {
    if (line.fenced) continue;
    if (line.heading) {
      const level = headingLevel(line.text), text = headingText(line.text);
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      const number = requirementHeading.exec(text)?.[1];
      const heading: Heading<L> = { level, text };
      if (number !== undefined) requirements.push(heading.requirement = { number: unpadded(number), holds: false, unread: false });
      else if (criteriaHeading.test(text.normalize('NFC'))) {
        headings.push(heading.criteria = { owner: stack[nearest()]?.requirement, name: stack[stack.length - 1]?.text ?? text, items: [], below: false });
      }
      stack.push(heading);
      if (defined.has(line)) holds();
      column = Infinity;
      continue;
    }
    if (defined.has(line)) holds();
    const item = itemOf(line);
    if (!item) continue;
    const own = stack[stack.length - 1]?.criteria;
    if (own) own.items.push(item);
    else if (!defined.has(line)) for (const { criteria: above } of stack) if (above) above.below = true;
    // A numbered item of a requirement's section, outside every criteria heading and nested under nothing.
    const at = nearest();
    if (at >= 0 && item.ordinal !== undefined && !defined.has(line) && item.indent < column && !stack.some(h => h.criteria)) stack[at].requirement!.unread = true;
    column = Math.min(column, item.column);
  }
  const featureId = lines[0].artifact.featureId;
  for (const { owner, name, items, below } of headings) {
    if (!owner) {
      if (below || items.some(item => !defined.has(item.line))) names.add(name);
      continue;
    }
    if (below) owner.unread = true;
    const least = items.reduce((n, item) => Math.min(n, item.indent), Infinity);
    let earlier = Infinity;
    for (const item of items) {
      const top = item.indent === least;
      if (top && item.ordinal !== undefined && item.hasText) {
        owner.holds = true;
        const key = `${featureId}:${owner.number}.${unpadded(item.ordinal)}`;
        criteria.get(key)?.push(item.line) ?? criteria.set(key, [item.line]);
      } else if (top ? !defined.has(item.line) : item.ordinal !== undefined && item.indent < earlier) owner.unread = true;
      earlier = Math.min(earlier, item.column);
    }
  }
  for (const requirement of requirements) if (!requirement.holds || requirement.unread) numbers.add(requirement.number);
}

/** R4: the text of an annotation line, or undefined when the line is none. Any white space may lead it; only spaces may end it. */
function annotationBody(text: string): string | undefined {
  let end = text.length;
  while (text[end - 1] === ' ') end--;
  const line = text.slice(0, end).replace(/^\s*(?:[-*+][ \t]+)?/, '');
  const lead = annotationLead.exec(line);
  return lead && line.length > lead[0].length && line.indexOf('_', 1) === line.length - 1 ? line.slice(lead[0].length, -1) : undefined;
}

/** R5: each annotation of one `tasks.md` with the checkbox item it belongs to. */
function annotationsOf<L extends KiroLine>(lines: L[]): { line: L; body: string; item?: L }[] {
  const found: { line: L; body: string; item?: L }[] = [];
  // The list items above a line, by increasing indentation, each with its nearest checkbox item.
  const stack: { indent: number; box?: L }[] = [];
  const above = (indent: number) => {
    let low = 0, high = stack.length;
    while (low < high) { const middle = (low + high) >> 1; if (stack[middle].indent < indent) low = middle + 1; else high = middle; }
    return stack[low - 1]?.box;
  };
  let head: L | undefined; // the first line of the H5a unit
  let open = false; // whether the line above can be wrapped onto
  for (const line of lines) {
    const wrappable = open;
    open = line.text.trim() !== '' && !thematicBreak.test(line.text) && !closedBlock.test(line.text);
    if (line.heading) { stack.length = 0; head = line; continue; }
    if (line.fenced) continue;
    const isItem = itemMatch(line.text) !== null;
    const body = annotationBody(line.text);
    // A marker behind other white space than spaces and tabs starts no list item: the line is wrapped text.
    const wrapped = line.continuation || (wrappable && !isItem && listItem.test(line.text) && !thematicBreak.test(line.text));
    if (!wrapped) head = line;
    const indent = width(/^[ \t]*/.exec(line.text)![0]);
    if (isItem) {
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      stack.push({ indent, box: checkbox.test(line.text) ? line : stack[stack.length - 1]?.box });
    } else if (!wrapped && indent === 0 && line.text.trim() !== '' && !thematicBreak.test(line.text)) stack.length = 0;
    if (body !== undefined) found.push({ line, body, item: wrapped && itemMatch(head!.text) && checkbox.test(head!.text) ? head : above(indent) });
  }
  return found;
}

/** The criteria `n.first` to `n.(first + count - 1)` of one feature. */
interface Criterion { n: string; first: bigint; count: number }

/**
 * The last criterion of the unbroken run of criteria that resolve from `scope.first` (`scope` is `featureId:N`). Each
 * criterion is walked once, so a range that does not resolve costs no more than its ends.
 */
function runs(resolves: (key: string) => boolean): (scope: string, first: bigint) => bigint {
  const ends = new Map<string, bigint>();
  return (scope, first) => {
    const walked: string[] = [];
    let k = first, key = `${scope}.${k}`;
    while (!ends.has(key) && resolves(key)) { walked.push(key); key = `${scope}.${++k}`; }
    const last = ends.get(key) ?? k - 1n;
    for (const passed of walked) ends.set(passed, last);
    return last;
  };
}

/** The criteria a native part names (`N.k` or a range), taking a range's from `budget`; null when it does not resolve. */
function nativeCitation(part: string, featureId: string, resolves: (key: string) => boolean, run: (scope: string, first: bigint) => bigint,
  budget: { left: number }): Criterion | null | undefined {
  const single = nativeId.exec(part);
  if (single) {
    const n = unpadded(single[1]), k = unpadded(single[2]);
    return resolves(`${featureId}:${n}.${k}`) ? { n, first: BigInt(k), count: 1 } : null;
  }
  const range = nativeRange.exec(part);
  if (!range) return undefined;
  const [n, low, m, high] = range.slice(1).map(unpadded);
  if (n !== m || !resolves(`${featureId}:${n}.${low}`) || !resolves(`${featureId}:${n}.${high}`)) return null;
  const first = BigInt(low), apart = BigInt(high) - first;
  if (apart <= 0n || apart >= BigInt(RANGE_BUDGET) || Number(apart) >= budget.left || run(`${featureId}:${n}`, first) < first + apart) return null;
  const count = Number(apart) + 1;
  budget.left -= count;
  return { n, first, count };
}

/** The matches that no range holds; both are in the order of the text and ranges do not overlap. */
function outside(matches: RegExpMatchArray[], ranges: { index: number; end: number }[]): RegExpMatchArray[] {
  let at = 0;
  return matches.filter(m => {
    while (at < ranges.length && ranges[at].end <= m.index!) at++;
    return !(at < ranges.length && ranges[at].index <= m.index!);
  });
}

const broken = { ids: [] as string[], unresolved: true };
/** A requirement ID and its hyphen, at the end of a text. */
const joinedId = new RegExp(`${requirementId.source}-$`, 'i');

/**
 * A part that is no native citation: the recognized IDs to cite and whether it is unresolved. A part that holds more than
 * IDs and their ranges, a qualified range, or both IDs of the feature and of another specification, cites
 * nothing and takes nothing from the line's budget.
 */
function idCitation(part: string, featureId: string, read: ReadId, range: RegExp, budget: { left: number }): { ids: string[]; unresolved: boolean } {
  const readAt = (index: number, id: string) => read(featureId, textBefore(part, index), id);
  const qualified = (index: number, id: string) => index - qualifierLength(textBefore(part, index), id);
  const matches = [...part.matchAll(requirementId)];
  // The ranges as written, not yet expanded.
  const written = idRanges(part, range, 0);
  // `RF-001-FR-003`: an ID hyphen-joined to another, outside a range, is neither two IDs nor a range.
  const starts = [...outside(matches, written), ...written].map(found => found.index!);
  if (starts.some(index => joinedId.test(textBefore(part, index)))) return broken;
  // Only recognized IDs make ranges: a qualified one is none, also when its IDs are of the feature.
  if (written.some(r => qualified(r.index, r.first) < r.index)) return broken;
  // What is left once every ID, range and qualifier is taken out.
  const spans = [...written.map(r => [r.index, r.end]), ...matches.map(m => [qualified(m.index, m[0]), m.index + m[0].length])].sort((a, b) => a[0] - b[0]);
  let rest = '', at = 0;
  for (const [start, end] of spans) {
    if (start > at) rest += part.slice(at, start) + ' ';
    at = Math.max(at, end);
  }
  const tokens = (rest + part.slice(at)).split(/\s+/).filter(Boolean);
  if (!tokens.every(token => successCriterion.test(token) || unrecognizedId(token))) return broken;
  /** Whether some of these are of another specification and some are not, or some are not and the part holds another token. */
  const mixed = (found: ReturnType<ReadId>[]) => {
    const own = found.filter(r => !r.external).length;
    return own > 0 && (own < found.length || tokens.length > 0);
  };
  // What the written IDs already show is rejected before any range is expanded: it would be read again on every part.
  if (mixed([...outside(matches, written).map(m => readAt(m.index!, m[0])), ...written.map(r => readAt(r.index, r.first))])) return broken;
  const ranges = idRanges(part, range, budget.left);
  const expanded = ranges.filter(r => r.covered.length);
  const ends = new Set(matches.map(m => m.index + m[0].length));
  const found = [
    ...outside(matches, expanded).map(m => readAt(m.index!, m[0])),
    ...expanded.flatMap(r => r.covered.map(id => readAt(r.index, id))),
    // A bare second number is an ID of its range, also when the range does not expand.
    ...ranges.filter(r => !r.covered.length && !ends.has(r.end)).map(r => readAt(r.index, r.last)),
  ];
  if (mixed(found)) return broken;
  budget.left -= expanded.reduce((n, r) => n + r.covered.length, 0);
  if (found.every(r => r.external)) return { ids: [], unresolved: false };
  return { ids: found.filter(r => r.resolved).map(r => r.id), unresolved: found.some(r => !r.resolved) };
}

/** The lines of the `requirements.md` and `tasks.md` directly in a feature folder under `.kiro/specs/`, by document. */
function documents<L extends KiroLine>(lines: L[], name: string): L[][] {
  const byPath = new Map<string, L[]>();
  for (const line of lines) {
    const { path, featureId, framework } = line.artifact;
    if (framework !== 'kiro' || path.slice(featureId.length + 1).toLowerCase() !== name) continue;
    byPath.get(path)?.push(line) ?? byPath.set(path, [line]);
  }
  return [...byPath.values()];
}

/** `definitions`: the engine's defining lines by `featureId:ID`; `idRange`: its range grammar for recognized IDs. */
export function kiroTrace<L extends KiroLine>(lines: L[], definitions: Map<string, L[]>, read: ReadId, idRange: RegExp): KiroTrace<L> {
  const defined = new Set([...definitions.values()].flat());
  const criteria = new Map<string, L[]>(), numbers = new Set<string>(), names = new Set<string>();
  for (const document of documents(lines, 'requirements.md')) readRequirements(document, defined, criteria, numbers, names);
  const resolves = (key: string) => criteria.get(key)?.length === 1;
  const run = runs(resolves);
  // A file may repeat one part on every line: what was added to `natively` and `reached`, and each recognized part as read.
  const added = new Set<unknown>();
  const readings = new Map<string, ReturnType<typeof idCitation> & { taken: number }>();
  const readPart = (part: string, featureId: string, budget: { left: number }) => {
    const key = `${featureId}\n${budget.left}\n${part}`;
    let reading = readings.get(key);
    if (!reading) {
      const before = budget.left;
      const citation = idCitation(part, featureId, read, idRange, budget);
      readings.set(key, reading = { ...citation, taken: before - budget.left });
    } else budget.left -= reading.taken;
    return reading;
  };
  const cited = new Set<L>(), covered = new Set<object>(), reached = new Set<string>(), unresolved = new Set<string>(), natively = new Set<string>();
  for (const { line, body, item } of documents(lines, 'tasks.md').flatMap(document => annotationsOf(document))) {
    const { featureId } = line.artifact;
    const native = { left: RANGE_BUDGET }, recognized = { left: RANGE_BUDGET };
    for (const part of body.split(',').map(p => p.trim()).filter(Boolean)) {
      const numbered = nativeCitation(part, featureId, resolves, run, native);
      const other = numbered === undefined ? readPart(part, featureId, recognized) : undefined;
      const cites = Boolean(numbered || other?.ids.length);
      // An annotation without a checkbox item cites nothing, and whatever it would cite is unresolved.
      if (numbered === null || other?.unresolved || (!item && cites)) unresolved.add(part);
      if (!item || !cites) continue;
      cited.add(line);
      covered.add(item.unit);
      if (other && !added.has(other)) {
        added.add(other);
        for (const id of other.ids) reached.add(`${featureId}:${id}`);
      }
      if (!numbered) continue;
      const scope = `${featureId}:${numbered.n}`, span = `${scope}.${numbered.first}+${numbered.count}`;
      if (added.has(span)) continue;
      added.add(span);
      for (let i = 0; i < numbered.count; i++) natively.add(`${scope}.${numbered.first + BigInt(i)}`);
    }
  }
  // R3: a criterion that is a defining line is that requirement; every other one is a native unit.
  const criterionOf = new Map([...criteria].flatMap(([key, entries]) => entries.map(line => [line, key] as const)));
  for (const [key, entries] of definitions) if (entries.every(line => natively.has(criterionOf.get(line) ?? ''))) reached.add(key);
  let natives = 0;
  const uncited = new Set<string>();
  for (const [key, entries] of criteria) {
    if (entries.every(line => defined.has(line))) continue;
    natives++;
    if (!natively.has(key)) uncited.add(key.slice(key.lastIndexOf(':') + 1));
  }
  const unread = new Set([...[...numbers].sort(byNumber).map(n => `Requirement ${n}`), ...names]);
  return { cited, covered, reached, natives, unresolved: [...unresolved], uncited: [...uncited].sort(byId), unread: [...unread] };
}
