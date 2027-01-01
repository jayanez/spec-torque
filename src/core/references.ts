/**
 * H9 (#84): requirement references that their own line qualifies by another specification. A
 * hyphen-joined namespace (`VPC-REQ-01`) or `SPEC-<n>` directly before the ID qualifies it, and a
 * prefix that ends in an ID is a range (`FR-001-FR-003`), not a namespace. Shared by the I2.3 rule and
 * the H9 adjudication packet. H173 (#173): the range grammar and its bounds, shared by the change report and the analysis.
 */
import { isSpanishId, spanishFamilies } from './line-start.js';
// Every qualifier form fits in a short window before the ID; bounding it keeps long lines linear.
const WINDOW = 64;
const namespacePrefix = /(?<![\p{L}\p{N}_-])([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)-$/u;
const specQualifier = /(?<![\p{L}\p{N}_-])SPEC-(\d+)(?:['’]s)?[ \t]*(?:[/:#§][ \t]*)?$/iu;
const rangeStart = /(?:FR|NFR|REQ|R)-\d+$/i;
// H171a: a Spanish ID ends a range only before another Spanish ID, so the earlier families keep their reading of what follows it.
const spanishRangeStart = new RegExp(String.raw`(?:${spanishFamilies})-\d+$`, 'i');

/** The text just before an ID that starts at `index`. */
export const textBefore = (text: string, index: number) => text.slice(Math.max(0, index - WINDOW), index);

/** The hyphen-joined namespace directly before an ID (`VPC` in `VPC-REQ-01`), if any. */
export function namespaceOf(prefix: string, following = ''): string | undefined {
  const namespace = namespacePrefix.exec(prefix)?.[1];
  return namespace && !rangeStart.test(namespace) && !(isSpanishId(following) && spanishRangeStart.test(namespace)) ? namespace : undefined;
}

/** The namespace or `SPEC-<n>` that directly qualifies an ID, if any. */
export function qualifierOf(prefix: string, following = ''): string | undefined {
  const namespace = namespaceOf(prefix, following);
  if (namespace) return namespace;
  const spec = specQualifier.exec(prefix)?.[1];
  return spec === undefined ? undefined : `SPEC-${spec}`;
}

/** How many characters at the end of the text before an ID qualify it (H367). */
export function qualifierLength(prefix: string, following = ''): number {
  const namespace = namespaceOf(prefix, following);
  return namespace ? namespace.length + 1 : specQualifier.exec(prefix)?.[0].length ?? 0;
}

/** Whether `SPEC-<n>` is the feature itself by its folder number (`specs/028-…`). */
export const isOwnSpec = (qualifier: string, featureId: string) => {
  const spec = /^SPEC-(\d+)$/.exec(qualifier)?.[1];
  return spec !== undefined && Number(spec) === Number(specNumber(featureId));
};

/** A feature's folder number as written (`028` in `specs/028-…`), which `SPEC-<n>` names; the builder writes it (#191). */
export const specNumber = (featureId: string) => /(?:^|\/)(\d+)-[^/]*$/.exec(featureId)?.[1];

// ---- Ranges (#127, shared with the analysis by H173a) ----
/** At most this many IDs apart: a wider range is not expanded (#7). */
const MAX_RANGE = 200n;
/**
 * The range grammar over ID prefixes `prefixes` (a regex alternation that ends in the ID's separator, `(?:FR|NFR)-` or `T`):
 * `X-001 to X-003`, `X-001 a X-003` (Spanish), `X-001..X-003`, `X-001–X-003`, `X-001-X-003`, and a bare second number after
 * `..` or an en dash (`X-001..003`, `X-001–003`). No `edge` character (letter, digit or hyphen by default) before it; none, and
 * no `.digit`, after it. The analysis adds the underscore, as it reads IDs at word boundaries (H173a).
 */
export const rangePattern = (prefixes: string, flags = '', edge = 'A-Za-z0-9-') => new RegExp(
  `(?<![${edge}])(${prefixes})(\\d+)(?:(?:[ \\t]+(?:to|a)[ \\t]+|[ \\t]*(?:\\.\\.|–|-)[ \\t]*)\\1(\\d+)|[ \\t]*(?:\\.\\.|–)[ \\t]*(\\d+))(?![${edge}]|\\.\\d)`, 'g' + flags);

/** A range on a line: its span, its two IDs as written, and every ID it covers when it is expandable (empty otherwise). */
export interface IdRange { index: number; end: number; first: string; last: string; covered: string[] }
/**
 * The ranges of `text` that `pattern` (from `rangePattern`) matches. A bare second number of another digit width is no
 * range. A range is expandable when its second number is greater than its first and fewer than 200 apart: it then covers
 * every ID from first to last, those between in the first number's width (exact arithmetic, #7), the last as written.
 * `budget` bounds the IDs the line's ranges cover in all: a range that would exceed what is left is not expanded.
 */
export function idRanges(text: string, pattern: RegExp, budget = Infinity): IdRange[] {
  const ranges: IdRange[] = [];
  let left = budget;
  for (const match of text.matchAll(pattern)) {
    const [whole, prefix, low, prefixed, bare] = match;
    if (bare !== undefined && bare.length !== low.length) continue;
    const high = prefixed ?? bare;
    const first = BigInt(low), last = BigInt(high);
    const covered: string[] = [];
    if (last > first && last - first < MAX_RANGE && last - first < left) {
      left -= Number(last - first) + 1;
      for (let n = first; n < last; n++) covered.push(prefix + String(n).padStart(low.length, '0'));
      covered.push(prefix + high);
    }
    ranges.push({ index: match.index, end: match.index + whole.length, first: prefix + low, last: prefix + high, covered });
  }
  return ranges;
}
