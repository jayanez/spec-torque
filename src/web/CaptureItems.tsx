import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import {
  FILTERS, SEARCH_FROM, indexItems, isCriteria, itemKey, itemReading, noParentRead, observed, projectField, searchItems, type CaptureSummary, type Field, type Filter, type Item, type Match, type TreeRow,
} from './capture-model.js';
import { typeName } from './TypeMapper.js';
import { REPRO_STEPS } from '../core/lifecycle-provider.js';
import { PROJECT_FIELDS_FIELD } from '../core/lifecycle.js';

const filterNames: Record<Filter, MessageKey> = {
  content: 'lifecycle.reading.chip.content', hidden: 'lifecycle.reading.chip.hidden',
  unread: 'lifecycle.reading.chip.unread', blank: 'lifecycle.reading.chip.blank',
};
const marks = {
  content: 'lifecycle.reading.mark.content', hidden: 'lifecycle.reading.mark.hidden', unread: 'lifecycle.reading.mark.unread',
} as const satisfies Partial<Record<Filter, MessageKey>>;

const types: Record<string, MessageKey> = {
  ISSUE: 'lifecycle.reading.type.issue', DRAFT_ISSUE: 'lifecycle.reading.type.draft', PULL_REQUEST: 'lifecycle.reading.type.pullRequest',
};
/** GitHub says what a card is. Other providers map each item to a kind. */
export function itemType(language: Language, item: Item): string | undefined {
  if (itemReading(item) === 'hidden') return undefined;
  const type = observed(item, 'project-item-type');
  if (type === undefined) return t(language, `lifecycle.connection.kind.${item.kind}`);
  return Object.hasOwn(types, type) ? t(language, types[type]) : type;
}
/** What each item of a capture is called. Those without a name of their own are numbered, so two never look alike. */
export function itemNames(language: Language, items: Item[], provider: string): Map<string, string> {
  const untitled = t(language, 'lifecycle.reading.untitled');
  const unread = t(language, 'lifecycle.reading.titleUnread');
  const names = items.map(item => {
    const title = observed(item, 'title');
    if (title) return [item.id, title] as const;
    if (itemReading(item) === 'hidden') return [item.id, t(language, 'lifecycle.reading.hiddenCard')] as const;
    // The number of an Azure work item is what people call it.
    const key = item.key || provider === 'azure-devops' ? itemKey(item, provider) : undefined;
    // Only a title that the provider says is empty is no title: anything else was not read.
    const empty = title === '' || item.fields.some(field => field.id === 'title' && field.coverage === 'absent');
    return [item.id, key ?? (empty ? untitled : unread)] as const;
  });
  const seen = new Map<string, number>();
  return new Map(names.map(([id, name]) => {
    if ((name !== untitled && name !== unread) || names.filter(other => other[1] === name).length < 2) return [id, name];
    seen.set(name, (seen.get(name) ?? 0) + 1);
    return [id, name + ' ' + seen.get(name)];
  }));
}

const knownFields: Record<string, MessageKey> = {
  title: 'lifecycle.reading.fieldTitle', body: 'lifecycle.connection.fieldBody', state: 'lifecycle.connection.fieldState',
  'content-id': 'lifecycle.reading.fieldContentId', 'project-item-type': 'lifecycle.reading.fieldCardType',
  'project-archived': 'lifecycle.reading.fieldArchived', 'parent-project-item': 'lifecycle.reading.fieldParent',
  [REPRO_STEPS]: 'lifecycle.reading.fieldRepro', [PROJECT_FIELDS_FIELD]: 'lifecycle.reading.fieldProjectFields',
};
/** What a person calls a field. An identifier is never its name. */
export function fieldName(language: Language, field: Field) {
  const known = Object.hasOwn(knownFields, field.id) ? knownFields[field.id] : isCriteria(field.id) ? 'lifecycle.connection.fieldCriteria' : undefined;
  return known ? t(language, known) : projectField(field)?.name.trim() || t(language, 'lifecycle.reading.unnamedField');
}

function foundIn(language: Language, { item, found }: Match) {
  if (!found) return undefined;
  const field = item.fields.find(entry => entry.id === found)!;
  return t(language, 'lifecycle.reading.foundIn', { field: fieldName(language, field) });
}

export interface CaptureView { query: string; filter?: Filter }
export interface CaptureListHandle { focus(): void }

/** The matches for a view, in the order of the list. */
export function useMatches(items: Item[], { query, filter }: CaptureView) {
  const entries = useMemo(() => indexItems(items), [items]);
  return useMemo(() => searchItems(entries, query, filter), [entries, query, filter]);
}

/** Search, filters and the list. The list is one control: arrows move in it, and it never holds another control. */
export function CaptureItems({ language, tree, items, names, matches, keys, view, onView, summary, selected, follow, onSelect, onOpen, onSummary, ref }: {
  language: Language; tree: Map<string, TreeRow>; items: Item[]; names: Map<string, string>; matches: Match[]; keys: Map<string, string>;
  view: CaptureView; onView: (view: CaptureView) => void; summary: CaptureSummary;
  selected?: string;
  /** The detail is beside the list, so it shows each item as a person moves. */
  follow: boolean;
  onSelect: (id: string) => void;
  /** Shows an item and takes the person to it. */
  onOpen: (id: string) => void;
  onSummary: () => void;
  ref?: Ref<CaptureListHandle>;
}) {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(selected);
  const { query, filter } = view;
  const holds = (wanted?: string) => matches.some(match => match.item.id === wanted);
  const active = holds(at) ? at : holds(selected) ? selected : matches[0]?.item.id;
  const order = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);
  const option = (item?: string) => item === undefined ? undefined : id + '-' + order.get(item);
  const narrowed = Boolean(query.trim() || filter);

  useImperativeHandle(ref, () => ({ focus: () => (list.current ?? search.current)?.focus({ preventScroll: true }) }), []);
  useEffect(() => { setAt(selected); }, [selected]);
  useEffect(() => {
    const row = document.getElementById(option(active) ?? '');
    const box = list.current;
    if (!row || !box) return;
    // Someone moving in the list sees the row they reach. Otherwise only the list scrolls, never the page under a person.
    if (document.activeElement === box) row.scrollIntoView({ block: 'nearest' });
    else if (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop;
  }, [active, matches]);

  function clear() {
    onView({ query: '' });
    search.current?.focus();
  }
  function move(event: KeyboardEvent<HTMLUListElement>) {
    const index = matches.findIndex(match => match.item.id === active);
    const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? matches.length - 1 : undefined;
    if (next !== undefined) {
      event.preventDefault();
      const target = matches[Math.max(0, Math.min(next, matches.length - 1))].item.id;
      setAt(target);
      if (follow) onSelect(target);
    } else if ((event.key === 'Enter' || event.key === ' ') && active) {
      event.preventDefault();
      onOpen(active);
    }
  }
  const chips = FILTERS.filter(name => name === filter || (summary.filters[name] > 0 && summary.filters[name] < items.length));
  // With no parent read anywhere, no row says it: the list does, unless the summary says it of every item.
  const orphans = noParentRead(items) && !summary.relations.some(gap => gap.relation === 'parent');
  return <>
    {(items.length >= SEARCH_FROM || query) && <input ref={search} type="search" className="capture-search" value={query} autoComplete="off" spellCheck={false}
      aria-label={t(language, 'lifecycle.reading.search')} placeholder={t(language, 'lifecycle.reading.search')}
      onChange={event => onView({ query: event.target.value, filter })}
      onKeyDown={event => {
        if (event.key === 'Escape' && query) { event.preventDefault(); onView({ query: '', filter }); }
        else if (event.key === 'ArrowDown' && matches.length) { event.preventDefault(); list.current?.focus({ preventScroll: true }); if (follow && active) onSelect(active); }
        else if (event.key === 'Enter' && matches.length) { event.preventDefault(); onOpen(matches[0].item.id); }
      }}/>}
    {chips.length > 0 && <div className="capture-filters" role="group" aria-label={t(language, 'lifecycle.reading.filters')}>
      {chips.map(name => <button type="button" key={name} aria-pressed={name === filter}
        onClick={() => onView({ query, filter: name === filter ? undefined : name })}>
        {t(language, filterNames[name])} <span>{summary.filters[name]}</span></button>)}
    </div>}
    {narrowed && <p className="capture-count">{t(language, 'lifecycle.reading.shown', { shown: matches.length, count: items.length })}
      <button type="button" className="quiet-action" onClick={clear}>{t(language, 'lifecycle.reading.clear')}</button></p>}
    <button type="button" className="capture-summary-row" aria-current={selected === undefined || undefined} onClick={onSummary}>
      <strong>{t(language, 'lifecycle.reading.summary')}</strong><small>{t(language, 'lifecycle.reading.summaryHint')}</small></button>
    {orphans && <p className="capture-count">{t(language, 'lifecycle.reading.allItems.parent.unknown')}</p>}
    {matches.length ? <ul ref={list} role="listbox" tabIndex={0} className="capture-list" aria-label={t(language, 'lifecycle.connection.captureItems')}
      aria-activedescendant={option(active)} onKeyDown={move}>
      {matches.map(match => {
        const { item } = match;
        const reading = itemReading(item);
        const mark = reading === 'content' || reading === 'hidden' || reading === 'unread' ? marks[reading] : undefined;
        const details = [keys.get(item.id), itemType(language, item)].filter(Boolean).join(' · ');
        const found = foundIn(language, match);
        const row = tree.get(item.id)!;
        // A narrowed list holds only what matches, so it is not indented.
        const depth = narrowed ? 0 : Math.min(row.depth, 4);
        const parent = depth && item.parent?.coverage === 'observed' ? names.get(item.parent.id) : undefined;
        return <li key={item.id} id={option(item.id)} role="option" aria-selected={item.id === selected} style={depth ? { paddingInlineStart: `${.7 + depth * 1.1}rem` } : undefined}
          className={item.id === active ? 'active' : undefined} onClick={() => { setAt(item.id); if (follow) onSelect(item.id); else onOpen(item.id); }}>
          <strong>{names.get(item.id)}</strong>
          {parent && <span className="sr-only">{t(language, 'lifecycle.reading.partOf')} {parent}</span>}
          {(details || mark) && <small>{details && <span>{details}</span>}{mark && <em>{t(language, mark)}</em>}</small>}
          {row.parentUnread && <small><em>{t(language, 'lifecycle.connection.parentNotRead')}</em></small>}
          {row.notRead.map(entry => <small key={entry.type?.name ?? ''} className="below">{t(language, 'lifecycle.connection.typeNotRead',
            { type: entry.type ? typeName(language, entry.type) : t(language, 'lifecycle.notRead.typeNotSent') })} · {entry.count}</small>)}
          {found && <small className="found">{found}</small>}
        </li>;
      })}
    </ul> : <p className="capture-none">{t(language, 'lifecycle.connection.noMatch')}</p>}
  </>;
}
