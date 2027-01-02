// What `lifecycle-list` prints of a list of a connection: the data and the text. Host-independent; nothing here makes a request.
import { t, type MessageKey } from './i18n.js';
import { snapshotJson, type SourceSnapshotV1 } from './lifecycle.js';
import { typeKey, typeRows, type ItemType } from './lifecycle-kinds.js';
import { presentable, type Discovery, type DiscoveryOption } from './lifecycle-provider.js';
import type { Language } from './types.js';

export const LIST_KINDS = ['areas', 'fields', 'types', 'items'] as const;
export type ListKind = typeof LIST_KINDS[number];

export interface ProviderList {
  provider: SourceSnapshotV1['source']['provider'];
  kind: ListKind;
  origin: string;
  project?: string;
  area?: string;
  listedAt: string;
  listing: Discovery;
}

/** A type of the items of a list. `atLeast`: the list does not hold every item, so the count is a lower bound. Without a
 *  count, the number is not known. */
export interface ListedType { type?: ItemType; count?: number; atLeast?: true; read: boolean }

/** The types that a list of items holds. Those that are not read follow the rule of the Workbench. */
export function listedTypes(listing: Discovery): ListedType[] {
  const read = new Map<string, ListedType>();
  for (const { disabled, type } of listing.options) {
    if (disabled) continue;
    const key = typeKey(type) ?? '';
    const row = read.get(key) ?? { ...(type ? { type } : {}), count: 0, read: true };
    read.set(key, { ...row, count: row.count! + 1 });
  }
  return [
    ...[...read.values()].map(row => listing.limited ? { ...row, atLeast: true as const } : row)
      .sort((a, b) => (a.type?.name ?? '').localeCompare(b.type?.name ?? '')),
    ...typeRows(listing, []).map(({ type, count }) => ({ ...(type ? { type } : {}), ...(count === undefined ? {} : { count }), read: false })),
  ];
}

/** The list as data. It holds the text of provider items, and says so. */
export function listRecord(list: ProviderList) {
  const { provider, kind, origin, project, area, listedAt } = list;
  const listing = presentable(list.listing);
  const types = kind === 'items' ? listedTypes(listing).filter(row => !row.read) : [];
  return {
    schemaVersion: '1.0' as const, containsPrivateText: true as const, provider, origin, ...(project === undefined ? {} : { project }),
    ...(area === undefined ? {} : { area }), kind, listedAt, complete: !listing.limited,
    ...(listing.refused ? { refused: true as const } : {}), ...(listing.unreadLevels ? { unreadLevels: true as const } : {}),
    entries: kind === 'types' ? listedTypes(listing) : listing.options,
    ...(types.length ? { typesNotRead: types } : {}),
  };
}

const headingKeys = {
  areas: 'lifecycle.list.areas', fields: 'lifecycle.list.fields', types: 'lifecycle.list.types', items: 'lifecycle.list.items',
} as const satisfies Record<ListKind, MessageKey>;

export function listText(list: ProviderList, language: Language): string {
  const record = listRecord(list);
  const scope = [...record.project === undefined ? [] : [t(language, 'lifecycle.list.project', { project: snapshotJson(record.project) })],
    ...record.area === undefined ? [] : [t(language, 'lifecycle.list.area', { area: snapshotJson(record.area) })]];
  const typeName = (type: ItemType | undefined) => type ? snapshotJson(type.name) : t(language, 'lifecycle.notRead.typeNotSent');
  const count = (row: ListedType) => row.count === undefined ? t(language, 'lifecycle.notRead.unknownCount')
    : t(language, row.atLeast ? 'lifecycle.notRead.atLeast' : 'lifecycle.notRead.items', { count: row.count });
  const typeLine = (row: ListedType) => `- ${typeName(row.type)} · ${count(row)} · ${t(language, row.read ? 'lifecycle.list.read' : 'lifecycle.list.notRead')}`;
  const entries = record.kind === 'types' ? (record.entries as ListedType[]).map(typeLine)
    : (record.entries as DiscoveryOption[]).map(option => `- ${snapshotJson(option.id)}${option.name === option.id ? '' : ' · ' + snapshotJson(option.name)}` +
      `${option.detail && option.detail !== option.id ? ' · ' + snapshotJson(option.detail) : ''}` +
      `${option.suggested ? ' · ' + t(language, 'lifecycle.list.suggested') : ''}${option.disabled ? ' · ' + t(language, 'lifecycle.list.notRead') : ''}`);
  return [
    t(language, headingKeys[record.kind], { provider: record.provider, origin: snapshotJson(record.origin) }),
    ...scope,
    t(language, 'lifecycle.list.listedAt', { at: record.listedAt }),
    ...entries.length ? entries : [t(language, 'lifecycle.list.empty')],
    ...record.typesNotRead ? [t(language, 'lifecycle.list.typesNotRead'), ...record.typesNotRead.map(typeLine)] : [],
    ...record.refused ? [t(language, 'lifecycle.list.refused')] : record.unreadLevels ? [t(language, 'lifecycle.list.levelsUnread')] : [],
    t(language, record.complete ? 'lifecycle.list.complete' : 'lifecycle.list.incomplete'),
  ].join('\n');
}
