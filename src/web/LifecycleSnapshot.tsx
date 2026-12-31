import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isProvider, providerNames, type WorkbenchSource } from './ProviderConnection.js';
import { Countdown } from './Countdown.js';
import { ActionIcon, SourceCard } from './SourceCard.js';
import { Hint } from './Hint.js';
import { CaptureItems, itemTitle, itemType, useMatches, type CaptureListHandle, type CaptureView } from './CaptureItems.js';
import {
  blankText, isBlank, isCriteria, isTechnical, itemKey, itemReading, jiraProjectKey, missingFields, observed, projectField, shortKeys,
  readable, sortItems, summarize,
  type CaptureLimits, type CaptureSummary, type Field, type Filter, type Item,
} from './capture-model.js';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t, type MessageKey } from '../core/i18n.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import {
  dependenciesUnread, formatUnproven, inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parentOf, parseSourceSnapshot,
  snapshotText, unprovenFormats, type SourceSnapshotV1,
} from '../core/lifecycle.js';
import type { Language } from '../core/types.js';
import { LimitHint } from './LimitHint.js';

export function LifecycleSnapshot({ language, onRead }: { language: Language; onRead: (snapshot: SourceSnapshotV1) => void }) {
  const active = useRef(true);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [empty, setEmpty] = useState(false);
  const [failure, setFailure] = useState<LifecycleSnapshotError>();
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setEmpty(false);
    setBusy(true);
    setFailure(undefined);
    try {
      if (file.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
      const snapshot = parseSourceSnapshot(text);
      if (!active.current) return;
      if (snapshot.items.length === 0) setEmpty(true);
      else onRead(snapshot);
    } catch (error) {
      setFailure(error instanceof LifecycleSnapshotError ? error : new LifecycleSnapshotError('snapshot-unreadable'));
    } finally { setBusy(false); }
  }

  return <div className="lifecycle-snapshot">
    <p>{t(language, 'lifecycle.localImport')}</p>
    <label>{t(language, 'lifecycle.file')} <input
      type="file" accept=".json,application/json" disabled={busy}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void load(file);
      }}
    /></label>
    {failure && <div className="with-hint"><p role="alert">{t(language, failure.messageKey)}</p><LimitHint language={language} message={failure.messageKey}/></div>}
    {empty && <p role="status">{t(language, 'lifecycle.connection.empty')}</p>}
    <LifecycleCaptureGuide key={language} language={language} />
  </div>;
}

const fieldStates = {
  observed: 'lifecycle.reading.field.observed', absent: 'lifecycle.reading.field.absent',
  unknown: 'lifecycle.reading.field.unknown', unsupported: 'lifecycle.reading.field.unsupported',
  forbidden: 'lifecycle.reading.field.forbidden', 'not-applicable': 'lifecycle.reading.field.not-applicable',
} as const satisfies Record<Field['coverage'], MessageKey>;
const statuses = {
  complete: ['lifecycle.reading.status.complete', 'lifecycle.reading.why.complete'],
  content: ['lifecycle.reading.status.content', 'lifecycle.reading.why.content'],
  incomplete: ['lifecycle.reading.status.incomplete', 'lifecycle.reading.why.incomplete'],
  none: ['lifecycle.reading.status.none', 'lifecycle.reading.why.none'],
} as const satisfies Record<CaptureSummary['status'], [MessageKey, MessageKey]>;

/** What is said about an empty text: in the summary, as the title of its explanation, and in the item. */
const blankNames = {
  body: { gap: 'lifecycle.reading.gap.blankBody', title: 'lifecycle.reading.filter.blankBody', item: 'lifecycle.reading.itemBlankBody' },
  criteria: { gap: 'lifecycle.reading.gap.blankCriteria', title: 'lifecycle.reading.filter.blankCriteria', item: 'lifecycle.reading.itemBlankCriteria' },
  both: { gap: 'lifecycle.reading.gap.blank', title: 'lifecycle.reading.filter.blank', item: 'lifecycle.reading.itemBlank' },
} as const satisfies Record<CaptureSummary['blank'], Record<'gap' | 'title' | 'item', MessageKey>>;

const knownFields: Record<string, MessageKey> = {
  title: 'lifecycle.reading.fieldTitle', body: 'lifecycle.connection.fieldBody', state: 'lifecycle.connection.fieldState',
};
function fieldName(language: Language, field: Field) {
  const known = Object.hasOwn(knownFields, field.id) ? knownFields[field.id] : isCriteria(field.id) ? 'lifecycle.connection.fieldCriteria' : undefined;
  return { name: known ? t(language, known) : projectField(field)?.name ?? field.id, known: Boolean(known) };
}

const narrowQuery = '(max-width: 760px)';
function subscribeNarrow(changed: () => void) {
  const query = window.matchMedia(narrowQuery);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(narrowQuery).matches);

/** The session whose end this view has already announced. */
let announcedExpiry: string | undefined;

/** One line of what is missing: a button when it leads to items, and plain text when there is nothing to open. */
function Gap({ language, text, why, title, onOpen, quiet }: {
  language: Language; text: string; title: string; why?: string; onOpen?: () => void; quiet?: boolean;
}) {
  return <li className={quiet ? 'quiet' : undefined}>
    {onOpen ? <button type="button" onClick={onOpen}>{text}<span aria-hidden="true"> ›</span></button> : <span>{text}</span>}
    {why && <Hint language={language} title={title}>{why}</Hint>}
  </li>;
}

const whyHidden = (withoutRepo?: boolean) => withoutRepo ? 'lifecycle.reading.why.hiddenRepo' : 'lifecycle.reading.why.hidden';

/** Whether the read can be relied on: how much it holds, what it leaves out, and what a person may want to look at. */
function ReadingSummary({ language, summary, github, withoutRepo, onFilter }: {
  language: Language; summary: CaptureSummary; github: boolean; withoutRepo?: boolean; onFilter: (filter: Filter) => void;
}) {
  const { count, total, tooBig, overLimit, notReturned, fieldLimited, leftOut, excluded, extra, format, blank, filters, status } = summary;
  // A filter that keeps every item shows nothing new.
  const open = (filter: Filter) => filters[filter] < count ? () => onFilter(filter) : undefined;
  const size = LIFECYCLE_SNAPSHOT_LIMIT / 1_000_000;
  const gaps: ReactNode[] = [];
  if (tooBig) gaps.push(<Gap key="size" language={language} text={t(language, 'lifecycle.reading.gap.size', { count: tooBig, size })}
    title={t(language, 'lifecycle.reading.title.size', { size })}
    why={t(language, !github ? 'lifecycle.reading.why.sizeSelection' : excluded === undefined ? 'lifecycle.reading.why.sizeProject' : 'lifecycle.reading.why.sizeOpen', { size })}/>);
  if (overLimit) gaps.push(<Gap key="cards" language={language} text={t(language, 'lifecycle.reading.gap.cards', { count: overLimit, limit: LIFECYCLE_ITEM_LIMIT })}
    title={t(language, 'lifecycle.reading.title.cards', { limit: LIFECYCLE_ITEM_LIMIT })} why={t(language, excluded === undefined ? 'lifecycle.reading.why.cards' : 'lifecycle.reading.why.cardsOpen', { limit: LIFECYCLE_ITEM_LIMIT })}/>);
  if (notReturned) gaps.push(<Gap key="returned" language={language} text={t(language, 'lifecycle.reading.gap.returned', { count: notReturned })}
    title={t(language, 'lifecycle.reading.title.returned')} why={t(language, 'lifecycle.reading.why.returned')}/>);
  if (filters.hidden) gaps.push(<Gap key="hidden" language={language} text={t(language, withoutRepo ? 'lifecycle.reading.gap.hiddenRepo' : 'lifecycle.reading.gap.hidden', { count: filters.hidden })}
    title={t(language, 'lifecycle.reading.filter.hidden')} why={t(language, whyHidden(withoutRepo))} onOpen={open('hidden')}/>);
  if (filters.content) gaps.push(<Gap key="content" language={language} text={t(language, 'lifecycle.reading.gap.content', { count: filters.content })}
    title={t(language, 'lifecycle.reading.filter.content')} why={t(language, 'lifecycle.reading.why.missing')} onOpen={open('content')}/>);
  if (filters.unread) gaps.push(<Gap key="unread" language={language} text={t(language, 'lifecycle.reading.gap.unread', { count: filters.unread })}
    title={t(language, 'lifecycle.reading.filter.unread')} onOpen={open('unread')}/>);
  if (fieldLimited) gaps.push(<Gap key="fields" language={language} text={t(language, 'lifecycle.reading.gap.fields')}
    title={t(language, 'lifecycle.reading.title.fields')} why={t(language, 'lifecycle.reading.why.fields')}/>);
  if (leftOut) gaps.push(<Gap key="recorded" language={language} text={t(language, 'lifecycle.reading.gap.recorded')}
    title={t(language, 'lifecycle.reading.status.incomplete')} why={t(language, 'lifecycle.reading.why.recorded')}/>);
  if (status === 'incomplete' && !gaps.length) gaps.push(<Gap key="other" language={language} text={t(language, 'lifecycle.reading.gap.other')}
    title={t(language, 'lifecycle.reading.status.incomplete')} why={t(language, 'lifecycle.reading.why.other')}/>);
  if (extra) gaps.push(<Gap key="extra" quiet language={language} text={t(language, 'lifecycle.reading.gap.extra', { count: extra })}
    title={t(language, 'lifecycle.reading.title.extra')} why={t(language, 'lifecycle.reading.why.extra')}/>);
  if (format) gaps.push(<Gap key="format" quiet language={language} text={t(language, 'lifecycle.reading.gap.format', { count: format })}
    title={t(language, 'lifecycle.reading.title.format')} why={t(language, 'lifecycle.reading.why.format')}/>);
  const noun = total === undefined ? 'lifecycle.reading.headline.items' : github ? 'lifecycle.reading.headline.cards' : 'lifecycle.reading.headline.selected';
  return <section className="reading-summary" aria-labelledby="reading-heading">
    <header><h2 id="reading-heading">{t(language, noun, { count, total: total ?? count })}</h2>
      <span className={'coverage ' + status}>{t(language, statuses[status][0])}</span></header>
    {gaps.length > 0 && <><h3>{t(language, 'lifecycle.reading.missing')}</h3><ul className="reading-gaps">{gaps}</ul></>}
    {Boolean(excluded) && <p className="fine">{t(language, 'lifecycle.reading.excluded', { count: excluded! })}</p>}
    {filters.blank > 0 && <><h3>{t(language, 'lifecycle.reading.review')}</h3><ul className="reading-gaps">
      <Gap language={language} text={t(language, blankNames[blank].gap, { count: filters.blank })}
        title={t(language, blankNames[blank].title)} why={t(language, 'lifecycle.reading.why.blank')} onOpen={open('blank')}/></ul></>}
  </section>;
}

function ItemDetail({ language, item, items, withoutRepo, onOpen, headingRef }: {
  language: Language; item: Item; items: Item[]; withoutRepo?: boolean; onOpen: (id: string) => void; headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reading = itemReading(item);
  const missing = missingFields(item).filter(field => field.id !== 'content-id');
  const related = (ids: string[]) => ids.map((id, index) => {
    const target = items.find(entry => entry.id === id);
    return <span key={id}>{index > 0 && ', '}{target ? <button type="button" className="quiet-action" onClick={() => onOpen(id)}>{itemTitle(language, target)}</button> : id}</span>;
  });
  const parent = parentOf(item);
  // What a person wrote comes first; identifiers and other provider data follow.
  const rank = (field: Field) => field.id === 'body' || isCriteria(field.id) ? 0 : field.id === 'state' ? 1 : isTechnical(field.id) ? 3 : 2;
  const fields = item.fields.filter(field => field.id !== 'title' && field.id !== 'parent-project-item' &&
    !dependenciesUnread(field) && !formatUnproven(field, item)).sort((a, b) => rank(a) - rank(b));
  const main = fields.filter(field => rank(field) < 3);
  const technical = fields.filter(field => rank(field) === 3);
  const row = (field: Field) => {
    const { name, known } = fieldName(language, field);
    const value = field.coverage === 'observed' ? projectField(field)?.value ?? readable(field.evidence) : undefined;
    const prose = !(field.id === 'state' || projectField(field) || isTechnical(field.id));
    return <li key={field.id}>
      <div><strong>{name}</strong>{known && <code className="fine">{field.id}</code>}
        {!prose && value !== undefined && <span className="field-value">{value}</span>}
        <span className={'coverage ' + field.coverage}>{t(language, fieldStates[field.coverage])}</span></div>
      {prose && value !== undefined && <blockquote>{value}</blockquote>}
    </li>;
  };
  return <section className="capture-item" aria-labelledby="capture-item-heading">
    <h2 id="capture-item-heading" ref={headingRef} tabIndex={-1}>{itemTitle(language, item)}</h2>
    <p className="fine">{[itemKey(item) ?? item.id, itemType(language, item)].filter(Boolean).join(' · ')}</p>
    {reading === 'hidden' && <p className="item-note">{t(language, 'lifecycle.reading.itemHidden')}
      <Hint language={language} title={t(language, 'lifecycle.reading.filter.hidden')}>{t(language, whyHidden(withoutRepo))}</Hint></p>}
    {reading === 'content' && <p className="item-note">{t(language, 'lifecycle.reading.itemMissing', { fields: missing.map(field => fieldName(language, field).name).join(', ') })}
      <Hint language={language} title={t(language, 'lifecycle.reading.filter.content')}>{t(language, 'lifecycle.reading.why.missing')}</Hint></p>}
    {reading === 'extra' && <p className="item-note quiet">{t(language, 'lifecycle.reading.itemExtra')}
      <Hint language={language} title={t(language, 'lifecycle.reading.title.extra')}>{t(language, 'lifecycle.reading.why.extra')}</Hint></p>}
    {unprovenFormats(item).map(id => <p key={id} className="item-note quiet">
      {t(language, 'lifecycle.format-unproven', { field: fieldName(language, item.fields.find(field => field.id === id)!).name })}</p>)}
    {item.fields.some(dependenciesUnread) && <p className="item-note quiet">{t(language, 'lifecycle.dependencies-unread')}</p>}
    {isBlank(item) && <p className="item-note quiet">{t(language, blankNames[blankText([item])].item)}</p>}
    {parent.coverage === 'observed' && <p className="fine">{t(language, 'lifecycle.reading.partOf')} {related([parent.id])}</p>}
    {item.dependencies.length > 0 && <p className="fine">{t(language, 'lifecycle.connection.dependsOn')} {related(item.dependencies)}</p>}
    {main.length > 0 && <>
      <h3>{t(language, 'lifecycle.connection.fields')} <Hint language={language} title={t(language, 'lifecycle.reading.title.fieldStates')}>{t(language, 'lifecycle.reading.why.fieldStates')}</Hint></h3>
      <ul className="capture-fields">{main.map(row)}</ul></>}
    {technical.length > 0 && <details className="capture-technical"><summary>{t(language, 'lifecycle.reading.technical')}</summary>
      <ul className="capture-fields">{technical.map(row)}</ul></details>}
  </section>;
}

export function SnapshotEvidence({ snapshot, language, imported, limits, account, project, source, expiresAt, refreshing, onRefresh, onChangeSource, onClose, headingRef }: {
  snapshot: SourceSnapshotV1;
  language: Language;
  imported: boolean;
  limits?: CaptureLimits;
  account: string | null;
  /** The name a person knows the project by. The capture records only its identifiers. */
  project?: string;
  source: WorkbenchSource;
  /** When the provider session that read this capture ends; undefined once it has ended or for an imported file. */
  expiresAt?: string;
  /** The provider is being read again. What is shown is still the previous read. */
  refreshing?: boolean;
  onRefresh: () => void;
  onChangeSource: () => void;
  onClose: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const narrow = useNarrow();
  const [view, setView] = useState<CaptureView>({ query: '' });
  const [chosen, setChosen] = useState<string>();
  // On a narrow window the list and the detail take turns.
  const [detail, setDetail] = useState(false);
  const root = useRef<HTMLElement>(null);
  const list = useRef<CaptureListHandle>(null);
  const itemHeading = useRef<HTMLHeadingElement>(null);
  const summaryHeading = useRef<HTMLHeadingElement>(null);
  const listScroll = useRef(0);
  const items = useMemo(() => sortItems(snapshot.items), [snapshot]);
  const keys = useMemo(() => shortKeys(snapshot.items), [snapshot]);
  const summary = useMemo(() => summarize(snapshot, limits), [snapshot, limits]);
  const matches = useMatches(items, view);
  const item = items.find(entry => entry.id === chosen);
  const position = matches.findIndex(match => match.item.id === item?.id);
  const listShown = !narrow || !detail;
  const detailShown = !narrow || detail;

  // Said here too: this view, not Sources, is where a person spends the session.
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    if (!expiresAt) return;
    // Once per session, however often this view opens. Not at once: a status that changes as it appears may go unread.
    if (announcedExpiry === expiresAt) return;
    const warn = window.setTimeout(() => { announcedExpiry = expiresAt; setSoon(true); }, Math.max(1000, Date.parse(expiresAt) - Date.now() - 120_000));
    return () => { window.clearTimeout(warn); setSoon(false); };
  }, [expiresAt]);

  // Said once a person stops typing, not at every letter.
  const [announced, setAnnounced] = useState('');
  const narrowed = Boolean(view.query.trim() || view.filter);
  useEffect(() => {
    const timer = window.setTimeout(() => setAnnounced(!narrowed ? '' : matches.length
      ? t(language, 'lifecycle.reading.shown', { shown: matches.length, count: items.length }) : t(language, 'lifecycle.connection.noMatch')), 600);
    return () => window.clearTimeout(timer);
  }, [narrowed, matches, items, language]);

  /** Another item starts at its top, also when the last one was read to its end. */
  function toTop() {
    if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView({ block: 'start' });
  }
  function show(id?: string) { setChosen(id); toTop(); }
  function open(id?: string) {
    if (listShown) listScroll.current = window.scrollY;
    flushSync(() => { setChosen(id); setDetail(true); });
    toTop();
    (id === undefined ? summaryHeading : itemHeading).current?.focus({ preventScroll: true });
  }
  function toList() {
    flushSync(() => setDetail(false));
    if (narrow) window.scrollTo(0, listScroll.current);
    list.current?.focus();
  }
  function filterBy(filter: Filter) {
    listScroll.current = 0;
    flushSync(() => setView({ query: '', filter }));
    toList();
  }

  const provider = (providerNames as Record<string, string>)[snapshot.source.provider] ?? snapshot.source.provider;
  const tenant = /^https:\/\/([^./]+)\.(?:visualstudio\.com|atlassian\.net)$/.exec(snapshot.source.origin)?.[1];
  const live = isProvider(source);
  const openOnly = snapshot.source.provider === 'github-projects' && snapshot.scope.endsWith(' is:open');
  const scopeText = openOnly ? snapshot.scope.slice(0, -' is:open'.length) + ' · ' + t(language, 'lifecycle.connection.openOnly')
    : snapshot.scope === snapshot.source.projectId ? jiraProjectKey(snapshot) ?? snapshot.scope : snapshot.scope;
  const scope = (live ? '' : provider + ' · ') + (tenant ? tenant + ' › ' : '') + scopeText;
  // An Azure area path already starts with the project.
  const title = project && project !== scopeText && !snapshot.scope.startsWith(project) ? project : undefined;
  const [statusName, statusWhy] = statuses[summary.status];
  // "Other provider data is missing" is not true when the only gap is the proof of a format.
  const why = summary.status === 'content' && !summary.extra ? 'lifecycle.reading.why.contentFormat' : statusWhy;
  const amount = summary.total === undefined ? t(language, 'ui.source.items', { count: summary.count })
    : t(language, 'lifecycle.reading.shown', { shown: summary.count, count: summary.total });
  const Title = narrow ? 'h1' : 'h2';
  const step = (by: number) => { const next = matches[position + by]; if (next) show(next.item.id); };
  return <section className="capture-workspace" ref={root}>
    <p role="status" className="sr-only">{t(language, refreshing ? 'ui.source.refreshing' : soon ? 'lifecycle.connection.expiresSoon' : 'lifecycle.loaded')}</p>
    <p role="status" className="sr-only">{announced}</p>
    {listShown && <aside className="source-panel capture-items"><div className="capture-items-body">
      <div className="panel-header"><Title className="panel-title" tabIndex={-1} ref={narrow ? headingRef : undefined}>{t(language, 'lifecycle.connection.captureItems')}</Title></div>
      <SourceCard language={language} source={source} name={live ? provider : t(language, 'ui.source.importedSnapshot')}
        status={live ? 'readOnly' : 'offline'} onChange={onChangeSource} facts={[
          { icon: 'scope', text: title ? <><strong>{title}</strong>{' '}<small>{scope}</small></> : scope },
          !live && { icon: 'clock', text: t(language, 'ui.source.capturedOn', { at: new Date(snapshot.capturedAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) }) },
          { icon: 'items', text: <span className="with-hint"><span>{amount} · {t(language, statusName)}</span><Hint language={language} title={t(language, statusName)}>{t(language, why)}</Hint></span> },
          live && { icon: 'account', text: expiresAt ? <>{account ? account + ' · ' : ''}<Countdown expiresAt={expiresAt}>{time => t(language, 'ui.source.sessionLeft', { time })}</Countdown></>
            : t(language, 'ui.source.sessionExpired') },
        ]}>
        {!live ? <button type="button" onClick={onClose}>{t(language, 'lifecycle.clear')}</button>
          : expiresAt ? // It stays focusable, so a person who pressed it with the keyboard does not lose their place.
            <button type="button" className={refreshing ? 'refreshing' : undefined} aria-disabled={refreshing || undefined} onClick={() => { if (!refreshing) onRefresh(); }}>
              <ActionIcon name="reload"/>{t(language, refreshing ? 'ui.source.refreshing' : 'ui.source.refresh')}</button>
            : <button type="button" onClick={onChangeSource}>{t(language, 'ui.source.reconnect')}</button>}
        {live && <button type="button" className="quiet-action" onClick={onClose}>{t(language, 'lifecycle.connection.resumePrevious')}</button>}
      </SourceCard>
      <CaptureItems ref={list} language={language} items={items} matches={matches} keys={keys} view={view} onView={setView} summary={summary}
        selected={item?.id} follow={!narrow} onSelect={show} onOpen={open} onSummary={() => narrow ? open() : show()}/>
    </div></aside>}
    {detailShown && <main className="analysis">
      {narrow && <nav className="capture-steps" aria-label={t(language, 'lifecycle.reading.browse')}>
        <button type="button" onClick={toList}><span aria-hidden="true">‹ </span>{t(language, 'lifecycle.reading.list')}</button>
        {item && position >= 0 && <>
          <button type="button" aria-disabled={position === 0} onClick={() => step(-1)} aria-label={t(language, 'lifecycle.reading.previous')}><span aria-hidden="true">‹</span></button>
          <span role="status">{t(language, 'lifecycle.reading.shown', { shown: position + 1, count: matches.length })}</span>
          <button type="button" aria-disabled={position === matches.length - 1} onClick={() => step(1)} aria-label={t(language, 'lifecycle.reading.next')}><span aria-hidden="true">›</span></button></>}
      </nav>}
      <div className="page-heading"><h1 className="panel-title" tabIndex={-1} ref={element => {
        summaryHeading.current = element;
        if (typeof headingRef === 'function') headingRef(element); else if (headingRef) headingRef.current = element;
      }}>{t(language, 'lifecycle.connection.captureEvidence')}</h1>
        <span className="pill">{t(language, 'lifecycle.connection.readOnlyLabel')}</span></div>
      {item ? <ItemDetail key={item.id} withoutRepo={limits?.withoutRepo} language={language} item={item} items={items} onOpen={open} headingRef={itemHeading}/> : <>
        <ReadingSummary withoutRepo={limits?.withoutRepo} language={language} summary={summary} github={snapshot.source.provider === 'github-projects'} onFilter={filterBy}/>
        <section className="provenance" aria-labelledby="provenance-heading">
          <h2 id="provenance-heading">{t(language, 'lifecycle.connection.provenance')}</h2>
          <dl>
            <div><dt>{t(language, 'lifecycle.connection.provider')}</dt><dd>{provider}<small>{snapshot.source.origin}</small></dd></div>
            <div><dt>{t(language, 'lifecycle.connection.scope')}</dt><dd>{title && <>{title}<br/></>}{scopeText}{scopeText !== snapshot.source.projectId && <small>{snapshot.source.projectId}</small>}</dd></div>
            {account && <div><dt>{t(language, 'lifecycle.connection.account')}</dt><dd>{account}</dd></div>}
            <div><dt>{t(language, 'lifecycle.connection.capturedAt')}</dt><dd>{new Date(snapshot.capturedAt).toLocaleString(language)}</dd></div>
            <div><dt>{t(language, 'lifecycle.connection.revision')}</dt><dd><code title={snapshot.revision.value}>{snapshot.revision.value.slice(0, 12)}</code></dd></div>
          </dl>
        </section>
      </>}
      <details className="capture-raw">
        <summary>{t(language, 'lifecycle.connection.rawEvidence')}</summary>
        <p className="fine">{t(language, 'lifecycle.reading.rawTerms')}</p>
        <pre>{snapshotText(inspectSourceSnapshot(snapshot, item?.id), language, imported)}</pre>
      </details>
    </main>}
  </section>;
}
