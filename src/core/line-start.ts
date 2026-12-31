// Markup at the start of a line, matched in linear time.
//
// As single regexes, these patterns let a leading `\s*` (or a marker's trailing whitespace) and a
// later optional whitespace run split the same run in every way whenever the rest failed, which took
// quadratic time on a long whitespace line (about 60 s on 200,000 characters). The split never changes
// the result: each optional part starts with a character that the parts after it cannot start with
// (whitespace, `#`, `>`, a list marker followed by whitespace, `[`), so the rest can only begin where
// every part has matched greedily. Every part is optional, so the greedy prefix always matches; it is
// matched once and the rest is read at its end only.

// Block shapes shared by the analysis and (H367) the Kiro trace.
/** A list item, and its indentation (a tab counts four; H217b). */
export const listItem = /^(\s*)(?:[-*+]|\d+[.)])(?:[ \t]|$)/;
/** Lines that no wrapped line continues. */
export const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
export const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;
export const headingLevel = (text: string) => /^\s*(#{1,6})[ \t]/.exec(text)?.[1].length ?? 0;

// H3a (#83): an ID defines a requirement only in a defining position: first on the line after an
// optional heading marker, list marker, task checkbox and bold or code markup. Table cells restate
// IDs (traceability), and a dotted sub-ID such as REQ-2.1 does not define its parent REQ-2.
const definingPrefix = /^\s*(#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|`)?[ \t]*/i;
/** The requirement ID families the analysis reads (H171 adds the Spanish RF and RNF). Admission reads FR, NFR and REQ anywhere on a line, and RF and RNF only as a definition (H171b, analyze.ts). */
export const spanishFamilies = 'RF|RNF';
export const idFamilies = `FR|NFR|REQ|R|${spanishFamilies}`;
/** Whether an ID, or the start of one, is a Spanish RF or RNF ID. */
export const isSpanishId = (id: string) => /^RN?F-/i.test(id);
/** A requirement ID of any family, wherever it stands on a line: references and definitions (analyze.ts), and the builder's references (#191). */
export const requirementId = new RegExp(String.raw`\b(?:${idFamilies})-\d+\b`, 'gi');
const leadingId = new RegExp(String.raw`(?:${idFamilies})-\d+(?!\.\d)\b`, 'iy');

/**
 * Where a line's defining position starts, after its leading markup, and whether that markup holds a heading marker.
 * Shared by the analysis (`definingId` below) and the change report (changes.ts), which read different ID grammars
 * there. When the ID after the markup fails, giving back a heading marker cannot help, as above, so the heading flag
 * is the one the single regexes captured.
 */
export function definingPosition(text: string): { at: number; heading: boolean } {
  const prefix = definingPrefix.exec(text)!;
  return { at: prefix[0].length, heading: prefix[1] !== undefined };
}

/** The requirement ID in a line's defining position, as written, or undefined when there is none. */
export function definingId(text: string): string | undefined {
  leadingId.lastIndex = definingPosition(text).at;
  return leadingId.exec(text)?.[0];
}

/** The requirement ID a line defines, upper-cased. */
export const definedId = (text: string) => definingId(text)?.toUpperCase();

// H366 (#366): an ID-shaped token outside the recognized families (`PERF-1`, `SEC-1`, `NF-1.2`), with optional closing markup, then
// `:` or a dash followed by a space or tab. Upper case only, and only with the separator, so that not every uppercase token is a requirement.
const idShape = String.raw`[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+(?:\.\d+)*`;
const unrecognizedToken = new RegExp(String.raw`(${idShape})(?:\*\*|__|${'`'})?[ \t]*(?::|[-–—][ \t])`, 'y');
const wholeToken = new RegExp(`^${idShape}$`);
const recognizedFamily = new RegExp(String.raw`^(?:${idFamilies})-\d`, 'i');
// Amendment H366-3: a recognized ID behind a hyphen-joined namespace (`VPC-REQ-01`, `SRS-RF-01`, `SPEC-12-FR-3`) is in its family
// too, as references.ts reads it (H9, H171a): the family is what follows the namespace.
const namespacedFamily = new RegExp(String.raw`-(?:${idFamilies})-\d+(?:\.\d+)*$`, 'i');

// H429 (#429): a success criterion is `SC-` and digits only; `SC-1.2`, `SC-AUTH-001` and `APP-SC-001` stay unrecognized.
const criterion = /^SC-\d+$/;
/** A success criterion's ID wherever it stands on a line: the citations C1.3 reads. */
export const criterionId = /\bSC-\d+\b/gi;

const outsideFamilies = (id: string) => !recognizedFamily.test(id) && !namespacedFamily.test(id);
/** H367 (#367): whether a whole token is an ID of H366's shape outside the recognized families (`PERF-1`). */
export const unrecognizedId = (token: string) => wholeToken.test(token) && outsideFamilies(token);

/** The ID-shaped token outside the recognized families in a line's defining position, or undefined. */
function definingToken(text: string): string | undefined {
  unrecognizedToken.lastIndex = definingPosition(text).at;
  const id = unrecognizedToken.exec(text)?.[1];
  return id && outsideFamilies(id) ? id : undefined;
}

/** H366 (#366): the ID in a line's defining position when it is ID-shaped but in no recognized family and (H429) no success criterion. */
export function unrecognizedDefiningId(text: string): string | undefined {
  const id = definingToken(text);
  return id && !criterion.test(id) ? id : undefined;
}

/** H429 (#429): the success criterion in a line's defining position, with the shape and separator of H366. */
export function criterionDefiningId(text: string): string | undefined {
  const id = definingToken(text);
  return id && criterion.test(id) ? id : undefined;
}

/**
 * H171b (#171): the RF or RNF ID a line defines, upper-cased, when a word of three or more letters follows it once every
 * requirement ID is removed. A list of IDs (`RF-001, RF-002`), a trace (`RF-001 → T003`) or a bare label is no definition.
 */
export function spanishDefinition(text: string): string | undefined {
  leadingId.lastIndex = definingPosition(text).at;
  const id = leadingId.exec(text)?.[0];
  if (!id || !isSpanishId(id)) return undefined;
  const rest = text.slice(leadingId.lastIndex).replace(requirementId, ' ');
  return /\p{L}{3,}/u.test(rest) ? id.toUpperCase() : undefined;
}

// H104a (#104): quote, list, checkbox and bold markup before a role subject.
const markupPrefix = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[[ xX]\]\s+)?(?:\*\*|__)?\s*/iu;

/**
 * Matches a sticky pattern right after the line's leading markup; the match ends where the single
 * pattern `markup + rest` ended, with the same groups. The rest must not be able to start with
 * whitespace, `>`, `[` or a digit. It may start with `**` or `__`: the markup's bold is optional, and a
 * list `*` needs whitespace after it, so the rest then reads the same bold.
 */
export function afterMarkup(text: string, rest: RegExp): RegExpExecArray | null {
  if (!rest.sticky) throw new TypeError('afterMarkup needs a sticky (y) pattern.');
  rest.lastIndex = markupPrefix.exec(text)![0].length;
  return rest.exec(text);
}
