// The assessment of a capture (#488), beside its evidence: the choice of feature, its result and the original passage of
// each line that it cites. It runs in the browser: nothing is sent, and no provider text is stored.
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { t, type MessageKey, type Params } from '../core/i18n.js';
import { FeatureLimitError } from '../core/lifecycle-assessment.js';
import { captureNotes, assessmentGaps, citations, featureLimitMessage, FILE_FORM_PRACTICES, groupFindings, lifecycleReports } from '../core/lifecycle-report.js';
import { defaultProfile, LifecycleChoiceError } from '../core/lifecycle-defaults.js';
import { notEvaluatedList } from '../core/lifecycle-review.js';
import { LifecycleProfileError, parseSourceProfile, requireMatchingSource, type SourceProfileV1 } from '../core/lifecycle-profile.js';
import { presentation } from '../core/presentation.js';
import { LifecycleSnapshotError, LIFECYCLE_SNAPSHOT_LIMIT, visibleControls, type SourceSnapshotV1 } from '../core/lifecycle.js';
import type { Assessment, Language } from '../core/types.js';
import { captureLabels, chooseFeature, choiceSignature, composeProfile, featureIds, passageOf, placeOf, runAssessment, sameCapture, toggledItems,
  type Edit, type Edits, type Files, type Passage, type Run } from './assess-model.js';
import { FindingRow, PracticeList, ScoreOverview } from './AssessmentViews.js';
import { fieldName } from './CaptureItems.js';
import { itemReading } from './capture-model.js';
import { download } from './api.js';
import { Hint } from './Hint.js';

export type CaptureTab = 'evidence' | 'assessment';
export interface AssessState {
  /** The capture that the choice belongs to. Another one starts again. */
  key: string; tab: CaptureTab; feature?: string; edits: Edits; opened?: SourceProfileV1;
  /** By feature. */
  runs: Readonly<Record<string, Run>>; failures: Readonly<Record<string, Failure>>; busy?: string;
}
/** Why a feature has no new result, with the capture and the choice that it was said of. */
interface Failure { error: unknown; snapshot: SourceSnapshotV1; signature: string }
export type AssessSession = [AssessState, Dispatch<SetStateAction<AssessState>>];
const fresh = (key: string): AssessState => ({ key, tab: 'evidence', edits: {}, runs: {}, failures: {} });

/** Kept while its capture is open, also while a person is in another view; in memory only. */
export function useAssessment(key = ''): AssessSession {
  const [state, setState] = useState(() => fresh(key));
  if (state.key !== key) setState(fresh(key));
  return [state.key === key ? state : fresh(key), setState];
}

const without = <T,>(record: Readonly<Record<string, T>>, key: string) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
const sideBySide = '(min-width: 1251px)';

export function AssessmentPanel({ snapshot, language, session: [state, setState], files, repositoryOpen, choosable, headingRef }: {
  snapshot: SourceSnapshotV1; language: Language; session: AssessSession; files: Files; repositoryOpen: boolean;
  /** A live session, where a person can choose how to read a type that was not read. */
  choosable: boolean;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const say = (key: MessageKey, params?: Params) => t(language, key, params);
  const { opened, edits, feature } = state;
  const { items, label } = useMemo(() => captureLabels(language, snapshot), [language, snapshot]);
  /** Only while the capture is the one that the choice was made for. */
  const update = (change: (now: AssessState) => Partial<AssessState>) =>
    setState(now => now.key === state.key ? { ...now, ...change(now) } : now);
  const profile = useMemo(() => composeProfile(snapshot, opened, edits), [snapshot, opened, edits]);
  const ids = useMemo(() => featureIds(snapshot, profile), [snapshot, profile]);
  const choice = useMemo(() => {
    if (feature === undefined) return undefined;
    try { return { chosen: chooseFeature(snapshot, profile, feature, files).features[0] }; }
    catch (error) { return { error }; }
  }, [snapshot, profile, feature, files]);
  const signature = useMemo(() => feature === undefined ? '' : choiceSignature(snapshot, profile, feature, files), [snapshot, profile, feature, files]);
  const notes = useMemo(() => ids.length ? [] : captureNotes(snapshot, [], { outside: [], broken: [] }, language), [ids, snapshot, language]);

  const run = feature === undefined ? undefined : state.runs[feature];
  const captureChanged = useMemo(() => Boolean(run) && !sameCapture(run!.snapshot, snapshot), [run, snapshot]);
  const stale = !run ? undefined : captureChanged ? 'lifecycle.assessView.outOfDate' : run.signature !== signature ? 'lifecycle.assessView.outOfDateChoice' : undefined;
  const failed = feature === undefined ? undefined : state.failures[feature];
  const failedNow = useMemo(() => failed !== undefined && failed.signature === signature && sameCapture(failed.snapshot, snapshot), [failed, signature, snapshot]);
  const failure = choice?.error ?? (failedNow ? failed!.error : undefined);
  const busy = state.busy !== undefined;
  const [profileError, setProfileError] = useState<unknown>();
  const [changing, setChanging] = useState(false);
  const changeItems = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState<'lifecycle.assessView.assessing' | 'lifecycle.assessView.ready'>();

  const errorText = (error: unknown) => error instanceof LifecycleChoiceError ? t(language, error.messageKey, error.params)
    : error instanceof LifecycleProfileError || error instanceof LifecycleSnapshotError ? t(language, error.messageKey) : say('lifecycle.assessView.error');

  async function assess() {
    // The button keeps the focus while it runs, so it is not disabled.
    if (busy) return;
    const name = feature!;
    setSaid('lifecycle.assessView.assessing');
    update(now => ({ busy: name, failures: without(now.failures, name) }));
    // The status is painted before the analyzer takes the thread.
    await new Promise(done => setTimeout(done, 30));
    try {
      const next = await runAssessment(snapshot, profile, name, files);
      update(now => ({ busy: undefined, runs: { ...now.runs, [name]: next } }));
      setSaid('lifecycle.assessView.ready');
    } catch (error) {
      // What does not fit has no result; any other failure keeps the one before it.
      update(now => ({ busy: undefined, failures: { ...now.failures, [name]: { error, snapshot, signature } },
        ...error instanceof FeatureLimitError && { runs: without(now.runs, name) } }));
      setSaid(undefined);
    }
  }

  const edit = (change: Edit) => update(now => ({ edits: { ...now.edits, [feature!]: { ...now.edits[feature!], ...change } } }));
  const head = choice?.chosen?.id;
  const members = choice?.chosen ? [choice.chosen.id, ...choice.chosen.items ?? []].filter((id, at, all) => all.indexOf(id) === at) : [];
  const defaultMembers = useMemo(() => {
    if (feature === undefined || !changing) return [];
    try { return chooseFeature(snapshot, undefined, feature, files).features[0].items ?? []; } catch { return []; }
  }, [snapshot, feature, files, changing]);
  const readable = items.filter(item => itemReading(item) !== 'hidden');
  const unreadMark = (id: string) => !readable.some(item => item.id === id) && <span className="fine"> · {say('lifecycle.connection.notReadOption')}</span>;
  const written = Boolean(opened?.features?.find(entry => entry.id === feature)?.items);
  const toggle = (id: string, on: boolean) => edit({ items: toggledItems(members, id, on, defaultMembers, written) });

  const plan = choice?.chosen?.plan;
  const planValue = !plan ? '' : plan.from === 'item' ? 'item:' + plan.itemId : 'file:' + plan.path;
  const changePlan = (value: string) => edit({ plan: !value ? null : value.startsWith('item:') ? { from: 'item', itemId: value.slice(5) }
    : { from: 'repository', path: value.slice(5) } });

  async function openProfile(file: File) {
    setProfileError(undefined);
    try {
      if (file.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const next = parseSourceProfile(await file.text());
      requireMatchingSource(snapshot, next);
      update(() => ({ opened: next, edits: {}, feature: next.features?.[0]?.id ?? feature, failures: {} }));
    } catch (error) { setProfileError(error); }
  }
  const downloadProfile = () => download('spectorque-profile.json', JSON.stringify(profile ?? defaultProfile(snapshot), null, 2) + '\n', 'application/json');

  return <main className="analysis assess">
      <div id="capture-panel-assessment" role="tabpanel" aria-labelledby="capture-tab-assessment">
        <h1 className="sr-only" tabIndex={-1} ref={headingRef}>{t(language, 'lifecycle.assessView.assessment')}</h1>
        <p role="status" className="sr-only">{said && say(said)}</p>
        {!ids.length ? <div className="assess-empty"><p>{say('lifecycle.assessView.none')}</p>{notes.map(note => <p className="fine" key={note}>{note}</p>)}</div> : <>
          <div className="assess-choice">
            <div className="assess-field"><label htmlFor="assess-feature">{say('lifecycle.assessView.feature')}</label>
              <select id="assess-feature" value={feature ?? ''} disabled={busy} onChange={event => { setChanging(false); setSaid(undefined); update(() => ({ feature: event.target.value || undefined })); }}>
                <option value="" disabled>{say('lifecycle.assessView.chooseFeature')}</option>
                {ids.map(id => <option key={id} value={id}>{label(id)}</option>)}
              </select></div>
            {choice?.chosen && <>
              <div className="assess-field"><label htmlFor="assess-plan">{say('lifecycle.assessView.plan')}</label>
                <select id="assess-plan" value={planValue} disabled={busy} onChange={event => changePlan(event.target.value)}>
                  <option value="">{say('lifecycle.assessView.planNone')}</option>
                  {(repositoryOpen && files.size > 0 || plan?.from === 'repository') && <optgroup label={say('lifecycle.assessView.planRepository')}>
                    {[...new Set([...repositoryOpen ? files.keys() : [], ...plan?.from === 'repository' ? [plan.path] : []])].map(path => <option key={path} value={'file:' + path}>{path}</option>)}
                  </optgroup>}
                  <optgroup label={say('lifecycle.assessView.planItem')}>{readable.map(item => <option key={item.id} value={'item:' + item.id}>{label(item.id)}</option>)}
                    {plan?.from === 'item' && !readable.some(item => item.id === plan.itemId) &&
                      <option value={planValue}>{label(plan.itemId)} · {say('lifecycle.connection.notReadOption')}</option>}</optgroup>
                </select></div>
              {!repositoryOpen && <p className="fine assess-wide">{say('lifecycle.assessView.noRepository')}</p>}
              <div className="assess-members assess-wide">
                <div className="assess-members-heading"><h2 id="assess-items">{t(language, 'lifecycle.assessment.items')}{members.length > 8 && ` · ${members.length}`}</h2>
                  <button type="button" ref={changeItems} className="quiet-action" aria-expanded={changing} disabled={busy} onClick={() => setChanging(now => !now)}>{say(changing ? 'lifecycle.assessView.done' : 'lifecycle.assessView.changeItems')}</button>
                  {changing && edits[feature!]?.items !== null && (edits[feature!]?.items || opened?.features?.some(entry => entry.id === feature && entry.items)) &&
                    <button type="button" className="quiet-action" onClick={() => { edit({ items: null }); changeItems.current?.focus(); }}>{say('lifecycle.assessView.defaultItems')}</button>}</div>
                <ul aria-labelledby="assess-items" tabIndex={members.length > 8 || changing ? 0 : undefined}>
                  {!changing ? members.map(id => <li key={id}>{label(id)}{unreadMark(id)}</li>)
                    : [...members.filter(id => !readable.some(item => item.id === id)).map(id => <li key={id}>{label(id)}{unreadMark(id)}</li>),
                      ...readable.map(item => <li key={item.id}><label><input type="checkbox" disabled={item.id === head || busy} checked={members.includes(item.id)}
                        onChange={event => toggle(item.id, event.target.checked)}/> {label(item.id)}</label></li>)]}
                </ul>
              </div>
            </>}
            <div className="assess-actions assess-wide">
              <button type="button" className="primary" disabled={!choice?.chosen} aria-disabled={busy || undefined} onClick={() => void assess()}>{say(busy ? 'lifecycle.assessView.assessing' : run ? 'lifecycle.assessView.assessAgain' : 'lifecycle.assessView.assess')}</button>
              <label className="quiet-action file-action">{say('lifecycle.assessView.openProfile')}<input type="file" className="sr-only" accept=".json,application/json" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void openProfile(file);
              }}/></label>
              <button type="button" className="quiet-action" onClick={downloadProfile}>{say('lifecycle.assessView.downloadProfile')}</button>
              {opened && <span className="fine">{say('lifecycle.assessView.profileOpen')} <button type="button" className="quiet-action" onClick={() => { setProfileError(undefined); update(() => ({ opened: undefined, edits: {}, failures: {} })); }}>{say('lifecycle.assessView.closeProfile')}</button></span>}
            </div>
            {profileError !== undefined && <p role="alert" className="assess-problem assess-wide">{errorText(profileError)}</p>}
          </div>
          {failure !== undefined && (failure instanceof FeatureLimitError
            ? <div className="assess-problem with-hint"><p role="alert">{say('lifecycle.assessView.limit')}</p>
              <Hint language={language} title={say('lifecycle.assessView.limitTitle')}>{featureLimitMessage(snapshot, failure, language)}</Hint></div>
            : <p role="alert" className="assess-problem">{errorText(failure)}</p>)}
          {feature === undefined && <p className="assess-empty">{say('lifecycle.assessView.empty')}</p>}
          {run && <AssessmentResult key={feature + run.signature + run.snapshot.capturedAt} run={run} stale={stale} language={language} choosable={choosable}/>}
        </>}
      </div>
    </main>;
}

/** One result: its score, what is missing, its findings and practices, and the passage beside them. */
function AssessmentResult({ run, stale, language, choosable }: { run: Run; stale?: 'lifecycle.assessView.outOfDate' | 'lifecycle.assessView.outOfDateChoice'; language: Language; choosable: boolean }) {
  const say = (key: MessageKey, params?: Params) => t(language, key, params);
  const { result, snapshot, leftOut } = run;
  const { assessment, identity } = result;
  // The names of the capture that the result came from, not of one read since.
  const { label } = useMemo(() => captureLabels(language, snapshot), [language, snapshot]);
  const [view, setView] = useState<'findings' | 'practices'>('findings');
  const [open, setOpen] = useState<{ path: string; line: number; id: string }>();
  const [exporting, setExporting] = useState(false);
  const passageHeading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  const { message } = citations(result, language, visibleControls);
  const gaps = assessmentGaps(result, language, visibleControls, undefined, choosable);
  const { withoutIds, others } = groupFindings(result);
  const notes = captureNotes(snapshot, [result], leftOut, language);
  const notChecked = notEvaluatedList(result.notEvaluated, language);
  const listed = [...gaps.listed, ...gaps.possible ?? [], ...notes];
  const count = withoutIds.length + others.length;

  const passage = useMemo(() => open && passageOf(snapshot, result, open), [snapshot, result, open]);
  const linesOf = (first: number, last: number) => first === last ? say('lifecycle.assessView.line', { line: first }) : say('lifecycle.assessView.lines', { first, last });
  const where = (at: { path: string; line: number }) => {
    const { file, origin, field, itemId } = placeOf(snapshot, result, at);
    if (file) return `${file.path} · ${say('lifecycle.assessView.line', { line: file.line })}`;
    if (!origin) return [itemId && label(itemId), say('lifecycle.assessView.added')].filter(Boolean).join(' · ');
    return `${label(origin.itemId)} · ${visibleControls(fieldName(language, field))} · ${linesOf(origin.firstLine, origin.lastLine)}`;
  };
  function show(at: { path: string; line: number }, id: string, trigger: HTMLElement) {
    opener.current = trigger;
    setOpen({ path: at.path, line: at.line, id });
  }
  // Below the result on a narrower window, so the focus goes to it; beside it, the focus stays.
  useEffect(() => { if (open && !window.matchMedia(sideBySide).matches) passageHeading.current?.focus(); }, [open]);
  function close() { setOpen(undefined); opener.current?.focus(); }

  const line = (at: { path: string; line: number; text: string }, id: string) =>
    <button type="button" className="evidence-link" aria-pressed={open?.id === id} onClick={event => show(at, id, event.currentTarget)}>
      <small>{where(at)}</small><span>{visibleControls(at.text)}</span></button>;
  const unreadDimension = assessment.practices.some(practice => practice.reasonCode === 'reason.unread-text' &&
    assessment.dimensions.some(dimension => dimension.id === practice.dimension && dimension.score === null));

  const documents = new Set(result.documents.map(document => document.itemId)).size;
  const exportReport = () => {
    download('spectorque-private-report.md', lifecycleReports(snapshot, [result], language, leftOut), 'text/markdown');
    setExporting(false);
    exportButton.current?.focus();
  };
  const planName = identity.plan === null ? t(language, 'lifecycle.assessment.planNone') : identity.plan.from === 'item' ? label(identity.plan.itemId) : identity.plan.path;

  return <section className="assess-result" aria-labelledby="assess-result-heading">
    {stale && <p className="assess-stale">{say(stale)}</p>}
    <header><div><h2 id="assess-result-heading">{label(result.itemId)}</h2>
      <p className="fine">{t(language, 'lifecycle.assessment.plan', { plan: planName }).replace(/^- /, '')}</p></div>
      <button type="button" ref={exportButton} aria-expanded={exporting} onClick={() => setExporting(now => !now)}>{say('lifecycle.assessView.export')}</button></header>
    {exporting && <div className="assess-notice" role="group" aria-label={say('lifecycle.assessView.export')}>
      <p>{t(language, 'lifecycle.assessment.private', { count: documents })}</p>
      <button type="button" className="primary" onClick={exportReport}>{say('lifecycle.assessView.download')}</button>
      <button type="button" onClick={() => { setExporting(false); exportButton.current?.focus(); }}>{say('lifecycle.assessView.cancel')}</button>
    </div>}
    <ScoreOverview assessment={assessment} language={language} why={id => <Why assessment={assessment} dimension={id} language={language}/>}
      note={unreadDimension && <p className="dimension-note">{say('lifecycle.assessView.unknownDimension')}</p>}/>
    {gaps.incomplete.length > 0 && <div className="assess-gaps"><h3>{say('lifecycle.assessView.missing')}</h3>
      <ul>{gaps.incomplete.map(text => <li key={text}>{text}</li>)}</ul></div>}
    {listed.length > 0 && <div className="assess-gaps quiet"><h3>{t(language, 'lifecycle.assessment.listed')}</h3>
      <ul>{listed.map(text => <li key={text}>{text}</li>)}</ul></div>}
    <div className="assess-layout">
      <div className="assess-detail">
        <div className="work-tabs"><button type="button" className={view === 'findings' ? 'active' : ''} aria-pressed={view === 'findings'} onClick={() => setView('findings')}>{say('lifecycle.assessView.findings')}{count > 0 && <span>{count}</span>}</button>
          <button type="button" className={view === 'practices' ? 'active' : ''} aria-pressed={view === 'practices'} onClick={() => setView('practices')}>{say('lifecycle.assessView.practices')}</button></div>
        {view === 'findings' ? <div className="findings-list">
          {withoutIds.map(group => <details className="id-group" key={group.item.itemId}>
            <summary><span className="severity warning">◐</span><div><span className="finding-meta">I1.2</span>
              <strong>{t(language, 'lifecycle.assessment.withoutIds', { count: group.findings.length, key: visibleControls(group.item.key ?? group.item.itemId) })}</strong></div></summary>
            <ul>{group.findings.map(finding => <li key={finding.id}>{line(finding.evidence[0], finding.id)}</li>)}</ul>
          </details>)}
          {others.map(finding => <FindingRow key={finding.id} selected={open?.id === finding.id} severity={finding.severity}
            meta={<>{finding.practiceId} · {where(finding.evidence[0])}</>} message={message(finding, 'message')} suggestion={message(finding, 'suggestion')}
            onClick={() => show(finding.evidence[0], finding.id, document.activeElement as HTMLElement)}/>)}
          {Object.entries(result.withheld).map(([finding, withheld]) => <p className="fine" key={finding}>
            {t(language, 'lifecycle.assessment.withheld', { count: withheld, practice: finding.split('.', 2).join('.') })}</p>)}
          {!count && <p className="empty">{say('lifecycle.assessView.noFindings')}</p>}
          {notChecked && <p className="fine with-hint"><span>{t(language, 'lifecycle.assessment.notChecked', { list: notChecked })}</span>
            <Hint language={language} title={say('lifecycle.assessView.notCheckedTitle')}>{say('lifecycle.assessView.notCheckedWhy')}</Hint></p>}
        </div> : <PracticeList assessment={assessment} language={language}
          before={<p className="fine file-form-legend"><span aria-hidden="true">◇ </span>{t(language, 'lifecycle.assessment.fileForm')}</p>}
          mark={practice => FILE_FORM_PRACTICES.has(practice.id) && <><span className="file-form" aria-hidden="true">◇</span><span className="sr-only"> ({t(language, 'lifecycle.assessment.fileForm')})</span></>}
          evidence={practice => practice.evidence.map((at, index) => <div key={index}>{line(at, `${practice.id}:${index}`)}</div>)}/>}
      </div>
      <div className="assess-passage" role="region" aria-labelledby="assess-passage-heading">
        <div className="assess-passage-body">
          <div className="panel-header"><h2 id="assess-passage-heading" className="panel-title" tabIndex={-1} ref={passageHeading}>{say('lifecycle.assessView.passage')}</h2>
            {passage && <button type="button" className="quiet-action" onClick={close}>{say('lifecycle.assessView.close')}</button>}</div>
          <div aria-live="polite">{passage ? <OriginalPassage passage={passage} snapshot={snapshot} language={language} label={label} linesOf={linesOf}/>
            : <p className="fine">{say('lifecycle.assessView.passageEmpty')}</p>}</div>
        </div>
      </div>
    </div>
  </section>;
}

/** Why a dimension has no number: what each of its unknown practices says. */
function Why({ assessment, dimension, language }: { assessment: Assessment; dimension: string; language: Language }) {
  const reasons = assessment.practices.filter(practice => practice.dimension === dimension && practice.status === 'unknown');
  if (!reasons.length) return null;
  return <Hint language={language} title={`${t(language, 'ui.app.unknown')} · ${dimension}`}>
    {reasons.map(practice => <span key={practice.id}>{practice.id}: {presentation(language).reasonText(practice)}</span>)}</Hint>;
}

function OriginalPassage({ passage, snapshot, language, label, linesOf }: {
  passage: Passage; snapshot: SourceSnapshotV1; language: Language; label: (id: string) => string; linesOf: (first: number, last: number) => string;
}) {
  const say = (key: MessageKey) => t(language, key);
  const { file, source, itemId } = passage;
  // Provider text is shown with its controls written out; the assessment reads it as it is.
  const line = visibleControls(passage.line);
  if (file) return <><p className="passage-where">{file.path} · {linesOf(file.line, file.line)}</p><blockquote>{line}</blockquote></>;
  if (!source) return <>{itemId && <p className="passage-where">{label(itemId)}</p>}<blockquote className="added">{line}</blockquote>
    <p className="fine">{say('lifecycle.assessView.generated')}</p></>;
  const item = snapshot.items.find(entry => entry.id === source.itemId)!;
  const field = item.fields.find(entry => entry.id === source.fieldId)!;
  const name = visibleControls(fieldName(language, field));
  return <>
    <p className="passage-where"><strong>{label(source.itemId)}</strong></p>
    <p className="passage-where"><Hint language={language} title={name} name={name} label={<span className="field-name">{name}</span>}>
      <span>{say('lifecycle.assessView.itemId')}: <code>{source.itemId}</code></span><span>{say('lifecycle.assessView.field')}: <code>{source.fieldId}</code></span>
      <span>{say('lifecycle.assessView.revision')}: <code>{source.revision}</code></span></Hint> · {linesOf(source.firstLine, source.lastLine)}</p>
    <blockquote>{visibleControls(source.text)}</blockquote>
    {source.received !== undefined && <details className="capture-raw"><summary>{say('lifecycle.assessView.original')}</summary><pre>{visibleControls(source.received)}</pre></details>}
  </>;
}
