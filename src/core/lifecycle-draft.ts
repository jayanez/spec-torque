import { z } from 'zod';
import { contentHash } from './artifacts.js';
import { LIFECYCLE_SNAPSHOT_LIMIT, sourceEvidenceSchema, sourceIdentifier, sourceIdentitySchema, unprovenFormat, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import { assessLifecycle, type FeatureChoice, type LifecycleAssessment } from './lifecycle-assessment.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';
import { projectLifecycle, projectPlan, type ProjectedDocument } from './lifecycle-projection.js';
import { REPRO_STEPS } from './lifecycle-provider.js';
import { SPLICE_REASONS, spliceLine } from './lifecycle-splice.js';
import { lifecycleMarkdown, type TextPosition } from './lifecycle-text.js';
import { REPLACEMENT_LIMIT } from './limits.js';
import { createProposal } from './refine.js';

const place = z.number().int().nonnegative();
const draftSchema = z.strictObject({
  schemaVersion: z.literal('1.0'),
  source: sourceIdentitySchema,
  itemId: sourceIdentifier,
  fieldId: sourceIdentifier,
  format: sourceEvidenceSchema.shape.format,
  revision: sourceEvidenceSchema.shape.revision,
  /** SHA-256 of the whole original value of the field. */
  originalHash: z.string().regex(/^[a-f0-9]{64}$/),
  /** Where the passage is in the field, as the projection gives it. */
  passage: z.strictObject({
    firstLine: place.positive(), lastLine: place.positive(),
    startOffset: place.optional(), endOffset: place.optional(),
    pointer: z.string().regex(/^(?:\/content\/\d+)+$/).optional(), lineInBlock: place.positive().optional(),
  }),
  /** The line as the projection writes it, and the one that a person wants in its place. */
  before: z.string().max(LIFECYCLE_SNAPSHOT_LIMIT),
  after: z.string().min(1).max(REPLACEMENT_LIMIT),
  use: z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('applicable') }),
    z.strictObject({ mode: z.literal('copy-only'), reason: z.enum(['read-only', 'unproven-format', 'excerpt', ...SPLICE_REASONS]) }),
  ]),
});
/** A new text for one line of a captured field. It holds private text, and it is neither an approval nor an authority to
 *  write: `applicable` says only that the text can go back to its exact place. */
export type LifecycleDraftV1 = z.infer<typeof draftSchema>;

const messages = {
  'draft-invalid': 'This is not a Lifecycle draft that this version reads.',
  'source-mismatch': 'The draft belongs to another provider, origin or project.',
  'no-passage': 'This line only shapes the document: it is no line of the provider\'s text.',
  'out-of-date': 'The field changed after this draft, or is no longer read. The draft is not applied.',
  'same-passage': 'Two drafts change the same passage.',
  'not-placeable': 'The draft is only for copying: its text cannot go back to the exact place of the original.',
} as const;
export class LifecycleDraftError extends Error {
  constructor(readonly code: keyof typeof messages) { super(messages[code]); this.name = 'LifecycleDraftError'; }
}

export function parseLifecycleDraft(text: string): LifecycleDraftV1 {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new LifecycleDraftError('draft-invalid'); }
  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success) throw new LifecycleDraftError('draft-invalid');
  return parsed.data;
}

function observedValue(snapshot: SourceSnapshotV1, itemId: string, fieldId: string): SourceEvidenceV1 | undefined {
  const field = snapshot.items.find(item => item.id === itemId)?.fields.find(entry => entry.id === fieldId);
  return field?.coverage === 'observed' ? field.evidence : undefined;
}
/** A copy of a capture with another value in one field. */
const withValue = (snapshot: SourceSnapshotV1, itemId: string, fieldId: string, original: string): SourceSnapshotV1 => ({
  ...snapshot, items: snapshot.items.map(item => item.id !== itemId ? item : { ...item, fields: item.fields.map(field =>
    field.id === fieldId && field.coverage === 'observed' ? { ...field, evidence: { ...field.evidence, original } } : field) }),
});

const positionKeys = ['firstLine', 'lastLine', 'startOffset', 'endOffset', 'pointer', 'lineInBlock'] as const;
const passageOf = (at: TextPosition) =>
  Object.fromEntries(positionKeys.flatMap(key => at[key] === undefined ? [] : [[key, at[key]]])) as unknown as TextPosition;
const samePassage = (a: TextPosition, b: TextPosition) => positionKeys.every(key => a[key] === b[key]);

const documentsOf = (snapshot: SourceSnapshotV1, profile: SourceProfileV1, itemId: string): ProjectedDocument[] =>
  [...projectLifecycle(snapshot, profile, [itemId]), projectPlan(snapshot, profile, itemId)];

/** A line of a projected document: `path` and `line` as a finding cites them, and the item of that document. */
export interface DraftTarget { itemId: string; path: string; line: number }

async function prepare(snapshot: SourceSnapshotV1, profile: SourceProfileV1, { itemId, path, line }: DraftTarget, replacement: string) {
  const document = documentsOf(snapshot, profile, itemId).find(entry => entry.path === path);
  const origin = document?.lines[line - 1];
  if (!document || !origin) throw new LifecycleDraftError('no-passage');
  const { fieldId } = origin;
  const evidence = observedValue(snapshot, itemId, fieldId)!;
  const passage = passageOf(origin);
  const text = document.content.split('\n');
  const before = text[line - 1];
  // A code block opens at the place of its first line, so the text tells them apart.
  const index = lifecycleMarkdown(evidence).lines.findIndex(entry => entry.at && samePassage(entry.at, origin) && entry.text === before);
  const spliced = spliceLine(evidence, index, replacement);
  const value = 'value' in spliced ? spliced.value : undefined;
  const after = 'after' in spliced ? spliced.after : replacement;
  // The guard of a local file, over the document that the person reads. It throws. The text as it was written, which can
  // hold line breaks, and the one that the field would hold.
  for (const text of new Set([replacement, after])) await createProposal(path, document.content, line, text, '');
  // A heading that appears or goes can move the other fields of the item.
  const expected = text.map((other, at) => at === line - 1 ? after : other).join('\n');
  const moved = value !== undefined && documentsOf(withValue(snapshot, itemId, fieldId, value), profile, itemId)
    .find(entry => entry.path === path)!.content !== expected;
  const reason = fieldId === REPRO_STEPS ? 'read-only' as const
    : unprovenFormat(snapshot.items.find(item => item.id === itemId), fieldId) ? 'unproven-format' as const
      : evidence.firstLine > 1 ? 'excerpt' as const
        : 'reason' in spliced ? spliced.reason : moved ? 'projection' as const : undefined;
  const { provider, origin: address, projectId } = snapshot.source;
  const draft: LifecycleDraftV1 = {
    schemaVersion: '1.0', source: { provider, origin: address, projectId }, itemId, fieldId, format: evidence.format, revision: evidence.revision,
    originalHash: await contentHash(evidence.original), passage, before, after,
    use: reason ? { mode: 'copy-only', reason } : { mode: 'applicable' },
  };
  return { draft, index, moved };
}

/**
 * A draft for one line of a captured field. It refuses, with the `PreservationError` of a local file, a text that loses or
 * adds an obligation, a prohibition, a quantity or an identifier. A text that cannot go back to its exact place is kept as
 * `copy-only`, with the reason. Nothing is stored or sent.
 */
export async function createLifecycleDraft(snapshot: SourceSnapshotV1, profile: SourceProfileV1, target: DraftTarget,
  replacement: string): Promise<LifecycleDraftV1> {
  return (await prepare(snapshot, profile, target, replacement)).draft;
}

/** The draft as this capture gives it now, with every check again, so that a stored one is never trusted. */
async function current(snapshot: SourceSnapshotV1, profile: SourceProfileV1, draft: LifecycleDraftV1) {
  const { source, itemId, fieldId } = draft;
  if (source.provider !== snapshot.source.provider || source.origin !== snapshot.source.origin || source.projectId !== snapshot.source.projectId) {
    throw new LifecycleDraftError('source-mismatch');
  }
  const evidence = observedValue(snapshot, itemId, fieldId);
  if (!evidence || evidence.format !== draft.format || evidence.revision.kind !== draft.revision.kind || evidence.revision.value !== draft.revision.value ||
      await contentHash(evidence.original) !== draft.originalHash) throw new LifecycleDraftError('out-of-date');
  for (const document of documentsOf(snapshot, profile, itemId)) {
    const text = document.content.split('\n');
    const at = document.lines.findIndex((origin, index) => origin?.fieldId === fieldId && samePassage(origin, draft.passage) && text[index] === draft.before);
    if (at >= 0) return prepare(snapshot, profile, { itemId, path: document.path, line: at + 1 }, draft.after);
  }
  throw new LifecycleDraftError('out-of-date');
}

/** The draft for this capture, or a `LifecycleDraftError` when the field changed since. Its `use` is worked out again. */
export async function checkLifecycleDraft(snapshot: SourceSnapshotV1, profile: SourceProfileV1, draft: LifecycleDraftV1): Promise<LifecycleDraftV1> {
  return (await current(snapshot, profile, draft)).draft;
}

/**
 * The projected result: the features assessed on a copy of the capture with the drafts in place. It is the one that the
 * edited text gives, and it is not the score of the item. A draft that is out of date or cannot be placed refuses the
 * call. One for a field that is only read, whose format is not proven, or that is an excerpt counts here: nothing is
 * written.
 */
export async function assessLifecycleDrafts(snapshot: SourceSnapshotV1, profile: SourceProfileV1, features: readonly FeatureChoice[],
  drafts: readonly LifecycleDraftV1[]): Promise<LifecycleAssessment[]> {
  let drafted = snapshot;
  const places = new Set<string>();
  for (const entry of drafts) {
    // Each one is checked against the original. A line keeps its number in the field whatever the others put in theirs.
    const { draft: { itemId, fieldId, after }, index, moved } = await current(snapshot, profile, entry);
    const key = JSON.stringify([itemId, fieldId, index]);
    if (places.has(key)) throw new LifecycleDraftError('same-passage');
    places.add(key);
    const spliced = spliceLine(observedValue(drafted, itemId, fieldId)!, index, after);
    if (moved || 'reason' in spliced) throw new LifecycleDraftError('not-placeable');
    drafted = withValue(drafted, itemId, fieldId, spliced.value);
  }
  return assessLifecycle(drafted, profile, features);
}
