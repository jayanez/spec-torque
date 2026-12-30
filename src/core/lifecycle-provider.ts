// What every provider reader shares and no provider owns: identifiers, how an observed value is recorded, the lists a person
// picks a scope from and the shape of a field update. Host-independent; nothing here makes a request.
import { z } from 'zod';
import type { LifecycleItemV1, SourceEvidenceV1 } from './lifecycle.js';
import { DISCOVERY_LIMIT } from './limits.js';
import type { Language } from './types.js';

export const webLabel = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
export const numericId = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const projectGuid = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
export const fieldsObject = z.record(z.string(), z.unknown());

/** A project name or ID that can be placed in a provider address. */
export const readableProject = (project: string) => Boolean(project.trim()) && project.length <= 100 && project !== '.' && project !== '..' &&
  !/[\\/%\p{Cc}\p{Cf}]/u.test(project);

/** One request to a provider: a read, a read that posts its question, or a patch. Undefined when the provider answers 404. */
export type ProviderRequest = (url: string, body?: object, patch?: boolean) => Promise<unknown>;

export interface CommonRead {
  tenant: string;
  project: string;
  ids: string[];
  language: Language;
}

export type CapturedField = LifecycleItemV1['fields'][number];
/** The description of an item has the name that it has in a GitHub capture. */
export const DESCRIPTION = 'body';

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
  return linksKnown && fields.every(entry => entry.coverage === 'observed' || entry.coverage === 'absent')
    ? 'observed' : 'partial';
}

export interface DiscoveryOption { id: string; name: string; detail?: string; suggested?: boolean; disabled?: boolean }
export interface Discovery { options: DiscoveryOption[]; limited: boolean }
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
    ...(option.detail === undefined ? {} : { detail: clip(option.detail) }) })) };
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
