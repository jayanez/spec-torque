import { z } from 'zod';
import { t, type MessageKey } from './i18n.js';
import { LIFECYCLE_ITEM_LIMIT, LIFECYCLE_SNAPSHOT_LIMIT } from './limits.js';
import type { Language } from './types.js';

export { LIFECYCLE_SNAPSHOT_LIMIT };
export const sourceIdentifier = z.string().min(1).max(256).refine(value => value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value));
const revision = z.strictObject({
  kind: z.enum(['provider', 'sha256']),
  value: sourceIdentifier,
}).refine(value => value.kind === 'provider' || /^[a-f0-9]{64}$/.test(value.value));

export const sourceIdentitySchema = z.strictObject({
  provider: z.enum(['azure-devops', 'jira-cloud', 'github-projects']),
  origin: z.string().max(512).refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value;
    } catch { return false; }
  }),
  projectId: sourceIdentifier,
});

const line = z.number().int().positive().max(100_000);
/** Characters of the recorded value of one field. */
export const FIELD_VALUE_LIMIT = 100_000;
export const sourceEvidenceSchema = z.strictObject({
  format: z.enum(['text', 'markdown', 'html', 'adf-json']),
  revision,
  original: z.string().min(1).max(FIELD_VALUE_LIMIT),
  firstLine: line,
  historyIds: z.array(sourceIdentifier).max(100).refine(ids => new Set(ids).size === ids.length).optional(),
});

/** A field's original excerpt and the excerpt's first 1-based line in that field. */
export type SourceEvidenceV1 = z.infer<typeof sourceEvidenceSchema>;
const observedField = z.strictObject({ id: sourceIdentifier, coverage: z.literal('observed'), evidence: sourceEvidenceSchema });
const unobservedField = <const T extends readonly string[]>(coverage: T) => z.strictObject({ id: sourceIdentifier, coverage: z.enum(coverage) });
const fieldV10 = z.discriminatedUnion('coverage', [observedField, unobservedField(['absent', 'unknown', 'unsupported'])]);
// 1.1: `forbidden` needs an explicit answer from the provider; `not-applicable`, a type that does not have the field.
const fieldV11 = z.discriminatedUnion('coverage', [
  observedField, unobservedField(['absent', 'unknown', 'unsupported', 'forbidden', 'not-applicable']),
]);

/** A work item type as the provider calls it. `id` tells apart two types with the same name. The name `REDACTED`
 *  means that the provider did not disclose the type. */
export const itemTypeSchema = z.strictObject({ name: sourceIdentifier, id: sourceIdentifier.optional() });
/** A redacted card: GitHub discloses nothing of it, not even its kind, so the reader records a placeholder kind. */
export const redactedCard = (provider: z.infer<typeof sourceIdentitySchema>['provider'], item: LifecycleItemV1 | undefined) =>
  provider === 'github-projects' && item?.coverage === 'unknown' && item.fields.length > 0 &&
  item.fields.every(field => field.coverage === 'forbidden');

const records = (item: LifecycleItemV1, id: string, value: string) =>
  item.fields.some(field => field.id === id && field.coverage === 'observed' && field.evidence.original === value);
const unreadField = (item: LifecycleItemV1, id: string) =>
  item.fields.some(field => field.id === id && (field.coverage === 'unknown' || field.coverage === 'forbidden'));

/** A card whose real kind was not received, so that the kind the reader records is a placeholder: a redacted card, one
 *  whose content GitHub did not send (no `content-id`) or one whose Issue could not be read (no `state`). An archived card
 *  with no `content-id` is one whatever its kind, which an imported capture may record otherwise. */
export const undisclosedCard = (provider: SourceSnapshotV1['source']['provider'], item: LifecycleItemV1 | undefined) =>
  redactedCard(provider, item) || provider === 'github-projects' && item !== undefined &&
  (item.kind === 'task' && (unreadField(item, 'content-id') || unreadField(item, 'state')) ||
    records(item, 'project-archived', 'true') && unreadField(item, 'content-id'));

/** Why a card that was read cannot be part of a feature: it is a pull request, or it is archived, by what the capture
 *  records. A redacted or undisclosed card gets no reason, archived or not: it stays unread text, which credits less.
 *  Drafts are eligible. Without an observed `project-item-type`, as an imported capture may be, the type name `PullRequest`
 *  says that the card is a pull request. A limit: a card whose archive state was not received is eligible. */
export function ineligibleCard(provider: SourceSnapshotV1['source']['provider'], item: LifecycleItemV1 | undefined) {
  if (provider !== 'github-projects' || !item || undisclosedCard(provider, item)) return undefined;
  const typed = item.fields.some(field => field.id === 'project-item-type' && field.coverage === 'observed');
  return (typed ? records(item, 'project-item-type', 'PULL_REQUEST') : item.type?.name === 'PullRequest') ? 'pull-request' as const
    : records(item, 'project-archived', 'true') ? 'archived' as const : undefined;
}
const uniqueIds = z.array(sourceIdentifier).max(LIFECYCLE_ITEM_LIMIT).refine(ids => new Set(ids).size === ids.length);
const parent = z.discriminatedUnion('coverage', [
  z.strictObject({ coverage: z.literal('observed'), id: sourceIdentifier }),
  z.strictObject({ coverage: z.enum(['absent', 'unknown', 'forbidden']) }),
]);
/** A provider link other than "depends on", which only `dependencies` records. `child`: `target` is a child of this
 *  item. `blocks`: this item blocks `target`, so `target` depends on it. */
const link = z.strictObject({
  kind: z.enum(['child', 'blocks', 'related', 'duplicate', 'branch', 'commit', 'pull-request', 'test', 'other']),
  name: sourceIdentifier,
  // A link to code or a test is an address, which can be longer than an identifier. `target` is untrusted data: a
  // surface may make only an https: destination clickable.
  target: z.string().min(1).max(2048).refine(value => value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value)),
});
const links = z.strictObject({ coverage: z.enum(['observed', 'partial', 'unknown']), entries: z.array(link).max(100) })
  .refine(value => value.coverage !== 'unknown' || !value.entries.length);
const stateCategory = z.enum(['open', 'in-progress', 'closed', 'removed', 'unknown']);
const itemMilestones = z.discriminatedUnion('coverage', [
  z.strictObject({ coverage: z.literal('observed'), ids: uniqueIds }),
  z.strictObject({ coverage: z.enum(['unknown', 'forbidden']) }),
]);
/** The closed list of provider objects that can be a milestone. */
export const milestoneObject = z.enum(['iteration', 'version', 'sprint', 'milestone', 'project-iteration', 'epic', 'feature', 'parent-issue']);
const milestoneValue = z.discriminatedUnion('coverage', [
  z.strictObject({ coverage: z.literal('observed'), value: sourceIdentifier }),
  z.strictObject({ coverage: z.enum(['absent', 'unknown']) }),
]);
const milestoneDate = z.discriminatedUnion('coverage', [
  z.strictObject({ coverage: z.literal('observed'), value: z.union([z.iso.date(), z.iso.datetime({ offset: true })]) }),
  z.strictObject({ coverage: z.enum(['absent', 'unknown']) }),
]);
const milestone = z.strictObject({
  id: sourceIdentifier, object: milestoneObject, name: sourceIdentifier,
  start: milestoneDate, due: milestoneDate, state: milestoneValue,
});
const captureMilestones = z.strictObject({
  coverage: z.enum(['observed', 'partial', 'unknown', 'forbidden']),
  entries: z.array(milestone).max(LIFECYCLE_ITEM_LIMIT),
}).refine(value => value.coverage === 'observed' || value.coverage === 'partial' || !value.entries.length);
const placeIds = uniqueIds.min(1);
/** What a read left out, and why. It names only items that are not in `items`, each once, by the identifier that it
 *  would have there, or by the one that was requested when no other was received: a redacted card stays among the items with what was forbidden. `count` can exceed the identifiers, as
 *  some items are only counted; without it there are at least the listed items and the total is unknown.
 *  `parents`: where the listed items go, for those whose parent the provider sent. "absent" is no parent. One that is
 *  not there has an unknown parent, as every item of a file without `parents`. `keys`: what people call the items whose
 *  identifier says nothing to them. */
const unreadEntry = z.strictObject({
  reason: z.enum(['type-not-mapped', 'outside-scope', 'not-received', 'forbidden', 'limit']),
  type: itemTypeSchema.optional(),
  count: z.number().int().positive().optional(),
  itemIds: uniqueIds,
  parents: z.array(z.discriminatedUnion('coverage', [
    z.strictObject({ coverage: z.literal('observed'), id: sourceIdentifier, itemIds: placeIds }),
    z.strictObject({ coverage: z.literal('absent'), itemIds: placeIds }),
  ])).min(1).max(LIFECYCLE_ITEM_LIMIT).optional(),
  keys: z.array(z.strictObject({ id: sourceIdentifier, key: sourceIdentifier })).min(1).max(LIFECYCLE_ITEM_LIMIT).optional(),
}).refine(value => value.count === undefined || value.itemIds.length <= value.count).refine(({ itemIds, parents }) => {
  const named = new Set(itemIds);
  // Each item is named once, and has one parent at most.
  return !parents || parents.every(entry => entry.itemIds.every(id => named.delete(id)));
}).refine(({ itemIds, keys }) => {
  const named = new Set(itemIds);
  return !keys || keys.every(({ id }) => named.delete(id));
});

// The order of these members is the order of the parsed output: 1.1 only appends.
const itemShape = {
  id: sourceIdentifier,
  key: sourceIdentifier.optional(),
  kind: z.enum(['specification', 'requirement', 'decision', 'task']),
  coverage: z.enum(['observed', 'partial', 'unknown']),
  fields: z.array(fieldV10).max(100),
  dependencies: z.array(sourceIdentifier).max(100),
};

function consistentItem(value: {
  coverage: string; fields: { id: string; coverage: string }[]; dependencies: string[]; parent?: { coverage: string };
}) {
  const ids = value.fields.map(field => field.id);
  return new Set(ids).size === ids.length &&
    new Set(value.dependencies).size === value.dependencies.length &&
    (value.coverage !== 'unknown' || value.fields.every(field => field.coverage === 'unknown' || field.coverage === 'forbidden')) &&
    // Links and milestones carry their own coverage: they never make an item partial.
    (value.coverage !== 'observed' || (
      value.fields.every(field => ['observed', 'absent', 'not-applicable'].includes(field.coverage)) &&
      value.parent?.coverage !== 'unknown' && value.parent?.coverage !== 'forbidden'));
}

const itemV10 = z.strictObject(itemShape).refine(consistentItem);
const itemV11 = z.strictObject({
  ...itemShape,
  fields: z.array(fieldV11).max(100),
  type: itemTypeSchema,
  parent,
  links,
  stateCategory,
  milestones: itemMilestones,
}).refine(consistentItem);

type ItemV11 = z.infer<typeof itemV11>;
type ItemAdditions = 'type' | 'parent' | 'links' | 'stateCategory' | 'milestones';
/** An item of either version. The members that 1.1 adds are read with `typeOf`, `parentOf`, `linksOf`,
 *  `stateCategoryOf` and `milestonesOf`, which answer "unknown" for a 1.0 item. */
export type LifecycleItemV1 = Omit<ItemV11, ItemAdditions> & Partial<Pick<ItemV11, ItemAdditions>>;

/** Recorded as unknown when an Issue was read and it has dependencies, or their count did not arrive. Not recorded when
 *  the Issue itself was not read. */
export const DEPENDENCIES_FIELD = 'dependencies';
export const dependenciesUnread = (field: LifecycleItemV1['fields'][number]) =>
  field.id === DEPENDENCIES_FIELD && (field.coverage === 'unknown' || field.coverage === 'forbidden');

/** Recorded as unknown when values of the fields of a GitHub Project were not received for a card, or were not asked for
 *  beyond a limit. The ones that arrived have a field of their own. */
export const PROJECT_FIELDS_FIELD = 'project-fields';
export const projectFieldsUnread = (field: LifecycleItemV1['fields'][number]) =>
  field.id === PROJECT_FIELDS_FIELD && (field.coverage === 'unknown' || field.coverage === 'forbidden');

/** A text that was read, and whose format the provider did not prove, goes with a field `format:<its id>` recorded as
 *  unknown, so its item is partial. The text is kept as HTML, and it is never written over nor offered as an update. */
export const formatFieldId = (fieldId: string) => 'format:' + fieldId;
/** A field is that mark only when the text that it names is observed in the same item: otherwise it is a field like any
 *  other, which an imported file may hold. */
export const formatUnproven = (field: LifecycleItemV1['fields'][number], item: Pick<LifecycleItemV1, 'fields'>) =>
  field.id.startsWith(formatFieldId('')) && field.coverage === 'unknown' &&
  item.fields.some(text => formatFieldId(text.id) === field.id && text.coverage === 'observed');
export const unprovenFormat = (item: Pick<LifecycleItemV1, 'fields'> | undefined, fieldId: string) =>
  item?.fields.some(field => field.id === formatFieldId(fieldId) && formatUnproven(field, item)) ?? false;
/** The IDs of the texts of an item whose format is not proven. */
export const unprovenFormats = (item: Pick<LifecycleItemV1, 'fields'>) =>
  item.fields.filter(field => formatUnproven(field, item)).map(field => field.id.slice(formatFieldId('').length));

const snapshotShape = {
  schemaVersion: z.literal('1.0'),
  origin: z.enum(['synthetic', 'export']),
  source: sourceIdentitySchema,
  mode: z.enum(['external-only', 'hybrid']),
  language: z.enum(['en', 'es']),
  capturedAt: z.iso.datetime(),
  revision,
  scope: sourceIdentifier,
  coverage: z.enum(['complete', 'partial', 'unknown']),
  items: z.array(itemV10).max(LIFECYCLE_ITEM_LIMIT),
};

function consistentSnapshot(value: {
  coverage: string; items: LifecycleItemV1[]; unread?: { itemIds: string[]; keys?: { key: string }[] }[]; milestones?: { entries: { id: string }[] };
}) {
  const ids = new Set(value.items.map(entry => entry.id));
  const milestoneIds = value.milestones?.entries.map(entry => entry.id) ?? [];
  const unreadIds = value.unread?.flatMap(entry => entry.itemIds) ?? [];
  const unreadKeys = value.unread?.flatMap(entry => entry.keys?.map(({ key }) => key) ?? []) ?? [];
  return ids.size === value.items.length && new Set(milestoneIds).size === milestoneIds.length &&
    new Set(unreadIds).size === unreadIds.length && new Set(unreadKeys).size === unreadKeys.length &&
    !unreadIds.some(id => ids.has(id)) &&
    (value.coverage !== 'complete' || (!value.unread?.length && value.items.every(entry =>
      entry.coverage === 'observed' && entry.dependencies.every(id => ids.has(id))))) &&
    (value.coverage !== 'unknown' || value.items.every(entry => entry.coverage === 'unknown'));
}

const snapshotSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject(snapshotShape).refine(consistentSnapshot),
  z.strictObject({
    ...snapshotShape,
    schemaVersion: z.literal('1.1'),
    items: z.array(itemV11).max(LIFECYCLE_ITEM_LIMIT),
    milestones: captureMilestones,
    unread: z.array(unreadEntry).max(LIFECYCLE_ITEM_LIMIT),
  }).refine(consistentSnapshot),
]);

/** An imported observation, 1.0 or 1.1. Parsing supplies neither consent nor proof of a live provider observation. */
export type SourceSnapshotV1 = Omit<z.infer<typeof snapshotSchema>, 'schemaVersion' | 'items' | 'unread' | 'milestones'> & {
  schemaVersion: '1.0' | '1.1';
  items: LifecycleItemV1[];
  milestones?: z.infer<typeof captureMilestones>;
  unread?: z.infer<typeof unreadEntry>[];
};

/** Whether an item missing from a capture is gone. Only a complete read of a whole GitHub Project says so: its scope is
 *  `owner#number`, and `owner#number is:open` leaves closed cards out. Jira and Azure DevOps read the requested IDs, and
 *  do not tell a deleted item from one the account cannot see. */
export const absenceProvesRemoval = (snapshot: SourceSnapshotV1) => snapshot.source.provider === 'github-projects' &&
  snapshot.coverage === 'complete' && /^[^#\s]+#\d+$/.test(snapshot.scope);

export const typeOf = (entry: LifecycleItemV1): ItemV11['type'] | undefined => entry.type;
/** A 1.0 GitHub capture kept the parent as a field of the card. Anything else in 1.0 is unknown. */
export function parentOf(entry: LifecycleItemV1): ItemV11['parent'] {
  if (entry.parent) return entry.parent;
  const recorded = entry.fields.find(field => field.id === 'parent-project-item');
  const id = sourceIdentifier.safeParse(recorded?.coverage === 'observed' ? recorded.evidence.original : undefined);
  return id.success ? { coverage: 'observed', id: id.data } : { coverage: 'unknown' };
}
export const linksOf = (entry: LifecycleItemV1): ItemV11['links'] => entry.links ?? { coverage: 'unknown', entries: [] };
export const stateCategoryOf = (entry: LifecycleItemV1): ItemV11['stateCategory'] => entry.stateCategory ?? 'unknown';
export const milestonesOf = (entry: LifecycleItemV1): ItemV11['milestones'] => entry.milestones ?? { coverage: 'unknown' };
/** A 1.0 capture does not record them, which is not the same as none. */
export const captureMilestonesOf = (snapshot: SourceSnapshotV1): NonNullable<SourceSnapshotV1['milestones']> =>
  snapshot.milestones ?? { coverage: 'unknown', entries: [] };
export const unreadOf = (snapshot: SourceSnapshotV1) => snapshot.unread;

type SnapshotErrorCode = 'snapshot-too-large' | 'capture-too-large' | 'snapshot-invalid' | 'snapshot-unreadable' | 'item-unknown' | 'root-unreadable';
const snapshotErrorKeys = {
  'snapshot-too-large': 'lifecycle.snapshot-too-large',
  'capture-too-large': 'lifecycle.capture-too-large',
  'snapshot-invalid': 'lifecycle.snapshot-invalid',
  'snapshot-unreadable': 'lifecycle.snapshot-unreadable',
  'item-unknown': 'lifecycle.item-unknown',
  'root-unreadable': 'lifecycle.root-unreadable',
} as const satisfies Record<SnapshotErrorCode, MessageKey>;

export class LifecycleSnapshotError extends Error {
  constructor(readonly code: SnapshotErrorCode) { super(code); }
  get messageKey() { return snapshotErrorKeys[this.code]; }
}

export function parseSourceSnapshot(text: string): SourceSnapshotV1 {
  if (text.length > LIFECYCLE_SNAPSHOT_LIMIT || new TextEncoder().encode(text).length > LIFECYCLE_SNAPSHOT_LIMIT) {
    throw new LifecycleSnapshotError('snapshot-too-large');
  }
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) throw new LifecycleSnapshotError('snapshot-invalid');
  return parsed.data;
}

/** Why a live capture holds less than its scope: the most cards or fields that are requested, or the size of a snapshot. */
export type CaptureLimit = { kind: 'fields' } | { kind: 'cards' | 'size'; kept: number; total: number };

/** How many of the first items a snapshot can hold beside its other members. */
export function fittingItems(items: readonly LifecycleItemV1[], members: Omit<SourceSnapshotV1, 'items'>): number {
  const size = (value: unknown) => new TextEncoder().encode(snapshotJson(value)).length;
  let bytes = size({ ...members, items: [] });
  for (const [index, entry] of items.entries()) {
    bytes += size(entry) + (index ? 1 : 0);
    if (bytes > LIFECYCLE_SNAPSHOT_LIMIT) return index;
  }
  return items.length;
}

/** Where lines of a field, numbered from `evidence.firstLine`, are in its original value, without the last line break. */
export function sourceSpan(evidence: SourceEvidenceV1, firstLine: number, lastLine = firstLine): { start: number; end: number } | undefined {
  const from = firstLine - evidence.firstLine;
  const to = lastLine - evidence.firstLine;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to < from) return undefined;
  const starts = [0];
  const ends = [];
  for (const newline of evidence.original.matchAll(/\r\n|\n|\r/g)) {
    ends.push(newline.index);
    starts.push(newline.index + newline[0].length);
  }
  ends.push(evidence.original.length);
  if (to >= ends.length) return undefined;
  return { start: starts[from], end: ends[to] };
}

export function sourceExcerpt(evidence: SourceEvidenceV1, firstLine: number, lastLine = firstLine): string | undefined {
  const span = sourceSpan(evidence, firstLine, lastLine);
  return span && evidence.original.slice(span.start, span.end);
}

export function inspectSourceSnapshot(snapshot: SourceSnapshotV1, itemId?: string) {
  const { items, ...metadata } = snapshot;
  if (itemId === undefined) {
    // A list has no fields: the texts whose format is not proven are named with their item, so that "partial" has a reason.
    return { ...metadata, items: items.map(({ id, key, kind, coverage, fields }) => {
      const formats = unprovenFormats({ fields });
      return { id, key, kind, coverage, ...(formats.length && { unprovenFormats: formats }) };
    }) };
  }
  const selected = items.find(entry => entry.id === itemId);
  if (selected === undefined) throw new LifecycleSnapshotError('item-unknown');
  return { ...metadata, items: [selected] };
}

/** Text with its terminal and directional controls escaped. */
export const visibleControls = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, char =>
  /[\n\r\t]/.test(char) ? char : char.split('').map(unit =>
    '\\u' + unit.charCodeAt(0).toString(16).padStart(4, '0')).join(''));
/** Preserve JSON values while escaping terminal and directional controls in imported text. */
export const snapshotJson = (value: unknown, indent?: number): string => visibleControls(JSON.stringify(value, null, indent));

/** A capture as a file that can be read back: indented while it fits in a snapshot, and otherwise as it was measured. */
export function snapshotFile(snapshot: SourceSnapshotV1): string {
  const indented = snapshotJson(snapshot, 2) + '\n';
  return new TextEncoder().encode(indented).length > LIFECYCLE_SNAPSHOT_LIMIT ? snapshotJson(snapshot) : indented;
}

const coverageKeys = {
  complete: 'lifecycle.complete', partial: 'lifecycle.partial',
  observed: 'lifecycle.observed', absent: 'lifecycle.absent',
  unknown: 'lifecycle.unknown', unsupported: 'lifecycle.unsupported',
  forbidden: 'lifecycle.forbidden', 'not-applicable': 'lifecycle.not-applicable',
} as const;

const unreadReasonKeys = {
  'type-not-mapped': 'lifecycle.notRead.reason.type-not-mapped', 'outside-scope': 'lifecycle.notRead.reason.outside-scope',
  'not-received': 'lifecycle.notRead.reason.not-received', forbidden: 'lifecycle.notRead.reason.forbidden',
  limit: 'lifecycle.notRead.reason.limit',
} as const satisfies Record<NonNullable<SourceSnapshotV1['unread']>[number]['reason'], MessageKey>;

export function unreadText({ reason, type, count, itemIds, keys }: NonNullable<SourceSnapshotV1['unread']>[number], language: Language): string {
  const amount = count !== undefined ? t(language, 'lifecycle.notRead.items', { count })
    : itemIds.length ? t(language, 'lifecycle.notRead.atLeast', { count: itemIds.length })
      : t(language, 'lifecycle.notRead.unknownCount');
  const parts = [t(language, 'lifecycle.notRead.line', { reason: t(language, unreadReasonKeys[reason]), amount })];
  // The name of a type that was not sent, which is also the name that a profile maps.
  if (type?.name === 'REDACTED') parts.push(t(language, 'lifecycle.notRead.typeNotSentAs', { type: snapshotJson(type.name) }));
  else if (type) parts.push(t(language, 'lifecycle.notRead.type', { type: snapshotJson(type.name) }));
  else if (reason === 'type-not-mapped') parts.push(t(language, 'lifecycle.notRead.typeNotSent'));
  const names = new Map(keys?.map(({ id, key }) => [id, key]));
  if (itemIds.length) parts.push(itemIds.map(id => snapshotJson(names.get(id) ?? id)).join(', '));
  return parts.join(' · ');
}

/** How old a capture is, in whole days. A time in the future counts as today. */
export const captureAgeText = (capturedAt: string, language: Language, now = Date.now()) =>
  t(language, 'lifecycle.age', { count: Math.max(0, Math.floor((now - Date.parse(capturedAt)) / 86_400_000)) });

/** The item types and fields that a capture did not read, one line each with its count. */
export function notReadLines(snapshot: SourceSnapshotV1, language: Language): string[] {
  const fields = new Map<string, { field: string; coverage: string; count: number }>();
  for (const item of snapshot.items) for (const field of item.fields) {
    const { id, coverage } = field;
    if (coverage === 'observed' || coverage === 'absent' || coverage === 'not-applicable' || formatUnproven(field, item)) continue;
    const key = JSON.stringify([id, coverage]);
    const known = fields.get(key);
    if (known) known.count++; else fields.set(key, { field: id, coverage, count: 1 });
  }
  return [
    ...(snapshot.unread ?? []).map(entry => unreadText(entry, language)),
    ...[...fields.values()].sort((a, b) => a.field < b.field ? -1 : a.field > b.field ? 1 : 0).map(({ field, coverage, count }) =>
      t(language, 'lifecycle.fieldNotRead', { field: snapshotJson(field), coverage: t(language, coverageKeys[coverage as keyof typeof coverageKeys]), count })),
  ];
}

export const formatUnprovenText = (fieldId: string, language: Language) =>
  t(language, 'lifecycle.format-unproven', { field: snapshotJson(fieldId) });

export function snapshotText(view: ReturnType<typeof inspectSourceSnapshot>, language: Language, imported = true): string {
  const lines = [
    t(language, 'lifecycle.snapshot', { provider: view.source.provider, project: snapshotJson(view.source.projectId), origin: snapshotJson(view.source.origin) }),
    t(language, imported ? 'lifecycle.imported' : 'lifecycle.connection.readOnly'),
    t(language, view.mode === 'hybrid' ? 'lifecycle.hybrid' : 'lifecycle.external-only'),
    t(language, 'lifecycle.coverage', { scope: snapshotJson(view.scope), coverage: t(language, coverageKeys[view.coverage]) }),
    t(language, 'lifecycle.captured', { at: view.capturedAt, revision: snapshotJson(view.revision.value) }),
  ];
  if (view.origin === 'synthetic') lines.push(t(language, 'lifecycle.synthetic'));
  for (const entry of view.unread ?? []) lines.push(unreadText(entry, language));
  if (view.unread?.some(entry => entry.reason === 'type-not-mapped' && entry.type)) lines.push(t(language, 'lifecycle.notRead.mapType'));
  for (const entry of view.items) {
    // An item is masculine in Spanish, as in the bindings; the scope coverage keeps its own word.
    lines.push(`- ${snapshotJson(entry.id)} ${t(language, entry.coverage === 'unknown' ? 'lifecycle.binding-unknown' : coverageKeys[entry.coverage])}`);
    for (const id of 'fields' in entry ? unprovenFormats(entry) : entry.unprovenFormats ?? []) {
      lines.push('  - ' + formatUnprovenText(id, language));
    }
    if (!('fields' in entry)) continue;
    const parent = parentOf(entry);
    if (parent.coverage === 'observed') lines.push(`  ${t(language, 'lifecycle.reading.partOf')} ${snapshotJson(parent.id)}`);
    for (const target of entry.dependencies) lines.push(t(language, 'lifecycle.dependency', { id: snapshotJson(target) }));
    for (const field of entry.fields) {
      if (dependenciesUnread(field)) { lines.push('  - ' + t(language, 'lifecycle.dependencies-unread')); continue; }
      if (projectFieldsUnread(field)) { lines.push('  - ' + t(language, 'lifecycle.project-fields-unread')); continue; }
      if (formatUnproven(field, entry)) continue;
      lines.push(`  - ${snapshotJson(field.id)} ${t(language, coverageKeys[field.coverage])}`);
      if (field.coverage === 'observed') {
        const { original, firstLine, revision } = field.evidence;
        for (const [offset, text] of original.split(/\r\n|\n|\r/).entries()) {
          lines.push(`    ${firstLine + offset} @ ${snapshotJson(revision.value)} ${snapshotJson(text)}`);
        }
      }
    }
  }
  return lines.join('\n');
}
