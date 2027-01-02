import { dependenciesUnread, formatUnproven, projectFieldsUnread, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { REPRO_STEPS } from '../core/lifecycle-provider.js';
import { allParentsUnread, forest, type ItemType, type Node } from './selector-model.js';

export type Item = SourceSnapshotV1['items'][number];
export type Field = Item['fields'][number];
export type Evidence = Extract<Field, { coverage: 'observed' }>['evidence'];
interface Cut { kept: number; total: number }

/** What a live read left out: requests it did not make, or items that did not fit in a snapshot. */
export interface CaptureLimits { paginationLimited: boolean; /** The GitHub token lacks `repo`, which private repositories need. */ withoutRepo?: boolean; fieldLimited?: boolean; cardLimit?: Cut; sizeLimit?: Cut;
  /** How many items a person selected. A provider that is read whole has none. */
  requested?: number;
  /** Cards that are not open, when a person asked for the open ones only. */
  excluded?: number }

/**
 * How much of one item was read, from what the capture records.
 * `extra`: all its text was read, and the provider holds more about it, such as labels, hierarchy or dependencies.
 * `format`: all its text was read, and the only thing missing is the proof of the format of some of it.
 * `content`: part of its own text is missing. `hidden`: the provider gave no content. `unread`: nothing was observed.
 */
export type Reading = 'read' | 'extra' | 'relations' | 'format' | 'content' | 'hidden' | 'unread';

/** Dependencies, Project fields and the proof of a format are not part of the text of an item. */
const missing = (field: Field, item: Item) => !dependenciesUnread(field) && !projectFieldsUnread(field) && !formatUnproven(field, item) &&
  (field.coverage === 'unknown' || field.coverage === 'unsupported' || field.coverage === 'forbidden');
export const missingFields = (item: Item) => item.fields.filter(field => missing(field, item));
const hasUnprovenFormat = (item: Item) => item.fields.some(field => formatUnproven(field, item));
/** What can be said of why an item is partial, when no text of it is missing. `extra`: nothing names the cause. A 1.0 item
 *  does not record which relations were read, so its dependencies alone never explain it. */
function partialReading(item: Item): 'format' | 'relations' | 'extra' {
  const explained = item.fields.every(field => formatUnproven(field, item) || (item.parent && dependenciesUnread(field)) || projectFieldsUnread(field) ||
    ['observed', 'absent', 'not-applicable'].includes(field.coverage));
  if (!explained) return 'extra';
  if (hasUnprovenFormat(item)) return 'format';
  // Links never make an item partial, so a gap of links alone explains nothing.
  return item.fields.some(projectFieldsUnread) || (item.parent && relationGaps(item).some(gap => gap.relation !== 'links')) ? 'relations' : 'extra';
}

export function itemReading(item: Item): Reading {
  const content = item.fields.find(field => field.id === 'content-id')?.coverage;
  // Forbidden content is hidden also when nothing else of the card was read.
  if (content === 'forbidden') return 'hidden';
  if (item.coverage === 'unknown') return 'unread';
  if (content === 'unknown') return 'hidden';
  if (missingFields(item).length) return 'content';
  if (item.coverage !== 'partial') return 'read';
  return partialReading(item);
}

export const isCriteria = (id: string) => id === 'Microsoft.VSTS.Common.AcceptanceCriteria' || id.startsWith('customfield_');
/** Provider identifiers and card settings: evidence, but not something a person wrote. */
export const isTechnical = (id: string) => id === 'content-id' || id === 'project-item-type' || id === 'project-archived' || id === 'parent-project-item';
/** Empty repro steps say nothing by themselves, and an empty description is not one while the repro steps have a text, or
 *  when they did not arrive. */
const blankFields = (item: Item) => {
  const elsewhere = item.fields.some(field => field.id === REPRO_STEPS && field.coverage !== 'absent');
  return item.fields.filter(field => field.coverage === 'absent' && (isCriteria(field.id) || field.id === 'body' && !elsewhere));
};
/** The provider holds the item and says that its description or its criteria are empty. */
export const isBlank = (item: Item) => blankFields(item).length > 0;
/** Which text is empty in these items. Only a field that was read is named. */
export function blankText(items: Item[]): 'body' | 'criteria' | 'both' {
  const fields = items.flatMap(blankFields);
  if (fields.every(field => field.id === 'body')) return 'body';
  return fields.every(field => isCriteria(field.id)) ? 'criteria' : 'both';
}

/** Names that SpecTorque gives to what it records: they are not the provider's. */
const OUR_FIELDS = new Set(['title', 'body', 'state', 'content-id', 'project-item-type', 'project-archived', 'parent-project-item', 'project-fields']);

/** Whose name the identifier of a field is, and the identifier. `unknown` when the capture does not say. */
export function fieldIdentifier(provider: string, id: string): { source: 'azure' | 'jira' | 'github' | 'spectorque' | 'unknown'; value: string } {
  if (OUR_FIELDS.has(id)) return { source: 'spectorque', value: id };
  if (provider === 'github-projects' && id.startsWith('project-field:')) return { source: 'github', value: id.slice('project-field:'.length) };
  if (provider === 'azure-devops' && id.startsWith('Microsoft.')) return { source: 'azure', value: id };
  if (provider === 'jira-cloud' && id.startsWith('customfield_')) return { source: 'jira', value: id };
  return { source: 'unknown', value: id };
}

/** How people call an item that the capture does not hold, when its identifier says it: a number of Azure, a key of Jira,
 *  or a repository and number of GitHub. Any other identifier is the provider's own. */
export function outsideName(provider: string, id: string): string | undefined {
  if (provider === 'azure-devops') return /^\d+$/.test(id) ? '#' + id : undefined;
  if (provider === 'jira-cloud') return /^[A-Z][A-Z0-9_]*-\d+$/.test(id) ? id : undefined;
  return /^[^\s/#]+\/[^\s/#]+#\d+$/.test(id) ? id : undefined;
}

/** A narrower view of the list. Each one names something a person may need to act on. */
export const FILTERS = ['content', 'hidden', 'unread', 'blank'] as const;
export type Filter = typeof FILTERS[number];
export const matchesFilter = (item: Item, filter: Filter) => filter === 'blank' ? isBlank(item) : itemReading(item) === filter;

export interface CaptureSummary {
  /** `content`: every captured item has its text, and the capture does not record what else is missing. */
  status: 'complete' | 'content' | 'incomplete' | 'none';
  count: number;
  /** The size of the scope, only when it is known. */
  total?: number;
  /** Items that were left out, by cause. */
  tooBig: number; overLimit: number; notReturned: number;
  fieldLimited: boolean;
  /** The capture records items that it left out. */
  leftOut: boolean;
  /** Left out because a person asked for it, so not missing. Undefined when the whole scope was asked for. */
  excluded?: number;
  extra: number;
  /** Items with a text whose format is not proven, whatever else they lack. */
  format: number;
  /** Which text is empty in the items of the `blank` filter. */
  blank: ReturnType<typeof blankText>;
  filters: Record<Filter, number>;
  /** What of the relations no item has: said in the summary and not in each item. */
  relations: RelationGap[];
  /** No item has all its Project fields, which is then said once too. */
  projectFields: boolean;
}

export interface RelationGap { relation: 'dependencies' | 'parent' | 'links'; coverage: 'unknown' | 'forbidden' | 'partial' }

/** The relations of an item that were not read whole. What a 1.0 capture never recorded is not one of them. */
export function relationGaps(item: Item): RelationGap[] {
  const dependencies = item.fields.find(dependenciesUnread)?.coverage as 'unknown' | 'forbidden' | undefined;
  const parent = item.parent?.coverage;
  const links = item.links?.coverage;
  return [
    ...dependencies ? [{ relation: 'dependencies', coverage: dependencies } as const] : [],
    ...parent === 'unknown' || parent === 'forbidden' ? [{ relation: 'parent', coverage: parent } as const] : [],
    ...links === 'unknown' || links === 'partial' ? [{ relation: 'links', coverage: links } as const] : [],
  ];
}
export const sameGap = (a: RelationGap) => (b: RelationGap) => a.relation === b.relation && a.coverage === b.coverage;
/** The gaps that every item has alike: the summary says them once. A single item keeps its own. */
function sharedRelationGaps(items: Item[]): RelationGap[] {
  if (items.length < 2) return [];
  const [first, ...rest] = items.map(relationGaps);
  return first.filter(gap => rest.every(gaps => gaps.some(sameGap(gap))));
}

export function summarize({ items, coverage, unread }: Pick<SourceSnapshotV1, 'items' | 'coverage' | 'unread'>, limits?: CaptureLimits): CaptureSummary {
  const filters = Object.fromEntries(FILTERS.map(filter => [filter, items.filter(item => matchesFilter(item, filter)).length])) as Record<Filter, number>;
  const { sizeLimit, cardLimit, requested } = limits ?? {};
  const total = requested ?? sizeLimit?.total ?? cardLimit?.total;
  const tooBig = sizeLimit ? sizeLimit.total - sizeLimit.kept : 0;
  const overLimit = !sizeLimit && cardLimit ? cardLimit.total - cardLimit.kept : 0;
  const notReturned = requested === undefined ? 0 : Math.max(0, requested - items.length - tooBig);
  const fieldLimited = Boolean(limits?.fieldLimited);
  // A live read already counts what it left out: as not returned for a selection, and by the limit that cut it.
  const leftOut = requested === undefined && Boolean(unread?.some(entry => entry.reason !== 'limit' || !(sizeLimit || cardLimit)));
  const extra = items.filter(item => itemReading(item) === 'extra').length;
  const format = items.filter(hasUnprovenFormat).length;
  const relationsOnly = items.some(item => itemReading(item) === 'relations');
  const lost = tooBig || overLimit || notReturned || fieldLimited || leftOut || filters.content || filters.hidden || filters.unread;
  return { count: items.length, total, tooBig, overLimit, notReturned, fieldLimited, leftOut, excluded: limits?.excluded, extra, format, blank: blankText(items), filters,
    relations: sharedRelationGaps(items), projectFields: items.length > 1 && items.every(item => item.fields.some(projectFieldsUnread)),
    status: coverage === 'complete' ? (items.some(item => (item.parent || item.links) && relationGaps(item).length) ? 'content' : 'complete') : coverage === 'unknown' ? 'none' : lost || !(extra || format || relationsOnly) ? 'incomplete' : 'content' };
}

export function observed(item: Item, id: string): string | undefined {
  const field = item.fields.find(entry => entry.id === id);
  return field?.coverage === 'observed' ? field.evidence.original : undefined;
}

/** A project field is captured as its name and value together. */
export function projectField(field: Field): { name: string; value: string } | undefined {
  if (!field.id.startsWith('project-field:') || field.coverage !== 'observed') return undefined;
  try {
    const { name, value } = JSON.parse(field.evidence.original) as { name?: unknown; value?: unknown };
    return typeof name === 'string' ? { name, value: String(value) } : undefined;
  } catch { return undefined; }
}

/** The key that people use for a Jira project, from its issues: the capture records the internal number. */
export function jiraProjectKey({ source, items }: Pick<SourceSnapshotV1, 'source' | 'items'>): string | undefined {
  if (source.provider !== 'jira-cloud') return undefined;
  const keys = new Set(items.flatMap(item => item.key ? [/^([A-Z][A-Z0-9_]*)-\d+$/.exec(item.key)?.[1]] : []));
  return keys.size === 1 ? [...keys][0] : undefined;
}

/** What people call an item: its key, or the number of an Azure work item. A card without either has none. */
export const itemKey = (item: Item, provider?: string) => {
  // A Jira item without its key has only the internal number of the issue, which nobody calls it by.
  if (!item.key && provider === 'jira-cloud') return undefined;
  const key = item.key ?? item.id;
  return /^\d+$/.test(key) ? '#' + key : item.key;
};

/** Keys as short as they stay distinct: `#12` in one repository, `repo#12` in several, and whole when two owners share a name. */
export function shortKeys(items: Item[], provider?: string): Map<string, string> {
  const repositories = new Set<string>();
  const parsed = items.map(item => {
    const match = item.key ? /^((?:[^/#]+\/)?([^/#]+))(#\d+)$/.exec(item.key) : null;
    if (match) repositories.add(match[1]);
    return { item, match };
  });
  const names = new Set([...repositories].map(name => name.split('/').at(-1)));
  return new Map(parsed.flatMap(({ item, match }) => {
    const key = itemKey(item, provider);
    if (!key) return [];
    return [[item.id, !match ? key : repositories.size === 1 ? match[3] : names.size === repositories.size ? match[2] + match[3] : key]];
  }));
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** By key as a person counts, then the items without one by title. The capture keeps its own order. */
export function sortItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => {
    const [first, second] = [itemKey(a), itemKey(b)];
    if (first && second) return natural.compare(first, second);
    if (first || second) return first ? -1 : 1;
    return natural.compare(observed(a, 'title') ?? '\uffff', observed(b, 'title') ?? '\uffff') || natural.compare(a.id, b.id);
  });
}

export interface NotRead { type?: ItemType; count: number }
export interface TreeRow { item: Item; depth: number; parentUnread: boolean; notRead: NotRead[] }

const parentRef = ({ parent }: Item) => parent?.coverage === 'observed' ? parent.id
  : parent?.coverage === 'unknown' || parent?.coverage === 'forbidden' ? null : undefined;

const asListed = (items: Item[]) => items.map(item => ({ id: item.id, parent: parentRef(item) }));
/** No item has its parent in the capture: the rows do not say it one by one. */
export const noParentRead = (items: Item[]) => allParentsUnread(asListed(items));

/** The items as a tree by parent, one row each, with what was not read under an item where the capture says so. `shown`
 *  keeps its order among siblings; `all` is the whole capture, in which a parent may be. */
export function treeOrder(shown: Item[], unread: SourceSnapshotV1['unread'], all: Item[] = shown): TreeRow[] {
  const listed = asListed(all);
  const everywhere = noParentRead(all);
  const below = new Map<string, NotRead[]>();
  for (const entry of unread ?? []) {
    if (entry.reason !== 'type-not-mapped') continue;
    for (const place of entry.parents ?? []) {
      if (place.coverage !== 'observed') continue;
      below.set(place.id, [...below.get(place.id) ?? [], { ...(entry.type ? { type: entry.type } : {}), count: place.itemIds.length }]);
    }
  }
  const rows: TreeRow[] = [];
  const walk = (nodes: Node<{ id: string; parent?: string | null; item: Item }>[], depth: number) => {
    for (const { option, parentUnread, children } of nodes) {
      rows.push({ item: option.item, depth, parentUnread: parentUnread && !everywhere, notRead: below.get(option.id) ?? [] });
      walk(children, depth + 1);
    }
  };
  walk(forest(shown.map(item => ({ id: item.id, parent: parentRef(item), item })), listed), 0);
  return rows;
}

/** From this many items a person looks for one instead of reading the list. */
export const SEARCH_FROM = 10;

export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Comments, scripts, styles and tags. An unclosed one runs to the end, so no text is read twice. The tags go before the
 * browser reads the rest: its work grows with the square of those left open, and a few values could hold the page for seconds.
 */
const MARKUP = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<[a-z\/!?](?:[^>=]+|=\s*"[^"]*(?:"|$)|=\s*'[^']*(?:'|$)|=)*(?:>|$)/gi;

interface JiraNode { type?: unknown; text?: unknown; content?: unknown; attrs?: Record<string, unknown> | null }
/** The parts of a Jira document that stand on lines of their own. */
const JIRA_LINES = new Set<unknown>(['paragraph', 'heading', 'codeBlock', 'taskItem', 'decisionItem', 'blockCard', 'embedCard']);
/** What a node of a Jira document says itself. Mentions, status labels, dates and link cards carry it as attributes. */
function ownWords({ type, text, attrs }: JiraNode): string {
  if (type === 'hardBreak') return '\n';
  if (type === 'date') return isoDay(attrs?.timestamp);
  const said = [text, attrs?.text, attrs?.shortName, attrs?.url, (attrs?.data as { url?: unknown } | null | undefined)?.url];
  return said.find(value => typeof value === 'string') as string | undefined ?? '';
}
/** Jira's documentation does not name the unit: a present date in seconds, read as milliseconds, would fall in 1970. */
function isoDay(timestamp: unknown): string {
  const time = Number(timestamp);
  const day = new Date(Math.abs(time) < 1e11 ? time * 1000 : time);
  return !timestamp || Number.isNaN(day.getTime()) ? String(timestamp ?? '') : day.toISOString().slice(0, 10);
}

/** Plain text of a captured value, for reading. One that holds only markup is shown as captured. */
export const readable = (evidence: Pick<Evidence, 'format' | 'original'>) => plainText(evidence) || evidence.original;

/** The text of a captured value without its markup, so a search finds what is shown. HTML needs a browser. */
function plainText({ format, original }: Pick<Evidence, 'format' | 'original'>): string {
  try {
    if (format === 'html') {
      const written = original.replace(/<\/(?:li|p|div|h[1-6]|tr)>|<br\s*\/?>/gi, '$&\n').replace(MARKUP, '').replace(/</g, '&lt;');
      const text = new DOMParser().parseFromString(written, 'text/html').body.textContent ?? '';
      return text.split('\n').map(line => line.trim()).filter(Boolean).join('\n');
    }
    if (format === 'adf-json') {
      const lines: string[] = [];
      const walk = (node: unknown): string => {
        if (!node || typeof node !== 'object') return '';
        const { type, content } = node as JiraNode;
        const inner = ownWords(node) + (Array.isArray(content) ? content.map(walk).join('') : '');
        if (JIRA_LINES.has(type)) { lines.push(inner); return ''; }
        return inner;
      };
      const rest = walk(JSON.parse(original));
      return [...lines, rest].filter(Boolean).join('\n');
    }
  } catch { /* An unreadable value is shown as captured. */ }
  return original;
}

/** One item ready to search: what its row shows, and then each text it holds. */
export interface Entry { item: Item; head: string; texts: Array<{ id: string; text: string }> }
export function indexItems(items: Item[]): Entry[] {
  return items.map(item => ({
    item,
    head: fold([observed(item, 'title'), itemKey(item), item.id, observed(item, 'state')].filter(Boolean).join('\n')),
    texts: item.fields.flatMap(field => {
      if (field.coverage !== 'observed' || field.id === 'title' || field.id === 'state' || isTechnical(field.id)) return [];
      return [{ id: field.id, text: fold(projectField(field)?.value ?? plainText(field.evidence)) }];
    }),
  }));
}

export interface Match { item: Item; /** The field that holds the words, when the row does not show them. */ found?: string }

/** The words a person looks for, whatever their case or accents. */
export const wordsOf = (query: string) => fold(query).split(/\s+/).filter(Boolean);
/** Every word must appear in what the row shows or in its texts, in any order. */
export function findWords(needles: string[], head: string, texts: Array<{ id: string; text: string }>): { found?: string } | undefined {
  const rest = needles.filter(needle => !head.includes(needle));
  if (!rest.length) return {};
  if (!rest.every(needle => texts.some(({ text }) => text.includes(needle)))) return undefined;
  return { found: texts.find(({ text }) => text.includes(rest[0]))!.id };
}
export function searchItems(entries: Entry[], query: string, filter?: Filter): Match[] {
  const needles = wordsOf(query);
  return entries.flatMap(({ item, head, texts }) => {
    if (filter && !matchesFilter(item, filter)) return [];
    const match = findWords(needles, head, texts);
    return match ? [{ item, ...match }] : [];
  });
}
