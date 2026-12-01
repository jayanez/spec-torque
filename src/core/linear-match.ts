// Engine patterns rewritten to match in linear time with exactly the results of the regexes they
// replace (kept verbatim in tests/linear-match.test.ts). Each old regex retried a greedy or lazy run at
// every position of a long run of words, digits or whitespace, which took quadratic time or worse on
// content under the 1 MB read limit.

const lineBreak = /[\n\r\u2028\u2029]/;
const conjunction = /\b(?:and|y)\b/i;
const semicolon = /;/;
const modal = /\b(?:MUST|SHALL|DEBE)\b/gi;

/**
 * Whether a `lead` match is followed on the same line, at least one character later, by MUST, SHALL
 * or DEBE: `new RegExp(lead.source + '.+\\b(?:MUST|SHALL|DEBE)\\b', 'i')`. `.` stops at a line
 * break, and the earliest lead match leaves the most room, so one search per line is enough.
 */
function leadBeforeModal(text: string, lead: RegExp): boolean {
  return text.split(lineBreak).some(segment => {
    const first = lead.exec(segment);
    if (!first) return false;
    modal.lastIndex = first.index + first[0].length + 1;
    return modal.test(segment);
  });
}

/** E2.1: `/\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i.test(text)`. */
export const conjoinedObligation = (text: string) => leadBeforeModal(text, conjunction);

/** E2.1: `/;.+\b(?:MUST|SHALL|DEBE)\b|\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i.test(text)`. */
export const compoundObligation = (text: string) => leadBeforeModal(text, semicolon) || conjoinedObligation(text);

/**
 * H94 (#94): rules 1-6 of the policy in docs/precision-h94.md, on a line without `[NEEDS CLARIFICATION: …]` markers.
 * A coordinated noun-list subject before exactly one normative modal and one predicate is one obligation:
 * `Credentials, tokens and secrets MUST NOT enter any image.` Rule 7 (not a continuation) needs the line's
 * context, so the caller checks it. The results equal `exempt` in scripts/precision/e21-policy.ts (the frozen
 * reference, compared in tests/linear-match.test.ts); every step here is one pass over the line.
 */
export function coordinatedSubject(line: string): boolean {
  if (line.includes(';')) return false; // rule 1
  normativeModal.lastIndex = 0;
  const first = normativeModal.exec(line);
  if (!first || normativeModal.exec(line)) return false; // rule 2
  if (conjunction.test(line.slice(first.index + first[0].length))) return false; // rule 3
  const subject = withoutTrailingNegation(line.slice(0, first.index).replace(statementStart, '').trim()); // rule 4
  if (!isNounList(subject)) return false;
  const items = splitItems(subject);
  if (items.length === 2 && subject.includes(',')) return false; // rule 4: "A, and B" joins clauses, not a list
  return !items.flatMap(item => item.trim().split(/\s+/u)).some(word => clauseWord.test(word) || partyWord.test(word.replace(/`/gu, ''))); // rules 5, 6
}

// Rule 2: the engine's normative modal set, every occurrence, in any case.
const normativeModal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/giu;
// Rule 4: quote and list markers, a checkbox, an opening ** or __, and an optional requirement ID with an optional
// closing ** or __ and one optional :, ., em dash, en dash or hyphen on either side of it. Each optional part
// starts with a character the part before cannot take, so no two quantifiers compete for the same text.
const statementStart = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[[ xX]\]\s+)?(?:(?:\*\*|__)\s*)?(?:(?:FR|NFR|REQ|R)-\d+(?!\.\d)\b\s*(?:[:.—–-]\s*(?:(?:\*\*|__)\s*)?|(?:\*\*|__)\s*(?:[:.—–-]\s*)?)?)?/iu;
const trailingNegation = /(?:no|nunca)$/iuy;
const whitespace = /\s/u;
const listConjunction = /(?:and|or|y|o|e|u)(?=\s)/iuy;
const determinerWord = /^(?:the|a|an|any|all|every|each|no|our|its|their|el|la|los|las|un|una|unos|unas|cada|todo|toda|todos|todas|cualquier|ningún|ninguna|su|sus)$/iu;
const conjunctionWord = /^(?:and|or|y|o|e|u)$/iu;
const wordToken = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/uy;
const codeToken = /`[^`\s]+`/uy;
const spaceToken = /\s+/uy;
// Rule 5: connectives, pronouns, auxiliaries and clause openers. Rule 6: responsible parties (actors and components).
const clauseWord = /^(?:and|or|nor|y|o|e|u|ni|when|if|while|after|before|unless|once|until|then|where|which|that|who|whose|given|it|they|them|we|you|he|she|this|these|those|there|here|is|are|was|were|has|have|be|been|esto|eso|ello|él|ella|ellos|ellas|nosotros|se|cuando|si|mientras|después|antes|salvo|hasta|entonces|donde|que|quien|cuyo|cuya|dado|es|son|está|están|fue|ha|han)$/iu;
const partyWord = /^(?:users?|visitors?|actors?|customers?|clients?|servers?|services?|systems?|applications?|backends?|frontends?|workers?|gateways?|modules?|components?|operators?|administrators?|admins?|developers?|maintainers?|reviewers?|owners?|engineers?|authors?|contributors?|approvers?|auditors?|analysts?|teams?|usuari[oa]s?|visitantes?|actor(?:es)?|clientes?|servidor(?:es)?|servicios?|sistemas?|aplicaci(?:ón|ones)|módulos?|componentes?|operador(?:a|es|as)?|administrador(?:a|es|as)?|desarrollador(?:a|es|as)?|mantenedor(?:a|es|as)?|revisor(?:a|es|as)?|propietari[oa]s?|dueñ[oa]s?|ingenier[oa]s?|autor(?:a|es|as)?|colaborador(?:a|es|as)?|aprobador(?:a|es|as)?|auditor(?:a|es|as)?|analistas?|equipos?)$/iu;

/** `text.replace(/\s+(?:no|nunca)$/iu, '').trim()` on trimmed text: a Spanish negation before the modal belongs to it. */
function withoutTrailingNegation(text: string): string {
  for (const length of [2, 5]) {
    const at = text.length - length;
    trailingNegation.lastIndex = at;
    if (at > 0 && whitespace.test(text[at - 1]) && trailingNegation.test(text)) return text.slice(0, at).trim();
  }
  return text;
}

/** The end of the word or code span that starts at `i`, or 0. ASCII letters and digits are read directly. */
function ascii(c: number): boolean {
  return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57);
}
function wordEnd(text: string, i: number): number {
  if (ascii(text.charCodeAt(i))) {
    let j = i + 1;
    while (j < text.length && (ascii(text.charCodeAt(j)) || text[j] === '-' || text[j] === "'")) j++;
    // A word that runs into any other character is read by the full pattern.
    if (j === text.length || text.charCodeAt(j) < 128) return j;
  }
  wordToken.lastIndex = codeToken.lastIndex = i;
  return wordToken.test(text) ? wordToken.lastIndex : codeToken.test(text) ? codeToken.lastIndex : 0;
}

/** The end of the whitespace run that starts at `i` (`i` itself when there is none). */
function spaceEnd(text: string, i: number): number {
  while (i < text.length && (text.charCodeAt(i) === 32 || text.charCodeAt(i) === 9)) i++;
  spaceToken.lastIndex = i;
  return spaceToken.test(text) ? spaceToken.lastIndex : i;
}

/**
 * Whether `text` matches `^item(?:separator item)+$`, where an item is `(?:determiner\s+)?word(?:\s+word){0,2}`
 * and a separator `\s*,\s*(?:conjunction\s+)?|\s+conjunction\s+`. The tokens are read once while the set of
 * states the pattern can be in is kept; it holds at most a few dozen states, so this takes linear time.
 */
function isNounList(text: string): boolean {
  // A state packs its place, the words read in the current item (0-4), whether that item starts with a determiner
  // and whether a separator was read: place * 20 + words * 4 + determiner * 2 + listed. Places: WORD after a word
  // of an item, GAP after the space that follows one, COMMA and COMMA_SPACE inside the first separator form,
  // CONJUNCTION before the space that closes a separator, ITEM where an item starts.
  const WORD = 0, GAP = 20, COMMA = 40, COMMA_SPACE = 60, CONJUNCTION = 80, ITEM = 100;
  let states = new Int32Array(120), next = new Int32Array(120);
  const seen = new Uint32Array(120);
  states[0] = ITEM;
  let size = 1, step = 0;
  for (let i = 0; i < text.length;) {
    let kind: 0 | 1 | 2; // space, comma, word
    let determiner = false, conjunctive = false;
    const code = text.charCodeAt(i);
    if (code === 44) { kind = 1; i++; }
    else if (code === 32 || code === 9 || whitespace.test(text[i])) { kind = 0; i = spaceEnd(text, i); }
    else {
      const end = wordEnd(text, i);
      if (!end) return false;
      kind = 2;
      // Determiners and conjunctions are at most nine characters long, so longer words need no test.
      if (end - i <= 9) {
        const word = text.slice(i, end);
        determiner = determinerWord.test(word);
        conjunctive = conjunctionWord.test(word);
      }
      i = end;
    }
    step++;
    let count = 0;
    for (let k = 0; k < size; k++) {
      const state = states[k], place = state - (state % 20), words = (state % 20) >> 2, first = state & 2, listed = state & 1;
      // Up to two successors; -1 for none.
      let a = -1, b = -1;
      if (kind === 0) a = place === WORD ? GAP + (state % 20) : place === COMMA ? COMMA_SPACE + 1 : place === CONJUNCTION ? ITEM + 1 : -1;
      else if (kind === 1) a = place === WORD || place === GAP ? COMMA + 1 : -1;
      else if (place === ITEM || place === COMMA || place === COMMA_SPACE) {
        a = WORD + 4 + (determiner ? 2 : 0) + listed;
        if (place !== ITEM && conjunctive) b = CONJUNCTION + 1;
      } else if (place === GAP) {
        if (words < (first ? 4 : 3)) a = WORD + (words + 1) * 4 + first + listed;
        if (conjunctive) b = CONJUNCTION + 1;
      }
      for (const successor of [a, b]) if (successor >= 0 && seen[successor] !== step) { seen[successor] = step; next[count++] = successor; }
    }
    if (!count) return false;
    [states, next] = [next, states];
    size = count;
  }
  for (let k = 0; k < size; k++) if (states[k] < GAP && (states[k] & 1)) return true;
  return false;
}

/** `text.split(separator).filter(Boolean)` for the noun-list separator, matched leftmost as the regex is. */
function splitItems(text: string): string[] {
  const items: string[] = [];
  let from = 0;
  for (let i = 0; i < text.length;) {
    if (!whitespace.test(text[i]) && text[i] !== ',') { i++; continue; }
    // A match starts at the first space of a run (or at a comma) and depends only on where the run ends.
    const runEnd = spaceEnd(text, i);
    let end = -1;
    if (text[runEnd] === ',') {
      end = spaceEnd(text, runEnd + 1);
      listConjunction.lastIndex = end;
      if (listConjunction.test(text)) end = spaceEnd(text, listConjunction.lastIndex);
    } else if (runEnd > i) {
      listConjunction.lastIndex = runEnd;
      if (listConjunction.test(text)) end = spaceEnd(text, listConjunction.lastIndex);
    }
    if (end < 0) { i = Math.max(runEnd, i + 1); continue; }
    items.push(text.slice(from, i));
    from = i = end;
  }
  items.push(text.slice(from));
  return items.filter(Boolean);
}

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
