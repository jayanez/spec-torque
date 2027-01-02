import { analyze, definitionsIn, dimensionScore, ENGINE_VERSION, notEvaluatedIn, RUBRIC_VERSION, totalOf, type NotEvaluated } from './analyze.js';
import { byCodePoint, contentHash } from './artifacts.js';
import { PRACTICES } from './catalog.js';
import { ConfirmationError, createConfirmation, type Confirmation, type ConfirmationInput } from './confirmation.js';
import { render, t, type MessageKey, type Params } from './i18n.js';
import { LimitError } from './limits.js';
import { definedId } from './line-start.js';
import { ineligibleCard, projectFieldsUnread, redactedCard, undisclosedCard, unprovenFormat, unreadOf, parentOf, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';
import {
  holdsPlanFields, itemPath, mappingsOf, PROJECTION_VERSION, projectLifecycle, projectPlan, sourcePath,
  type LineOrigin, type ProjectedDocument,
} from './lifecycle-projection.js';
import type { Artifact, Assessment, PracticeResult, Role } from './types.js';

/** A feature that the analyzer cannot take. The message is English, and a surface can localize it and name the feature. */
export class FeatureLimitError extends LimitError {
  constructor(readonly feature: string, readonly messageKey: MessageKey, readonly params: Params) {
    super('analysis', t('en', messageKey, { ...params, feature }));
  }
}

/** A feature to assess: its members are `id` and `items`. */
export interface FeatureChoice {
  id: string;
  items?: readonly string[];
  /** Items that were not read and may belong to the feature, as nobody knows their place (`defaultFeatures`). A person who
   *  chooses the items leaves it out. */
  unplaced?: readonly string[];
  /** The same items for a feature whose items a person chose: they are said and change nothing. */
  possible?: readonly string[];
  /** A repository plan is read by the host; one without content was not read. */
  plan?: { from: 'item'; itemId: string } | { from: 'repository'; path: string; content?: string };
  /** Nobody chose the items and the parent of `id` is not known, so text above it may be missing (`defaultFeatures`). */
  parentUnknown?: true;
}
export interface UnreadText {
  /** The roles that the text could belong to; none when it is only listed. */
  roles: Role[];
  reason: 'partial' | 'unknown' | 'unsupported' | 'forbidden' | 'not-mapped' | 'not-recorded'
    | 'type-not-mapped' | 'outside-scope' | 'not-received' | 'limit' | 'parent-unknown';
  itemIds: string[]; fieldId?: string; path?: string; count?: number; type?: { name: string; id?: string };
  /** The items come from `unplaced` or `possible`: they may be no part of the feature. Without roles, from `possible`. */
  unplaced?: true;
  /** The members that name the item as their parent. */
  parentOf?: string[];
}
export interface IneligibleCard {
  itemId: string; reason: NonNullable<ReturnType<typeof ineligibleCard>>;
  /** Only on a card outside the feature, neither a member nor the chosen plan: the IDs that it defines and that the
   *  feature cites without defining them. */
  defines?: string[];
}
export interface LifecycleAssessment {
  featureId: string;
  /** The item that names the feature. */
  itemId: string;
  /** The analyzer's result without what unread text could change. Its `id` is the hash of `identity`. */
  assessment: Assessment;
  identity: AssessmentIdentity;
  missing: ('spec' | 'plan' | 'tasks')[];
  unread: UnreadText[];
  /** What people call the items of the capture that were not read, when it is not their ID. */
  unreadKeys: readonly { id: string; key: string }[];
  /** Cards that were read and cannot be part of a feature: they are no part of the assessment. */
  ineligible: IneligibleCard[];
  /** Findings that unread text could contradict: code and number. */
  withheld: Record<string, number>;
  /** The quotes, code blocks and headings of the assessed text, which give no finding. Practices read some of them. */
  notEvaluated: NotEvaluated;
  documents: ProjectedDocument[];
  /** The lines outside the feature that a finding names as a definition. */
  outside: { path: string; line: number; origin: LineOrigin }[];
  /** The fields that were read as HTML because the provider did not prove their format. It changes no status or score. */
  unprovenFormats: { itemId: string; fieldId: string }[];
  /** What a person reads to recognize the items of the capture that `unread`, `ineligible` and `outside` name. */
  named: ProjectedDocument['display'][];
  /** The capture that was assessed. It is no part of the identity: a later capture with the same text gives the same one. */
  captured: { at: string; revision: SourceSnapshotV1['revision'] };
  repositoryPlan?: { path: string; content: string };
}
type FieldIdentity = [fieldId: string, role: string, state: string, revision: unknown, hash: string | null];
export interface AssessmentIdentity {
  projection: string; engine: string; rubric: string;
  source: SourceSnapshotV1['source']; scope: string; feature: string;
  members: [id: string, kind: string | null, fields: FieldIdentity[]][];
  plan: { from: 'item'; itemId: string; fields: FieldIdentity[] } | { from: 'repository'; path: string; hash: string | null } | null;
  unread: UnreadText[];
  ineligible: IneligibleCard[];
  unprovenFormats: LifecycleAssessment['unprovenFormats'];
  outsideUnread: boolean;
  content: string;
}

type RequiredRole = 'spec' | 'plan' | 'tasks';
const REQUIRED: readonly RequiredRole[] = ['spec', 'plan', 'tasks'];
const roleOfKind: Record<LifecycleItemV1['kind'], Role> = { specification: 'spec', requirement: 'spec', task: 'tasks', decision: 'context' };
/** Where the text of a member that was never seen could belong. */
const MEMBER_ROLES: Role[] = ['spec', 'tasks', 'context'];

/**
 * What becomes of a `partial` status when unread text meets the practice. `partial` is not safe by itself: unread text
 * can turn it into `supported` or `missing`, also in a line that is there, as a table row, a heading or a code block can lose a part. So it is kept
 * only if the analyzer also gives `partial` without the documents that have a field read in part. A field that was never
 * received leaves the other lines as they are, but it may go between a field and the heading that ends it, so those
 * headings are left out too.
 */
const NEVER_KEPT = new Set(['I1.1', 'C1.1', 'C1.3', 'C2.1', 'C2.2', 'C2.3']);
/** More text can make the ones above `supported`, I1.1 too: the documents read in full can give `partial` without holding
 *  any specification, plan or tasks, whose shape is what it verifies. These compare units, so `partial` must come from the
 *  documents that have no text at all unread. */
const WHOLE_DOCUMENTS = new Set(['I1.2', 'I2.2', 'P2.1']);

const rolesOf = new Map(PRACTICES.map(practice => [practice.id, practice.roles]));

const readInFull = (document: ProjectedDocument) =>
  document.fields.every(field => field.read ? !field.partial : field.coverage === 'absent' || field.coverage === 'not-applicable');

/** A part where each heading that ends a field of a document with a field that was not read says nothing, as what follows
 *  may differ. It stays a heading, so that the one above is not read as followed by the text below it. */
function withoutLooseHeadings(part: Part): Part {
  const document = part.document;
  if (!document || readInFull(document)) return part;
  const lines = part.artifact.content.split('\n');
  const loose = (text: string, index: number) => {
    if (!/^\s*#/.test(text)) return false;
    const next = lines.findIndex((other, at) => at > index && other.trim());
    return next < 0 || document.lines[next]?.fieldId !== document.lines[index]?.fieldId;
  };
  const content = lines.map((text, index) => loose(text, index) ? '#' : text).join('\n');
  return { ...part, artifact: { ...part.artifact, content } };
}

/** The practices of `raw` without what the unread text could change. */
async function withoutUnread(raw: Assessment, parts: readonly Part[], unreadRoles: ReadonlySet<Role>,
  run: (of: readonly Part[]) => Promise<Assessment>): Promise<PracticeResult[]> {
  const present = new Set(parts.map(part => part.artifact.role));
  const secondRead = () => run(parts.filter(part => !part.document?.fields.some(field => field.read && field.partial))
    .map(withoutLooseHeadings));
  let inFull: Assessment | undefined, whole: Assessment | undefined;
  const practices: PracticeResult[] = [];
  for (const practice of raw.practices) {
    const roles = rolesOf.get(practice.id)!.filter(role => unreadRoles.has(role));
    let unknown = false;
    if (roles.length) {
      if (practice.status === 'missing' || practice.status === 'supported') unknown = true;
      else if (practice.status === 'unknown') unknown = roles.some(role => !present.has(role));
      else if (practice.status === 'partial') {
        if (NEVER_KEPT.has(practice.id)) unknown = true;
        else {
          const second = WHOLE_DOCUMENTS.has(practice.id) ? whole ??= await run(parts.filter(part => !part.document || readInFull(part.document)))
            : inFull ??= await secondRead();
          unknown = second.practices.find(p => p.id === practice.id)!.status !== 'partial';
        }
      }
    }
    practices.push(!unknown ? practice : { ...practice, status: 'unknown', evidence: [],
      reasonCode: 'reason.unread-text', reasonParams: { roles }, reason: render('en', 'reason.unread-text', { roles }) });
  }
  return practices;
}

/** The dimensions and the summary that follow from the adjusted practices, by the engine's own rules. */
function totals(raw: Assessment, practices: PracticeResult[]): Pick<Assessment, 'practices' | 'dimensions' | 'summary'> {
  const dimensions = raw.dimensions.map(dimension => {
    const rows = practices.filter(p => p.dimension === dimension.id && p.status !== 'not_applicable');
    const evaluated = rows.filter(p => p.status !== 'unknown').length;
    const score = !rows.length || evaluated !== rows.length ? null : dimensionScore(rows.map(p => p.status));
    return { ...dimension, score, evaluated };
  });
  const count = (status: PracticeResult['status']) => practices.filter(p => p.status === status).length;
  return {
    practices, dimensions,
    summary: {
      ...raw.summary,
      score: dimensions.every(d => d.score !== null) ? totalOf(dimensions.map(d => d.score!)) : null,
      assessedDimensions: dimensions.filter(d => d.score !== null).length,
      supported: count('supported'), partial: count('partial'), missing: count('missing'), unknown: count('unknown'),
    },
  };
}

const NOBODY: readonly string[] = [];
/** What is only listed of a shared list: all of it but the items that have a place in the feature. It keeps the list and
 *  not a copy, as each feature leaves out a few of many. `placed` is shared too. */
function listed(entry: Omit<UnreadText, 'itemIds' | 'roles'>, ids: string[], own: ReadonlySet<string>, placed: ReadonlySet<string>): UnreadText {
  return { roles: [], ...entry, get itemIds() { return ids.filter(id => !own.has(id) && !placed.has(id)); } };
}
/** Apart from its caller, whose functions outlive it: they would keep these texts, as long as the lists, for each feature. */
function sortUnread(unread: UnreadText[]) {
  const keys = new Map(unread.map(entry => [entry, JSON.stringify(entry)]));
  unread.sort((a, b) => byCodePoint(keys.get(a)!, keys.get(b)!));
}
/** A document for the analyzer, with what was not read of it. */
interface Part { role: Role; document?: ProjectedDocument; artifact: Artifact }

async function fieldIdentities(item: LifecycleItemV1 | undefined, document: ProjectedDocument): Promise<FieldIdentity[]> {
  const rows = await Promise.all(document.fields.map(async (field): Promise<FieldIdentity> => {
    const value = item?.fields.find(candidate => candidate.id === field.fieldId);
    const evidence = value?.coverage === 'observed' ? value.evidence : undefined;
    return [field.fieldId, field.role, field.read ? field.partial ? 'partial' : 'read' : field.coverage,
      evidence?.revision ?? null, evidence ? await contentHash(evidence.original) : null];
  }));
  return rows.sort((a, b) => byCodePoint(a[0], b[0]));
}

/** What the analyzer could not see of one item, as the role that its document has. */
function unreadFields(document: ProjectedDocument, role: Role): UnreadText[] {
  const itemIds = [document.itemId];
  if (!document.fields.length) return [{ roles: [role], reason: 'not-mapped', itemIds }];
  return document.fields.flatMap((field): UnreadText[] => {
    const reason = field.read ? field.partial && 'partial'
      : field.coverage !== 'absent' && field.coverage !== 'not-applicable' && field.coverage;
    return reason ? [{ roles: [role], reason, itemIds, fieldId: field.fieldId }] : [];
  });
}

/** The fields of a GitHub Project that were not received for an item. They are listed and change no status: none of them is
 *  text that the profile maps, as a mapped one that was not received is named by itself. */
const unreadProjectFields = (item: LifecycleItemV1): UnreadText[] => item.fields.filter(projectFieldsUnread)
  .map(field => ({ roles: [], reason: field.coverage as 'unknown' | 'forbidden', itemIds: [item.id], fieldId: field.id }));

/** What every feature of a capture asks of it, indexed once by item. */
function captureIndex(snapshot: SourceSnapshotV1) {
  const { provider } = snapshot.source;
  // A card whose kind was not received is no item that was seen: its placeholder kind gives it no role.
  const cards = new Map(snapshot.items.filter(item => undisclosedCard(provider, item)).map(item => [item.id, item]));
  // Decided here, so that no caller can skip it: a card that was read and cannot be part of a feature, however it was chosen.
  const excluded = new Map(snapshot.items.flatMap(item => {
    const reason = ineligibleCard(provider, item);
    return reason ? [[item.id, reason] as const] : [];
  }));
  const items = new Map(snapshot.items.filter(item => !cards.has(item.id)).map(item => [item.id, item]));
  const left = (unreadOf(snapshot) ?? []).map(entry => ({ ...entry, itemIds: [...entry.itemIds].sort(byCodePoint) }));
  const leftById = new Map(left.flatMap(entry => entry.itemIds.map(id => [id, entry] as const)));
  const neverSeen = (itemId: string, roles: Role[]): UnreadText => {
    const card = cards.get(itemId);
    if (card) return { roles, itemIds: [itemId], reason: redactedCard(provider, card) ? 'forbidden' : 'not-received' };
    const entry = leftById.get(itemId);
    return { roles, reason: entry?.reason ?? 'not-received', itemIds: [itemId], ...entry?.type && { type: entry.type } };
  };
  // One entry per reason and type. Features share their list, so what it gives is kept too.
  const groups = new Map<readonly string[], UnreadText[]>();
  const unplaced = (ids: readonly string[]): UnreadText[] => {
    let entries = groups.get(ids);
    if (!entries) {
      const byReason = new Map<string, UnreadText>();
      for (const id of [...ids].sort(byCodePoint)) {
        const entry = neverSeen(id, MEMBER_ROLES), key = JSON.stringify([entry.reason, entry.type]), group = byReason.get(key);
        if (group) group.itemIds.push(id); else byReason.set(key, { ...entry, unplaced: true });
      }
      groups.set(ids, entries = [...byReason.values()]);
    }
    return entries;
  };
  // The same list as a set, which the features share too: one each would be their number times its length.
  const sets = new Map<readonly string[], ReadonlySet<string>>();
  const setOf = (ids: readonly string[]) => {
    let set = sets.get(ids);
    if (!set) sets.set(ids, set = new Set(ids));
    return set;
  };
  const unreadKeys = left.flatMap(entry => entry.keys ?? []);
  return { cards, excluded, items, left, neverSeen, unplaced, setOf, unreadKeys };
}

async function assessFeature(snapshot: SourceSnapshotV1, profile: SourceProfileV1, feature: FeatureChoice, index: ReturnType<typeof captureIndex>,
  projected: ReadonlyMap<string, ProjectedDocument>, specDefinitions: ReturnType<typeof definitionsIn>,
  cardDefinitions: ReadonlyMap<string, readonly string[]>): Promise<() => Promise<LifecycleAssessment>> {
  const { cards, excluded, items, left, neverSeen } = index;
  const featureId = itemPath(snapshot.source, feature.id);
  const memberIds = new Set([feature.id, ...feature.items ?? []]);
  const members = [...memberIds].sort(byCodePoint);
  const asArtifact = (path: string, content: string, role: Role): Artifact =>
    ({ path, content, role, framework: 'generic', featureId, archived: false });
  const unread: UnreadText[] = [];
  const parts: Part[] = [];
  const identities: AssessmentIdentity['members'] = [];
  const children = new Map<string, string[]>();
  for (const id of members) {
    const parent = items.has(id) && !excluded.has(id) ? parentOf(items.get(id)!) : undefined;
    if (parent?.coverage !== 'observed') continue;
    const known = children.get(parent.id);
    if (known) known.push(id); else children.set(parent.id, [id]);
  }

  const chosen = feature.plan?.from === 'item' ? feature.plan.itemId : undefined;
  const chosenItem = chosen === undefined ? undefined : items.get(chosen);
  // Limit: a plan item whose kind maps a design or plan field and leaves it empty gives an empty plan, as a blank
  // `plan.md` does: its description is not read as the plan.
  /** A plan item without plan fields gives its description and criteria to the plan, so they leave the specification. */
  const moved = chosenItem && !holdsPlanFields(profile, chosenItem.kind) ? chosen : undefined;
  for (const id of members) {
    if (excluded.has(id)) continue;
    const item = items.get(id);
    if (!item) {
      unread.push({ ...neverSeen(id, MEMBER_ROLES), ...children.has(id) && { parentOf: children.get(id) } });
      identities.push([id, null, []]);
      continue;
    }
    const document = projected.get(id)!;
    unread.push(...unreadProjectFields(item));
    for (const mapping of mappingsOf(snapshot.source.provider, profile, item)) {
      if (id === chosen || (mapping.role !== 'design' && mapping.role !== 'plan')) continue;
      const field = item.fields.find(candidate => candidate.id === mapping.fieldId);
      if (field && field.coverage !== 'absent' && field.coverage !== 'not-applicable')
        unread.push({ roles: [], reason: 'not-mapped', itemIds: [id], fieldId: field.id });
    }
    if (id === moved) { identities.push([id, item.kind, []]); continue; }
    const role = roleOfKind[item.kind];
    unread.push(...unreadFields(document, role));
    parts.push({ role, document, artifact: asArtifact(document.path, document.content, role) });
    identities.push([id, item.kind, await fieldIdentities(item, document)]);
  }

  let plan: AssessmentIdentity['plan'] = null;
  let repositoryPlan: LifecycleAssessment['repositoryPlan'];
  if (feature.plan?.from === 'repository') {
    const { path, content } = feature.plan;
    if (content === undefined) unread.push({ roles: ['plan'], reason: 'not-received', itemIds: [], path });
    else {
      repositoryPlan = { path, content };
      parts.push({ role: 'plan', artifact: asArtifact(path, content, 'plan') });
    }
    plan = { from: 'repository', path, hash: content === undefined ? null : await contentHash(content) };
  } else if (chosen !== undefined && !excluded.has(chosen)) {
    let fields: FieldIdentity[] = [];
    if (!chosenItem) unread.push(neverSeen(chosen, ['plan']));
    else {
      const document = projectPlan(snapshot, profile, chosen);
      unread.push(...unreadFields(document, 'plan'), ...memberIds.has(chosen) ? [] : unreadProjectFields(chosenItem));
      parts.push({ role: 'plan', document, artifact: asArtifact(document.path, document.content, 'plan') });
      fields = await fieldIdentities(chosenItem, document);
    }
    plan = { from: 'item', itemId: chosen, fields };
  }

  // The person who chose an item as the plan gave it its place.
  const unplaced = feature.unplaced ?? NOBODY;
  const mayBelong = index.setOf(unplaced);
  const placed = [...memberIds, ...chosen === undefined ? [] : [chosen]].some(id => mayBelong.has(id));
  unread.push(...index.unplaced(!placed && mayBelong.size === unplaced.length ? unplaced
    : [...mayBelong].filter(id => !memberIds.has(id) && id !== chosen)));
  const possible = feature.possible ?? NOBODY;
  const maybe = index.setOf(possible);
  const inside = [...memberIds, ...chosen === undefined ? [] : [chosen]].some(id => maybe.has(id));
  unread.push(...index.unplaced(!inside && maybe.size === possible.length ? possible
    : [...maybe].filter(id => !memberIds.has(id) && id !== chosen)).map(entry => ({ ...entry, roles: [] })));
  /** The unread items that are said by themselves, so the lists of what is only listed leave them out. */
  const apart = possible.length ? maybe : mayBelong;
  const elsewhere = (id: string) => memberIds.has(id) || mayBelong.has(id);

  // What the capture left out. A named member is above; a named item that is not a member was left out by the person.
  // Whether an item outside the feature may hold specification text that was not read, so that it may define any ID.
  let outsideUnread = snapshot.items.some(item => !elsewhere(item.id) && item.id !== chosen && !excluded.has(item.id) &&
    (cards.has(item.id) || roleOfKind[item.kind] === 'spec' && unreadFields(projected.get(item.id)!, 'spec').length > 0));
  for (const id of [...cards.keys()].sort(byCodePoint)) if (!elsewhere(id) && !maybe.has(id) && id !== chosen) unread.push(neverSeen(id, []));
  for (const entry of left) {
    const type = entry.type && { type: entry.type };
    const own = new Set(entry.itemIds.filter(id => memberIds.has(id) || id === chosen));
    if (entry.itemIds.some(id => !own.has(id) && !mayBelong.has(id))) {
      if (entry.itemIds.some(id => !own.has(id) && !apart.has(id))) unread.push(listed({ reason: entry.reason, ...type }, entry.itemIds, own, apart));
      // An item of another scope or of a type that is not read is no specification of this capture.
      outsideUnread ||= entry.reason !== 'outside-scope' && entry.reason !== 'type-not-mapped';
    }
    const unnamed = entry.count === undefined ? undefined : entry.count - entry.itemIds.length;
    if (unnamed === 0) continue;
    unread.push({ roles: entry.reason === 'outside-scope' ? [] : MEMBER_ROLES, reason: entry.reason, itemIds: [],
      ...unnamed !== undefined && { count: unnamed }, ...type });
  }
  if (feature.parentUnknown) unread.push({ roles: MEMBER_ROLES, reason: 'parent-unknown', itemIds: [feature.id] });
  if (snapshot.schemaVersion === '1.0' && snapshot.coverage !== 'complete') unread.push({ roles: MEMBER_ROLES, reason: 'not-recorded', itemIds: [] });
  sortUnread(unread);
  parts.sort((a, b) => byCodePoint(a.artifact.path, b.artifact.path));

  const own = new Set([...members, ...chosen === undefined ? [] : [chosen]].map(id => `${itemPath(snapshot.source, id)}.md`));
  const outside = specDefinitions.filter(definition => !own.has(definition.path));
  const refuse = (messageKey: MessageKey, params: Params) => { throw new FeatureLimitError(feature.id, messageKey, params); };
  // The limit is the analyzer's own, for local files too, so a plan counts like any other document.
  if (parts.length > 500) refuse(parts.length === 501 && parts.some(part => part.role === 'plan')
    ? 'lifecycle.assess.limitPlan' : 'lifecycle.assess.limitDocuments', { count: parts.length });
  for (const { document, artifact } of parts) if (artifact.content.length > 1_000_000)
    refuse(document ? 'lifecycle.assess.limitItemSize' : 'lifecycle.assess.limitSize',
      { name: document ? document.itemId : artifact.path, characters: artifact.content.length });

  return async () => {
    const run = (of: readonly Part[]) =>
      analyze({ name: featureId, artifacts: of.map(part => part.artifact), ...outside.length && { outside } });
    const raw = await run(parts);
    const unreadRoles = new Set(unread.flatMap(entry => entry.roles));
    const holed = new Set(parts.filter(part => part.document && !readInFull(part.document)).map(part => part.artifact.path));
    const practices = await withoutUnread(raw, parts, unreadRoles, run);
    const fromPartialField = ({ path, line }: { path: string; line: number }) => {
      const document = parts.find(part => part.artifact.path === path)?.document;
      return Boolean(document?.fields.some(field => field.read && field.partial && field.fieldId === document.lines[line - 1]?.fieldId));
    };
    const definedInPartialField = (id: string) => parts.some(({ role, artifact }) => role === 'spec' &&
      artifact.content.split('\n').some((text, at) => definedId(text) === id && fromPartialField({ path: artifact.path, line: at + 1 })));
    // A definition of a requirement, or the ID of a heading, may be in the unread text, and a line of a field read in part
    // may have lost what set it apart from another line, or what named another specification: what would deny either is
    // withheld.
    const specUnread = unreadRoles.has('spec');
    const withheld: Record<string, number> = {};
    const findings = raw.findings.filter(finding => {
      const { code, evidence: [evidence] } = finding;
      const onCutLine = (code === 'I2.3.undefined-reference' || code === 'I2.3.defined-outside-scope') && fromPartialField(evidence);
      const contradicted = onCutLine || code === 'I2.3.undefined-reference' && (specUnread || outsideUnread) ||
        code === 'I2.3.defined-outside-scope' && specUnread ||
        code === 'I1.2.duplicate-identifier' && definedInPartialField(String(finding.params!.id).toUpperCase()) ||
        code === 'I1.2.missing-identifier' && holed.has(evidence.path) ||
        code === 'I2.3.opposite-obligations' &&
          [evidence, finding.params as { path: string; line: number }].some(fromPartialField);
      if (contradicted) withheld[code] = (withheld[code] ?? 0) + 1;
      return !contradicted;
    });
    const assessment: Assessment = {
      ...raw, ...totals(raw, practices), findings,
      traceability: specUnread ? raw.traceability.filter(entry => entry.resolved) : raw.traceability,
    };
    // The cards that were chosen, and those outside that define an ID that the feature cites and does not define, which is
    // not known while its own specification is unread.
    const cited = new Set(specUnread ? [] : raw.findings.flatMap(({ code, params }) =>
      code === 'I2.3.undefined-reference' || code === 'I2.3.defined-outside-scope' ? [String(params!.id).toUpperCase()] : []));
    const isChosen = (itemId: string) => memberIds.has(itemId) || itemId === chosen;
    const defines = new Map<string, string[]>();
    for (const id of [...cited].sort(byCodePoint)) for (const itemId of cardDefinitions.get(id) ?? []) {
      if (isChosen(itemId)) continue;
      const ids = defines.get(itemId);
      if (ids) ids.push(id); else defines.set(itemId, [id]);
    }
    const ineligible: IneligibleCard[] = [...excluded].filter(([itemId]) => isChosen(itemId) || defines.has(itemId))
      .sort(([a], [b]) => byCodePoint(a, b))
      .map(([itemId, reason]) => ({ itemId, reason, ...defines.has(itemId) && { defines: defines.get(itemId) } }));
    const unprovenFormats = parts.flatMap(({ document }) => document?.fields.filter(field => field.read && unprovenFormat(items.get(document.itemId), field.fieldId))
      .map(({ fieldId }) => ({ itemId: document.itemId, fieldId })) ?? []);
    const identity: AssessmentIdentity = {
      projection: PROJECTION_VERSION, engine: ENGINE_VERSION, rubric: RUBRIC_VERSION,
      source: { provider: snapshot.source.provider, origin: snapshot.source.origin, projectId: snapshot.source.projectId },
      scope: snapshot.scope, feature: featureId, members: identities, plan, unread, ineligible, unprovenFormats, outsideUnread, content: raw.id,
    };
    const notEvaluated: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
    for (const { artifact } of parts) {
      const counts = notEvaluatedIn(artifact.content);
      for (const kind of ['quotes', 'codeBlocks', 'headings'] as const) notEvaluated[kind] += counts[kind];
    }
    const outsideLines = new Map(findings.filter(finding => finding.code === 'I2.3.defined-outside-scope').map(({ params }) => {
      const { path, line } = params as { path: string; line: number };
      return [`${path}:${line}`, { path, line }];
    }));
    const outsideOrigins = [...outsideLines.values()].flatMap(({ path, line }) => {
      const origin = [...projected.values()].find(document => document.path === path)?.lines[line - 1];
      return origin ? [{ path, line, origin }] : [];
    });
    return {
      featureId,
      itemId: feature.id,
      assessment: { ...assessment, id: await contentHash(JSON.stringify(identity)) },
      identity,
      missing: REQUIRED.filter(role => !parts.some(part => part.role === role) && !unreadRoles.has(role)),
      unread,
      unreadKeys: index.unreadKeys,
      ineligible,
      withheld,
      unprovenFormats,
      notEvaluated,
      outside: outsideOrigins,
      named: [...new Set([...unread.flatMap(entry => entry.parentOf || entry.roles.length === 0 || entry.unplaced ? entry.itemIds : []),
        ...ineligible.map(card => card.itemId), ...outsideOrigins.map(({ origin }) => origin.itemId)])].flatMap(id => projected.get(id)?.display ?? []),
      captured: { at: snapshot.capturedAt, revision: snapshot.revision },
      documents: parts.flatMap(part => part.document ? [part.document] : []),
      ...repositoryPlan && { repositoryPlan },
    };
  };
}

/**
 * Assesses features of one capture with the local analyzer, one analysis per feature. Text that was not read never
 * moves a score. Nothing is stored. A feature that exceeds the analysis limits refuses the whole call before any
 * analysis: nothing is cut.
 */
export async function assessLifecycle(snapshot: SourceSnapshotV1, profile: SourceProfileV1, features: readonly FeatureChoice[]): Promise<LifecycleAssessment[]> {
  const projected = new Map(projectLifecycle(snapshot, profile).map(document => [document.itemId, document]));
  // An item that cannot be part of a feature defines no ID for the others.
  const specIds = new Set(snapshot.items.filter(item => roleOfKind[item.kind] === 'spec' &&
    !ineligibleCard(snapshot.source.provider, item)).map(item => item.id));
  const definitions = (documents: ProjectedDocument[]) => definitionsIn(documents.sort((a, b) => byCodePoint(a.path, b.path))
    .map(({ path, content }) => ({ path, content, role: 'spec', framework: 'generic', featureId: sourcePath(snapshot.source), archived: false })));
  const specDefinitions = definitions([...projected.values()].filter(document => specIds.has(document.itemId)));
  // Which excluded cards define each ID. A card is read with the mappings of its kind and of a requirement: the GitHub
  // reader records an archived Issue as a task, and what it defines is still what a person would look for.
  const cardDefinitions = new Map<string, string[]>();
  for (const item of snapshot.items) {
    if (!ineligibleCard(snapshot.source.provider, item)) continue;
    const asRequirement = projectLifecycle({ ...snapshot, items: [{ ...item, kind: 'requirement' }] }, profile);
    const ids = new Set([projected.get(item.id)!, ...asRequirement]
      .flatMap(document => definitions([document]).map(definition => definition.id.toUpperCase())));
    for (const id of ids) {
      const cards = cardDefinitions.get(id);
      if (cards) cards.push(item.id); else cardDefinitions.set(id, [item.id]);
    }
  }
  const index = captureIndex(snapshot);
  const runs = [];
  for (const feature of features) runs.push(await assessFeature(snapshot, profile, feature, index, projected, specDefinitions, cardDefinitions));
  const results = [];
  for (const run of runs) results.push(await run());
  return results;
}

/** Where a line of evidence, or of a definition that a finding names, comes from; nothing for a line that only shapes a
 *  document, or of a repository plan. */
export function evidenceOrigin(result: LifecycleAssessment, at: { path: string; line: number }): LineOrigin | undefined {
  return result.documents.find(document => document.path === at.path)?.lines[at.line - 1] ??
    result.outside.find(line => line.path === at.path && line.line === at.line)?.origin;
}

/** A confirmation of a practice of provider text, with the provider revisions of the lines it cites. */
export type LifecycleConfirmation = Confirmation &
  { feature: string; sources: { path: string; line: number; itemId: string; fieldId: string; revision: SourceEvidenceV1['revision'] }[] };

/**
 * A person's confirmation of a practice, bound to its source and feature and to the projected documents it cites: the
 * same text keeps it current whatever the provider revision. A line that only shapes a document cannot be cited. Nothing is stored.
 */
export async function confirmLifecyclePractice(result: LifecycleAssessment, input: ConfirmationInput): Promise<LifecycleConfirmation> {
  const confirmation = await createConfirmation([...result.documents, ...result.repositoryPlan ? [result.repositoryPlan] : []], input);
  const sources = confirmation.evidence.flatMap(({ path, line }) => {
    if (path === result.repositoryPlan?.path) return [];
    const origin = evidenceOrigin(result, { path, line });
    if (!origin) throw new ConfirmationError('missingLine', `${path}:${line} only shapes the document: it is no line of the provider's text.`);
    return [{ path, line, itemId: origin.itemId, fieldId: origin.fieldId, revision: origin.revision }];
  });
  return { ...confirmation, feature: result.featureId, sources };
}
