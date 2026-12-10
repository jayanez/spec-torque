import type { DecisionConfig } from './types.js';

/**
 * H188 (#188): project decision markers and headings, declared in `.spectorque.json` as `specs.decisions`. A line that starts
 * with a marker, or lies in a section whose heading is listed, is an open decision. Matching compares strings; nothing from the
 * repository is ever compiled to a regular expression, and every pass over a line is linear in its length.
 */
export const DECISION_LIMITS = { entries: 20, length: 100 } as const;

const KEYS = ['markers', 'headings'] as const;
const control = /[\u0000-\u001f\u007f]/;

/**
 * Validates `specs.decisions` and returns the normalized configuration (trimmed entries; `undefined` when it lists nothing, so
 * an empty object is no configuration). Problems are appended to `problems`, naming the field; key names are counted, not
 * repeated, because hosts may show them to a model.
 */
export function parseDecisionConfig(raw: unknown, problems: string[], path = 'specs.decisions'): DecisionConfig | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) { problems.push(`${path}: expected an object`); return undefined; }
  const value = raw as Record<string, unknown>;
  const unknown = Object.keys(value).filter(key => !(KEYS as readonly string[]).includes(key)).length;
  if (unknown) problems.push(`${path}: ${unknown} unrecognized ${unknown === 1 ? 'key' : 'keys'} (allowed: ${KEYS.join(', ')})`);
  const lists = { markers: [] as string[], headings: [] as string[] };
  for (const key of KEYS) {
    const list = value[key] === undefined ? [] : value[key];
    if (!Array.isArray(list) || list.length > DECISION_LIMITS.entries) { problems.push(`${path}.${key}: expected at most ${DECISION_LIMITS.entries} strings`); continue; }
    list.forEach((entry, i) => {
      const text = typeof entry === 'string' ? entry.trim() : '';
      if (!text || text.length > DECISION_LIMITS.length || control.test(text)) problems.push(`${path}.${key}.${i}: expected a non-empty string up to ${DECISION_LIMITS.length} characters without line breaks`);
      // An entry written with the markup the reader strips could never match; say so instead of matching nothing.
      else if (key === 'markers' && lead.exec(text)![0].length) problems.push(`${path}.markers.${i}: write the marker without a leading list marker or emphasis (the line's own are skipped)`);
      else if (key === 'headings' && (text.startsWith('#') || headingText(`# ${text}`) !== text)) problems.push(`${path}.headings.${i}: write the heading text without #, emphasis or a trailing colon`);
      else lists[key].push(text);
    });
  }
  return lists.markers.length || lists.headings.length ? lists : undefined;
}

/** The comparison form of a configured or written string: Unicode-normalized and lower case. */
const fold = (text: string) => text.normalize('NFC').toLowerCase();

/** What follows a list marker and emphasis opener, which a marker may follow. Linear: every part is a single character class or fixed text. */
const lead = /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(?:\*\*|__|\*|_)?[ \t]*/;
const wordChar = /[\p{L}\p{N}\p{M}_]/u;

export interface DecisionMatcher {
  /** Whether a non-heading line starts with a configured marker (after list marker and emphasis), ending at a word boundary. */
  marker(line: string): boolean;
  /** The text of a heading line when it equals a configured heading, ignoring case, emphasis and a trailing colon. */
  heading(line: string): boolean;
}

/** The text of a heading line without its `#` run, closing `#` run (after a space, as in CommonMark), emphasis and trailing colon. */
export function headingText(line: string): string {
  const edge = (c: string | undefined) => c === ' ' || c === '\t' || c === '*' || c === '_' || c === ':';
  let start = 0;
  while (start < line.length && (line[start] === ' ' || line[start] === '\t')) start++;
  while (line[start] === '#') start++;
  let end = line.length;
  const trimEnd = () => { while (end > start && edge(line[end - 1])) end--; };
  trimEnd();
  let run = end;
  while (run > start && line[run - 1] === '#') run--;
  if (run < end && (run === start || line[run - 1] === ' ' || line[run - 1] === '\t')) { end = run; trimEnd(); }
  while (start < end && edge(line[start])) start++;
  return line.slice(start, end);
}

export function decisionMatcher(config: DecisionConfig | undefined): DecisionMatcher | undefined {
  if (!config) return undefined;
  const markers = config.markers.map(fold), headings = new Set(config.headings.map(fold));
  return {
    marker(line) {
      const text = fold(line.slice(lead.exec(line)![0].length));
      return markers.some(marker => {
        if (!text.startsWith(marker)) return false;
        // Code points, not UTF-16 units: a letter outside the BMP or a combining mark continues the word.
        const last = [...marker].at(-1)!, next = text.codePointAt(marker.length) === undefined ? undefined : String.fromCodePoint(text.codePointAt(marker.length)!);
        // A marker that ends in a letter or digit ends at a word boundary: "Open for the owner" is not "Open for the ownership".
        return next === undefined || !(wordChar.test(last) && wordChar.test(next));
      });
    },
    heading: line => headings.has(fold(headingText(line))),
  };
}
