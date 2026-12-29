// Engine patterns rewritten to match in linear time with exactly the results of the regexes they
// replace (kept verbatim in tests/linear-match.test.ts). Each old regex retried a greedy or lazy run at
// every position of a long run of words, digits or whitespace, which took quadratic time or worse on
// content under the 1 MB read limit. The E2.1 checks also read the H152a forms (see leadBeforeModal).

const lineBreak = /[\n\r\u2028\u2029]/;
const lineBreaks = new RegExp(lineBreak.source, 'g'); // only used with lastIndex set and exec, one call at a time
const conjunction = /\b(?:and|y)\b/i;
const semicolon = /;/;
const modal = /\b(?:MUST|SHALL|DEBE)\b/gi;
const before = '(?<![\\p{L}\\p{N}\\p{M}_])', after = '(?![\\p{L}\\p{N}\\p{M}_])';
/** H152a (#152): the Spanish forms E2.1 also reads, only on a line with two or more obligatory modals (`A` + U+0301 counts as `Á`). */
const addedForms = 'DEBER(?:Á|A\\u0301)N|DEBER(?:Á|A\\u0301)|DEBEN';
/** Every obligatory modal, counted per line, between the boundaries of the normative `modal` in analyze.ts. */
const obligatory = new RegExp(`${before}(?:MUST|SHALL|${addedForms}|DEBE)${after}`, 'giu');
const addedModal = new RegExp(`${before}(?:${addedForms})${after}`, 'giu');

/** Whether `pattern` matches `segment` at or after `from`. */
function matchesFrom(pattern: RegExp, segment: string, from: number): boolean {
  pattern.lastIndex = from;
  return pattern.test(segment);
}

/** Whether `segment` carries two or more obligatory modals; stops at the second. */
function hasTwoObligatory(segment: string): boolean {
  obligatory.lastIndex = 0;
  return obligatory.test(segment) && obligatory.test(segment);
}

/**
 * Whether a `lead` match is followed on the same line, at least one character later, by MUST, SHALL or DEBE (the
 * 0.1.21 regex `lead.+\b(?:MUST|SHALL|DEBE)\b`, unchanged), or, on a line with two or more obligatory modals, by
 * DEBEN, DEBERÁ or DEBERÁN (H152a). `.` stops at a line break, and the earliest lead match leaves the most room, so one
 * search per line is enough. Each search starts once from a fixed position, so a line is read a bounded number of times.
 */
function leadBeforeModal(text: string, lead: RegExp): boolean {
  return text.split(lineBreak).some(segment => {
    const first = lead.exec(segment);
    if (!first) return false;
    const from = first.index + first[0].length + 1;
    const addedOnTwoModalLine = matchesFrom(addedModal, segment, from) && hasTwoObligatory(segment);
    return matchesFrom(modal, segment, from) || addedOnTwoModalLine;
  });
}

/** E2.1 line rule: an `and` or `y` (ASCII `\b`, any case) before an obligatory modal on the same line (see leadBeforeModal). */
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

// Practice signals with two or three `.*`/`.+` gaps (E1.3, E2.4, E2.5, E3.1, E3.3, P1.1, P1.4). The catalog regexes stay
// the reference (tests/linear-match.test.ts compares against them), but retrying a gap at every start made them quadratic,
// and cubic for E2.4 and E3.1, on one long line of repeated terms.

/** One term of a sequence: fixed-length alternatives, compiled with the catalog flags (`i`, no `u`) plus `g`. */
type Term = RegExp[];
const term = (...alternatives: string[]): Term => alternatives.map(source => new RegExp(source, 'gi'));

/** The earliest end in [from, to] of a match of `alternatives`, or -1. A fixed length makes the first match of each the earliest. */
function earliestEnd(alternatives: Term, text: string, from: number, to: number): number {
  let best = -1;
  for (const pattern of alternatives) {
    pattern.lastIndex = from; // on the whole text, so `\b` and the case folding see the neighbouring characters
    const match = pattern.exec(text);
    const end = match ? match.index + match[0].length : -1;
    if (match && end <= to && (best < 0 || end < best)) best = end;
  }
  return best;
}

/**
 * Whether the terms occur in order inside text[from, to), which holds no line break, separated by `.*` (gap 0) or `.+`
 * (gap 1: at least one character). Taking the earliest end of each term is exact: a later end only leaves a subset of the
 * starts the next term could use, so a sequence that matches at all matches through the earliest ends. The last term needs
 * only to exist after the previous one, and each term is searched from one fixed position, so each segment is read a
 * bounded number of times.
 */
function inOrder(text: string, from: number, to: number, first: Term, ...rest: [gap: 0 | 1, term: Term][]): boolean {
  let end = earliestEnd(first, text, from, to);
  for (const [gap, next] of rest) {
    if (end < 0) return false;
    end = earliestEnd(next, text, end + gap, to);
  }
  return end >= 0;
}

/** Whether some line segment (`.` stops at `\n`, `\r`, U+2028 and U+2029) holds the terms in order. */
const anywhere = (text: string, first: Term, ...rest: [gap: 0 | 1, term: Term][]) =>
  text.split(lineBreak).some(segment => inOrder(segment, 0, segment.length, first, ...rest));
// (Walking the segment bounds of the whole text instead of splitting would let a term that is absent scan to the end of the
// text from every segment: quadratic on a line of many `\r`, measured at 1 s for 128 KB.)

/** The `.+` that ends P1.1: one character after the mark, on the same segment. */
const anyCharacter = term('.');
const e13 = /glossary|glosario|allowed values|valores permitidos|(?:means|significa):/i;
const e13Types = term('types:', 'tipos:', 'states:', 'estados:'), e13Separator = term('[,|]');
const e24 = /(?:Scenario|Escenario):/i;
const e24Given = term('GIVEN', 'DADO'), e24When = term('WHEN', 'CUANDO'), e24Then = term('THEN', 'ENTONCES');
const e25Anchor = /^\s*(?:[-*]|[A-Z]+-\d)/i;
const e25Modal = term('MUST', 'SHALL', 'DEBE'), e25Property = term('privacy', 'personal data', 'encrypt', 'secret', 'privacidad', 'datos personales', 'cifra', 'secreto');
const e31 = /acceptance criteria|criterios de aceptación|success criteria|criterios de éxito|acceptance scenarios?|escenarios? de aceptación/i;
const e31Given = term('\\bgiven\\b', '\\bdado\\b', '\\bdada\\b'), e31When = term('\\bwhen\\b', '\\bcuando\\b'), e31Then = term('\\bthen\\b', '\\bentonces\\b');
const e33Test = term('test'), e33Edge = term('invalid', 'failure', 'boundary', 'edge');
const e33Prueba = term('prueba'), e33Limit = term('inválid', 'fallo', 'límite');
const e33Given = term('GIVEN', 'DADO'), e33Invalid = term('invalid', 'failure', 'inválid', 'fallo');
const p11 = /no external dependencies|sin dependencias externas/i;
// 'dependencia' mirrors the catalog verbatim; its prefix 'dependenc' always ends first.
const p11Lead = term('dependenc', 'dependencia', 'assumption', 'supuesto'), p11Mark = term('[:—-]');
const p14Lead = term('dependency', 'provider', 'API', 'dependencia', 'proveedor'), p14Failure = term('fail', 'timeout', 'unavailable', 'fall', 'tiempo', 'no disponible');
const p14Retry = term('retry', 'reintento', 'fallback'), p14Limit = term('\\d', 'limit', 'límite');

/**
 * The practice signals above, exactly as the catalog patterns of the same id. E2.5 starts with `^\s*(?:[-*]|[A-Z]+-\d+)`:
 * the whitespace, the letters and the hyphen are forced, and the `.*` after it takes any further digits, so only the
 * first digit matters; the rest of the pattern runs on the segment that holds the end of that start.
 */
const signals: Record<string, (text: string) => boolean> = {
  'E1.3': text => e13.test(text) || anywhere(text, e13Types, [1, e13Separator]),
  'E2.4': text => e24.test(text) || anywhere(text, e24Given, [1, e24When], [1, e24Then]),
  'E2.5': text => {
    const anchor = e25Anchor.exec(text);
    if (!anchor) return false;
    const start = anchor[0].length;
    lineBreaks.lastIndex = start;
    const stop = lineBreaks.exec(text);
    return inOrder(text, start, stop ? stop.index : text.length, e25Modal, [0, e25Property]);
  },
  'E3.1': text => e31.test(text) || anywhere(text, e31Given, [1, e31When], [1, e31Then]),
  'E3.3': text => anywhere(text, e33Test, [0, e33Edge]) || anywhere(text, e33Prueba, [0, e33Limit]) || anywhere(text, e33Given, [0, e33Invalid]),
  'P1.1': text => p11.test(text) || anywhere(text, p11Lead, [0, p11Mark], [0, anyCharacter]),
  'P1.4': text => anywhere(text, p14Lead, [0, p14Failure]) || anywhere(text, p14Retry, [0, p14Limit]),
};

/** Frozen and without a prototype, so that an id such as `constructor` finds no signal. */
export const practiceSignals: Readonly<Record<string, (text: string) => boolean>> = Object.freeze(Object.assign(Object.create(null), signals));

/** `text` without its trailing `/` characters. Replaces `/\/+$/`, which took quadratic time on a long run of `/` followed by another character. */
export function trimTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 47) end--;
  return text.slice(0, end);
}
