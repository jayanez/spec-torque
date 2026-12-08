/**
 * Change report (#130): compares two artifact sets, the base revision and the work tree, as plain data. Pure: no files,
 * no git, no clock. `src/node/workspace.ts` `readChanges` reads both sides and calls `compareChanges`.
 *
 * Every rule here (ID grammar, definition ownership, citation forms, line and finding matching) decides what a report
 * says, so a change to it bumps `ENGINE_VERSION`, like a rule change in `analyze.ts` (docs/releases.md).
 */
import { analyze, ENGINE_VERSION, RUBRIC_VERSION } from './analyze.js';
import { byCodePoint, lineScope } from './artifacts.js';
import { definingPosition } from './line-start.js';
import { isOwnSpec, qualifierOf, textBefore } from './references.js';
import type { Artifact, ArtifactSet, ChangeCheck, ChangeContext, ChangeReport, ChangeScope, Citation, CitationForm, DefinitionChange, DefinitionChangeKind, DefinitionSide, Finding } from './types.js';

/** The limit statement every report carries. */
export const CHANGE_LIMIT = 'Textual dependencies only: unchanged text that cites no changed ID is not verified. Only FR-, NFR-, REQ-, SC- and T IDs are read; other families (for example OD-, NC-, US) produce no checks, and a specification whose tasks cite no requirement IDs gets no checks beyond its changed lines. Spec Kit checklists are review context: their lines are neither counted nor checked. Findings of a renamed file show as removed and added.';
/** Added to the limit when the default scope could not read the whole work tree. */
export const CHANGED_ONLY_LIMIT = 'The work tree has more than 500 documents on one side, so only the features changed since the base were read: a SPEC-<n> citation of them from an unchanged feature is not verified. Name the citing features with --feature or --path (feature or paths in MCP) to check them.';
/** Added to the limit when `paths` selects only part of some features. */
export const partialLimit = (features: readonly string[]) => `The paths read only part of ${features.join(', ')}: unchanged lines in the other documents of ${features.length === 1 ? 'that feature' : 'those features'} are not verified.`;

// ---- ID grammar (fixed, #127). Deliberately not analyze.ts `requirementId`: upper case, SC- and T, no R-. ----
const FAMILIES = ['FR', 'NFR', 'REQ', 'SC', 'T'];
const FAMILY = '(?:(?:FR|NFR|REQ|SC)-\\d+|T\\d{3})';
const BEFORE = '(?<![A-Za-z0-9-])';
/** A dotted sub-ID such as `FR-001.1` is not `FR-001`. */
const AFTER = '(?![A-Za-z0-9-]|\\.\\d)';
const idPattern = new RegExp(BEFORE + FAMILY + AFTER, 'g');
const wholeId = new RegExp(`^${FAMILY}$`);
/**
 * `X-001 to X-003`, `X-001 a X-003` (Spanish), `X-001..X-003`, `X-001–X-003`, `X-001-X-003`, and a bare second number
 * with `..` or an en dash (`X-001..003`, `X-001–003`) of the same digit width. `SC-002 to 95%` is not a range.
 */
const rangePattern = new RegExp(BEFORE + '((?:FR|NFR|REQ|SC)-|T)(\\d+)(?:(?:[ \\t]+(?:to|a)[ \\t]+|[ \\t]*(?:\\.\\.|–|-)[ \\t]*)\\1(\\d+)|[ \\t]*(?:\\.\\.|–)[ \\t]*(\\d+))' + AFTER, 'g');
const MAX_RANGE = 200;
const definedHere = new RegExp(FAMILY + AFTER, 'y');
/**
 * line-start.ts `definingId` (H3a, used by the analysis) with this grammar: first on the line after a heading, list marker, checkbox and bold or
 * code mark. The position comes from the matcher both share (line-start.ts `definingPosition`), which reads the markup
 * once, in linear time (#10). Returns the heading and defined ID of a defining position, or null. Exported for tests.
 */
export function definingId(text: string): { heading: boolean; id: string } | null {
  const { at, heading } = definingPosition(text);
  definedHere.lastIndex = at;
  const id = definedHere.exec(text)?.[0];
  return id === undefined ? null : { heading, id };
}
const headingPattern = /^ {0,3}(#{1,6})[ \t]/;
/** A fence opens with three or more backticks or tildes and closes on a run of the same character at least as long, with nothing after it (#1). */
const fencePattern = /^ {0,3}(`{3,}|~{3,})([^]*)$/;
const continuationPattern = /^[ \t]+\S/;
/**
 * One line of fence tracking: the open fence after `text` (null outside one) and whether `text` is fenced or a fence
 * line. Shared with the builder (#191), so both read the same lines as definitions.
 */
export function fenceStep(fence: string | null, text: string): { fence: string | null; fenced: boolean } {
  const marker = fencePattern.exec(text);
  if (!marker) return { fence, fenced: fence !== null };
  const [, delimiter, rest] = marker;
  if (fence === null) return { fence: delimiter, fenced: true };
  return { fence: delimiter[0] === fence[0] && delimiter.length >= fence.length && !rest.trim() ? null : fence, fenced: true };
}

const familyOf = (id: string) => (id.startsWith('T') ? 'T' : id.slice(0, id.indexOf('-')));
/** Exact: the grammar allows numbers beyond `Number.MAX_SAFE_INTEGER` (#7). */
const numberOf = (id: string) => BigInt(id.replace(/^\D+/, ''));
const compareBig = (a: bigint, b: bigint) => Number(a > b) - Number(a < b);
const compareIds = (a: string, b: string) => FAMILIES.indexOf(familyOf(a)) - FAMILIES.indexOf(familyOf(b)) || compareBig(numberOf(a), numberOf(b)) || byCodePoint(a, b);
const key = (feature: string, id: string) => `${feature}\0${id}`;

/** A document's lines: its content split on line breaks, without the empty string after a final newline. */
function linesOf(content: string): string[] {
  const lines = content.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
/** Documents whose lines are counted and checked: active ones, without context-only documents (Spec Kit checklists, H7a, and research, H187). */
const countable = (set: ArtifactSet) => set.artifacts.filter(artifact => !artifact.archived && lineScope(artifact.path) !== 'context');

// ---- Definitions ----

/** The first definition of each ID per feature (`analyze` reports a duplicate as I1.2), keyed by feature and ID. */
function definitionsOf(set: ArtifactSet): Map<string, DefinitionSide> {
  const found = new Map<string, DefinitionSide>();
  for (const artifact of countable(set)) {
    if (artifact.role !== 'spec' && artifact.role !== 'tasks') continue;
    let fence: string | null = null;
    let sections: { level: number; owned: DefinitionSide }[] = [];
    let item: DefinitionSide | null = null;
    linesOf(artifact.content).forEach((text, index) => {
      const step = fenceStep(fence, text);
      const fenced = step.fenced;
      fence = step.fence;
      const heading = fenced ? null : headingPattern.exec(text);
      const defining = fenced ? null : definingId(text);
      if (heading) sections = sections.filter(section => section.level < heading[1].length);
      if (item && (defining || heading || !continuationPattern.test(text))) item = null;
      const id = defining?.id;
      // Requirement families are defined in specifications and T IDs in task lists; elsewhere a defining position cites.
      if (id && (artifact.role === 'tasks') === id.startsWith('T')) {
        const owned: DefinitionSide = { path: artifact.path, line: index + 1, text: [] };
        if (!found.has(key(artifact.featureId, id))) found.set(key(artifact.featureId, id), owned);
        // A heading definition owns its lines up to the next heading of the same or a higher level.
        if (heading && defining?.heading) sections.push({ level: heading[1].length, owned });
        else item = owned; // A list or line definition owns its line and the indented lines after it.
      }
      for (const owner of new Set([...sections.map(section => section.owned), ...(item ? [item] : [])])) owner.text.push(text.trimEnd());
    });
  }
  for (const side of found.values()) while (side.text.length > 1 && side.text.at(-1) === '') side.text.pop();
  return found;
}

function definitionChanges(base: ArtifactSet, head: ArtifactSet): DefinitionChange[] {
  const before = definitionsOf(base), after = definitionsOf(head);
  const changes: DefinitionChange[] = [];
  for (const k of new Set([...before.keys(), ...after.keys()])) {
    const [feature, id] = k.split('\0');
    const b = before.get(k) ?? null, h = after.get(k) ?? null;
    let kind: DefinitionChangeKind | null = null;
    if (!b) kind = 'added';
    else if (!h) kind = 'removed';
    else if (b.text.join('\n') !== h.text.join('\n')) kind = 'modified';
    if (kind) changes.push({ id, feature, kind, base: b, head: h });
  }
  return changes.sort((a, b) => byCodePoint(a.feature, b.feature) || compareIds(a.id, b.id));
}

// ---- Citations ----

interface Occurrence { id: string; form: 'direct' | 'range'; at: number }
/** The IDs a line names, with ranges expanded: endpoints are direct, the IDs between them are `range`. */
function occurrences(text: string): Occurrence[] {
  const found: Occurrence[] = [];
  const spans: [number, number][] = [];
  for (const match of text.matchAll(rangePattern)) {
    const [, prefix, low, prefixed, bare] = match;
    if (bare !== undefined && bare.length !== low.length) continue;
    const high = prefixed ?? bare;
    spans.push([match.index, match.index + match[0].length]);
    const endpoints = [prefix + low, prefix + high].filter(id => wholeId.test(id));
    for (const id of endpoints) found.push({ id, form: 'direct', at: match.index });
    // Exact arithmetic and a bounded count (#7): both endpoints must be IDs, and at most MAX_RANGE IDs are expanded.
    if (endpoints.length < 2) continue;
    const first = BigInt(low), last = BigInt(high);
    if (last - first < 2n || last - first >= BigInt(MAX_RANGE)) continue;
    for (let n = first + 1n; n < last; n++) {
      const id = prefix + String(n).padStart(low.length, '0');
      if (wholeId.test(id)) found.push({ id, form: 'range', at: match.index });
    }
  }
  for (const match of text.matchAll(idPattern)) {
    if (!spans.some(([start, end]) => match.index >= start && match.index < end)) found.push({ id: match[0], form: 'direct', at: match.index });
  }
  return found;
}

const FORM_RANK: Record<CitationForm, number> = { direct: 0, qualified: 1, range: 2 };
function addCitation(list: Map<string, Citation>, citation: Citation) {
  const k = key(citation.feature, citation.id);
  const previous = list.get(k);
  if (!previous || FORM_RANK[citation.form] < FORM_RANK[previous.form]) list.set(k, citation);
}
const sortCitations = (list: Map<string, Citation>) => [...list.values()].sort((a, b) => byCodePoint(a.feature, b.feature) || compareIds(a.id, b.id));

/**
 * The changed IDs a line cites, and the citations of changed features that were not read. An unqualified ID resolves in
 * the line's own feature. `SPEC-<n>` before it names the feature numbered `n`: the line's own feature (direct), every
 * feature in scope with that number whose ID changed (qualified), or a changed feature outside the scope (out of scope).
 */
function citationsOf(text: string, feature: string, inScope: readonly string[], changed: ReadonlySet<string>, changedOutside: readonly string[]) {
  const cites = new Map<string, Citation>(), outside = new Map<string, Citation>();
  for (const { id, form, at } of occurrences(text)) {
    const qualifier = qualifierOf(textBefore(text, at));
    if (qualifier === undefined || isOwnSpec(qualifier, feature)) {
      if (changed.has(key(feature, id))) addCitation(cites, { id, feature, form });
    }
    // A hyphen namespace (`VPC-REQ-01`) names no feature folder. The line's own SPEC number can also name other
    // features with that number (#13): each is still checked.
    if (qualifier === undefined || !qualifier.startsWith('SPEC-')) continue;
    for (const target of inScope) if (target !== feature && isOwnSpec(qualifier, target) && changed.has(key(target, id))) addCitation(cites, { id, feature: target, form: 'qualified' });
    for (const target of changedOutside) if (isOwnSpec(qualifier, target)) addCitation(outside, { id, feature: target, form: 'qualified' });
  }
  return { cites: sortCitations(cites), outside: sortCitations(outside) };
}

// ---- Findings ----

/** A side's documents by path, as lines, to read the text a finding parameter points at. */
type Documents = ReadonlyMap<string, readonly string[]>;
const documentsOf = (set: ArtifactSet): Documents => new Map(set.artifacts.map(artifact => [artifact.path, linesOf(artifact.content)]));
/**
 * Findings match by code, parameters and evidence path and text, never by finding ID (it holds a line and an index) or
 * any other position (#15): a parameter pair `path` and `line` (the earlier obligation of `I2.3.opposite-obligations`)
 * matches by that line's text, so a moved but unchanged conflict is unchanged. The finding keeps its line for display.
 */
function findingKey(finding: Finding, documents: Documents): string {
  const { path, line, ...rest } = finding.params;
  const params = typeof path === 'string' && typeof line === 'number' ? { ...rest, path, text: documents.get(path)?.[line - 1] ?? null } : finding.params;
  return JSON.stringify([finding.code, params, finding.evidence.map(e => [e.path, e.text])]);
}
/** The findings of `from` left after matching each, by its key, against one of `againstKeys` (a multiset). */
function unmatched(from: Finding[], fromKeys: string[], againstKeys: string[]): Finding[] {
  const counts = new Map<string, number>();
  for (const k of againstKeys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return from.filter((_, i) => {
    const k = fromKeys[i], n = counts.get(k) ?? 0;
    if (n) counts.set(k, n - 1);
    return n === 0;
  });
}

// ---- The report ----

/**
 * Compares the base set with the work-tree set. Both are analyzed by the running engine, so the finding delta reflects
 * text changes only. A work-tree line is unchanged when the same text exists at the base in a document of the same
 * feature, each base line matching one work-tree line: moved lines are unchanged, and a renamed document keeps its checks.
 */
export async function compareChanges(base: ArtifactSet, head: ArtifactSet, context: ChangeContext): Promise<ChangeReport> {
  const [before, after] = await Promise.all([analyze(base), analyze(head)]);
  const definitions = definitionChanges(base, head);
  const baseDocuments = documentsOf(base), headDocuments = documentsOf(head);
  const beforeKeys = before.findings.map(f => findingKey(f, baseDocuments)), afterKeys = after.findings.map(f => findingKey(f, headDocuments));
  const changed = new Set(definitions.map(d => key(d.feature, d.id)));
  const remaining = new Map<string, number>();
  for (const artifact of countable(base)) for (const text of linesOf(artifact.content)) remaining.set(key(artifact.featureId, text), (remaining.get(key(artifact.featureId, text)) ?? 0) + 1);
  const checks: ChangeCheck[] = [], outOfScope: ChangeCheck[] = [];
  const lines = { total: 0, changed: 0, impacted: 0 };
  const scan = (artifact: Artifact) => linesOf(artifact.content).forEach((text, index) => {
    lines.total++;
    const k = key(artifact.featureId, text), n = remaining.get(k) ?? 0;
    if (!n) { lines.changed++; return; }
    remaining.set(k, n - 1);
    const { cites, outside } = citationsOf(text, artifact.featureId, context.scope.features, changed, context.changedOutside);
    if (cites.length) { checks.push({ path: artifact.path, line: index + 1, text, cites }); lines.impacted++; }
    if (outside.length) outOfScope.push({ path: artifact.path, line: index + 1, text, cites: outside });
  });
  countable(head).forEach(scan);
  const byPosition = (a: ChangeCheck, b: ChangeCheck) => byCodePoint(a.path, b.path) || a.line - b.line;
  return {
    schemaVersion: '1.0',
    base: { requested: context.base.requested, commit: context.base.commit, assessment: before.id },
    head: { assessment: after.id, uncommitted: context.uncommitted },
    engineVersion: ENGINE_VERSION, rubricVersion: RUBRIC_VERSION,
    scope: context.scope,
    definitions,
    checks: checks.sort(byPosition),
    outOfScope: outOfScope.sort(byPosition),
    findings: { added: unmatched(after.findings, afterKeys, beforeKeys), removed: unmatched(before.findings, beforeKeys, afterKeys) },
    lines,
    limit: [CHANGE_LIMIT, ...(context.scope.mode === 'changed' ? [CHANGED_ONLY_LIMIT] : []), ...(context.partial.length ? [partialLimit(context.partial)] : [])].join(' '),
  };
}

/** The share of work-tree lines left to read: changed lines plus checks, over all lines. */
export const reviewShare = (report: Pick<ChangeReport, 'lines'>) => report.lines.total ? (report.lines.changed + report.lines.impacted) / report.lines.total : 0;

function citationText(citation: Citation): string {
  switch (citation.form) {
    case 'range': return `${citation.id} (range)`;
    case 'qualified': return `${citation.id} in ${citation.feature}`;
    default: return citation.id;
  }
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
function scopeLabel({ mode, features, paths }: ChangeScope): string {
  switch (mode) {
    case 'feature': return `feature ${features[0]}`;
    case 'paths': return `paths ${paths?.join(', ')} · ${plural(features.length, 'feature')}`;
    case 'all': return `whole work tree · ${plural(features.length, 'feature')}`;
    default: return `changed features only · ${plural(features.length, 'feature')}`;
  }
}

/** Terminal text for a change report, computed only from the report. */
export function changeReportText(report: ChangeReport): string[] {
  const position = (item: { path: string; line: number }) => `${item.path}:${item.line}`;
  const check = (item: ChangeCheck) => `  ${position(item)}  cites ${item.cites.map(citationText).join(', ')}`;
  const finding = (sign: string) => (f: Finding) => `  ${sign} ${f.practiceId}  ${position(f.evidence[0])}  ${f.message}`;
  return [
    `Base: ${report.base.requested} (merge-base ${report.base.commit.slice(0, 12)}) · work tree${report.head.uncommitted ? ' with uncommitted changes' : ''}`,
    `Scope: ${scopeLabel(report.scope)} · engine ${report.engineVersion}`,
    `Definitions changed: ${report.definitions.length}`,
    ...report.definitions.map(d => `  ${d.id}  ${d.kind}  ${position((d.head ?? d.base)!)}`),
    `Checks: ${report.checks.length}`,
    ...report.checks.map(check),
    ...(report.outOfScope.length ? [`Not read, citing a changed feature: ${report.outOfScope.length}`, ...report.outOfScope.map(check)] : []),
    `Findings since base: ${report.findings.added.length} new, ${report.findings.removed.length} gone`,
    ...report.findings.added.map(finding('+')),
    ...report.findings.removed.map(finding('-')),
    `Lines: ${report.lines.total} · ${report.lines.changed} changed · ${report.lines.impacted} to check (${(reviewShare(report) * 100).toFixed(1)}% to review)`,
    report.limit,
  ];
}
