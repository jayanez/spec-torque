import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isProvider, providerNames, type WorkbenchSource } from './ProviderConnection.js';
import { Countdown } from './Countdown.js';
import { ActionIcon, SourceCard } from './SourceCard.js';
import { StrokeIcon } from './SourcesPage.js';
import { Hint } from './Hint.js';
import { CaptureItems, fieldName, itemNames, itemType, useMatches, type CaptureListHandle, type CaptureView } from './CaptureItems.js';
import {
  fieldIdentifier, outsideName, isCriteria, isTechnical, itemKey, itemReading, jiraProjectKey, observed, projectField, shortKeys,
  readable, relationGaps, sameGap, sortItems, treeOrder, summarize,
  type CaptureLimits, type CaptureSummary, type Field, type Filter, type Item, type RelationGap,
} from './capture-model.js';
import { REPRO_STEPS } from '../core/lifecycle-provider.js';
import type { TypeMapping } from '../core/lifecycle-kinds.js';
import { captureTypeRows, sameMappings } from './selector-model.js';
import { TypeMapper } from './TypeMapper.js';
import { AssessmentPanel, type AssessSession, type CaptureTab } from './AssessmentPanel.js';
import type { Files } from './assess-model.js';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t, type MessageKey } from '../core/i18n.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import { projectFieldsUnread, PROJECT_FIELDS_FIELD,
  dependenciesUnread, formatUnproven, inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parentOf, parseSourceSnapshot,
  snapshotText, unprovenFormat, type SourceSnapshotV1,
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

/** What is said of a value that was not read as text. One that was read carries no label. */
const fieldStates = {
  absent: 'lifecycle.reading.field.absent', unknown: 'lifecycle.reading.field.unknown', unsupported: 'lifecycle.reading.field.unsupported',
  forbidden: 'lifecycle.reading.field.forbidden', 'not-applicable': 'lifecycle.reading.field.not-applicable',
} as const satisfies Record<Exclude<Field['coverage'], 'observed'>, MessageKey>;
/** Only these, and a text whose format is not proven, are marked, and their card says why. */
const causes: Partial<Record<Field['coverage'], MessageKey>> = {
  unknown: 'lifecycle.reading.cause.unknown', unsupported: 'lifecycle.reading.cause.unsupported', forbidden: 'lifecycle.reading.cause.forbidden',
};
const identifierKinds = {
  azure: 'lifecycle.reading.identifier.azure', jira: 'lifecycle.reading.identifier.jira', github: 'lifecycle.reading.identifier.github',
  spectorque: 'lifecycle.reading.identifier.spectorque', unknown: 'lifecycle.reading.identifier.unknown',
} as const satisfies Record<ReturnType<typeof fieldIdentifier>['source'], MessageKey>;
const statuses = {
  complete: ['lifecycle.reading.status.complete', 'lifecycle.reading.why.complete'],
  content: ['lifecycle.reading.status.content', 'lifecycle.reading.why.content'],
  incomplete: ['lifecycle.reading.status.incomplete', 'lifecycle.reading.why.incomplete'],
  none: ['lifecycle.reading.status.none', 'lifecycle.reading.why.none'],
} as const satisfies Record<CaptureSummary['status'], [MessageKey, MessageKey]>;

/** What is said about an empty text: in the summary, and as the title of its explanation. */
const blankNames = {
  body: { gap: 'lifecycle.reading.gap.blankBody', title: 'lifecycle.reading.filter.blankBody' },
  criteria: { gap: 'lifecycle.reading.gap.blankCriteria', title: 'lifecycle.reading.filter.blankCriteria' },
  both: { gap: 'lifecycle.reading.gap.blank', title: 'lifecycle.reading.filter.blank' },
} as const satisfies Record<CaptureSummary['blank'], Record<'gap' | 'title', MessageKey>>;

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
function ReadingSummary({ language, summary, github, withoutRepo, onFilter, types, typesUnread, typed }: {
  language: Language; summary: CaptureSummary; github: boolean; withoutRepo?: boolean; onFilter: (filter: Filter) => void;
  /** What was not read for its type, and whether that is all that was left out. */
  types?: (title: 'h3' | 'h4') => ReactNode; typesUnread: boolean; typed: boolean;
}) {
  const { count, total, tooBig, overLimit, notReturned, fieldLimited, leftOut, excluded, extra, format, blank, filters, relations, status } = summary;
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
  if (leftOut && !typed) gaps.push(<Gap key="recorded" language={language} text={t(language, 'lifecycle.reading.gap.recorded')}
    title={t(language, 'lifecycle.reading.status.incomplete')} why={t(language, 'lifecycle.reading.why.recorded')}/>);
  if (status === 'incomplete' && !gaps.length && !typesUnread) gaps.push(<Gap key="other" language={language} text={t(language, 'lifecycle.reading.gap.other')}
    title={t(language, 'lifecycle.reading.status.incomplete')} why={t(language, 'lifecycle.reading.why.other')}/>);
  if (extra) gaps.push(<Gap key="extra" quiet language={language} text={t(language, 'lifecycle.reading.gap.extra', { count: extra })}
    title={t(language, 'lifecycle.reading.title.extra')} why={t(language, 'lifecycle.reading.why.extra')}/>);
  if (format) gaps.push(<Gap key="format" quiet language={language} text={t(language, 'lifecycle.reading.gap.format', { count: format })}
    title={t(language, 'lifecycle.reading.title.format')} why={t(language, 'lifecycle.reading.why.format')}/>);
  if (summary.projectFields) {
    const text = t(language, 'lifecycle.reading.allItems.projectFields');
    gaps.push(<Gap key="projectFields" quiet language={language} text={text} title={text} why={t(language, 'lifecycle.reading.cause.unknown')}/>);
  }
  for (const { relation, coverage } of relations) {
    const text = t(language, sharedGaps[relation][coverage]!);
    gaps.push(<Gap key={relation} quiet language={language} text={text} title={text} why={t(language, relationCauses[coverage])}/>);
  }
  const noun = total === undefined ? 'lifecycle.reading.headline.items' : github ? 'lifecycle.reading.headline.cards' : 'lifecycle.reading.headline.selected';
  return <section className="reading-summary" aria-labelledby="reading-heading">
    <header><h2 id="reading-heading">{t(language, noun, { count, total: total ?? count })}</h2>
      <span className={'coverage ' + status}>{t(language, statuses[status][0])}</span></header>
    {gaps.length > 0 && <><h3>{t(language, 'lifecycle.reading.missing')}</h3><ul className="reading-gaps">{gaps}</ul></>}
    {/* Under "What is missing" when some are; when they are all that is, their heading is the only one. */}
    {types?.(gaps.length && typesUnread ? 'h4' : 'h3')}
    {Boolean(excluded) && <p className="fine">{t(language, 'lifecycle.reading.excluded', { count: excluded! })}</p>}
    {filters.blank > 0 && <><h3>{t(language, 'lifecycle.reading.review')}</h3><ul className="reading-gaps">
      <Gap language={language} text={t(language, blankNames[blank].gap, { count: filters.blank })}
        title={t(language, blankNames[blank].title)} why={t(language, 'lifecycle.reading.why.blank')} onOpen={open('blank')}/></ul></>}
  </section>;
}

/** An identifier of the underlying model, in the card that says what it is. */
const Identified = ({ kind, value }: { kind: string; value: string }) => <span>{kind}: <code>{value}</code></span>;

const relationNames = {
  dependencies: 'lifecycle.reading.relations.dependencies', parent: 'lifecycle.reading.relations.parent', links: 'lifecycle.reading.relations.links',
} as const satisfies Record<RelationGap['relation'], MessageKey>;
/** A gap that every item shares, as the summary says it. */
const sharedGaps: Record<RelationGap['relation'], Partial<Record<RelationGap['coverage'], MessageKey>>> = {
  dependencies: { unknown: 'lifecycle.reading.allItems.dependencies.unknown', forbidden: 'lifecycle.reading.allItems.dependencies.forbidden' },
  parent: { unknown: 'lifecycle.reading.allItems.parent.unknown', forbidden: 'lifecycle.reading.allItems.parent.forbidden' },
  links: { unknown: 'lifecycle.reading.allItems.links.unknown', partial: 'lifecycle.reading.allItems.links.partial' },
};
const relationCauses = {
  unknown: 'lifecycle.reading.relationCause.unknown', forbidden: 'lifecycle.reading.cause.forbidden', partial: 'lifecycle.reading.relationCause.partial',
} as const satisfies Record<RelationGap['coverage'], MessageKey>;

/** One line for what of the relations of an item was not read. A relation read in part is never called unread. */
function relationLine(language: Language, gaps: RelationGap[]) {
  const name = ({ relation, coverage }: RelationGap) => coverage !== 'forbidden' ? t(language, relationNames[relation])
    : t(language, 'lifecycle.reading.relations.forbidden', { name: t(language, relationNames[relation]) });
  const unread = gaps.filter(gap => gap.coverage !== 'partial').map(name).join(', ');
  const part = gaps.filter(gap => gap.coverage === 'partial').map(name).join(', ');
  if (!part) return t(language, 'lifecycle.reading.relations.notRead', { list: unread });
  return unread ? t(language, 'lifecycle.reading.relations.both', { list: unread, part }) : t(language, 'lifecycle.reading.relations.inPart', { list: part });
}

/** What a project is called when the capture holds only its identifier. */
const unnamedProjects = {
  'azure-devops': 'lifecycle.reading.unnamedProject.azure-devops', 'jira-cloud': 'lifecycle.reading.unnamedProject.jira-cloud',
  'github-projects': 'lifecycle.reading.unnamedProject.github-projects',
} as const satisfies Record<SourceSnapshotV1['source']['provider'], MessageKey>;

const WarningIcon = () => <StrokeIcon path="M12 4 2.5 20h19L12 4m0 6v4.5m0 2.5v.5" size={15}/>;

const typesLeftOut = (unread: SourceSnapshotV1['unread']) =>
  (unread ?? []).flatMap(entry => entry.reason === 'type-not-mapped' && entry.type ? [{ type: entry.type, count: entry.count }] : []);

/** The types that a read did not include. In a live session a person says how to read them, and reads again. */
function TypesNotRead({ language, items, unread, applied, busy, title, onRead }: {
  language: Language; title: 'h3' | 'h4'; items: Item[]; unread: SourceSnapshotV1['unread']; applied: TypeMapping[]; busy?: boolean; onRead?: (types: TypeMapping[]) => void;
}) {
  const [mappings, setMappings] = useState(applied);
  const rows = captureTypeRows(items, typesLeftOut(unread), mappings, Boolean(onRead), applied);
  const changed = !sameMappings(mappings, applied);
  if (!rows.length) return null;
  return <div className="types-not-read">
    <TypeMapper language={language} rows={rows} mappings={mappings} disabled={busy} title={title} onChange={onRead && setMappings}/>
    {onRead && changed && <button type="button" className="primary" disabled={busy} onClick={() => onRead(mappings)}>{t(language, 'lifecycle.connection.readAgain')}</button>}
  </div>;
}

function ItemDetail({ language, provider, item, items, names, unreadKeys, shared, sharedProjectFields, withoutRepo, onOpen, headingRef }: {
  language: Language; provider: string; item: Item; items: Item[]; names: Map<string, string>;
  /** The keys of the items that were not read, where their identifiers say nothing to a person. */
  unreadKeys: Map<string, string>; shared: RelationGap[]; sharedProjectFields: boolean; withoutRepo?: boolean; onOpen: (id: string) => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reading = itemReading(item);
  const parent = parentOf(item);
  const gaps = relationGaps(item);
  const here = gaps.filter(gap => !shared.some(sameGap(gap)));
  // Items that the capture cannot name are numbered, so two of them never look alike.
  const unnamed = [...new Set([...(parent.coverage === 'observed' ? [parent.id] : []), ...item.dependencies])]
    .filter(id => !unreadKeys.has(id) && !outsideName(provider, id) && !items.some(entry => entry.id === id));
  const outside = (id: string) => unreadKeys.get(id) ?? outsideName(provider, id) ?? <Hint language={language} title={outsideLabel(id)}
    label={<span className="field-name">{outsideLabel(id)}</span>}>
    <Identified kind={t(language, 'lifecycle.reading.identifier.unknownItem')} value={id}/></Hint>;
  const outsideLabel = (id: string) => unnamed.length > 1 ? t(language, 'lifecycle.reading.outsideNumbered', { number: unnamed.indexOf(id) + 1 })
    : t(language, 'lifecycle.reading.outside');
  const related = (ids: string[]) => ids.map((id, index) => {
    const target = items.find(entry => entry.id === id);
    return <span key={id}>{index > 0 && ', '}{target ? <button type="button" className="quiet-action" onClick={() => onOpen(id)}>{names.get(id)}</button> : outside(id)}</span>;
  });
  /** What the mark of a field says, and why. */
  const mark = (field: Field) => {
    if (unprovenFormat(item, field.id)) return { state: t(language, 'lifecycle.reading.field.format'), cause: t(language, 'lifecycle.reading.cause.format') };
    const cause = causes[field.coverage];
    return { state: field.coverage === 'observed' ? undefined : t(language, fieldStates[field.coverage]), cause: cause && t(language, cause) };
  };
  // What a person wrote comes first; identifiers and other provider data follow.
  const rank = (field: Field) => field.id === 'body' ? 0 : field.id === REPRO_STEPS ? .3 : isCriteria(field.id) ? .6 : field.id === 'state' ? 1 : isTechnical(field.id) ? 3 : 2;
  // The title and the parent are shown above, unless there is something to say about them.
  const fields = item.fields.filter(field => (field.id !== 'title' && field.id !== 'parent-project-item' || mark(field).cause) &&
    !dependenciesUnread(field) && !formatUnproven(field, item) && !(sharedProjectFields && projectFieldsUnread(field))).sort((a, b) => rank(a) - rank(b));
  const main = fields.filter(field => rank(field) < 3);
  const technical = fields.filter(field => rank(field) === 3);
  // Two fields with one label are told apart by where each comes from: in a GitHub card, its content or the Project.
  const card = observed(item, 'project-item-type');
  const origin = (field: Field) => {
    if (provider !== 'github-projects') return undefined;
    if (field.id.startsWith('project-field:')) return t(language, 'lifecycle.reading.originProject');
    if (fieldIdentifier(provider, field.id).source !== 'spectorque') return undefined;
    return card === undefined ? t(language, 'lifecycle.reading.card') : itemType(language, item);
  };
  const twins = new Map<string, Field[]>();
  for (const field of fields) twins.set(fieldName(language, field), [...twins.get(fieldName(language, field)) ?? [], field]);
  const apart = (field: Field) => {
    const name = fieldName(language, field);
    const group = twins.get(name)!;
    if (group.length < 2) return { name };
    const origins = group.map(origin);
    // By number, in the order shown, when the origin does not tell them apart or the fields have no name.
    if (name === t(language, 'lifecycle.reading.unnamedField') || origins.includes(undefined) || new Set(origins).size < group.length) {
      return { name: name + ' ' + (group.indexOf(field) + 1) };
    }
    return { name, from: '· ' + origin(field) };
  };
  const row = (field: Field) => {
    const { name, from } = apart(field);
    const title = [name, from].filter(Boolean).join(' ');
    const { source, value: identifier } = fieldIdentifier(provider, field.id);
    const { state, cause } = mark(field);
    const value = field.coverage === 'observed' ? projectField(field)?.value ?? readable(field.evidence) : undefined;
    // The identifier of the content is data of the provider, so it waits in the card.
    const hidden = field.id === 'content-id';
    const prose = !(field.id === PROJECT_FIELDS_FIELD || field.id === 'title' || field.id === 'state' || projectField(field) || isTechnical(field.id));
    const problem = cause ? ' problem' : '';
    return <li key={field.id}>
      <div><Hint language={language} title={title} name={[title, state].filter(Boolean).join(', ')} label={<>
        {cause && <WarningIcon/>}
        <span className={'field-name field-label' + problem}>{name}</span>
        {from && <>{' '}<span className="field-state">{from}</span></>}
        {state && <>{' '}<span className={'field-state' + problem}>{state}</span></>}</>}>
        <Identified kind={t(language, identifierKinds[source])} value={identifier}/>
        {hidden && value !== undefined && <Identified kind={t(language, 'lifecycle.reading.value')} value={value}/>}
        {cause && <span>{cause}</span>}
      </Hint>
        {!prose && !hidden && value !== undefined && <span className="field-value">{value}</span>}</div>
      {prose && value !== undefined && <blockquote>{value}</blockquote>}
    </li>;
  };
  const flagged = [...new Set(technical.flatMap(field => { const { state, cause } = mark(field); return cause ? [state!] : []; }))];
  const key = itemKey(item, provider);
  const type = itemType(language, item);
  return <section className="capture-item" aria-labelledby="capture-item-heading">
    <h2 id="capture-item-heading" ref={headingRef} tabIndex={-1}>{names.get(item.id)}</h2>
    {key ? <p className="fine">{[key, type].filter(Boolean).join(' · ')}</p>
      : <p className="fine"><Hint language={language} title={type ?? t(language, 'lifecycle.reading.card')}
        label={<span className="field-name">{type ?? t(language, 'lifecycle.reading.card')}</span>}>
        <Identified kind={t(language, 'lifecycle.reading.identifier.unknownItem')} value={item.id}/></Hint></p>}
    {reading === 'hidden' && <p className="item-note">{t(language, 'lifecycle.reading.itemHidden')}
      <Hint language={language} title={t(language, 'lifecycle.reading.filter.hidden')}>{t(language, whyHidden(withoutRepo))}</Hint></p>}
    {/* The general note is for what nothing else says. */}
    {reading === 'extra' && <p className="item-note quiet">{t(language, 'lifecycle.reading.itemExtra')}
      <Hint language={language} title={t(language, 'lifecycle.reading.title.extra')}>{t(language, 'lifecycle.reading.why.extra')}</Hint></p>}
    {here.length > 0 && <p className="item-note relations"><WarningIcon/> {relationLine(language, here)}</p>}
    {parent.coverage === 'observed' && <p className="fine">{t(language, 'lifecycle.reading.partOf')} {related([parent.id])}</p>}
    {item.dependencies.length > 0 && <p className="fine">{t(language, 'lifecycle.connection.dependsOn')} {related(item.dependencies)}</p>}
    {main.length > 0 && <>
      <h3>{t(language, 'lifecycle.connection.fields')} <Hint language={language} title={t(language, 'lifecycle.reading.title.fieldStates')}>{t(language, 'lifecycle.reading.why.fieldStates')}</Hint></h3>
      <ul className="capture-fields">{main.map(row)}</ul></>}
    {technical.length > 0 && <details className="capture-technical"><summary>{t(language, 'lifecycle.reading.technical')}
      {flagged.length > 0 && <>{' '}<span className="technical-mark"><WarningIcon/> {flagged.join(', ')}</span></>}</summary>
      <ul className="capture-fields">{technical.map(row)}</ul></details>}
  </section>;
}

const captureTabs: CaptureTab[] = ['evidence', 'assessment'];
/** The two views of a capture, as tabs: the arrows move between them. */
function CaptureTabs({ language, tab, panelShown, onTab }: { language: Language; tab: CaptureTab; panelShown: boolean; onTab: (tab: CaptureTab) => void }) {
  function move(event: React.KeyboardEvent) {
    const next = event.key === 'Home' ? captureTabs[0] : event.key === 'End' ? captureTabs[1]
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? captureTabs[1 - captureTabs.indexOf(tab)] : undefined;
    if (!next) return;
    event.preventDefault();
    flushSync(() => onTab(next));
    document.getElementById('capture-tab-' + next)?.focus();
  }
  return <div className="capture-tabs"><div className="work-tabs" role="tablist" aria-label={t(language, 'lifecycle.assessView.tabs')} onKeyDown={move}>
    {captureTabs.map(name => <button key={name} type="button" role="tab" className={tab === name ? 'active' : ''} id={'capture-tab-' + name} aria-selected={tab === name}
      aria-controls={tab === name && panelShown ? 'capture-panel-' + name : undefined} tabIndex={tab === name ? 0 : -1} onClick={() => onTab(name)}>
      {t(language, name === 'evidence' ? 'lifecycle.assessView.evidence' : 'lifecycle.assessView.assessment')}</button>)}
  </div><span className="pill">{t(language, 'lifecycle.connection.readOnlyLabel')}</span></div>;
}

export function SnapshotEvidence({ assessment, files, repositoryOpen, snapshot, language, imported, limits, account, project, source, expiresAt, refreshing, types, onRefresh, onChangeSource, onClose, headingRef }: {
  snapshot: SourceSnapshotV1;
  language: Language;
  /** The choice and results of the assessment tab, and the documents of the open repository for its plan. */
  assessment: AssessSession;
  files: Files;
  repositoryOpen: boolean;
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
  /** How the types of this read were mapped. */
  types?: TypeMapping[];
  /** Reads the scope again, with another mapping of its types when one is given. */
  onRefresh: (types?: TypeMapping[]) => void;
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
  const rows = useMemo(() => treeOrder(sortItems(snapshot.items), snapshot.unread), [snapshot]);
  const items = useMemo(() => rows.map(row => row.item), [rows]);
  const tree = useMemo(() => new Map(rows.map(row => [row.item.id, row])), [rows]);
  const keys = useMemo(() => shortKeys(snapshot.items, snapshot.source.provider), [snapshot]);
  const summary = useMemo(() => summarize(snapshot, limits), [snapshot, limits]);
  const names = useMemo(() => itemNames(language, items, snapshot.source.provider), [language, items, snapshot]);
  const unreadKeys = useMemo(() => new Map(snapshot.unread?.flatMap(entry => entry.keys ?? []).map(({ id, key }) => [id, key])), [snapshot]);
  const matches = useMatches(items, view);
  const item = items.find(entry => entry.id === chosen);
  const position = matches.findIndex(match => match.item.id === item?.id);
  const [{ tab }, setAssessment] = assessment;
  const assessing = tab === 'assessment';
  const listShown = !narrow || (!assessing && !detail);
  const detailShown = !narrow || detail || assessing;
  const setTab = (next: CaptureTab) => setAssessment(now => ({ ...now, tab: next }));
  const labelOf = useMemo(() => (id: string) => {
    const name = names.get(id) ?? unreadKeys.get(id) ?? t(language, 'lifecycle.reading.outside');
    const key = keys.get(id);
    return key && key !== name ? `${key} ${name}` : name;
  }, [names, keys, unreadKeys, language]);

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
  function show(id?: string) { setChosen(id); setTab('evidence'); toTop(); }
  function open(id?: string) {
    if (listShown) listScroll.current = window.scrollY;
    flushSync(() => { setChosen(id); setDetail(true); setTab('evidence'); });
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
  const recorded = openOnly ? snapshot.scope.slice(0, -' is:open'.length) : snapshot.scope;
  // A scope that is only the identifier of the project has no name to show, unless the items give Jira's key.
  const key = recorded === snapshot.source.projectId ? jiraProjectKey(snapshot) : undefined;
  const unnamed = recorded === snapshot.source.projectId && !key;
  const scopeName = unnamed ? t(language, unnamedProjects[snapshot.source.provider]) : key ?? recorded;
  const openText = openOnly ? ' · ' + t(language, 'lifecycle.connection.openOnly') : '';
  const projectCard = <Hint language={language} title={t(language, 'lifecycle.connection.scope')} label={<span className="field-name">{scopeName}</span>}>
    <Identified kind={t(language, 'lifecycle.reading.identifier.project', { provider })} value={snapshot.source.projectId}/></Hint>;
  const before = (live ? '' : provider + ' · ') + (tenant ? tenant + ' › ' : '');
  const scope = unnamed ? <>{before}{projectCard}{openText}</> : before + scopeName + openText;
  // An Azure area path already starts with the project.
  const title = project && project !== scopeName && !snapshot.scope.startsWith(project) ? project : undefined;
  const [statusName, statusWhy] = statuses[summary.status];
  // "Other provider data is missing" is not true when the only gaps are the proof of a format, or relations that are named.
  const why = summary.status !== 'content' || summary.extra ? statusWhy
    : items.some(entry => entry.fields.some(projectFieldsUnread)) ? 'lifecycle.reading.why.contentNamed'
    : summary.format && !items.some(entry => relationGaps(entry).length) ? 'lifecycle.reading.why.contentFormat' : 'lifecycle.reading.why.contentRelations';
  const amount = summary.total === undefined ? t(language, 'ui.source.items', { count: summary.count })
    : t(language, 'lifecycle.reading.shown', { shown: summary.count, count: summary.total });
  const Title = narrow ? 'h1' : 'h2';
  const capturedAt = new Date(snapshot.capturedAt).toLocaleString(language);
  const step = (by: number) => { const next = matches[position + by]; if (next) show(next.item.id); };
  const heading = (element: HTMLHeadingElement | null) => {
    if (typeof headingRef === 'function') headingRef(element); else if (headingRef) headingRef.current = element;
  };
  return <section className="capture-workspace" ref={root}>
    <p role="status" className="sr-only">{t(language, refreshing ? 'ui.source.refreshing' : soon ? 'lifecycle.connection.expiresSoon' : 'lifecycle.loaded')}</p>
    <p role="status" className="sr-only">{announced}</p>
    <CaptureTabs language={language} tab={tab} panelShown={detailShown} onTab={next => { if (narrow && next === 'evidence') setDetail(false); setTab(next); }}/>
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
      <CaptureItems ref={list} language={language} tree={tree} items={items} names={names} matches={matches} keys={keys} view={view} onView={setView} summary={summary}
        selected={item?.id} follow={!narrow} onSelect={show} onOpen={open} onSummary={() => narrow ? open() : show()}/>
    </div></aside>}
    {assessing && <AssessmentPanel snapshot={snapshot} language={language} session={assessment} files={files} repositoryOpen={repositoryOpen}
      labels={{ items, label: labelOf }} headingRef={heading}/>}
    {detailShown && !assessing && <main className="analysis"><div id="capture-panel-evidence" role="tabpanel" aria-labelledby="capture-tab-evidence">
      {narrow && <nav className="capture-steps" aria-label={t(language, 'lifecycle.reading.browse')}>
        <button type="button" onClick={toList}><span aria-hidden="true">‹ </span>{t(language, 'lifecycle.reading.list')}</button>
        {item && position >= 0 && <>
          <button type="button" aria-disabled={position === 0} onClick={() => step(-1)} aria-label={t(language, 'lifecycle.reading.previous')}><span aria-hidden="true">‹</span></button>
          <span role="status">{t(language, 'lifecycle.reading.shown', { shown: position + 1, count: matches.length })}</span>
          <button type="button" aria-disabled={position === matches.length - 1} onClick={() => step(1)} aria-label={t(language, 'lifecycle.reading.next')}><span aria-hidden="true">›</span></button></>}
      </nav>}
      <h1 className="sr-only" tabIndex={-1} ref={element => {
        summaryHeading.current = element;
        heading(element);
      }}>{t(language, 'lifecycle.connection.captureEvidence')}</h1>
      {item ? <ItemDetail key={item.id} withoutRepo={limits?.withoutRepo} language={language} provider={snapshot.source.provider} item={item} items={items} names={names} unreadKeys={unreadKeys} shared={summary.relations} sharedProjectFields={summary.projectFields} onOpen={open} headingRef={itemHeading}/> : <>
        <ReadingSummary withoutRepo={limits?.withoutRepo} language={language} summary={summary} github={snapshot.source.provider === 'github-projects'} onFilter={filterBy}
          typed={Boolean(snapshot.unread?.every(entry => entry.reason === 'type-not-mapped' && entry.type))}
          typesUnread={typesLeftOut(snapshot.unread).length > 0}
          types={typesLeftOut(snapshot.unread).length || types?.length
            ? title => <TypesNotRead key={snapshot.capturedAt} language={language} items={snapshot.items} unread={snapshot.unread} applied={types ?? []} busy={refreshing}
              title={title} onRead={live && expiresAt ? onRefresh : undefined}/> : undefined}/>
        <section className="provenance" aria-labelledby="provenance-heading">
          <h2 id="provenance-heading">{t(language, 'lifecycle.connection.provenance')}</h2>
          <dl>
            <div><dt>{t(language, 'lifecycle.connection.provider')}</dt><dd>{provider}<small>{snapshot.source.origin}</small></dd></div>
            <div><dt>{t(language, 'lifecycle.connection.scope')}</dt><dd>{title && <>{title}<br/></>}{projectCard}{openText}</dd></div>
            {account && <div><dt>{t(language, 'lifecycle.connection.account')}</dt><dd>{account}</dd></div>}
            <div><dt>{t(language, 'lifecycle.connection.capturedAt')}</dt><dd><Hint language={language} title={t(language, 'lifecycle.connection.revision')}
              name={t(language, 'lifecycle.reading.revisionName', { date: capturedAt })} label={<span className="field-name">{capturedAt}</span>}>
              <Identified kind={snapshot.revision.kind === 'sha256' ? 'SHA-256' : t(language, 'lifecycle.reading.identifier.revision', { provider })}
                value={snapshot.revision.value}/></Hint></dd></div>
          </dl>
        </section>
      </>}
      <details className="capture-raw">
        <summary>{t(language, 'lifecycle.connection.rawEvidence')}</summary>
        <p className="fine">{t(language, 'lifecycle.reading.rawTerms')}</p>
        <pre>{snapshotText(inspectSourceSnapshot(snapshot, item?.id), language, imported)}</pre>
      </details>
    </div></main>}
  </section>;
}
