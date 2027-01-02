// How the result of a feature of a provider is told (#488), the same in every surface: what was not read, which findings are
// one group, which practices look for the form of a file, and the private report.
import { displayOf, itemLabel, type LeftOut } from './lifecycle-defaults.js';
import { label, render, t, type MessageKey } from './i18n.js';
import { evidenceOrigin, type FeatureLimitError, type IneligibleCard, type LifecycleAssessment, type UnreadText } from './lifecycle-assessment.js';
import { failedGates, type FailedGate, type Thresholds } from './gate.js';
import { captureAgeText, PROJECT_FIELDS_FIELD, snapshotJson, unreadText, visibleControls, type SourceSnapshotV1, ineligibleCard, undisclosedCard } from './lifecycle.js';
import type { ProjectedDocument } from './lifecycle-projection.js';
import { DESCRIPTION, REPRO_STEPS } from './lifecycle-provider.js';
import { notEvaluatedList } from './lifecycle-review.js';
import { presentation, titleLine } from './presentation.js';
import { reportParts, reportText } from './report.js';
import type { Evidence, Finding, Language } from './types.js';
import { PRODUCT_VERSION } from '../version.js';

/** The practices that look for what a backlog says in another way: headings, an ID on each line, a declared template, links
 *  to `.md` files, `- [ ]` tasks and IDs cited in tasks. They are scored as in a local file, and carry a label. */
export const FILE_FORM_PRACTICES: ReadonlySet<string> = new Set(['I1.1', 'I1.2', 'I1.3', 'I2.4', 'I3.1', 'I3.2', 'C1.3', 'C2.2', 'C2.3']);

/** The requirement lines without an ID of one item, which has a stable one: its key, or its ID. */
export interface ItemWithoutIds { item: ProjectedDocument['display']; findings: Finding[] }
/** The findings of a result: those of a line without an ID by item, and the others as they are. */
export function groupFindings({ assessment, documents }: LifecycleAssessment): { withoutIds: ItemWithoutIds[]; others: Finding[] } {
  const items = new Map(documents.map(document => [document.path, document.display]));
  const groups = new Map<string, ItemWithoutIds>();
  const others: Finding[] = [];
  for (const finding of assessment.findings) {
    const item = finding.code === 'I1.2.missing-identifier' ? items.get(finding.evidence[0].path) : undefined;
    if (!item) { others.push(finding); continue; }
    const group = groups.get(item.itemId);
    if (group) group.findings.push(finding); else groups.set(item.itemId, { item, findings: [finding] });
  }
  return { withoutIds: [...groups.values()], others };
}

const coverageKeys = { complete: 'lifecycle.complete', partial: 'lifecycle.partial', unknown: 'lifecycle.unknown' } as const;

const missingKeys = {
  spec: 'lifecycle.assessment.missing.spec', plan: 'lifecycle.assessment.missing.plan', tasks: 'lifecycle.assessment.missing.tasks',
} as const satisfies Record<LifecycleAssessment['missing'][number], MessageKey>;
const reasonKeys = {
  partial: 'lifecycle.assessment.unread.partial', 'not-mapped': 'lifecycle.assessment.unread.unassigned',
  unknown: 'lifecycle.notRead.reason.not-received', unsupported: 'lifecycle.unsupported',
  'type-not-mapped': 'lifecycle.notRead.reason.type-not-mapped', 'outside-scope': 'lifecycle.notRead.reason.outside-scope',
  'not-received': 'lifecycle.notRead.reason.not-received', forbidden: 'lifecycle.notRead.reason.forbidden', limit: 'lifecycle.notRead.reason.limit',
} as const satisfies Record<Exclude<UnreadText['reason'], 'not-recorded' | 'parent-unknown'>, MessageKey>;
const ineligibleKeys = {
  'pull-request': 'lifecycle.assessment.ineligible.pull-request', archived: 'lifecycle.assessment.ineligible.archived',
} as const satisfies Record<IneligibleCard['reason'], MessageKey>;

/** What people call an item in a sentence: its key, or its title, or its ID when it has neither. */
const namesOf = (result: LifecycleAssessment) =>
  new Map([...result.unreadKeys.map(({ id, key }) => [id, key] as const),
    ...[...result.documents.map(document => document.display), ...result.named].map(({ itemId, key, title }) => [itemId, key ?? title ?? itemId] as const)]);

/**
 * Why a result has no total or an unknown practice, and what moves neither: what was left out, and the fields read as HTML
 * without proof of their format. One sentence each. `show`
 * writes a name that comes from the provider. `possible` says, apart, what may belong to a feature whose items a person chose
 * and blocks nothing; `shown` limits the names of each of its sentences. `onScreen` names the choice of the Workbench for a
 * type that was not read, in place of the profile file.
 */
export function assessmentGaps(result: LifecycleAssessment, language: Language, show: (name: string) => string = snapshotJson,
  shown = Infinity, onScreen = false): { incomplete: string[]; listed: string[]; possible?: string[] } {
  const names = namesOf(result);
  const name = (id: string) => show(names.get(id) ?? id);
  const criteria = new Set(result.documents.flatMap(document => document.fields.filter(field => field.role === 'criteria').map(field => field.fieldId)));
  const fieldName = (id: string) => id === DESCRIPTION ? t(language, 'lifecycle.assessment.unread.description')
    : id === REPRO_STEPS ? t(language, 'lifecycle.assessment.unread.reproSteps')
    : id === PROJECT_FIELDS_FIELD ? t(language, 'lifecycle.assessment.unread.projectFields')
    : criteria.has(id) ? t(language, 'lifecycle.assessment.unread.criteria') : t(language, 'lifecycle.assessment.unread.other', { field: show(id) });
  const sentence = ({ roles, unplaced, reason, itemIds, fieldId, path, count, type, parentOf }: UnreadText): string => {
    if (reason === 'not-recorded') return t(language, 'lifecycle.assessment.unread.notRecorded');
    if (reason === 'parent-unknown') return t(language, 'lifecycle.assessment.unread.parent', { item: itemIds.map(name).join(', ') });
    if (path !== undefined) return t(language, 'lifecycle.assessment.unread.plan', { path: show(path) });
    const named = (ids: string[]) => ids.map(name).join(', ');
    // Only the note is cut short: what leaves a feature incomplete is named whole.
    const items = !unplaced || roles.length || itemIds.length <= shown ? named(itemIds)
      : t(language, 'lifecycle.assess.andMore', { items: named(itemIds.slice(0, shown)), rest: itemIds.length - shown });
    if (reason === 'not-mapped' && fieldId === undefined) return t(language, 'lifecycle.assessment.unread.noFields', { items });
    const why = t(language, reasonKeys[reason]);
    // REDACTED is a type that was not sent, and the name that a profile maps.
    const words = { reason: !type ? why : t(language, 'lifecycle.assessment.unread.type', { reason: why, type: type.name === 'REDACTED'
      ? t(language, 'lifecycle.notRead.typeNotSentAs', { type: show(type.name) }) : t(language, 'lifecycle.notRead.type', { type: show(type.name) }) }) };
    if (fieldId !== undefined) return t(language, 'lifecycle.assessment.unread.field', { ...words, field: fieldName(fieldId), count: itemIds.length, items });
    if (parentOf) {
      const [id] = itemIds, readable = names.get(id) !== id ? names.get(id) : undefined;
      return t(language, 'lifecycle.assessment.unread.parentNotRead', { ...words, items: parentOf.map(name).join(', '),
        parent: readable === undefined ? `ID ${show(id)}` : show(readable) });
    }
    if (itemIds.length) return t(language, 'lifecycle.assessment.unread.items', { ...words, count: itemIds.length, items });
    return count === undefined ? t(language, 'lifecycle.assessment.unread.unknownCount', words)
      : t(language, 'lifecycle.assessment.unread.unnamed', { ...words, count });
  };
  /** The sentence, and how a person can complete the feature when an item that nobody read may be part of it. */
  const withWayOut = (entry: UnreadText): string => {
    const mappable = entry.reason === 'type-not-mapped' && entry.type !== undefined;
    // Otherwise only a new capture can solve what was not received or not allowed; a plan file is given by its path.
    const again = !mappable && !entry.unplaced && entry.path === undefined && ['not-received', 'unknown', 'forbidden'].includes(entry.reason);
    if (!mappable && !entry.unplaced && !again) return sentence(entry);
    if (again) return [sentence(entry) + '.', t(language, 'lifecycle.assessment.unread.captureAgain', { count: entry.count ?? (entry.itemIds.length || 2) })].join(' ');
    return [sentence(entry) + '.', ...entry.unplaced ? [t(language, 'lifecycle.assessment.unread.unplaced', { count: entry.itemIds.length })] : [],
      t(language, !entry.unplaced ? onScreen ? 'lifecycle.assessment.unread.readAs' : 'lifecycle.assessment.unread.mapType'
        : !mappable ? 'lifecycle.assessment.unread.choose'
          : onScreen ? 'lifecycle.assessment.unread.readAsOrChoose' : 'lifecycle.assessment.unread.mapOrChoose')].join(' ');
  };
  // One sentence for the same gap of several items.
  const groups = new Map<string, UnreadText>();
  for (const entry of result.unread) {
    const key = JSON.stringify([!entry.roles.length, entry.reason, entry.fieldId, entry.path, entry.type, entry.count, !entry.itemIds.length, entry.unplaced, entry.parentOf]);
    const group = groups.get(key);
    groups.set(key, group ? { ...group, itemIds: [...new Set([...group.itemIds, ...entry.itemIds])] } : entry);
  }
  const entries = [...groups.values()];
  const asHtml = new Map<string, string[]>();
  for (const { itemId, fieldId } of result.unprovenFormats) asHtml.set(fieldId, [...asHtml.get(fieldId) ?? [], itemId]);
  const possible = entries.filter(entry => !entry.roles.length && entry.unplaced)
    .map(entry => t(language, 'lifecycle.assessment.possible', { count: entry.itemIds.length, entry: sentence(entry) }));
  return {
    ...possible.length && { possible },
    incomplete: [...result.missing.map(role => t(language, missingKeys[role])), ...entries.filter(entry => entry.roles.length).map(withWayOut)],
    listed: [
      ...[...asHtml].map(([fieldId, ids]) => t(language, 'lifecycle.assessment.unprovenFormat', { field: fieldName(fieldId), count: ids.length, items: ids.map(name).join(', ') })),
      ...entries.filter(entry => !entry.roles.length && !entry.unplaced).map(sentence),
      ...result.ineligible.map(({ itemId, reason, defines }) => {
        const line = t(language, ineligibleKeys[reason], { item: name(itemId) });
        return defines ? t(language, 'lifecycle.assessment.ineligible.defines', { line, ids: defines.join(', ') }) : line;
      }),
    ],
  };
}

/** Why a feature does not fit in one assessment, with its name. */
export function featureLimitMessage(snapshot: SourceSnapshotV1, error: FeatureLimitError, language: Language): string {
  const item = snapshot.items.find(candidate => candidate.id === error.feature);
  return t(language, error.messageKey, { ...error.params, feature: item ? itemLabel(displayOf(item)) : snapshotJson(error.feature) });
}

/** Provider text as Markdown code, so that none of it is read as a link, an image or HTML. */
function code(text: string): string {
  const shown = visibleControls(text).replace(/\s+/g, ' ');
  const fence = '`'.repeat(Math.max(0, ...[...shown.matchAll(/`+/g)].map(run => run[0].length)) + 1);
  return shown.includes('`') || !shown.trim() ? `${fence} ${shown} ${fence}` : fence + shown + fence;
}

/**
 * How a passage and a finding of a result are told. `item` writes what people call an item, and `show` any other provider
 * text. A passage is cited by its item, field, revision and original position, never by the address that only this
 * process knows.
 */
export function citations(result: LifecycleAssessment, language: Language, show: (text: string) => string) {
  const names = namesOf(result);
  const item = (id: string) => show(names.get(id) ?? id);
  const position = (path: string, line: number) => {
    const origin = evidenceOrigin(result, { path, line });
    if (!origin) return `${show(path)}:${line}`;
    const { itemId, fieldId, revision, pointer, firstLine, lastLine } = origin;
    return [item(itemId), show(fieldId), show(revision.value),
      pointer !== undefined ? show(pointer) : firstLine === lastLine ? firstLine : `${firstLine}–${lastLine}`].join(' · ');
  };
  const view = presentation(language);
  // A finding that names another line names it by its item.
  const message = (finding: Finding, part: 'message' | 'suggestion') => {
    const { path, line } = finding.params;
    if (typeof path !== 'string') return part === 'message' ? view.findingText(finding) : view.findingSuggestion(finding);
    const origin = evidenceOrigin(result, { path, line: Number(line) });
    return render(language, `finding.${finding.code}.${part}`, { ...finding.params, path: origin ? item(origin.itemId) : show(path), line: origin?.firstLine ?? line });
  };
  return { item, position, message, view };
}

/**
 * The report of one feature in Markdown, for a person to export on purpose: it holds the text of private items, and says
 * so first. Each passage is cited by its item, field, revision and original position.
 */
export function lifecycleReport(result: LifecycleAssessment, language: Language): string {
  const { assessment, identity, documents } = result;
  const { item, position, message, view } = citations(result, language, code);
  const parts = reportParts(assessment, language, {
    at: evidence => evidence ? position(evidence.path, evidence.line) : '',
    text: code,
    note: id => FILE_FORM_PRACTICES.has(id) ? t(language, 'lifecycle.assessment.fileForm') : undefined,
    message,
  });
  const { plan, source } = identity;
  const gaps = assessmentGaps(result, language, code);
  const { withoutIds, others } = groupFindings(result);
  const notChecked = notEvaluatedList(result.notEvaluated, language);
  const list = (lines: string[]) => lines.map(line => '- ' + line);
  const section = (heading: string, lines: string[]) => lines.length ? [`## ${heading}`, '', ...lines, ''] : [];
  const roles = new Map(assessment.artifacts.map(artifact => [artifact.path, artifact.role]));
  const head = documents.find(document => document.itemId === result.itemId)?.display;
  return reportText([
    `# ${t(language, 'lifecycle.assessment.title', { name: head?.title === undefined ? item(result.itemId) : head.key === undefined ? itemLabel(head, true, code, code) : code(head.title) })}`, '',
    t(language, 'lifecycle.assessment.private', { count: new Set(documents.map(document => document.itemId)).size }), '',
    t(language, 'lifecycle.assessment.source', { provider: source.provider, origin: code(source.origin), project: code(source.projectId), scope: code(identity.scope) }),
    t(language, 'lifecycle.assessment.captured', { at: result.captured.at, revision: code(result.captured.revision.value) }),
    t(language, 'lifecycle.assessment.plan', { plan: plan === null ? t(language, 'lifecycle.assessment.planNone') : plan.from === 'item' ? item(plan.itemId) : code(plan.path) }), '',
    ...parts.identity, '',
    parts.score, '',
    ...(gaps.possible ?? []).flatMap(note => [note, '']),
    ...notChecked ? [t(language, 'lifecycle.assessment.notChecked', { list: notChecked }), ''] : [],
    parts.disclaimer, '',
    ...section(t(language, 'lifecycle.assessment.incomplete'), list(gaps.incomplete)),
    ...section(t(language, 'lifecycle.assessment.items'), list(documents.map(({ path, display }) =>
      [...display.key === undefined && display.title !== undefined ? [] : [item(display.itemId)],
        ...display.title === undefined ? [] : [code(display.title)], label(language, 'role', roles.get(path)!)].join(' · ')))),
    ...section(t(language, 'lifecycle.assessment.listed'), list(gaps.listed)),
    ...parts.dimensions, '', view.barLegend, '',
    ...parts.practices, '',
    `## ${render(language, 'report.findings')}`, '',
    ...withoutIds.flatMap(group => [
      `- **I1.2** ${t(language, 'lifecycle.assessment.withoutIds', { count: group.findings.length, key: code(group.item.key ?? group.item.itemId) })}`,
      ...group.findings.map(({ evidence: [line] }: { evidence: Evidence[] }) => `  - ${position(line.path, line.line)}: ${code(line.text)}`),
    ]),
    ...others.map(parts.finding),
    ...Object.entries(result.withheld).map(([finding, count]) =>
      '- ' + t(language, 'lifecycle.assessment.withheld', { count, practice: finding.split('.', 2).join('.') })), '',
    ...parts.decisions, '',
  ]);
}

/** How many items the summary lists by name. */
const SHOWN_ITEMS = 12;

/** How many findings the summary shows, as the summary of local files does. */
const SHOWN_FINDINGS = 12;

/** One feature for a terminal: its score, what is missing or was not read, and its first findings. */
function featureSummary(result: LifecycleAssessment, language: Language): string[] {
  const oneLine = (text: string) => visibleControls(text).replace(/\s+/g, ' ');
  const { item, position, message, view } = citations(result, language, oneLine);
  const { plan } = result.identity;
  const gaps = assessmentGaps(result, language, undefined, SHOWN_ITEMS);
  const { withoutIds, others } = groupFindings(result);
  const notChecked = notEvaluatedList(result.notEvaluated, language);
  const displays = new Map(result.documents.map(({ display }) => [display.itemId, display]));
  const named = (id: string, withId?: boolean) => displays.has(id) ? itemLabel(displays.get(id)!, withId) : item(id);
  const section = (heading: string, lines: string[]) => lines.length ? [heading, ...lines.map(line => '- ' + line)] : [];
  const findings = [
    ...withoutIds.map(group => `I1.2 ${t(language, 'lifecycle.assessment.withoutIds', { count: group.findings.length, key: oneLine(group.item.key ?? group.item.itemId) })}`),
    ...others.map(finding => oneLine(`${finding.practiceId} ${message(finding, 'message')} (${position(finding.evidence[0].path, finding.evidence[0].line)})`)),
  ];
  return [
    t(language, 'lifecycle.assess.feature', { name: named(result.itemId) }),
    reportParts(result.assessment, language).score,
    ...gaps.possible ?? [],
    ...view.dimensionLines(result.assessment),
    t(language, 'lifecycle.assess.items', { items: result.documents.map(document => named(document.itemId, false)).join(', ') }),
    t(language, 'lifecycle.assess.plan', { plan: plan === null ? t(language, 'lifecycle.assessment.planNone') : plan.from === 'item' ? named(plan.itemId, false) : oneLine(plan.path) }),
    ...section(t(language, 'lifecycle.assessment.incomplete'), gaps.incomplete),
    ...section(t(language, 'lifecycle.assessment.listed'), gaps.listed),
    ...notChecked ? [t(language, 'lifecycle.assessment.notChecked', { list: notChecked })] : [],
    ...section(t(language, 'lifecycle.assess.findings', { count: findings.length }), findings.slice(0, SHOWN_FINDINGS)),
    ...findings.length > SHOWN_FINDINGS ? [t(language, 'lifecycle.assess.more', { count: findings.length - SHOWN_FINDINGS })] : [],
  ];
}

/**
 * Why the features of a capture fail the thresholds of a check, one line each: the feature, and what it lacks. A feature
 * that cannot be assessed has no total, and neither has a capture without features. No line means that every one passes.
 */
export function gateLines(snapshot: SourceSnapshotV1, results: readonly LifecycleAssessment[], { broken }: LeftOut,
  thresholds: Thresholds, language: Language): string[] {
  const { min, requireComplete } = thresholds;
  const totalRequired = min !== undefined || Boolean(requireComplete);
  const flags = (gates: readonly FailedGate[]) => gates.map(gate => gate === 'min' ? `--min ${min}` : `--${gate}`).join(', ');
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const lines: string[] = [];
  for (const result of results) {
    const { summary, decisions } = result.assessment;
    const gates = failedGates(summary.score, decisions.length, thresholds);
    if (!gates.length) continue;
    const { position } = citations(result, language, text => visibleControls(text).replace(/\s+/g, ' '));
    const head = result.documents.find(document => document.itemId === result.itemId)?.display;
    const feature = head ? itemLabel(head) : snapshotJson(result.itemId);
    const total = gates.filter(gate => gate !== 'fail-on-open');
    if (total.length && summary.score === null) {
      lines.push(t(language, 'lifecycle.gate.noTotal', { feature, gates: flags(total), assessed: summary.assessedDimensions,
        missing: assessmentGaps(result, language).incomplete.join(' ') || t(language, 'lifecycle.gate.unassessed') }));
    } else if (total.length) {
      lines.push(t(language, 'lifecycle.gate.below', { feature, gates: flags(total), score: summary.score! }));
    }
    if (gates.includes('fail-on-open')) {
      lines.push(t(language, 'lifecycle.gate.open', { feature, count: decisions.length,
        list: decisions.map(line => position(line.path, line.line)).join(', ') }));
    }
  }
  if (totalRequired) {
    const gates = flags(failedGates(null, 0, thresholds));
    for (const id of broken) {
      const item = items.get(id);
      lines.push(t(language, 'lifecycle.gate.broken', { feature: item ? itemLabel(displayOf(item)) : snapshotJson(id), gates }));
    }
    if (!results.length && !broken.length) lines.push(t(language, 'lifecycle.gate.noFeatures', { gates }));
  }
  return lines;
}

/**
 * What belongs to the capture and to no result: what the profile leaves out and, without results, why there is nothing to
 * assess. `full` lists every item, as a report and the data do.
 */
export function captureNotes(snapshot: SourceSnapshotV1, results: readonly LifecycleAssessment[], { outside, broken }: LeftOut, language: Language,
  { full = false, plain, quoted }: { full?: boolean; plain?: (text: string) => string; quoted?: (text: string) => string } = {}): string[] {
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const named = (id: string) => itemLabel(displayOf(items.get(id)!), undefined, plain, quoted);
  const lines: string[] = [];
  if (outside.length) {
    const shown = outside.slice(0, full ? outside.length : SHOWN_ITEMS).map(named).join(', ');
    const rest = full ? 0 : outside.length - SHOWN_ITEMS;
    lines.push(t(language, 'lifecycle.assess.outside', { count: outside.length,
      items: rest > 0 ? t(language, 'lifecycle.assess.andMore', { items: shown, rest }) : shown }));
  }
  lines.push(...broken.map(id => t(language, 'lifecycle.assess.broken', { feature: named(id) })));
  if (results.length) return lines;
  const { provider } = snapshot.source;
  lines.push(...(snapshot.unread ?? []).map(entry => unreadText(entry, language)));
  if (snapshot.schemaVersion === '1.0') lines.push(t(language, 'lifecycle.assess.notRecorded'));
  else if (snapshot.coverage !== 'complete' && !snapshot.unread?.length) lines.push(t(language, 'lifecycle.assess.partialCapture'));
  for (const item of snapshot.items) {
    const reason = ineligibleCard(provider, item);
    if (reason) lines.push(t(language, ineligibleKeys[reason], { item: named(item.id) }));
    else if (undisclosedCard(provider, item)) lines.push(t(language, 'lifecycle.assess.hidden', { item: named(item.id) }));
  }
  return lines;
}

/** The results of a capture for a terminal, one per feature and no total of the capture. Without features, what was not
 *  read is still named. */
export function lifecycleSummary(snapshot: SourceSnapshotV1, results: readonly LifecycleAssessment[], language: Language, leftOut: LeftOut,
  now = Date.now()): string {
  const head = [titleLine(PRODUCT_VERSION, t(language, 'lifecycle.assess.title', { provider: snapshot.source.provider, scope: snapshotJson(snapshot.scope) })),
    t(language, 'lifecycle.assessment.captured', { at: snapshot.capturedAt, revision: snapshotJson(snapshot.revision.value) }).slice(2),
    t(language, 'lifecycle.assess.source', { origin: snapshotJson(snapshot.source.origin), project: snapshotJson(snapshot.source.projectId),
      coverage: t(language, coverageKeys[snapshot.coverage]), age: captureAgeText(snapshot.capturedAt, language, now) }),
    results.length ? t(language, 'lifecycle.assess.features', { count: results.length }) : t(language, 'lifecycle.assess.noFeatures'),
    ...captureNotes(snapshot, results, leftOut, language)];
  if (!results.length) return head.join('\n');
  return [...head, ...results.flatMap(result => ['', ...featureSummary(result, language)]), '', presentation(language).barLegend].join('\n');
}

/** The Markdown reports of several features, one after another, and what the profile leaves out. */
export const lifecycleReports = (snapshot: SourceSnapshotV1, results: readonly LifecycleAssessment[], language: Language, leftOut: LeftOut) =>
  [...results.map(result => lifecycleReport(result, language)),
    ...captureNotes(snapshot, results, leftOut, language, { full: true, plain: code, quoted: code }).map(line => line + '\n')].join('\n');

/**
 * The results of a capture as data, in English as the assessment is. It holds the text of provider items, and says so.
 * There is no total of the capture. What was not read carries the names that people use for it.
 */
export function lifecycleRecord(snapshot: SourceSnapshotV1, results: readonly LifecycleAssessment[], leftOut: LeftOut) {
  const { provider, origin, projectId } = snapshot.source;
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const describe = (id: string) => {
    const display = displayOf(items.get(id)!);
    const { itemId: _, ...names } = display;
    return { id, ...names, name: itemLabel(display) };
  };
  return {
    schemaVersion: '1.0' as const, containsPrivateText: true as const,
    source: { provider, origin, projectId }, scope: snapshot.scope, captured: { at: snapshot.capturedAt, revision: snapshot.revision },
    captureCoverage: snapshot.coverage,
    unread: (snapshot.unread ?? []).map(entry => {
      const keys = new Map(entry.keys?.map(({ id, key }) => [id, key]));
      return { ...entry, names: entry.itemIds.map(id => keys.get(id) ?? id) };
    }),
    outsideFeatures: leftOut.outside.map(describe), brokenFeatures: leftOut.broken.map(describe),
    notes: captureNotes(snapshot, results, leftOut, 'en', { full: true }),
    features: results.map(result => {
      const names = namesOf(result);
      const { unreadKeys: _, unread, ...rest } = result;
      const display = result.documents.find(document => document.itemId === result.itemId)?.display;
      return {
        ...rest, key: display?.key ?? result.unreadKeys.find(entry => entry.id === result.itemId)?.key ?? result.itemId,
        ...display?.title !== undefined && { title: display.title },
        unread: unread.map(entry => ({ ...entry, names: entry.itemIds.map(id => names.get(id) ?? id) })),
        gaps: assessmentGaps(result, 'en'),
      };
    }),
  };
}
