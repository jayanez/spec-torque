import { LimitError } from './limits.js';
import { byCodePoint, contentHash, inFeatureScope, lineScope, type LineScope } from './artifacts.js';
import { DIMENSIONS, PRACTICES } from './catalog.js';
import { decisionMatcher, type DecisionMatcher } from './decisions.js';
import { afterMarkup, criterionDefiningId, criterionId, definedId, definingId, headingLevel, idFamilies, isSpanishId, listItem, requirementId, spanishDefinition, spanishFamilies, thematicBreak, unrecognizedDefiningId } from './line-start.js';
import { kiroTrace, shownId, type KiroTrace, type ReadId } from './kiro-trace.js';
import { boundedQuantity, compoundObligation, conjoinedObligation, practiceSignals } from './linear-match.js';
import { idRanges, isOwnSpec, namespaceOf, qualifierOf, rangePattern, textBefore } from './references.js';
import { render, type FindingCode, type ReasonCode } from './i18n.js';
import type { AnalyzeOptions, Artifact, ArtifactSet, Assessment, Evidence, Finding, MessageParams, OutsideDefinition, PracticeResult, Role, Status } from './types.js';
export const ENGINE_VERSION = '0.1.41';
export const RUBRIC_VERSION = 'epic-heuristic-2';
// H171 (#171): RF and RNF (requisito funcional and no funcional) are read like FR and NFR everywhere but in admission (below), where
// H171b admits them only in a definition.
const requirementIdTest = new RegExp(requirementId.source, 'i');
const spanishId = new RegExp(String.raw`\b(?:${spanishFamilies})-\d+\b`, 'gi');
const spanishIdTest = new RegExp(spanishId.source, 'i');
const rIdTest = /\bR-\d+\b/i;
// H171a: namespaces are joined to an ID within its family class (RF/RNF, or the earlier families), so an `SRS-RF-01` definition does not make `SRS` an own namespace of an `SRS-FR-02` citation.
const familyOfId = (id: string) => isSpanishId(id) ? 'es:' : '';
// Match complete Unicode words, including accented Spanish and plural forms.
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/iu;
const calendarMay = /(?<![\p{L}\p{N}\p{M}_])(?:May[ \t]+(?:\d{4}|(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?)(?=[,.]|[ \t]+(?:is|was)\b)|(?:[Ii]n|[Dd]uring|[Ss]ince|[Uu]ntil|[Oo]f)[ \t]+May(?![\p{L}\p{N}\p{M}_]))/gu;
const monthItem = (name: string) => `(?:${name}|\`${name}\`|"${name}"|'${name}'|“${name}”|‘${name}’)`;
const monthEnumerationMay = new RegExp(
  `(?<![\\p{L}\\p{N}\\p{M}_])(${monthItem('Apr(?:il)?')}[ \\t]*,[ \\t]*)${monthItem('May')}([ \\t]*,[ \\t]*${monthItem('Jun(?:e)?')})(?![\\p{L}\\p{N}\\p{M}_])`,
  'giu',
);
const idPrefix = new RegExp(String.raw`\b(?:${idFamilies})-\d+\s*:?`, 'gi');
const hasNormativeModal = (text: string) => modal.test(
  text.normalize('NFC').replace(calendarMay, ' ').replace(monthEnumerationMay, '$1 $2'),
);
/** H5a (#78): a list item or paragraph with its hard-wrapped continuation lines; `defined` when its first line has a defining ID. */
interface Unit { defined: boolean }
/**
 * `fenced`: inside a fenced code block or a fence run. `section`: the nearest heading above the line (H104a). `decision` (H188, #188): a
 * line the project declares an open decision (a configured marker, or a section under a configured heading); it is no requirement
 * line, so the line rules, the spec ratios and the opposite-obligation pairing skip it. `admitted`: what `requirement` would be without
 * that override, which the identifier machinery (definitions, resolution, own namespaces) keeps using.
 */
interface Line extends Evidence { artifact: Artifact; scope: LineScope; requirement: boolean; admitted: boolean; decision: boolean; heading: boolean; continuation: boolean; unit: Unit; fenced: boolean; section: string }
// Lines that start a block (or are a fence run), and lines that cannot be continued.
const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const fenceStart = /^\s*(?:```|~~~)/;
function linesOf(artifact: Artifact, matcher?: DecisionMatcher): Line[] {
  const scope = lineScope(artifact.path);
  let fenced = false;
  let decisionLevel = 0;
  let continuable = false;
  let unit: Unit = { defined: false };
  let section = '';
  return artifact.content.split(/\r?\n/).map((text, index) => {
    const fenceRun = fenceStart.test(text);
    if (fenceRun) fenced = !fenced;
    const scenario = /^\s*(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)\b/i.test(text);
    // H52c (#52): a scenario step that carries a normative modal is a requirement (label guide v2); one
    // without a modal is acceptance, even with an ID. H171b (#171): a spec line that defines an RF or RNF ID is a
    // requirement; a line that only mentions one is not (H2c), and FR, NFR and REQ keep their mention rule.
    const admitted = scope === 'all' && !fenced && !/^\s*(?:#|>|```|~~~)/.test(text) &&
      (scenario ? hasNormativeModal(text) : /\b(?:FR|NFR|REQ)-\d+\b/i.test(text) || hasNormativeModal(text) ||
        (artifact.role === 'spec' && spanishDefinition(text) !== undefined));
    const textLine = !fenced && !fenceRun && text.trim() !== '' && !thematicBreak.test(text);
    const heading = !fenced && /^\s*#{1,6}[ \t]/.test(text);
    // H188 (#188): a heading section ends at the next heading of the same or a higher level.
    let decision = false;
    if (matcher && scope === 'all' && !fenced && !fenceRun) {
      if (heading) {
        if (decisionLevel && headingLevel(text) <= decisionLevel) decisionLevel = 0;
        if (!decisionLevel && matcher.heading(text)) decisionLevel = headingLevel(text);
      } else decision = textLine && (decisionLevel > 0 || matcher.marker(text));
    }
    const requirement = admitted && !decision;
    // An unindented line led by a defining ID starts its own unit (one requirement per line).
    const continuation = continuable && textLine && !blockStart.test(text) && !(/^\S/.test(text) && definedId(text));
    if (!continuation) unit = { defined: Boolean(definedId(text)) };
    continuable = textLine && !closedBlock.test(text);
    if (heading) section = text;
    return { path: artifact.path, line: index + 1, text, artifact, scope, requirement, admitted, decision, heading, continuation, unit, fenced: fenced || fenceRun, section };
  });
}
/** How many quotes, code blocks and headings of a text a wording review skips. */
export interface NotEvaluated { quotes: number; codeBlocks: number; headings: number }
/**
 * #467: the quotes, code blocks and headings whose lines `linesOf` never admits as requirements, so the four checks of a wording
 * review (lifecycle-review.ts) give no findings in them. Practices still read them, and an ID in a heading still identifies the lines below it.
 * It counts blocks that hold text, and only the outermost: what a quote or a code block contains belongs to it.
 * - Quote: consecutive lines that start with `>`. A line without it ends the quote and is evaluated, also where Markdown would continue the quote.
 * - Code block: from a run of ``` or ~~~ to the next run of either, or to the end.
 * - Heading: a line that starts with `#`.
 * An underlined (setext) heading and code marked only by indentation are evaluated as prose, so they are not counted.
 * lifecycle-text.ts counts the elements of HTML and ADF that it leaves out in the same way.
 */
export function notEvaluatedIn(content: string): NotEvaluated {
  const counts: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
  let open: 'quotes' | 'codeBlocks' | undefined;
  let counted = false;
  for (const { text, fenced } of linesOf({ path: 'text.md', content, role: 'spec', featureId: '', framework: 'generic', archived: false })) {
    const fenceRun = fenced && fenceStart.test(text);
    const kind = fenceRun && open === 'codeBlocks' ? undefined : fenced ? 'codeBlocks' : /^\s*>/.test(text) ? 'quotes' : undefined;
    if (kind !== open) { open = kind; counted = false; }
    // The words after an opening run name a language, unless the run closes on its own line.
    const holdsText = fenceRun ? /^\s*`{3,}[^`]+`/.test(text) : /[^\s>]/.test(text);
    if (open && holdsText && !counted) { counts[open]++; counted = true; }
    if (!fenced && /^\s*#/.test(text) && /[^\s#]/.test(text)) counts.headings++;
  }
  return counts;
}
// H52 (#52, Amendment H52-1): a spec heading that defines one FR, NFR or REQ requirement and has content
// under it is an identified requirement unit for I1.2 and I2.2, even when no admitted line follows
// (scenario steps, prose without a modal). R- also numbers risks and releases; a second ID names a
// range or a cross-reference; a removal word marks a requirement that no longer applies.
const removalWord = /(?<!\p{L})(?:removed|deprecated|superseded|withdrawn|obsolete|(?:eliminad|obsolet|retirad|reemplazad)[oa]s?)(?!\p{L})/iu;
function requirementHeadings(lines: Line[]): Line[] {
  return lines.filter((line, i) => {
    if (!line.heading || line.artifact.role !== 'spec' || line.scope !== 'all') return false;
    const id = definedId(line.text);
    if (!id || id.startsWith('R-') || (line.text.match(requirementId) ?? []).length !== 1 || removalWord.test(line.text)) return false;
    const level = headingLevel(line.text);
    for (let j = i + 1; j < lines.length && lines[j].path === line.path; j++) {
      const next = lines[j];
      if (next.heading) { if (headingLevel(next.text) <= level) return false; continue; }
      if (next.text.trim() !== '' && !thematicBreak.test(next.text)) return true;
    }
    return false;
  });
}
/** Spec requirement lines without their own ID that inherit one from the nearest preceding defining heading. */
function inheritedLines(lines: Line[]): Set<Line> {
  const inherited = new Set<Line>();
  let path = '';
  let current: string | undefined;
  for (const line of lines) {
    if (line.path !== path) { path = line.path; current = undefined; }
    if (line.artifact.role !== 'spec') continue;
    if (line.heading) { current = definedId(line.text); continue; }
    if (line.requirement && current && !identifiedOnLine(line)) inherited.add(line);
  }
  return inherited;
}
const requirementIdIn = (text: string) => requirementIdTest.test(text);
/** A line's own ID, or (H5a) a defining ID on the first line of the item or paragraph it belongs to. */
const identifiedOnLine = (line: Line) => requirementIdIn(line.text) || line.unit.defined;
/** Defining positions per feature-qualified ID, among admitted spec lines and spec headings. */
function definitionsOf(lines: Line[]): Map<string, Line[]> {
  const definitions = new Map<string, Line[]>();
  for (const line of lines) {
    if (line.artifact.role !== 'spec' || !(line.admitted || line.heading) || line.continuation) continue;
    const id = definedId(line.text);
    if (!id) continue;
    const key = line.artifact.featureId + ':' + id;
    definitions.set(key, [...(definitions.get(key) ?? []), line]);
  }
  return definitions;
}
const indentedContinuation = (line: Line | undefined) => Boolean(line?.continuation && /^\s/.test(line.text));
/** H366a (#366): the line at `index` and the indented continuations directly after it, as one line of text. */
function unitText(lines: Line[], index: number): string {
  let end = index + 1;
  while (indentedContinuation(lines[end])) end++;
  return lines.slice(index, end).map(l => l.text.trim()).join(' ');
}
/**
 * H366 (#366): the unrecognized requirement IDs per feature: on the lines `definitionsOf` reads (an unindented continuation too, one
 * requirement per line), an ID-shaped token outside the recognized families in the defining position. Unique, sorted by code point.
 * H366a: the line counts too when its only modal is on an indented continuation, as in a hard-wrapped requirement. This decides
 * C1.3 alone: `admitted` and `requirement` stay per line.
 */
function unrecognizedOf(lines: Line[]): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const [index, line] of lines.entries()) {
    if (line.artifact.role !== 'spec' || line.fenced || indentedContinuation(line)) continue;
    const id = unrecognizedDefiningId(line.text);
    if (!id || !(line.admitted || line.heading || (line.scope === 'all' && hasNormativeModal(unitText(lines, index))))) continue;
    found.set(line.artifact.featureId, (found.get(line.artifact.featureId) ?? new Set()).add(id));
  }
  return new Map([...found].map(([feature, ids]) => [feature, [...ids].sort(byCodePoint)]));
}
/**
 * H429 (#429): the success criteria per feature that are requirements (`SC-<digits>` leading a line as above, with a normative modal
 * in its unit) and that no tasks line of the feature cites. Unique, sorted by code point. Like the IDs above, they decide C1.3 alone:
 * their citations are no references, so no finding, traceability entry or evidence comes from them.
 */
function uncitedCriteriaOf(lines: Line[]): Map<string, string[]> {
  const uncited = new Map<string, Set<string>>();
  for (const [index, line] of lines.entries()) {
    if (line.artifact.role !== 'spec' || line.scope !== 'all' || line.fenced || indentedContinuation(line)) continue;
    const id = criterionDefiningId(line.text);
    if (!id || !hasNormativeModal(unitText(lines, index))) continue;
    uncited.set(line.artifact.featureId, (uncited.get(line.artifact.featureId) ?? new Set()).add(id));
  }
  for (const line of lines) {
    const criteria = line.artifact.role === 'tasks' ? uncited.get(line.artifact.featureId) : undefined;
    if (criteria?.size) for (const { id } of citedIds(line.text, criterionId, criterionRange)) criteria.delete(id.toUpperCase());
  }
  return new Map([...uncited].filter(([, ids]) => ids.size).map(([feature, ids]) => [feature, [...ids].sort(byCodePoint)]));
}
/** In path (code-point) then line order: the first is the location an `I2.3.defined-outside-scope` finding names. */
const byLocation = (a: OutsideDefinition, b: OutsideDefinition) => byCodePoint(a.path, b.path) || a.line - b.line;
/**
 * H189 (#189): the defining positions of the active specification documents among `artifacts`, as a scope reads its own
 * (`definitionsOf`), in no set order (`analyze` orders them). A host lists those of the documents a scope does not read in `ArtifactSet.outside`.
 */
export function definitionsIn(artifacts: readonly Artifact[]): OutsideDefinition[] {
  const lines = artifacts.filter(a => a.role === 'spec' && !a.archived).flatMap(a => linesOf(a));
  return [...definitionsOf(lines)].flatMap(([key, entries]) => entries.map(l => ({ id: key.slice(key.lastIndexOf(':') + 1), path: l.path, line: l.line })));
}
/**
 * One feature of a set, or the whole set for `null`. H189 (#189): the result keeps the set's `outside` definitions and adds
 * those of the active specification documents it leaves out, so a reference defined there says where.
 */
export function selectFeature(set: ArtifactSet, feature: string | null): ArtifactSet {
  if (feature === null) return set;
  const artifacts = set.artifacts.filter(artifact => inFeatureScope(artifact, feature));
  const kept = new Set(artifacts);
  const outside = [...(set.outside ?? []), ...definitionsIn(set.artifacts.filter(artifact => !kept.has(artifact)))];
  return { ...set, artifacts, ...outside.length ? { outside } : {} };
}
// H173a (#173): the change report's range grammar (references.ts) over the analysis families, in any case, at word boundaries.
const idRange = rangePattern(`(?:${idFamilies})-`, 'i', 'A-Za-z0-9_-');
const criterionRange = rangePattern('SC-', 'i', 'A-Za-z0-9_-');
/** At most this many IDs from all the ranges of one plan or tasks line (Amendment H173-2), so a line's citations stay linear in its length. */
const RANGE_BUDGET = 200;
/** An ID a plan or tasks line cites, at the index whose preceding text qualifies it. */
interface Reference { id: string; index: number }
/**
 * The IDs a line cites: each expanded range stands for every ID it covers (H173a), in place of the IDs written inside it.
 * Requirement IDs, or (H429) the IDs `single` and `range` match, with a budget of their own.
 */
function citedIds(text: string, single: RegExp = requirementId, range: RegExp = idRange): Reference[] {
  const ranges = idRanges(text, range, RANGE_BUDGET).filter(range => range.covered.length);
  const inRange = (index: number) => ranges.some(range => index >= range.index && index < range.end);
  const direct = [...text.matchAll(single)].filter(match => !inRange(match.index)).map(match => ({ id: match[0], index: match.index }));
  const expanded = ranges.flatMap(range => range.covered.map(id => ({ id, index: range.index })));
  return [...direct, ...expanded].sort((a, b) => a.index - b.index);
}
/**
 * Requirement references per plan or tasks line. H8 (#80): a bare R-n is a reference only when the
 * feature's spec documents use the R- family; otherwise it is a label local to that document.
 */
function referencesOf(lines: Line[]): Map<Line, Reference[]> {
  // H171: the same gate for RF and RNF, so a radio-frequency code such as RF-433 is no reference in a specification that uses no RF ID.
  const specs = lines.filter(l => l.artifact.role === 'spec');
  const featuresUsing = (pattern: RegExp) => new Set(specs.filter(l => pattern.test(l.text)).map(l => l.artifact.featureId));
  const rFamily = featuresUsing(rIdTest), spanishFamily = featuresUsing(spanishIdTest);
  const familyOf = (id: string) => /^R-/i.test(id) ? rFamily : isSpanishId(id) ? spanishFamily : undefined;
  return new Map(lines.filter(l => ['plan', 'tasks'].includes(l.artifact.role)).map(l => [l,
    citedIds(l.text).filter(reference => familyOf(reference.id)?.has(l.artifact.featureId) ?? true)]));
}
/** A reference on a plan or tasks line, and whether it resolves in its feature (I2.3). `external`: its own line qualifies it by another specification. */
interface Resolution { line: Line; reference: Reference; id: string; resolved: boolean; external: boolean }
/**
 * Resolves every reference against the feature's defining positions and, as before, any ID on an admitted spec line.
 * H171: an RF or RNF ID named on any spec line resolves, requirement line or not, so a modal-less `RF-001:` definition cited by a
 * task is no undefined reference; the other families resolve from admitted lines only. H9: namespaces that the feature's own spec
 * lines join to an ID qualify a reference as the feature's own.
 */
function resolveReferences(lines: Line[], references: Map<Line, Reference[]>, definitions: Map<string, Line[]>): { resolutions: Resolution[]; read: ReadId } {
  const resolvable = new Set(definitions.keys());
  for (const line of lines.filter(l => l.artifact.role === 'spec')) {
    for (const raw of line.text.match(line.admitted ? requirementId : spanishId) ?? []) resolvable.add(line.artifact.featureId + ':' + raw.toUpperCase());
  }
  const ownNamespaces = new Set<string>();
  for (const line of lines.filter(l => l.artifact.role === 'spec' && (l.admitted || l.heading))) {
    for (const match of line.text.matchAll(requirementId)) {
      const namespace = namespaceOf(textBefore(line.text, match.index), match[0]);
      if (namespace) ownNamespaces.add(line.artifact.featureId + ':' + familyOfId(match[0]) + namespace);
    }
  }
  const external = (featureId: string, prefix: string, id: string) => {
    const qualifier = qualifierOf(prefix, id);
    return qualifier !== undefined && !ownNamespaces.has(featureId + ':' + familyOfId(id) + qualifier) && !isOwnSpec(qualifier, featureId);
  };
  const read: ReadId = (featureId, prefix, raw) => {
    const id = raw.toUpperCase();
    const resolved = resolvable.has(featureId + ':' + id);
    return { id, resolved, external: !resolved && external(featureId, prefix, raw) };
  };
  const resolutions = [...references].flatMap(([line, cited]) => cited.map(reference =>
    ({ line, reference, ...read(line.artifact.featureId, textBefore(line.text, reference.index), reference.id) })));
  return { resolutions, read };
}
const evidenceOf = (line: Evidence): Evidence => ({ path: line.path, line: line.line, text: line.text.slice(0, 300) });
const vagueTerms = /\b(fast|quickly|easily|user-friendly|scalable|etc\.?|as needed|rápid[oa]s?|fácilmente|amigable|escalable|etcétera|cuando sea necesario)\b/giu;
const minimumDuration = /(?<![\p{L}\p{N}\p{M}_])al menos\s+\d+(?:[.,]\d+)?\s+(?:segundos?|minutos?|horas?|días?|semanas?)(?![\p{L}\p{N}\p{M}_])/iu;
const boundedRate = /[≤≥]\s*\d+(?:[.,]\d+)?\s+(?:entr(?:y|ies)|tickets?|requests?|turnos?|lecturas?|solicitudes?)\s+(?:per|por)\s+(?:second|minute|hour|segundo|minuto|hora)(?![\p{L}\p{N}\p{M}_])/iu;
const observableDenial = /(?<![\p{L}\p{N}\p{M}_])(?:(?:MUST|SHALL|SHOULD)\s+(?:reject|deny)|DEBE(?:N|RÁN?|RÍAN?)?\s+(?:rechazar|denegar))(?![\p{L}\p{N}\p{M}_])/iu;
const unboundedWording = new RegExp(vagueTerms.source, 'iu');
// H85 (#85): `this`/`that` lead a noun phrase ("This amendment MUST") unless the next token marks a
// pronoun: punctuation, a contraction, a modal or auxiliary, an adverb, a preposition or conjunction,
// or a verb form. The verb and adverb suffixes err towards keeping the finding.
const subjectLead = /^\s*(?:[-*]\s+)?(?:[A-Z]+-\d+:?\s*)?(?:(it|esto|eso|ello)|this|that)\b/i;
// A word in -s that is not -ss, -us or -is: a present verb form (shared by H85 and H104a).
const verbFormS = String.raw`\w*[^\Wsui]s`;
const pronounCues = [
  'must|shall|should|may|might|can|cannot|could|will|won|would', // modals (H85, H85-2)
  'is|was|are|were|be|been|being|has|had|have|does|did|do', // auxiliaries
  'also|only|never|always|then|now|still|not|alone|itself|\\w+ly', // adverbs
  'and|or|but|in|on|at|for|with|by|of|to|from|as|if|when|because|so', // prepositions and conjunctions (H85-1)
  `made|led|meant|became|took|gave|kept|${verbFormS}|\\w+ed`, // verb forms
].join('|');
// Punctuation or no next word, a contraction ('s, 'll, 'd, H85-1; -n't, H85-3), or a listed word.
const pronounNext = new RegExp(String.raw`^(?:\s*(?:$|[.,;:!?)—–-])|['’](?:s|ll|d)\b|\s+\w+n['’]t\b|\s+(?:${pronounCues})\b)`, 'i');
function pronounSubject(text: string): boolean {
  const lead = subjectLead.exec(text);
  return Boolean(lead && (lead[1] || pronounNext.test(text.slice(lead[0].length))));
}

function hasObservableCue(text: string): boolean {
  const clause = text.normalize('NFC').replace(requirementId, '');
  return !unboundedWording.test(clause) &&
    (boundedQuantity(clause) || minimumDuration.test(clause) || boundedRate.test(clause) || observableDenial.test(clause));
}

// H104a (#104): actors named by role. Besides the 0.1.16 words (now whole words), a bounded list
// of human role nouns counts in actor position: a user story, or a clause subject (after a
// determiner, or first on a line that is not a continuation) followed directly by a present verb.
// A role acting on the specification's own process does not count: process sections, dated lines,
// past forms and document objects. No cue is read inside a fenced block.
const genericActor = /(?<![\p{L}\p{N}_])(?:users?|visitors?|actors?|customers?|usuarios?|visitantes?|clientes?)(?![\p{L}\p{N}_])/iu;
const userStory = /\bas\s+an?\s+(?:[\p{L}-]+\s+){0,3}[\p{L}-]+\s*,\s*I\s+(?:want|need|can|would\s+like|should|must)\b|(?<!\p{L})como\s+(?:una?\s+)?(?:[\p{L}-]+\s+){0,3}[\p{L}-]+\s*,\s*(?:quiero|necesito|puedo|deseo|me\s+gustaría)(?!\p{L})/iu;
const roleSubject = (keywords: string, determiners: string, roles: string, verb: RegExp, pluralNoun: boolean) => ({
  verb, pluralNoun,
  start: new RegExp(String.raw`(?:(?:\*\*|__)?(?:${keywords})(?:\*\*|__)?\s+)?(?:(?:${determiners})\s+)?(?:${roles})\s+([\p{L}'’]+)`, 'iuy'),
  inner: new RegExp(String.raw`(?<![\p{L}\p{N}_'’-])(?:${determiners})\s+(?:${roles})\s+([\p{L}'’]+)`, 'giu'),
});
// Present forms only (H104a rule 4); H85's -s fragment, less the preposition "as" (H104-2) and "was" (H104a-2).
const englishVerb = new RegExp(String.raw`^(?:must|shall|should|may|might|can|cannot|could|will|would|is|are|has|have|does|do|\p{L}+n['’]t|(?!(?:as|was)$)${verbFormS})$`, 'iu');
const spanishVerb = /^(?!(?:a|ante|contra|de|desde|durante|entre|hacia|hasta|mediante|para|sobre)$)(?:debe|deben|deberá|deberán|puede|pueden|podrá|podrán|es|son|está|están|tiene|tienen|ha|han|\p{L}*(?:a|e|an|en))$/iu;
const english = roleSubject('given|when|then|and|but', 'the|a|an|each|every|any',
  '(?:developer|operator|maintainer|reviewer|administrator|admin|owner|engineer|author|contributor|approver|auditor|analyst)s?', englishVerb, true);
const spanish = roleSubject('dado(?:\\s+que)?|cuando|entonces|y', 'el|la|los|las|un|una|cada',
  '(?:desarrollador|operador|mantenedor|revisor|administrador|colaborador|aprobador|autor|auditor)(?:a|es|as)?|(?:propietari|dueñ|ingenier)(?:o|a|os|as)|analistas?', spanishVerb, false);
// Rule 7: a word in -s followed by is/are/… is a plural noun ("the operator logs are …").
const nounBefore = /^(?:is|are|was|were|has|have)$/i;
const processSection = /(?<![\p{L}])(?:clarifications?|decisions?|status|risks?|assumptions?|notes|changelog|history|revisions?|reviews?|sign-?off|approvals?|open questions?|aclaraciones|aclaración|decisiones|decisión|estado|riesgos?|supuestos?|notas|historial|revisión|revisiones|aprobación|aprobaciones|preguntas)(?![\p{L}])/iu;
const isoDate = /\b\d{4}-\d{2}-\d{2}\b/;
const documentObject = /^(?:\s+[\p{L}\p{N}'’-]+){0,5}?\s+(?:specs?|specification|plan|tasks|document|proposal|clarification|especificación|tareas|documento|borrador|propuesta|aclaración)(?![\p{L}\p{N}_])/iu;
type Language = ReturnType<typeof roleSubject>;
function subjectAt(text: string, match: RegExpExecArray, language: Language): boolean {
  const rest = text.slice(match.index + match[0].length);
  const after = /^\s+([\p{L}'’]+)/u.exec(rest)?.[1] ?? '';
  const pluralNoun = language.pluralNoun && /s$/i.test(match[1]) && !/^(?:is|has|does)$/i.test(match[1]) && nounBefore.test(after);
  return language.verb.test(match[1]) && !pluralNoun && !documentObject.test(rest);
}
function roleActor(line: Line): boolean {
  if (processSection.test(line.section) || isoDate.test(line.text)) return false;
  return [english, spanish].some(language => {
    const first = line.continuation ? null : afterMarkup(line.text, language.start);
    return Boolean(first && subjectAt(line.text, first, language)) || [...line.text.matchAll(language.inner)].some(m => subjectAt(line.text, m, language));
  });
}
/** Whether a spec line names who acts: a generic actor word, a user story or a role noun in actor position. A blank line has no words, so it names no one. */
function namesActor(line: Line): boolean {
  return !line.fenced && line.text.trim() !== '' && (genericActor.test(line.text) || userStory.test(line.text) || roleActor(line));
}

/**
 * What the trace checks read: the defining positions per feature-qualified ID, every reference with its resolution, (H366) the
 * unrecognized requirement IDs per feature, (H429) the success criteria with a normative modal that no task cites and (H367) what
 * the Kiro criteria and annotations say.
 */
interface Trace { definitions: Map<string, Line[]>; resolutions: Resolution[]; unrecognized: Map<string, string[]>; uncited: Map<string, string[]>; kiro: KiroTrace<Line> }
// H217a (#217): a task is a checkbox list item.
const taskItem = /^\s*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+\S/;
/**
 * H217a (#217): the two directions of the trace, each `supported` only when every unit holds. C2.3: every task (a checkbox item with
 * its wrapped lines, outside fences) has a reference that resolves on one of its lines. C1.3: every requirement the specification
 * defines is named by a reference that resolves on a tasks line. A plan citation, a heading above a task and a sub-item below it
 * cover nothing; an unresolved or other-specification citation counts for neither. H366 (#366): a requirement with an unrecognized
 * ID cannot be reached, so C1.3 does not hold while one exists. H429 (#429): nor while a success criterion with a normative modal is
 * cited by no task; criteria alone do not verify it, because at least one requirement must be defined. H367 (#367): a Kiro criterion
 * is a unit too, an annotation covers the checkbox item it belongs to, and neither practice holds with an unresolved part, nor C1.3
 * with criteria that were not read.
 */
function traceHolds(id: string, lines: Line[], { definitions, resolutions, unrecognized, uncited, kiro }: Trace): boolean {
  if (kiro.unresolved.length) return false;
  const cited = resolutions.filter(r => r.resolved && r.line.artifact.role === 'tasks');
  if (id === 'C1.3') {
    const reached = new Set([...kiro.reached, ...cited.map(r => r.line.artifact.featureId + ':' + r.id)]);
    return definitions.size + kiro.natives > 0 && unrecognized.size === 0 && uncited.size === 0 && !kiro.uncited.length && !kiro.unread.length &&
      [...definitions.keys()].every(key => reached.has(key));
  }
  const covered = new Set([...kiro.covered, ...cited.map(r => r.line.unit)]);
  const tasks = lines.filter(l => l.artifact.role === 'tasks' && !l.continuation && !l.fenced && taskItem.test(l.text));
  return tasks.length > 0 && tasks.every(l => covered.has(l.unit));
}

/**
 * H217b (#217): the tasks documents are organized into checkable tasks when every top-level list item (the items at the least
 * indentation of their document; wrapped lines, fenced lines and nested items are no units) is a checkbox task, and there is one.
 */
function tasksOrganized(lines: Line[]): boolean {
  const items = lines.filter(l => l.artifact.role === 'tasks' && !l.continuation && !l.fenced && !thematicBreak.test(l.text) && listItem.test(l.text))
    .map(line => ({ line, indent: listItem.exec(line.text)![1].replace(/\t/g, '    ').length }));
  const least = new Map<string, number>();
  for (const { line, indent } of items) least.set(line.path, Math.min(indent, least.get(line.path) ?? indent));
  const top = items.filter(({ line, indent }) => indent === least.get(line.path));
  return top.length > 0 && top.every(({ line }) => taskItem.test(line.text));
}

/**
 * H217c (#217): the work documents (specification, plan, tasks) have one recognizable shape when each opens with a titled level-1
 * heading, has a level-2 or level-3 section, and never goes more than one level deeper than the heading before it. Fenced lines are
 * no headings; instructions and context documents are no units.
 */
function structureStandard(lines: Line[]): boolean {
  const documents = new Map<string, Line[]>();
  for (const line of lines) {
    if (!['spec', 'plan', 'tasks'].includes(line.artifact.role)) continue;
    const document = documents.get(line.path) ?? [];
    document.push(line);
    documents.set(line.path, document);
  }
  const regular = (document: Line[]) => {
    const first = document.find(l => l.text.trim() !== '');
    const levels = document.filter(l => l.heading).map(l => headingLevel(l.text));
    return Boolean(first?.heading && /^\s*#[ \t]+\S/.test(first.text) && levels.some(level => level === 2 || level === 3) && levels.every((level, i) => level <= (levels[i - 1] ?? 0) + 1));
  };
  return documents.size > 0 && [...documents.values()].every(regular);
}
// H217d (#217): a closed list of actor and system words (English and Spanish), read as whole words anywhere in a line.
const behaviorActor = new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_])(?:${[
  '(?:users?|visitors?|customers?|actors?|admins?|administrators?|operators?|developers?|reviewers?|maintainers?|authors?|owners?|members?|readers?|clients?|systems?|applications?|apps?|services?|servers?|apis?|clis?|tools?|platforms?|engines?|agents?)',
  '(?:usuari[oa]s?|visitantes?|clientes?|actor(?:es)?|administrador(?:a|es|as)?|operador(?:a|es|as)?|desarrollador(?:a|es|as)?|revisor(?:a|es|as)?|mantenedor(?:es)?|autor(?:a|es|as)?|propietari[oa]s?|miembros?|lectores?|lector|sistemas?|aplicaci[oó]n(?:es)?|servicios?|servidor(?:es)?|herramientas?|plataformas?|motor(?:es)?|agentes?)',
].join('|')})(?![\p{L}\p{N}\p{M}_])`, 'iu');
/** H217d (#217): every normative line of the specification documents (outside fences, not a heading or quote) names who acts; at least one exists. */
function behaviorSpecified(lines: Line[]): boolean {
  const units = lines.filter(l => l.artifact.role === 'spec' && !l.fenced && !/^\s*[#>]/.test(l.text) && hasNormativeModal(l.text));
  return units.length > 0 && units.every(l => behaviorActor.test(l.text.normalize('NFC')));
}
// H217e (#217): the headings that state the technical context of a plan (the terms of C2.1), read as whole words.
const contextTerm = /(?<![\p{L}\p{N}\p{M}_])(?:technical context|architecture|tech stack|contexto técnico|arquitectura|tecnologías)(?![\p{L}\p{N}\p{M}_])/iu;
/** H217e (#217): every plan document has a heading with a technical-context term and content (not another heading) below it; at least one plan exists. */
function contextStated(lines: Line[]): boolean {
  const plans = new Map<string, Line[]>();
  for (const line of lines) {
    if (line.artifact.role !== 'plan') continue;
    const plan = plans.get(line.path) ?? [];
    plan.push(line);
    plans.set(line.path, plan);
  }
  const stated = (plan: Line[]) => plan.some((line, i) => {
    if (!line.heading || !contextTerm.test(line.text.normalize('NFC'))) return false;
    const next = plan.slice(i + 1).find(n => n.text.trim() !== '');
    return next !== undefined && !/^\s*#/.test(next.text);
  });
  return plans.size > 0 && [...plans.values()].every(stated);
}
/** The checks that raise a practice from `partial` to `supported`, by practice ID, over the lines of every active document. */
const VERIFIERS: Record<string, (lines: Line[]) => boolean> = { 'C2.2': tasksOrganized, 'I1.1': structureStandard, 'C1.1': behaviorSpecified, 'C2.1': contextStated };

/** Why C1.3 or C2.3 cannot be verified, most fundamental first: the reason code and the IDs it names. */
type Blocker = readonly ['reason.unrecognized-requirements' | 'reason.uncited-success-criteria' | 'reason.unresolved-kiro-references' | 'reason.unread-kiro-criteria' | 'reason.uncited-kiro-criteria', string[]];
/**
 * A special practice's status and hits; `blockers` (C1.3 and C2.3): the unrecognized requirement IDs (H366), the uncited success
 * criteria (H429), then (H367) the unresolved annotation parts, the unread headings and the uncited native criteria.
 */
interface Special { status: Status; hits: Line[]; blockers?: Blocker[] }
function evaluateSpecial(id: string, lines: Line[], requirements: Line[], references: Map<Line, Reference[]>, trace: Trace): Special | undefined {
  const specRequirements = requirements.filter(l => l.artifact.role === 'spec');
  const ratio = (predicate: (l: Line) => boolean) => {
    const hits = specRequirements.filter(predicate);
    return { status: (!specRequirements.length ? 'unknown' : hits.length === specRequirements.length ? 'supported' : hits.length ? 'partial' : 'missing') as Status, hits };
  };
  if (id === 'E1.2') return ratio(line => hasObservableCue(line.text));
  if (id === 'E1.4') return ratio(line => hasNormativeModal(line.text));
  if (id === 'E2.1') return ratio(l => !compoundObligation(l.text));
  if (id === 'P2.1' || id === 'C1.1') {
    const context = lines.some(l => !l.requirement && !l.decision && !/^\s*#/.test(l.text) && namesActor(l));
    return { status: specRequirements.length && context ? 'partial' : 'missing', hits: specRequirements.length && context ? specRequirements.slice(0, 3) : [] };
  }
  if (id === 'I1.2' || id === 'I2.2') {
    const inherited = inheritedLines(lines);
    const headings = requirementHeadings(lines);
    const identified = specRequirements.filter(l => identifiedOnLine(l) || inherited.has(l)).length + headings.length;
    const units = specRequirements.length + headings.length;
    const unique = ![...definitionsOf(lines).values()].some(entries => entries.length > 1);
    return { status: !units ? 'unknown' : identified === units && unique ? 'supported' : identified ? 'partial' : 'missing', hits: [...specRequirements.filter(l => requirementIdIn(l.text)), ...headings] };
  }
  if (['I2.3', 'C1.3', 'C2.3'].includes(id)) {
    const hits = lines.filter(l => references.get(l)?.length || (id !== 'I2.3' && trace.kiro.cited.has(l)));
    const named = (ids: Map<string, string[]>) => [...ids.values()].flat().sort(byCodePoint);
    const { unresolved, unread, uncited } = trace.kiro;
    const unfound: Blocker = ['reason.unresolved-kiro-references', unresolved];
    // Without a hit, only the unresolved parts say more than that there is no evidence.
    const blockers: Blocker[] | undefined = id === 'I2.3' ? undefined : !hits.length || id === 'C2.3' ? [unfound]
      : [['reason.unrecognized-requirements', named(trace.unrecognized)], ['reason.uncited-success-criteria', named(trace.uncited)], unfound,
        ['reason.unread-kiro-criteria', unread], ['reason.uncited-kiro-criteria', uncited]];
    return { status: !hits.length ? 'missing' : id !== 'I2.3' && traceHolds(id, lines, trace) ? 'supported' : 'partial', hits, blockers };
  }
  if (id === 'C1.2') {
    const hits = lines.filter(l => l.artifact.role !== 'spec' && !l.decision && !l.text.includes('[NEEDS CLARIFICATION:') && /architecture|component|technical|arquitectura|componente|técnico|^- \[[ x]\]/i.test(l.text));
    return { status: specRequirements.length && hits.length ? 'partial' : 'missing', hits };
  }
  return undefined;
}
/**
 * #172, rubric `epic-heuristic-2`: a dimension's 0–3 score, in tenths. With `n` applicable practices, `s` with a signal
 * (partial or supported) and `v` verified (supported: a deterministic check holds for every unit), it is `2 × s / n` while
 * `s < n`, and `2 + v / n` once every practice has a signal. Verification counts only from there.
 */
function dimensionTenths(statuses: readonly Status[]): number {
  const n = statuses.length;
  const signals = statuses.filter(status => status === 'partial' || status === 'supported').length;
  const verified = statuses.filter(status => status === 'supported').length;
  return signals < n ? Math.round(20 * signals / n) : 20 + Math.round(10 * verified / n);
}
/** A dimension's score, one decimal. */
export const dimensionScore = (statuses: readonly Status[]) => dimensionTenths(statuses) / 10;
/** The sum of dimension scores, kept in tenths so the total has one decimal and no floating-point residue. */
export const totalOf = (scores: readonly number[]) => scores.reduce((n, score) => n + Math.round(score * 10), 0) / 10;
const SUPPORTABLE = new Set(PRACTICES.filter(p => p.supportable).map(p => p.id));
/**
 * #125: the highest total a scope can reach, with each applicable practice at its best status (supported when the
 * catalog marks it supportable, partial otherwise). Null when a dimension has no applicable practice: no total exists then.
 */
export function reachableTotal(applicable: readonly { id: string }[] = PRACTICES): number | null {
  const scores = DIMENSIONS.map(([dimension]) => applicable.filter(p => p.id.startsWith(dimension + '.')).map(p => SUPPORTABLE.has(p.id) ? 'supported' as const : 'partial' as const));
  return scores.some(rows => !rows.length) ? null : totalOf(scores.map(dimensionScore));
}
/** Every finding code the engine can emit (98b, #98). The workbench adds `P2.5.open-decision` for decision cards. */
export const FINDING_CODES = ['E1.2.unbounded-wording', 'E1.3.pronoun-subject', 'I1.2.missing-identifier', 'E2.1.compound-obligation',
  'I1.2.duplicate-identifier', 'I2.3.undefined-reference', 'I2.3.defined-outside-scope', 'I2.3.opposite-obligations'] as const satisfies readonly FindingCode[];
/** Every practice reason code the engine can emit (98b, #98). */
export const REASON_CODES = ['reason.not-applicable', 'reason.select-one-feature', 'reason.missing-roles', 'reason.check-satisfied',
  'reason.signals-found', 'reason.no-evidence', 'reason.unrecognized-requirements', 'reason.uncited-success-criteria',
  'reason.unresolved-kiro-references', 'reason.uncited-kiro-criteria', 'reason.unread-kiro-criteria'] as const satisfies readonly ReasonCode[];
/** The practice a finding code belongs to: its first two dot-separated parts (`I2.3.undefined-reference` → `I2.3`). */
const practiceOf = (code: string) => code.split('.').slice(0, 2).join('.');
/** Practices that compare companion documents of one feature. */
const COMPANION = new Set(['I2.3', 'I2.4', 'I3.2', 'C1.2', 'C1.3', 'C2.3']);
const reasonOf = (reasonCode: (typeof REASON_CODES)[number], reasonParams: MessageParams = {}) => ({ reasonCode, reasonParams, reason: render('en', reasonCode, reasonParams) });

export async function analyze(set: ArtifactSet, options: AnalyzeOptions = {}): Promise<Assessment> {
  if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) throw new LimitError('analysis', 'Analysis limit: 500 documents, 1 MB per document.');
  if (new Set(set.artifacts.map(a => a.path)).size !== set.artifacts.length) throw new Error('Artifact paths must be unique.');
  for (const [id, reason] of Object.entries(options.notApplicable ?? {})) {
    if (!PRACTICES.some(p => p.id === id) || reason.trim().length < 10) throw new Error('Non-applicability needs a known practice and a meaningful reason.');
  }
  const active = set.artifacts.filter(a => !a.archived);
  const matcher = decisionMatcher(set.decisions);
  const lines = active.flatMap(artifact => linesOf(artifact, matcher));
  const requirements = lines.filter(l => l.requirement);
  const references = referencesOf(lines);
  const definitions = definitionsOf(lines);
  const { resolutions, read } = resolveReferences(lines, references, definitions);
  const trace: Trace = { definitions, resolutions, unrecognized: unrecognizedOf(lines), uncited: uncitedCriteriaOf(lines), kiro: kiroTrace(lines, definitions, read, idRange) };
  const roles = new Set(active.map(a => a.role));
  const multipleFeatures = new Set(active.filter(a => a.role === 'spec').map(a => a.featureId)).size > 1;
  const practices: PracticeResult[] = PRACTICES.map(def => {
    const dimension = def.id.split('.')[0];
    const base = { id: def.id, dimension, title: def.title, suggestion: def.fix };
    const reason = options.notApplicable?.[def.id];
    if (reason) return { ...base, status: 'not_applicable', evidence: [], ...reasonOf('reason.not-applicable', { reason }) };
    if (multipleFeatures && COMPANION.has(def.id)) return { ...base, status: 'unknown', evidence: [], ...reasonOf('reason.select-one-feature') };
    const missingRoles: Role[] = def.roles.filter(role => !roles.has(role));
    const roleRequired = def.roles.length === 1 || COMPANION.has(def.id);
    if ((roleRequired && missingRoles.length) || !active.length) return { ...base, status: 'unknown', evidence: [], ...reasonOf('reason.missing-roles', { roles: missingRoles }) };
    // H6a (#88): quickstart lines count only as validation-method evidence (E3.2). H7a (#79): checklist lines are
    // never requirements or decisions, but count like any context document.
    const relevant = lines.filter(l => def.roles.includes(l.artifact.role) && (l.scope !== 'validation' || def.id === 'E3.2'));
    const special = evaluateSpecial(def.id, relevant, requirements, references, trace);
    const signal = practiceSignals[def.id] ?? ((text: string) => Boolean(def.pattern?.test(text)));
    const hits = special?.hits ?? relevant.filter((l, i) => {
      // H188 (#188): a decision line is evidence of clarification management whatever its wording, and of no other practice.
      const clarification = ['E1.1', 'P2.5'].includes(def.id);
      if (l.decision && !clarification) return false;
      // The length check comes first so that a blank line skips the pattern (#352); both conditions are pure.
      if (l.text.trim().length < 4 || !(l.decision || signal(l.text))) return false;
      if (l.text.includes('[NEEDS CLARIFICATION:') && !clarification) return false;
      // A decision line that merely starts with `#` (`#42 who owns billing?`) is content, not a heading.
      const isHeading = (n: Line) => n.decision ? n.heading : /^\s*#/.test(n.text);
      if (isHeading(l) && !['I1.1', 'I2.4', 'I3.1'].includes(def.id)) {
        const next = relevant.slice(i + 1).find(n => n.path === l.path && n.text.trim());
        // H188a (R4): a heading that matches the E1.1/P2.5 pattern stays a hit above decision lines, which are content for those two.
        return Boolean(next && !isHeading(next) && (clarification || !next.decision) && !next.text.includes('[NEEDS CLARIFICATION:'));
      }
      return true;
    });
    // H217b, H217c, H217d, H217e (#217): a practice whose signal exists is verified when its check holds for every unit.
    const verified = hits.length > 0 && VERIFIERS[def.id]?.(lines);
    const status = verified ? 'supported' : special?.status ?? (hits.length ? 'partial' : 'missing');
    if (status === 'supported' && !def.supportable) throw new Error(`Practice ${def.id} reported supported but is not marked supportable in the catalog (#125).`);
    // The reason follows the hits, not the status: C1.2, for one, is `missing` with hits.
    const reasonCode = status === 'supported' ? 'reason.check-satisfied' : hits.length ? 'reason.signals-found' : 'reason.no-evidence';
    // H366 (#366), H429 (#429), H367 (#367): a trace that cannot be verified because of some IDs, parts or headings says which.
    const [blocker, ids] = (status !== 'supported' && special?.blockers?.find(([, named]) => named.length)) || [reasonCode, []];
    const shown = blocker.includes('-kiro-') ? shownId : String;
    const why = reasonOf(blocker, ids.length ? { count: ids.length, ids: ids.slice(0, 5).map(id => shown(id)).join(', ') } : {});
    return { ...base, status, evidence: hits.slice(0, 4).map(evidenceOf), ...why };
  });
  const findings: Finding[] = [];
  const add = (code: (typeof FINDING_CODES)[number], line: Evidence, params: MessageParams = {}, severity: Finding['severity'] = 'warning') => {
    const practiceId = practiceOf(code);
    findings.push({ id: `${practiceId}:${line.path}:${line.line}:${findings.length}`, practiceId, dimension: practiceId.split('.')[0], severity, code, params,
      message: render('en', `finding.${code}.message`, params), suggestion: render('en', `finding.${code}.suggestion`, params), evidence: [evidenceOf(line)], source: 'rule' });
  };
  const inherited = inheritedLines(lines);
  for (const line of requirements) {
    for (const match of line.text.replace(/\[NEEDS CLARIFICATION:[^\]]*\]/gi, '').matchAll(vagueTerms)) add('E1.2.unbounded-wording', line, { term: match[0] });
    if (pronounSubject(line.text)) add('E1.3.pronoun-subject', line);
    if (!identifiedOnLine(line) && !inherited.has(line) && line.artifact.role === 'spec') add('I1.2.missing-identifier', line);
    if (conjoinedObligation(line.text.replace(/\[NEEDS CLARIFICATION:[^\]]*\]/gi, ''))) add('E2.1.compound-obligation', line);
  }
  for (const entries of definitions.values()) if (entries.length > 1) add('I1.2.duplicate-identifier', entries[1], { id: String(definingId(entries[1].text)) }, 'error');
  // H189 (#189): the first definition of each ID outside the scope, if the host listed any.
  const outside = [...set.outside ?? []].sort(byLocation);
  const elsewhere = new Map<string, OutsideDefinition>();
  for (const definition of outside) { const id = definition.id.toUpperCase(); if (!elsewhere.has(id)) elsewhere.set(id, definition); }
  const traceability: Assessment['traceability'] = [];
  for (const { line, id, resolved, external } of trace.resolutions) {
    traceability.push({ from: line.path, to: id, evidence: evidenceOf(line), resolved });
    if (resolved || !roles.has('spec') || external) continue;
    const definition = elsewhere.get(id);
    if (definition) add('I2.3.defined-outside-scope', line, { id, path: definition.path, line: definition.line }, 'warning');
    else add('I2.3.undefined-reference', line, { id }, 'error');
  }
  // Only report contradictions that have explicit opposite obligations on the same normalized behavior.
  const behaviors = new Map<string, { line: Line; negative: boolean }>();
  for (const line of requirements) {
    const text = line.text.replace(idPrefix, '').replace(/^\s*[-*]\s*/, '').normalize('NFC').trim();
    const match = text.match(/^(.*?)(?<![\p{L}\p{N}\p{M}_])(?:(MUST|SHALL)\s+(?:(NOT|never)\s+)?|((?:NO|NUNCA)\s+)?(DEBE|DEBEN|DEBERÁ|DEBERÁN)(?:\s+(nunca))?\s+)(.+)$/iu);
    if (!match) continue;
    const negative = Boolean(match[3] || match[4] || match[6]);
    const key = line.artifact.featureId + ':mandatory:' + (match[1] + match[7]).replace(/\s+/g, ' ').toLowerCase();
    const previous = behaviors.get(key);
    if (previous && negative !== previous.negative) add('I2.3.opposite-obligations', line, { path: previous.line.path, line: previous.line.line }, 'error');
    behaviors.set(key, { line, negative });
  }
  const applicable = practices.filter(p => p.status !== 'not_applicable');
  const dimensions = DIMENSIONS.map(([id, title, category]) => {
    const rows = applicable.filter(p => p.dimension === id);
    const evaluated = rows.filter(p => p.status !== 'unknown');
    const score = !rows.length || evaluated.length !== rows.length ? null : dimensionScore(rows.map(p => p.status));
    return { id, title, category, score, evaluated: evaluated.length, applicable: rows.length };
  });
  const reachable = reachableTotal(applicable);
  const artifacts = await Promise.all(set.artifacts.map(async ({ content, ...a }) => ({ ...a, hash: await contentHash(content) })));
  // H189: the definitions outside the scope count too, so a review goes stale when they change; a set without them hashes as before.
  const id = await contentHash(JSON.stringify(artifacts.map(a => [a.path, a.hash])) + JSON.stringify(options) + (outside.length ? JSON.stringify(outside) : '') + (set.decisions ? JSON.stringify(set.decisions) : ''));
  return {
    schemaVersion: '1.1', engineVersion: ENGINE_VERSION, rubricVersion: RUBRIC_VERSION, id, createdAt: new Date().toISOString(), name: set.name,
    artifacts, practices, findings, dimensions,
    summary: { score: dimensions.every(d => d.score !== null) ? totalOf(dimensions.map(d => d.score ?? 0)) : null, maximum: 30, reachable, assessedDimensions: dimensions.filter(d => d.score !== null).length, supported: practices.filter(p => p.status === 'supported').length, partial: practices.filter(p => p.status === 'partial').length, missing: practices.filter(p => p.status === 'missing').length, unknown: practices.filter(p => p.status === 'unknown').length, notApplicable: practices.filter(p => p.status === 'not_applicable').length },
    decisions: lines.filter(l => l.scope === 'all' && (l.decision || /NEEDS CLARIFICATION|PENDIENTE DE ACLARAR/i.test(l.text))).map(evidenceOf), traceability,
  };
}
