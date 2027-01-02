import { z } from 'zod';
import {
  absenceProvesRemoval, itemTypeSchema, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, milestoneObject, sourceIdentifier, sourceIdentitySchema,
  type SourceSnapshotV1,
} from './lifecycle.js';
import { LIFECYCLE_ITEM_LIMIT } from './limits.js';
import type { MessageKey } from './i18n.js';
import type { ReadProfile } from './lifecycle-provider.js';

const itemKinds = ['specification', 'requirement', 'decision', 'task'] as const;
const fieldRoles = ['requirement', 'criteria', 'decision', 'design', 'plan', 'priority', 'state'] as const;
const repositoryPath = z.string().min(1).max(512).refine(path =>
  !/[\\:\p{Cc}\p{Cf}]/u.test(path) && path.split('/').every(part =>
    part && part !== '.' && part !== '..' && part === part.trim()));
const binding = z.strictObject({
  itemId: sourceIdentifier,
  previousKeys: z.array(sourceIdentifier).max(50).optional(),
  localPath: repositoryPath,
}).partial({ localPath: true });

const distinct = (values: string[]) => new Set(values).size === values.length;
export const typeMappings = z.array(z.strictObject({ type: itemTypeSchema, kind: z.enum(itemKinds) })).max(100)
  // Two types with one name need an id each, and no two entries name the same type, by name or by id.
  .refine(entries => entries.every(({ type }, index) => entries.every(({ type: other }, at) =>
    at === index || ((type.id === undefined || type.id !== other.id) &&
      (type.name !== other.name || (type.id !== undefined && other.id !== undefined))))));
/** The items a person chose as one feature, named by one of them, and its plan. A plan is a choice, not a binding, so
 *  a document of the repository is also allowed without local files. */
const feature = z.strictObject({
  id: sourceIdentifier,
  items: z.array(sourceIdentifier).min(1).max(LIFECYCLE_ITEM_LIMIT).refine(distinct).optional(),
  plan: z.discriminatedUnion('from', [
    z.strictObject({ from: z.literal('repository'), path: repositoryPath }),
    z.strictObject({ from: z.literal('item'), itemId: sourceIdentifier }),
  ]).optional(),
});

// The order of these members is the order of the parsed output: 1.1 only appends.
const profileShape = {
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
};

function consistentProfile(value: {
  mode: string; fields: { itemKind: string; fieldId: string; authority?: string }[]; bindings: { localPath?: string }[];
}) {
  const identities = value.fields.map(field => JSON.stringify([field.itemKind, field.fieldId]));
  if (new Set(identities).size !== identities.length) return false;
  return value.mode === 'hybrid' || (
    value.fields.every(field => field.authority !== 'local') &&
    value.bindings.every(entry => entry.localPath === undefined)
  );
}

const profileSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject(profileShape).refine(consistentProfile),
  z.strictObject({
    ...profileShape,
    schemaVersion: z.literal('1.1'),
    types: typeMappings.optional(),
    features: z.array(feature).max(LIFECYCLE_ITEM_LIMIT).refine(entries => distinct(entries.map(entry => entry.id))).optional(),
    milestone: milestoneObject.optional(),
  }).refine(consistentProfile),
]);

type ProfileV11 = Extract<z.infer<typeof profileSchema>, { schemaVersion: '1.1' }>;
/** Portable mappings for offline inspection, 1.0 or 1.1. The profile does not carry an actor, secrets or consent. */
export type SourceProfileV1 = Omit<ProfileV11, 'schemaVersion' | 'types' | 'features' | 'milestone'> &
  Partial<Pick<ProfileV11, 'types' | 'features' | 'milestone'>> & { schemaVersion: '1.0' | '1.1' };

type ProfileErrorCode = 'profile-invalid' | 'profile-scope-mismatch' | 'profile-source-mismatch';
const errorKeys = {
  'profile-invalid': 'lifecycle.profile-invalid',
  'profile-scope-mismatch': 'lifecycle.profile-scope-mismatch',
  'profile-source-mismatch': 'lifecycle.profile-source-mismatch',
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

/** The mappings of a profile that a read may use: type names and IDs belong to a project. Its scope and mode do not matter
 *  here, because they do not change what a type is. */
export function typesFor(profile: ReadProfile | undefined, source: SourceProfileV1['source']) {
  if (profile?.source && (profile.source.provider !== source.provider || profile.source.origin !== source.origin ||
      profile.source.projectId !== source.projectId)) throw new LifecycleProfileError('profile-source-mismatch');
  return profile?.types ?? [];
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

/** What a local read found at a path of the profile. `unreadable`: not a regular file of the chosen folder. */
export type FileState = 'present' | 'missing' | 'unreadable';
export type FileStates = ReadonlyMap<string, FileState>;

/** Resolve using opaque project-scoped IDs. Paths are never opened here: without `files`, their state is not reported. */
export function checkSourceProfile(profile: SourceProfileV1, snapshot: SourceSnapshotV1, files?: FileStates) {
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
        ? absenceProvesRemoval(snapshot) ? 'missing' : 'unknown'
        : current.coverage === 'unknown' ? 'unknown' : 'matched';
      return {
        ...entry, currentKey: current?.key, state,
        ...(files && entry.localPath !== undefined && { file: files.get(entry.localPath) ?? 'unchecked' as const }),
      } as const;
    }),
  };
}

export type IdentityChange = 'none' | 'scope' | 'origin' | 'project' | 'provider';

/** Propose the profile for the identity of a capture, for a person to review: nothing is written. Item IDs belong to a
 *  project, so another project or provider removes the bindings and features; another provider also removes the
 *  mappings, which use its own field, type and milestone names. A new domain or scope of one project keeps them, except
 *  a new Jira site: numeric IDs can repeat between sites, so it removes the bindings and features too. */
export function rebindProfile(profile: SourceProfileV1, snapshot: SourceSnapshotV1) {
  if (snapshot.mode !== profile.mode) throw new LifecycleProfileError('profile-scope-mismatch');
  const previous = { source: profile.source, scope: profile.scope };
  const next = { source: snapshot.source, scope: snapshot.scope };
  const change: IdentityChange = previous.source.provider !== next.source.provider ? 'provider'
    : previous.source.projectId !== next.source.projectId ? 'project'
      : previous.source.origin !== next.source.origin ? 'origin'
        : previous.scope !== next.scope ? 'scope' : 'none';
  const proposed: SourceProfileV1 = { ...profile, ...next };
  const dropped = { bindings: 0, features: 0, mappings: 0 };
  if (change === 'project' || change === 'provider' || (change === 'origin' && next.source.provider === 'jira-cloud')) {
    dropped.bindings = proposed.bindings.length;
    dropped.features = proposed.features?.length ?? 0;
    proposed.bindings = [];
    delete proposed.features;
  }
  if (change === 'provider') {
    dropped.mappings = proposed.fields.length + (proposed.types?.length ?? 0) + (proposed.milestone ? 1 : 0);
    proposed.fields = [];
    delete proposed.types;
    delete proposed.milestone;
  }
  return { schemaVersion: '1.0' as const, change, previous, next, dropped, profile: proposed };
}
