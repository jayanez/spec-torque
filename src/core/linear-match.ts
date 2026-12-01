// Engine patterns rewritten to match in linear time with exactly the results of the regexes they
// replace (kept verbatim in tests/linear-match.test.ts). Each old regex retried a greedy or lazy run at
// every position of a long run of words, digits or whitespace, which took quadratic time or worse on
// content under the 1 MB read limit. Since engine 0.1.24 the E2.1 checks read the H152 modal set
// (#152) and are compared with its reference policy (scripts/precision/h152-policy.ts) instead.

const lineBreak = /[\n\r\u2028\u2029]/;
const conjunction = /\b(?:and|y)\b/i;
const semicolon = /;/;
/**
 * H152 (#152): the obligatory modals E2.1 reads, MUST, SHALL, DEBERÁN, DEBERÁ, DEBEN and DEBE in any case, between the
 * boundaries of the normative `modal` in analyze.ts; `A` + U+0301 counts as `Á`, so the line is not normalized and the
 * conjunction keeps its ASCII `\b`. Each start position is tried once against fixed words, so a search is linear.
 */
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN|DEBE)(?![\p{L}\p{N}\p{M}_])/giu;

/**
 * Whether a `lead` match is followed on the same line, at least one character later, by an obligatory modal: the
 * `lead.+modal` of the single regexes these replace. `.` stops at a line break, and the earliest lead match leaves the
 * most room, so one search per line is enough. The modal's look-behind reads the character before it, inside `.+`.
 */
function leadBeforeModal(text: string, lead: RegExp): boolean {
  return text.split(lineBreak).some(segment => {
    const first = lead.exec(segment);
    if (!first) return false;
    modal.lastIndex = first.index + first[0].length + 1;
    return modal.test(segment);
  });
}

/** E2.1 line rule: an `and` or `y` (ASCII `\b`, any case) before an obligatory modal on the same line. */
export const conjoinedObligation = (text: string) => leadBeforeModal(text, conjunction);

/** E2.1 status: the line rule, or a `;` before an obligatory modal on the same line. */
export const compoundObligation = (text: string) => leadBeforeModal(text, semicolon) || conjoinedObligation(text);

/**
 * E1.2: a bound quantity. A number matched from inside a run of digits also matches from the run's
 * first digit, so `(?<!\d)` gives the same answer to `test` without restarting at every digit.
 */
const boundedQuantityPattern = /(?:within|at most|at least|less than|more than|maximum|minimum|dentro de|como máximo|como mínimo|menos de|más de)\s+\d|(?<!\d)\d+(?:[.,]\d+)?\s*(?:%|(?:ms|seconds?|segundos?|minutes?|minutos?|MB|GB)(?![\p{L}\p{N}\p{M}_]))/iu;
export const boundedQuantity = (text: string) => boundedQuantityPattern.test(text);

const measurementPhrase = /(?:measured from|medid[oa] desde)/giu; // only used through matchAll, which copies it
const hasMeasurementPhrase = new RegExp(measurementPhrase.source, 'iu');
const measurementEnd = /(?:to|until|hasta)/iuy;
const space = /\s/u;

/**
 * The groups of `/(?:^|\s)(?:measured from|medid[oa] desde)\s+([^,;]+?)\s+(?:to|until|hasta)\s+([^,;]+)(?=[,;]|$)/iu`
 * on `text`, as [start, end], or undefined when it does not match.
 *
 * The regex is read as follows. After the phrase comes a whitespace run [a, a2). The start group
 * cannot contain `,` or `;`, so it ends before the next separator. It ends at the first position e
 * where `\s+ keyword \s+ end` matches, and that depends only on the whitespace run that holds e
 * ("a good run"): the keyword must follow the run, whitespace must follow the keyword, and the end
 * group is the text up to the next separator. When the whitespace after the keyword reaches a `,`, a
 * `;` or the end of the text, the end group is its last character, which needs two or more. With the whole run [a, a2) before it, the start group
 * begins at a2 and ends at the first good run after a2. Without one, giving the run back can only help
 * when [a, a2) is itself good and three or more long: the start group is then its second-last character.
 */
export function measurementSpan(text: string): [string, string] | undefined {
  if (!hasMeasurementPhrase.test(text)) return;
  const n = text.length;
  const isSpace = new Uint8Array(n + 1);
  for (let i = 0; i < n; i++) isSpace[i] = space.test(text[i]) ? 1 : 0;
  // runEnd[i]: the end of the whitespace run from i (i itself when text[i] is not whitespace).
  // nextSeparator[i]: the first `,` or `;` at or after i, or n.
  const runEnd = new Int32Array(n + 1), nextSeparator = new Int32Array(n + 1);
  runEnd[n] = nextSeparator[n] = n;
  for (let i = n - 1; i >= 0; i--) {
    runEnd[i] = isSpace[i] ? runEnd[i + 1] : i;
    nextSeparator[i] = text[i] === ',' || text[i] === ';' ? i : nextSeparator[i + 1];
  }
  // The end group for a whitespace run that ends at w, or undefined when the run is not good.
  const endAfter = (w: number): string | undefined => {
    measurementEnd.lastIndex = w;
    if (!measurementEnd.test(text)) return;
    const m = measurementEnd.lastIndex, v = runEnd[m];
    if (v === m) return;
    const z = nextSeparator[v];
    if (z > v) return text.slice(v, z);
    return v - m >= 2 ? text.slice(v - 1, v) : undefined;
  };
  // nextGood[i]: the first position at or after i inside a good whitespace run, or n.
  const nextGood = new Int32Array(n + 2);
  nextGood[n] = nextGood[n + 1] = n;
  let good = false;
  for (let i = n - 1; i >= 0; i--) {
    if (isSpace[i] && !isSpace[i + 1]) good = endAfter(i + 1) !== undefined;
    nextGood[i] = isSpace[i] && good ? i : nextGood[i + 1];
  }
  for (const phrase of text.matchAll(measurementPhrase)) {
    const p = phrase.index;
    if (p > 0 && !isSpace[p - 1]) continue;
    const a = p + phrase[0].length, a2 = runEnd[a];
    if (a2 === a) continue;
    const e = nextGood[a2 + 1];
    // e lies in a good run, so endAfter gives its end group.
    if (e < nextSeparator[a2]) return [text.slice(a2, e), endAfter(runEnd[e])!];
    const end = a2 - a >= 3 ? endAfter(a2) : undefined;
    if (end !== undefined) return [text.slice(a2 - 2, a2 - 1), end];
  }
}
