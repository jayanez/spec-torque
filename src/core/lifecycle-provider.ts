// What every provider reader shares and no provider owns: identifiers, how an observed value is recorded, the lists a person
// picks a scope from and the shape of a field update. Host-independent; nothing here makes a request.
import { z } from 'zod';
import { sourceIdentifier, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';
import { DISCOVERY_LIMIT } from './limits.js';
import type { Language } from './types.js';

export const webLabel = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
export const numericId = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const projectGuid = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
export const fieldsObject = z.record(z.string(), z.unknown());

/** A project name or ID that can be placed in a provider address. */
export const readableProject = (project: string) => Boolean(project.trim()) && project.length <= 100 && project !== '.' && project !== '..' &&
  !/[\\/%\p{Cc}\p{Cf}]/u.test(project);

/** An area path that can be placed in a query. */
export const readableArea = (area: string) => Boolean(area) && area.length <= 512 && !/[\p{Cc}\p{Cf}]/u.test(area);

/** What the error of a request refused with HTTP 400 carries besides its message: the type that the answer names, only
 *  when it is one plain name. No other provider text is kept. */
export interface ProviderRefusal { refusal?: { typeKey?: string } }
/** One request to a provider: a read, a read that posts its question, or a patch. Undefined when the provider answers 404. */
export type ProviderRequest = (url: string, body?: object, patch?: boolean) => Promise<unknown>;

/** What a read takes of a profile. */
export type ReadProfile = Pick<SourceProfileV1, 'types'> & {
  /** Absent for what a person chose in a local session, which is about the source that the session is connected to. */
  source?: SourceProfileV1['source'];
};

export interface CommonRead {
  tenant: string;
  project: string;
  ids: string[];
  language: Language;
  /** Says what the types of its project are read as. It must be the profile of the source that is read. */
  profile?: ReadProfile;
}

export type CapturedField = LifecycleItemV1['fields'][number];
/** The description of an item has the name that it has in a GitHub capture. */
export const DESCRIPTION = 'body';
/** "Repro Steps", where the bugs of Azure Boards keep their text. It has the name of its field: it is read and assessed as
 *  the description is, and it is never written, planned nor retired. */
export const REPRO_STEPS = 'Microsoft.VSTS.TCM.ReproSteps';

export function field(id: string, value: unknown, revision: string, format: 'text' | 'html' | 'markdown' | 'adf-json'): CapturedField {
  if (value === undefined) return { id, coverage: 'unknown' };
  if (value === null || value === '') return { id, coverage: 'absent' };
  const original = format === 'adf-json'
    ? (z.object({ type: z.literal('doc'), version: z.literal(1), content: z.array(z.unknown()) }).safeParse(value).success
      ? JSON.stringify(value) : undefined)
    : (typeof value === 'string' ? value : undefined);
  if (!original || original.length > 100_000) return { id, coverage: 'unsupported' };
  return { id, coverage: 'observed', evidence: {
    format, original, firstLine: 1, revision: { kind: 'provider', value: revision },
  } };
}

export function itemCoverage(fields: CapturedField[], linksKnown: boolean): LifecycleItemV1['coverage'] {
  return linksKnown && fields.every(entry => ['observed', 'absent', 'not-applicable'].includes(entry.coverage))
    ? 'observed' : 'partial';
}

type Unread = NonNullable<SourceSnapshotV1['unread']>[number];
type ItemType = NonNullable<LifecycleItemV1['type']>;
type Links = NonNullable<LifecycleItemV1['links']>;
export type LifecycleLink = Links['entries'][number];

/** One thing that a read was asked for, or found, and did not capture. Without `id` it can only be counted. */
export interface LeftOut { reason: Unread['reason']; id?: string; type?: ItemType; parent?: LifecycleItemV1['parent']; key?: string }

/** A type as the provider names it. Undefined when it gave none that can be recorded. */
export function itemType(name: unknown, id?: unknown): ItemType | undefined {
  const named = sourceIdentifier.safeParse(name);
  if (!named.success) return undefined;
  const known = sourceIdentifier.safeParse(id);
  return known.success ? { name: named.data, id: known.data } : { name: named.data };
}

/** By reason and type, in the order first seen. Each identifier is named once. In a group, the items with one parent
 *  share it, so a type keeps its count and a capture grows with its items and never with the pairs. */
export function groupUnread(rows: LeftOut[]): Unread[] {
  const groups = new Map<string, Unread>();
  const places = new Map<string, NonNullable<Unread['parents']>[number]>();
  const named = new Set<string>();
  for (const { reason, id, type, parent, key: shown } of rows) {
    if (id !== undefined && named.has(id)) continue;
    const key = JSON.stringify([reason, type?.name, type?.id]);
    let group = groups.get(key);
    if (!group) groups.set(key, group = { reason, ...(type ? { type } : {}), count: 0, itemIds: [] });
    group.count! += 1;
    if (id === undefined) continue;
    named.add(id);
    group.itemIds.push(id);
    if (shown !== undefined) (group.keys ??= []).push({ id, key: shown });
    if (parent?.coverage !== 'observed' && parent?.coverage !== 'absent') continue;
    const at = JSON.stringify([key, parent]);
    const place = places.get(at);
    if (place) { place.itemIds.push(id); continue; }
    const added = { ...parent, itemIds: [id] } as NonNullable<Unread['parents']>[number];
    places.set(at, added);
    (group.parents ??= []).push(added);
  }
  return [...groups.values()];
}

/** The links of one item, within what a capture holds. One that cannot be recorded leaves them partial. */
export function linkList() {
  const entries: LifecycleLink[] = [];
  let partial = false;
  const target = /^[^\p{Cc}\p{Cf}]{1,2048}$/u;
  return {
    add(kind: LifecycleLink['kind'], name: unknown, to: string | undefined) {
      const named = sourceIdentifier.safeParse(name);
      if (!named.success || !to || to !== to.trim() || !target.test(to) || entries.length >= 100) partial = true;
      else entries.push({ kind, name: named.data, target: to });
    },
    /** `whole`: the read asks for every link that the provider holds on an item. */
    result: (whole: boolean): Links => ({ coverage: whole && !partial ? 'observed' : 'partial', entries }),
  };
}
export const unknownLinks = (): Links => ({ coverage: 'unknown', entries: [] });

/** No reader asks for milestones yet, so a capture says that they are unknown and never that there are none. */
export const unreadMilestones = (): NonNullable<SourceSnapshotV1['milestones']> => ({ coverage: 'unknown', entries: [] });

/** An item of a list also has its type and its parent. `parent` is its ID, null when there may be one that was not
 *  read, and absent when it has none. */
export interface DiscoveryOption { id: string; name: string; detail?: string; suggested?: boolean; disabled?: boolean;
  type?: { name: string; id?: string }; parent?: string | null }
/** `unread`: the types that a list does not offer, with their count. `uncounted`: the list does not hold every item of
 *  those types, so what it does hold is no count. `refused`: the provider refused what says which types are read.
 *  `unreadLevels`: it was not read for another reason. */
export interface Discovery { options: DiscoveryOption[]; limited: boolean; unread?: { type: string; count: number }[];
  uncounted?: true; refused?: true; unreadLevels?: true }
export interface Account { id: string; name: string }

export const listLimit = DISCOVERY_LIMIT;
/** Provider text shown in a list. */
export const label = z.string().max(1000);
export const clip = (value: string, max = 200) => value.length > max ? value.slice(0, max - 1) + '…' : value;

/**
 * Display length for provider text. Discovery returns the provider's text whole so the session checks it for a
 * reflected credential before any of it is cut. Identifiers are never cut: they are sent back as the chosen scope.
 */
export function presentable(listing: Discovery): Discovery {
  return { limited: listing.limited, options: listing.options.map(option => ({ ...option, name: clip(option.name),
    ...(option.detail === undefined ? {} : { detail: clip(option.detail) }) })),
    ...(listing.unread ? { unread: listing.unread.map(entry => ({ ...entry, type: clip(entry.type) })) } : {}),
    ...(listing.uncounted ? { uncounted: listing.uncounted } : {}), ...(listing.refused ? { refused: listing.refused } : {}),
    ...(listing.unreadLevels ? { unreadLevels: listing.unreadLevels } : {}) };
}

export function list(options: DiscoveryOption[], limited = false): Discovery {
  return { options: options.slice(0, listLimit), limited: limited || options.length > listLimit };
}

export interface ProviderFieldUpdate {
  target: { itemId: string; fieldId: string; destination: 'local' | 'external' };
  before: SourceEvidenceV1;
  after: SourceEvidenceV1;
}

export type UpdateCapability = 'direct' | 'assisted' | 'blocked' | 'unknown';

/** What a connection gives the provider that writes: the same source and account as the read that opened it. */
export interface UpdateSession {
  get: ProviderRequest;
  /** The provider address of the writes and of the account. */
  base: string;
  projectId: string;
  accountId: string;
  identity(): Promise<string>;
  /** The field as the provider holds it now. `editor` keeps only an item that this account changed last. */
  observe(operation: ProviderFieldUpdate, editor?: string): Promise<SourceEvidenceV1 | undefined>;
  supported(operation: ProviderFieldUpdate): boolean;
}

export interface ProviderUpdates {
  /** The account that must have changed the item last for a reread to verify a write. */
  editor?: string;
  /** Asked when the operation is supported, the account is the same and the source still holds `before`. */
  capability(operation: ProviderFieldUpdate, current: SourceEvidenceV1): Promise<UpdateCapability>;
  apply(operation: ProviderFieldUpdate): Promise<void>;
  /** `actual` is what a reread found, in the format of the approved value. */
  verify(operation: ProviderFieldUpdate, actual: SourceEvidenceV1, acknowledged: boolean): Promise<boolean>;
}

/** A provider asked for a longer wait than the operation may spend. Its message is meant to be shown as it is. */
export class LifecycleWaitError extends Error {
  readonly seconds: number;
  constructor(milliseconds: number) {
    const seconds = Math.ceil(milliseconds / 1000);
    super('The provider asked to wait ' + seconds +
      ' seconds before the next request, more than SpecTorque waits in one operation. Try again after that time.');
    this.seconds = seconds;
  }
}
