import { z } from 'zod';
import {
  LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, sourceIdentifier, sourceIdentitySchema, type SourceSnapshotV1,
} from './lifecycle.js';
import type { MessageKey } from './i18n.js';

const itemKinds = ['specification', 'requirement', 'decision', 'task'] as const;
const fieldRoles = ['requirement', 'criteria', 'decision', 'design', 'plan', 'priority', 'state'] as const;
const binding = z.strictObject({
  itemId: sourceIdentifier,
  previousKeys: z.array(sourceIdentifier).max(50).optional(),
  localPath: z.string().min(1).max(512).refine(path =>
    !/[\\:\p{Cc}\p{Cf}]/u.test(path) && path.split('/').every(part =>
      part && part !== '.' && part !== '..' && part === part.trim())),
}).partial({ localPath: true });

const profileSchema = z.strictObject({
  schemaVersion: z.literal('1.0'),
  mode: z.enum(['external-only', 'hybrid']),
  source: sourceIdentitySchema,
  scope: sourceIdentifier,
  fields: z.array(z.strictObject({
    itemKind: z.enum(itemKinds),
    fieldId: sourceIdentifier,
    role: z.enum(fieldRoles),
    authority: z.enum(['local', 'external']).optional(),
  })).max(100),
  bindings: z.array(binding).max(500),
}).refine(value => {
  const identities = value.fields.map(field => JSON.stringify([field.itemKind, field.fieldId]));
  if (new Set(identities).size !== identities.length) return false;
  return value.mode === 'hybrid' || (
    value.fields.every(field => field.authority !== 'local') &&
    value.bindings.every(entry => entry.localPath === undefined)
  );
});

/** Portable mappings for offline inspection. The profile does not carry an actor, secrets or consent. */
export type SourceProfileV1 = z.infer<typeof profileSchema>;

type ProfileErrorCode = 'profile-invalid' | 'profile-scope-mismatch';
const errorKeys = {
  'profile-invalid': 'lifecycle.profile-invalid',
  'profile-scope-mismatch': 'lifecycle.profile-scope-mismatch',
} as const satisfies Record<ProfileErrorCode, MessageKey>;
export class LifecycleProfileError extends Error {
  constructor(readonly code: ProfileErrorCode) { super(code); }
  get messageKey() { return errorKeys[this.code]; }
}

export function parseSourceProfile(text: string): SourceProfileV1 {
  if (text.length > LIFECYCLE_SNAPSHOT_LIMIT || new TextEncoder().encode(text).length > LIFECYCLE_SNAPSHOT_LIMIT) {
    throw new LifecycleSnapshotError('snapshot-too-large');
  }
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new LifecycleProfileError('profile-invalid'); }
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) throw new LifecycleProfileError('profile-invalid');
  return parsed.data;
}

export function requireMatchingSource(snapshot: SourceSnapshotV1, expected: Pick<SourceProfileV1, 'source' | 'mode' | 'scope'>) {
  const { source } = expected;
  if (snapshot.mode !== expected.mode || snapshot.scope !== expected.scope ||
      snapshot.source.provider !== source.provider || snapshot.source.origin !== source.origin ||
      snapshot.source.projectId !== source.projectId) throw new LifecycleProfileError('profile-scope-mismatch');
}

export function fieldAuthority(field: SourceProfileV1['fields'][number], mode: SourceProfileV1['mode']) {
  return field.authority ?? (
    mode === 'hybrid' && (field.role === 'design' || field.role === 'plan') ? 'local' : 'external'
  );
}

/** Resolve using opaque project-scoped IDs. Paths are hints for later local reads, never opened here. */
export function checkSourceProfile(profile: SourceProfileV1, snapshot: SourceSnapshotV1) {
  requireMatchingSource(snapshot, profile);
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const itemCounts = new Map<string, number>();
  const pathCounts = new Map<string, number>();
  for (const entry of profile.bindings) {
    itemCounts.set(entry.itemId, (itemCounts.get(entry.itemId) ?? 0) + 1);
    if (entry.localPath !== undefined) pathCounts.set(entry.localPath, (pathCounts.get(entry.localPath) ?? 0) + 1);
  }
  return {
    fields: profile.fields.map(field => ({ ...field, authority: fieldAuthority(field, profile.mode) })),
    bindings: profile.bindings.map(entry => {
      const current = items.get(entry.itemId);
      const ambiguous = itemCounts.get(entry.itemId)! > 1 ||
        (entry.localPath !== undefined && pathCounts.get(entry.localPath)! > 1);
      const state = ambiguous ? 'ambiguous' : current === undefined
        ? snapshot.coverage === 'complete' ? 'missing' : 'unknown'
        : current.coverage === 'unknown' ? 'unknown' : 'matched';
      return { ...entry, currentKey: current?.key, state } as const;
    }),
  };
}
