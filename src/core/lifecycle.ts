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
const sourceEvidenceSchema = z.strictObject({
  format: z.enum(['text', 'markdown', 'html', 'adf-json']),
  revision,
  original: z.string().min(1).max(100_000),
  firstLine: line,
  historyIds: z.array(sourceIdentifier).max(100).refine(ids => new Set(ids).size === ids.length).optional(),
});

/** A field's original excerpt and the excerpt's first 1-based line in that field. */
export type SourceEvidenceV1 = z.infer<typeof sourceEvidenceSchema>;
const observableField = z.discriminatedUnion('coverage', [
  z.strictObject({ id: sourceIdentifier, coverage: z.literal('observed'), evidence: sourceEvidenceSchema }),
  z.strictObject({ id: sourceIdentifier, coverage: z.enum(['absent', 'unknown', 'unsupported']) }),
]);

const item = z.strictObject({
  id: sourceIdentifier,
  key: sourceIdentifier.optional(),
  kind: z.enum(['specification', 'requirement', 'decision', 'task']),
  coverage: z.enum(['observed', 'partial', 'unknown']),
  fields: z.array(observableField).max(100),
  dependencies: z.array(sourceIdentifier).max(100),
}).refine(value => {
  const ids = value.fields.map(field => field.id);
  return new Set(ids).size === ids.length &&
    new Set(value.dependencies).size === value.dependencies.length &&
    (value.coverage !== 'unknown' || value.fields.every(field => field.coverage === 'unknown')) &&
    (value.coverage !== 'observed' || value.fields.every(field => field.coverage === 'observed' || field.coverage === 'absent'));
});

export type LifecycleItemV1 = z.infer<typeof item>;

/** Recorded as unknown when an Issue was read and it has dependencies, or their count did not arrive. Not recorded when
 *  the Issue itself was not read. */
export const DEPENDENCIES_FIELD = 'dependencies';
export const dependenciesUnread = (field: LifecycleItemV1['fields'][number]) => field.id === DEPENDENCIES_FIELD && field.coverage === 'unknown';

const snapshotSchema = z.strictObject({
  schemaVersion: z.literal('1.0'),
  origin: z.enum(['synthetic', 'export']),
  source: sourceIdentitySchema,
  mode: z.enum(['external-only', 'hybrid']),
  language: z.enum(['en', 'es']),
  capturedAt: z.iso.datetime(),
  revision,
  scope: sourceIdentifier,
  coverage: z.enum(['complete', 'partial', 'unknown']),
  items: z.array(item).max(LIFECYCLE_ITEM_LIMIT),
}).refine(value => {
  const ids = new Set(value.items.map(entry => entry.id));
  return ids.size === value.items.length &&
    (value.coverage !== 'complete' || value.items.every(entry =>
      entry.coverage === 'observed' && entry.dependencies.every(id => ids.has(id)))) &&
    (value.coverage !== 'unknown' || value.items.every(entry => entry.coverage === 'unknown'));
});

/** An imported observation. Parsing supplies neither consent nor proof of a live provider observation. */
export type SourceSnapshotV1 = z.infer<typeof snapshotSchema>;

type SnapshotErrorCode = 'snapshot-too-large' | 'capture-too-large' | 'snapshot-invalid' | 'snapshot-unreadable' | 'item-unknown';
const snapshotErrorKeys = {
  'snapshot-too-large': 'lifecycle.snapshot-too-large',
  'capture-too-large': 'lifecycle.capture-too-large',
  'snapshot-invalid': 'lifecycle.snapshot-invalid',
  'snapshot-unreadable': 'lifecycle.snapshot-unreadable',
  'item-unknown': 'lifecycle.item-unknown',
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

export function sourceExcerpt(evidence: SourceEvidenceV1, firstLine: number, lastLine = firstLine): string | undefined {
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
  return evidence.original.slice(starts[from], ends[to]);
}

export function inspectSourceSnapshot(snapshot: SourceSnapshotV1, itemId?: string) {
  const { items, ...metadata } = snapshot;
  if (itemId === undefined) {
    return { ...metadata, items: items.map(({ id, key, kind, coverage }) => ({ id, key, kind, coverage })) };
  }
  const selected = items.find(entry => entry.id === itemId);
  if (selected === undefined) throw new LifecycleSnapshotError('item-unknown');
  return { ...metadata, items: [selected] };
}

/** Preserve JSON values while escaping terminal and directional controls in imported text. */
export function snapshotJson(value: unknown, indent?: number): string {
  return JSON.stringify(value, null, indent).replace(/[\p{Cc}\p{Cf}]/gu, char =>
    /[\n\r\t]/.test(char) ? char : char.split('').map(unit =>
      '\\u' + unit.charCodeAt(0).toString(16).padStart(4, '0')).join(''));
}

/** A capture as a file that can be read back: indented while it fits in a snapshot, and otherwise as it was measured. */
export function snapshotFile(snapshot: SourceSnapshotV1): string {
  const indented = snapshotJson(snapshot, 2) + '\n';
  return new TextEncoder().encode(indented).length > LIFECYCLE_SNAPSHOT_LIMIT ? snapshotJson(snapshot) : indented;
}

const coverageKeys = {
  complete: 'lifecycle.complete', partial: 'lifecycle.partial',
  observed: 'lifecycle.observed', absent: 'lifecycle.absent',
  unknown: 'lifecycle.unknown', unsupported: 'lifecycle.unsupported',
} as const;

export function snapshotText(view: ReturnType<typeof inspectSourceSnapshot>, language: Language, imported = true): string {
  const lines = [
    t(language, 'lifecycle.snapshot', { provider: view.source.provider, project: snapshotJson(view.source.projectId), origin: snapshotJson(view.source.origin) }),
    t(language, imported ? 'lifecycle.imported' : 'lifecycle.connection.readOnly'),
    t(language, view.mode === 'hybrid' ? 'lifecycle.hybrid' : 'lifecycle.external-only'),
    t(language, 'lifecycle.coverage', { scope: snapshotJson(view.scope), coverage: t(language, coverageKeys[view.coverage]) }),
    t(language, 'lifecycle.captured', { at: view.capturedAt, revision: snapshotJson(view.revision.value) }),
  ];
  if (view.origin === 'synthetic') lines.push(t(language, 'lifecycle.synthetic'));
  for (const entry of view.items) {
    lines.push(`- ${snapshotJson(entry.id)} ${t(language, coverageKeys[entry.coverage])}`);
    if (!('fields' in entry)) continue;
    for (const target of entry.dependencies) lines.push(t(language, 'lifecycle.dependency', { id: snapshotJson(target) }));
    for (const field of entry.fields) {
      if (dependenciesUnread(field)) { lines.push('  - ' + t(language, 'lifecycle.dependencies-unread')); continue; }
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
