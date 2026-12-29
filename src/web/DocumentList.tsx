import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { label, t } from '../core/i18n.js';
import type { Artifact, Language } from '../core/types.js';
import { SEARCH_FROM } from './capture-model.js';
import type { DocumentUnit } from '../core/artifacts.js';
import { baseName, featureName, folderName, looseDocuments, nameIn, ownDocument, searchDocuments, searchUnits } from './document-model.js';

/** What is assessed: one feature, everything, the changed set, or nothing yet. */
export type DocumentScope = { feature: string } | 'all' | 'changed' | 'none';
// A feature's key is a NUL and its ID, and no ID holds another NUL.
const LOOSE = '\0\0loose';

interface Row {
  key: string; level: 1 | 2; title: string; name: string; detail: string; mark?: string; found?: string;
  /** Undefined on a row that holds nothing. */
  expanded?: boolean;
  selected?: boolean; current?: boolean; busy?: boolean;
  parent?: string;
  open: () => void;
}

/**
 * The documents of any source. Several features: the list holds them, and the open one shows its documents below it.
 * One or none: the documents themselves, since there is nothing to choose first.
 */
export function DocumentList({ language, units, artifacts, scope, readAll, whole, changed, document: shown, reading, disabled, onScope, onDocument }: {
  language: Language; units: DocumentUnit[];
  /** The documents in scope, with their text. */
  artifacts: Artifact[];
  scope: DocumentScope;
  /** Every listed feature has been read, so the search also looks in their text. */
  readAll?: Artifact[];
  /** Everything can be assessed at once. */
  whole: boolean;
  /** The changed set can be opened. */
  changed: boolean;
  document: string;
  /** The scope being read from disk. */
  reading?: DocumentScope;
  disabled: boolean;
  onScope: (scope: Exclude<DocumentScope, 'none'>) => void;
  onDocument: (path: string) => void;
}) {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState<string>();
  const [looseOpen, setLooseOpen] = useState<boolean>();
  const grouped = units.length > 1;
  const open = typeof scope === 'object' ? scope.feature : undefined;
  const kind = typeof scope === 'object' ? 'feature' : scope;
  const readingId = typeof reading === 'object' ? reading.feature : undefined;
  const searching = Boolean(query.trim());
  // A search covers every document that was read: the open feature's at least, and with them all those that the open feature leaves out.
  const outside = useMemo(() => grouped ? looseDocuments(readAll ?? artifacts, units) : [], [grouped, readAll, artifacts, units]);
  const foundUnits = useMemo(() => searching && grouped ? searchUnits(units, readAll ?? artifacts, query) : undefined, [searching, grouped, units, readAll, artifacts, query]);
  const foundDocuments = useMemo(() => searching ? searchDocuments(grouped ? outside : artifacts, query) : undefined, [searching, grouped, outside, artifacts, query]);

  const documentRow = (item: Artifact, name: string, detail: string, level: 1 | 2, parent?: string, found?: string): Row => ({
    key: item.path, level, parent, title: item.path, name, detail: [baseName(item.path).toLowerCase() === item.role + '.md' ? '' : label(language, 'role', item.role), detail, item.archived && t(language, 'ui.source.archived')].filter(Boolean).join(' · '),
    current: item.path === shown, found, open: () => onDocument(item.path),
  });
  const foundIn = (name?: string) => name && t(language, 'lifecycle.reading.foundIn', { field: name });

  const rows: Row[] = [];
  let count = 0, total: number;
  if (grouped) {
    const holder = artifacts.find(item => item.path === shown);
    total = units.length + outside.length;
    // The changed features come first, with their documents: that is what a person opened them for.
    const inScope = scope === 'changed' ? new Set(artifacts.filter(ownDocument).map(item => item.featureId)) : undefined;
    const ordered = inScope ? [...units.filter(unit => inScope.has(unit.id)), ...units.filter(unit => !inScope.has(unit.id))] : units;
    for (const unit of ordered) {
      const match = foundUnits ? foundUnits.get(unit.id) : {};
      if (!match) continue;
      count++;
      const isOpen = unit.id === open;
      const own = isOpen ? artifacts : artifacts.filter(item => item.featureId === unit.id && ownDocument(item));
      const expanded = isOpen || (inScope ? inScope.has(unit.id) : !searching && holder !== undefined && own.includes(holder));
      rows.push({
        key: '\0' + unit.id, level: 1, title: unit.id, name: baseName(featureName(language, unit.id)),
        detail: [folderName(unit.id), unit.roles.map(role => label(language, 'role', role)).join(', ')].filter(Boolean).join(' · '),
        mark: unit.id === readingId ? t(language, 'ui.source.reading') : inScope?.has(unit.id) ? t(language, 'ui.source.changedMark') : undefined,
        found: foundIn(match.found && nameIn(unit.id, match.found)), expanded, selected: isOpen, busy: unit.id === readingId,
        // The feature is already open, so a match in its text leads to the document that holds it.
        open: () => { if (!isOpen) onScope({ feature: unit.id }); else if (match.found) onDocument(match.found); },
      });
      if (expanded) for (const item of own) rows.push(documentRow(item, nameIn(unit.id, item.path), '', 2, '\0' + unit.id));
    }
    if (foundDocuments) count += foundDocuments.size;
    // The open feature already lists the instructions that belong to every feature.
    const listed = new Set(rows.map(row => row.key));
    const kept = foundDocuments ? outside.filter(item => foundDocuments.has(item.path) && !listed.has(item.path)) : open === undefined ? outside : [];
    if (kept.length) {
      // Closed until someone asks: a large tree may hold hundreds. A search or the open document shows them.
      const expanded = searching || (looseOpen ?? (holder !== undefined && outside.includes(holder)));
      rows.push({ key: LOOSE, level: 1, title: '', name: t(language, 'ui.source.loose'), detail: t(language, 'ui.source.documents', { count: kept.length }),
        expanded, open: () => setLooseOpen(!expanded) });
      if (expanded) for (const item of kept) rows.push(documentRow(item, item.path, '', 2, LOOSE, foundIn(foundDocuments?.get(item.path)?.found && baseName(item.path))));
    }
  } else {
    total = artifacts.length;
    const names = new Map<string, number>();
    for (const { path } of artifacts) names.set(baseName(path), (names.get(baseName(path)) ?? 0) + 1);
    for (const item of artifacts) {
      if (foundDocuments && !foundDocuments.has(item.path)) continue;
      count++;
      const name = baseName(item.path);
      rows.push(documentRow(item, name, names.get(name)! > 1 ? folderName(item.path) : item.framework === 'generic' ? '' : item.framework, 1,
        undefined, foundDocuments?.get(item.path)?.found && t(language, 'ui.source.inText')));
    }
  }

  const fallback = rows.find(row => row.current) ?? rows.find(row => row.selected) ?? rows[0];
  const active = rows.find(row => row.key === at) ?? fallback;
  const option = (row?: Row) => row && id + '-' + rows.indexOf(row);
  const activeKey = active?.key;
  // Choosing elsewhere (a finding, another feature) moves the place in the list with it.
  useEffect(() => { setAt(undefined); }, [shown, open]);
  useEffect(() => {
    const box = tree.current;
    const row = box?.querySelector<HTMLElement>('.active');
    if (!row || !box) return;
    if (document.activeElement === box) row.scrollIntoView({ block: 'nearest' });
    else if (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      // With the feature that holds it, when both fit.
      let top = row;
      while (top.classList.contains('nested') && top.previousElementSibling) top = top.previousElementSibling as HTMLElement;
      box.scrollTop = (row.offsetTop + row.offsetHeight - top.offsetTop > box.clientHeight ? row : top).offsetTop;
    }
  }, [activeKey, open, kind, searching]);

  function choose(row: Row) {
    if (disabled) return;
    setAt(row.key);
    row.open();
  }
  function move(event: KeyboardEvent<HTMLUListElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || !active) return;
    const index = rows.indexOf(active);
    let next: Row | undefined;
    if (event.key === 'ArrowDown') next = rows[index + 1];
    else if (event.key === 'ArrowUp') next = rows[index - 1];
    else if (event.key === 'Home') next = rows[0];
    else if (event.key === 'End') next = rows.at(-1);
    else if (event.key === 'ArrowRight') { if (active.expanded) next = rows[index + 1]?.level === 2 ? rows[index + 1] : undefined; else if (active.expanded === false) choose(active); }
    else if (event.key === 'ArrowLeft') { if (active.parent) next = rows.find(row => row.key === active.parent); else if (active.key === LOOSE && active.expanded) choose(active); }
    else if (event.key === 'Enter' || event.key === ' ') choose(active);
    else return;
    event.preventDefault();
    if (next) setAt(next.key);
  }
  const wide = (value: 'all' | 'changed', name: string, hint: string) => <button type="button" className="capture-summary-row"
    aria-current={scope === value || undefined} disabled={disabled} onClick={() => { if (scope !== value) onScope(value); }}>
    <strong>{name}</strong><small>{reading === value ? t(language, 'ui.source.reading') : hint}</small></button>;
  const bodies = Boolean(readAll) || !grouped;
  const placeholder = t(language, bodies ? 'lifecycle.reading.search' : 'ui.source.searchNames');
  return <>
    {(total >= SEARCH_FROM || query) && <input ref={search} type="search" className="capture-search" value={query} autoComplete="off" spellCheck={false}
      aria-label={placeholder} placeholder={placeholder} onChange={event => setQuery(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); }
        else if (event.key === 'ArrowDown' && rows.length) { event.preventDefault(); tree.current?.focus({ preventScroll: true }); }
        else if (event.key === 'Enter' && searching && rows.length) { event.preventDefault(); choose(rows.find(row => row.key !== LOOSE)!); }
      }}/>}
    {searching && <p className="capture-count"><span role="status">{t(language, 'lifecycle.reading.shown', { shown: count, count: total })}</span>
      <button type="button" className="quiet-action" onClick={() => { setQuery(''); search.current?.focus(); }}>{t(language, 'ui.source.clearSearch')}</button></p>}
    {grouped && changed && wide('changed', t(language, 'ui.app.historyChanged'), t(language, 'ui.source.changedHint'))}
    {grouped && whole && wide('all', t(language, 'ui.common.allDocuments'), t(language, 'ui.source.allHint'))}
    {rows.length ? <ul ref={tree} role="tree" tabIndex={0} className="capture-list document-list" aria-label={t(language, grouped ? 'ui.source.featureList' : 'ui.common.artifacts')}
      aria-activedescendant={option(active)} aria-disabled={disabled || undefined} onKeyDown={move}>
      {rows.map(row => <li key={row.key} id={option(row)} role="treeitem" title={row.title || undefined} aria-level={row.level} aria-expanded={row.expanded}
        aria-selected={row.selected ?? false} aria-current={row.current || undefined} aria-busy={row.busy || undefined}
        className={[row.level === 2 && 'nested', row === active && 'active'].filter(Boolean).join(' ') || undefined} onClick={() => choose(row)}>
        <strong>{row.name}</strong>
        {(row.detail || row.mark) && <small>{row.detail}{row.mark && <em>{row.mark}</em>}</small>}
        {row.found && <small className="found">{row.found}</small>}
      </li>)}
    </ul> : <p className="capture-none">{t(language, searching ? 'lifecycle.connection.noMatch' : 'ui.source.noDocuments')}</p>}
  </>;
}
