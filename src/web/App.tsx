import { Planning } from './Planning.js';
import { ProviderConnection, isProvider, type WorkbenchSource } from './ProviderConnection.js';
import { SourcesPage, sourceIcons, sourceName, StrokeIcon } from './SourcesPage.js';
import type { SourceSnapshotV1 } from '../core/lifecycle.js';
import { LifecycleSnapshot, SnapshotEvidence } from './LifecycleSnapshot.js';
import type { CaptureLimits } from './capture-model.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { analyze, applyProposal, clarifyE12, markdownReport, presentation } from '../core.js';
import { creditFor, type Confirmation, type Credit } from '../core/confirmation.js';
import { hasConfirmations, showsCredit } from '../core/presentation.js';
import { PracticeConfirm } from './Confirm.js';
import type { Clarification } from '../core.js';
import type { Artifact, ArtifactSet, Assessment, Finding, Language, PatchProposal } from '../core/types.js';
import { api, canConnectProviders, connectLocal, download } from './api.js';
import { sampleName, sampleSet } from './samples.js';
import { inFeatureScope, listFeatures, samePaths } from '../core/artifacts.js';
import { selectFeature } from '../core/analyze.js';
import { LanguageToggle } from './LanguageToggle.js';
import { label, languageParam, t, type MessageKey } from '../core/i18n.js';
import { PanelResizer, PanelToggle, usePanelLayout } from './Panels.js';
import { artifactArchive } from './archive.js';
import { Builder } from './Builder.js';
import { Connect } from './Connect.js';
import { Radar } from './Radar.js';
import { dimensionSegments } from '../core/presentation.js';
import { featureName } from './document-model.js';
import { CHANGED, SourcePanel, type ImportKind } from './SourcePanel.js';
import { ReviewPanel } from './ReviewPanel.js';
import { textHeight } from './textarea.js';
import { errorMessage, errorText, InterfaceError, type ErrorMessage } from './errors.js';
import { LimitHint } from './LimitHint.js';
import { limitText } from './limit-hints.js';
import { HISTORY_LIMIT } from '../core/limits.js';
import type { TypeMapping } from '../core/lifecycle-kinds.js';

// `demo` marks an unedited sample: kept as the baseline for a sample edit, but not listed in History.
// `scope` is the feature or changed set assessed, however it was opened; null for everything.
type HistoryEntry = { report: Assessment; scope: string | null; demo: boolean };
// A loaded set opens on the specification of its first listed feature (known layouts first),
// not on an instruction file that sorts first by path.
// Within the feature, a file named spec.md comes before other spec-role files.
function firstSource(artifacts: ArtifactSet['artifacts']): string {
  const feature = listFeatures(artifacts)[0]?.id;
  const specs = artifacts.filter(a => a.role === 'spec' && !a.archived && a.featureId === feature);
  return (specs.find(a => /(?:^|\/)spec\.md$/i.test(a.path)) ?? specs[0] ?? artifacts[0])?.path ?? '';
}

export function App() {
  // English unless the host that opened the workbench asked for its user's language (#166).
  const [source, setSource] = useState<WorkbenchSource>('repository');
  const [localSource, setLocalSource] = useState<WorkbenchSource>('examples');
  const [capture, setCapture] = useState<{ snapshot: SourceSnapshotV1; source: WorkbenchSource; limits?: CaptureLimits; account: string | null; scope?: object; project?: string; session?: string }>();
  const activeSource = capture?.source ?? localSource;
  const [session, setSession] = useState<{ source: WorkbenchSource; expiresAt: string }>();
  const connectedSource = session?.source;
  // The provider last connected. Its assistant stays, with the choices and the reason, when the session ends out of view.
  const [visited, setVisited] = useState<WorkbenchSource>();
  const [reading, setReading] = useState(false);
  const refreshCapture = useRef<(scope: object) => void>(undefined);
  const captureHeading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const focusOnReturn = useRef(false);
  // Set when Sources was opened to choose a provider, so it takes the focus to that choice.
  const [atProviders, setAtProviders] = useState(false);
  const [sourceActions, setSourceActions] = useState<HTMLDivElement | null>(null);
  const [language, setLanguage] = useState<Language>(() => languageParam(location.search) ?? 'en');
  // Engine messages from their codes (98b, #98); assessments and exports keep the canonical English.
  const messages = useMemo(() => presentation(language), [language]);
  const [tab, setTab] = useState<'analyze' | 'sources' | 'build' | 'history' | 'connect'>('analyze');
  const [set, setSet] = useState<ArtifactSet>(() => sampleSet(true));
  const [planningExtras, setPlanningExtras] = useState<Artifact[]>([]);
  const [selected, setSelected] = useState('specs/booking/spec.md');
  const [result, setResult] = useState<{ input: ArtifactSet; report: Assessment }>();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // What the current set was loaded as. `index` is a work tree too large to read at once, connected before a feature
  // is chosen: nothing to assess yet.
  const [loaded, setLoaded] = useState<ImportKind>('sample');
  const sample = loaded === 'sample'; const awaitingFeature = loaded === 'index';
  const panels = usePanelLayout();
  const detailPanel = useRef<HTMLElement>(null);
  const detailContent = useRef<HTMLDivElement>(null);
  const initialSet = useRef(set);
  // The local scope the current set was read with, recorded with each assessment in history.
  const localRead = useRef<string | null>(null);
  const [finding, setFinding] = useState<Finding>(); const [filter, setFilter] = useState('all');
  const [view, setView] = useState<'findings' | 'checklist' | 'traceability' | 'questions' | 'planning'>('findings');
  // The work tree's stored confirmations (#216); only a set read from a work tree has any.
  const [stored, setStored] = useState<{ confirmations: Confirmation[]; problem?: string }>({ confirmations: [] });
  const [reviewer, setReviewer] = useState('');
  const [local, setLocal] = useState(false); const [disk, setDisk] = useState(false);
  // Interface errors are kept as message keys, so a banner already shown follows a language change.
  const [error, setError] = useState<ErrorMessage>();
  const fail = (e: unknown) => setError(errorMessage(e));
  // A message key, so the announced status follows a later language change.
  const [status, setStatus] = useState<MessageKey>();
  const [undo, setUndo] = useState<{ set: ArtifactSet; diskUndo?: { id: string; path: string } }[]>([]);
  const [feature, setFeature] = useState<string | null>(null);
  const [saved, setSaved] = useState<ArtifactSet | undefined>(set);
  const [builderDirty, setBuilderDirty] = useState(false);
  const [pasteDirty, setPasteDirty] = useState(false);
  const [proposalDirty, setProposalDirty] = useState(false);
  const [reviewContext, setReviewContext] = useState(0);
  const [focusAfterMutation, setFocusAfterMutation] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<Promise<void> | null>(null);
  const [pending, setPending] = useState(false);
  const currentSet = useRef(set);
  const scoped = useMemo(() => selectFeature(set, feature), [set, feature]);
  const assessment = result?.input === scoped ? result.report : undefined;
  // Automatic and confirmed credit apart; computed here from the assessment's own artifact hashes, so an unsaved edit makes a confirmation stale at once.
  const credit = useMemo<Credit | undefined>(() => assessment && { ...creditFor(assessment, stored.confirmations), ...(stored.problem ? { problem: stored.problem } : {}) }, [assessment, stored]);
  const selectedFinding = finding?.evidence[0]?.path === selected ? finding : undefined;
  const clarificationId = selectedFinding?.practiceId === 'E1.2' ? selectedFinding.id : undefined;
  const [guidance, setGuidance] = useState<{ assessment: Assessment; findingId: string; language: Language; value: Clarification }>();
  const clarification = guidance && guidance.assessment === assessment && guidance.findingId === clarificationId &&
    guidance.language === language ? guidance.value : undefined;
  useEffect(() => {
    if (!assessment || !clarificationId) return;
    let cancelled = false;
    void clarifyE12(scoped, assessment, clarificationId, language).then(value => {
      if (!cancelled && value) setGuidance({ assessment, findingId: clarificationId, language, value });
    }).catch(e => { if (!cancelled) fail(e); });
    return () => { cancelled = true; };
  }, [scoped, assessment, clarificationId, language]);
  const artifactsDirty = saved !== set && (
    saved?.artifacts.length !== set.artifacts.length ||
    set.artifacts.some((item, index) => item.path !== saved.artifacts[index].path || item.content !== saved.artifacts[index].content)
  );
  const loadState = useRef({ artifactsDirty, proposalDirty, builderDirty, pasteDirty, language, feature, selected });
  useLayoutEffect(() => { loadState.current = { artifactsDirty, proposalDirty, builderDirty, pasteDirty, language, feature, selected }; }, [artifactsDirty, proposalDirty, builderDirty, pasteDirty, language, feature, selected]);
  // Loading the local workspace on connect may only replace the untouched initial sample.
  function untouched() {
    const current = loadState.current;
    return !operation.current && currentSet.current === initialSet.current &&
      !current.artifactsDirty && !current.proposalDirty && !current.builderDirty && !current.pasteDirty;
  }
  useEffect(() => {
    if (!artifactsDirty && !builderDirty && !pasteDirty && !proposalDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [artifactsDirty, builderDirty, pasteDirty, proposalDirty]);
  useLayoutEffect(() => {
    if (!pending && focusAfterMutation) {
      if (tab === 'analyze') sourceHeading.current?.focus();
      setFocusAfterMutation(false);
    }
  }, [pending, focusAfterMutation, tab]);
  function replaceSet(next: ArtifactSet) { currentSet.current = next; setSet(next); }
  function markWritten(path: string, content: string) {
    setSaved(baseline => baseline && {
      ...baseline, artifacts: baseline.artifacts.map(item => item.path === path ? { ...item, content } : item),
    });
  }
  function exclusive(action: (initial: ArtifactSet) => Promise<void>): Promise<void> {
    if (operation.current) return operation.current;
    const initial = currentSet.current;
    setPending(true);
    const completion = Promise.resolve().then(() => action(initial)).finally(() => {
      operation.current = null; setPending(false);
    });
    operation.current = completion;
    return completion;
  }
  const artifact = scoped.artifacts.find(a => a.path === selected);
  useEffect(() => { document.documentElement.lang = language; document.title = 'SpecTorque — ' + t(language, 'ui.app.title'); }, [language]);
  useEffect(() => { void connectLocal().then(setLocal); }, []);
  async function refreshConfirmations() {
    if (!disk) { setStored({ confirmations: [] }); return; }
    try { setStored(await api<{ confirmations: Confirmation[]; problem?: string }>('confirmations')); } catch (e) { fail(e); }
  }
  // Read again on every load of a work tree (Reload included), since another person may have confirmed meanwhile.
  useEffect(() => { void refreshConfirmations(); }, [disk, reviewContext]);
  const emptyRepository = localSource === 'repository' && disk && !awaitingFeature && set.artifacts.length === 0;
  useEffect(() => {
    if (awaitingFeature || emptyRepository) return;
    let cancelled = false;
    // Read now: a later load changes the ref before this analysis resolves.
    const local = localRead.current;
    void analyze(scoped).then(report => {
      if (cancelled) return;
      setResult({ input: scoped, report });
      setHistory(h => h.at(-1)?.report.id === report.id ? h : [...h.slice(1 - HISTORY_LIMIT), { report, scope: feature ?? local, demo: sample && !artifactsDirty }]);
    }).catch(e => { if (!cancelled) fail(e); });
    return () => { cancelled = true; };
  }, [scoped, feature, sample, artifactsDirty, awaitingFeature, emptyRepository]);
  // Sources opens where the last connection is: showing another source would end it.
  function openSources(target = visited === source ? source : activeSource) {
    if (pending) return;
    // The notice of a session that ran out was for the other tabs. The assistant shows its own, and the next one is said again.
    setStatus(now => now === 'lifecycle.connection.expired' ? undefined : now);
    setSource(local && target === 'examples' && currentSet.current === initialSet.current ? 'repository' : target);
    setError(undefined);
    setAtProviders(false);
    setTab('sources');
  }
  function openProviders() {
    openSources();
    setAtProviders(true);
  }
  function returnToAnalysis() {
    focusOnReturn.current = tab !== 'analyze' || Boolean(capture);
    setTab('analyze');
  }
  useLayoutEffect(() => {
    if (tab !== 'analyze' || !focusOnReturn.current) return;
    focusOnReturn.current = false;
    (capture ? captureHeading : reviewHeading).current?.focus();
  }, [tab, capture]);
  function openCapture(snapshot: SourceSnapshotV1, limits?: CaptureLimits, account: string | null = null, scope?: object, project?: string) {
    // The connection that read it: a later connection of the same provider may be another account or organization.
    setCapture({ snapshot, source, limits, account, scope, project, session: session?.source === source ? session.expiresAt : undefined });
    setError(undefined);
    returnToAnalysis();
  }
  function load(next: ArtifactSet, kind: ImportKind = 'file', auto = false, localScope: string | null = null,
    extras: Artifact[] = [], origin?: WorkbenchSource, keep = false): boolean {
    if (auto && !untouched()) return false;
    if (operation.current || currentSet.current !== set) {
      if (!auto) fail(new InterfaceError('ui.source.loadInterrupted'));
      return false;
    }
    const current = loadState.current;
    if ((current.artifactsDirty || current.proposalDirty) && !window.confirm(t(current.language, 'ui.app.confirmDiscardLoad'))) return false;
    localRead.current = localScope;
    // The startup read lands behind a capture that was opened meanwhile.
    if (!auto) setCapture(undefined);
    setLocalSource(origin ?? (kind === 'workspace' || kind === 'index' ? 'repository'
      : kind === 'draft' ? 'draft' : kind === 'sample' ? 'examples' : 'files'));
    setUndo([]); replaceSet(next); setPlanningExtras(extras); setSaved(kind === 'draft' ? undefined : next);
    setDisk(kind === 'workspace' || kind === 'index'); setLoaded(kind);
    // Read again: the place a person has now, not the one they had when the read started, stays unless it is gone.
    // One feature alone is the whole source, so nothing is left to narrow.
    const open = keep ? current.feature : null;
    const left = open === null ? [] : listFeatures(next.artifacts).map(item => item.id);
    const found = open !== null && left.includes(open);
    const kept = found && left.length > 1 ? open : null;
    const documents = kept === null ? next.artifacts : next.artifacts.filter(item => inFeatureScope(item, kept));
    setFeature(kept); setSelected(keep && documents.some(item => item.path === current.selected) ? current.selected : firstSource(documents));
    // With planning files alone there is nothing to assess, so their tab opens; the next source goes back to its findings.
    if (!next.artifacts.length && extras.length) setView('planning');
    else if (!set.artifacts.length && planningExtras.length) setView(now => now === 'planning' ? 'findings' : now);
    setFinding(undefined); setProposalDirty(false); setReviewContext(context => context + 1);
    setError(undefined); if (open !== null && !found) fail(new InterfaceError('ui.source.featureGone', { feature: featureName(current.language, open) }));
    setStatus(kind === 'index' ? 'ui.app.chooseFeature' : 'ui.app.loaded');
    if (!auto) returnToAnalysis();
    return true;
  }
  function discardWording(): boolean {
    return !proposalDirty || window.confirm(t(language, 'ui.app.confirmDiscardProposal'));
  }
  function selectSource(path: string, line?: number) {
    if (operation.current || (path === selected && line === undefined) || !discardWording()) return;
    setFinding(undefined);
    setSelected(path);
    if (line !== undefined) {
      if (panels.layout.right.collapsed) panels.toggle('right');
      setReveal({ line });
    }
  }
  /** A document chosen in the list. Its text may be in a closed panel or below the review, so it is brought into view. */
  function openDocument(path: string) {
    if (operation.current) return;
    if (path !== selected) {
      if (!discardWording()) return;
      setFinding(undefined);
      setSelected(path);
      // A search also finds documents that the open feature leaves out.
      if (!scoped.artifacts.some(item => item.path === path)) { setFeature(null); setStatus('ui.app.scopeUpdated'); }
    }
    if (panels.layout.right.collapsed) panels.toggle('right');
    setReveal({});
  }
  function changeFeature(next: string | null) {
    if (!discardWording()) return;
    const artifacts = next === null ? set.artifacts : set.artifacts.filter(a => inFeatureScope(a, next));
    setFeature(next);
    // The open document stays while it is part of the choice. Shared instructions belong to every feature, so they do not hold it.
    setSelected(artifacts.some(item => item.path === selected && (next === null || item.role !== 'instructions')) ? selected : firstSource(artifacts));
    setFinding(undefined);
    setStatus('ui.app.scopeUpdated');
  }
  // Reveal the evidence line as part of the selection commit. A deferred timer could move
  // focus after the user starts typing elsewhere and replace that line without review.
  const [reveal, setReveal] = useState<{ line?: number }>();
  useLayoutEffect(() => {
    const node = editor.current; if (!reveal || !node) return;
    const { line } = reveal;
    // At wide layouts the panel is sticky beside the findings, so the editor is already in view. Where the panel
    // sits below the findings, bring the panel itself to the top so the editor and Refine with evidence are both visible.
    const content = detailContent.current; const sticky = content && getComputedStyle(content).position === 'sticky';
    if (line === undefined) {
      // Beside the list the text is already in view, so the keyboard stays in the list. Below it, a person goes to the text.
      if (!sticky) { node.focus({ preventScroll: true }); node.setSelectionRange(0, 0); node.scrollTop = 0; detailPanel.current?.scrollIntoView({ block: 'start' }); }
      return;
    }
    const lines = node.value.split(/\r?\n/); const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    node.focus({ preventScroll: !sticky }); node.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    // Browsers differ on scrolling a textarea to its selection; place the evidence line a third of the way down.
    node.scrollTop = Math.max(0, textHeight(node, start) - node.clientHeight / 3);
    if (!sticky) detailPanel.current?.scrollIntoView({ block: 'start' });
  }, [reveal]);
  function pickFinding(f: Finding) {
    if (operation.current) return;
    if (finding?.id !== f.id && !discardWording()) return;
    // The source and its review live in the Document text panel: open it so the selection is visible.
    if (panels.layout.right.collapsed) panels.toggle('right');
    setFinding(f); setSelected(f.evidence[0]?.path ?? ''); setReveal({ line: f.evidence[0]?.line ?? 1 });
  }
  async function accept(p: PatchProposal, persist: boolean) {
    await exclusive(async initial => {
      const source = initial.artifacts.find(a => a.path === p.path);
      if (!source) throw new InterfaceError('ui.app.sourceNotLoaded');
      let content: string; let undoId: string | undefined;
      if (persist) { const result = await api<{ content: string; undoId: string }>('apply', { proposal: p, approved: true }); content = result.content; undoId = result.undoId; }
      else content = await applyProposal(source.content, p);
      if (currentSet.current !== initial) throw new InterfaceError(persist ? 'ui.app.changedOnDisk' : 'ui.app.changedReviewAgain');
      setUndo(h => [...h, { set: initial, diskUndo: undoId ? { id: undoId, path: p.path } : undefined }]);
      if (undoId) markWritten(p.path, content);
      // H176 (#176): discovery classified the document (with the work tree's `.spectorque.json`); an edit keeps that.
      replaceSet({ ...initial, artifacts: initial.artifacts.map(a => a.path === p.path ? { ...a, content } : a) });
      setError(undefined); setFocusAfterMutation(true);
      setFinding(undefined); setStatus('ui.app.accepted');
    });
  }
  async function undoLast() {
    if (!discardWording()) return;
    try { await exclusive(async initial => {
      const entry = undo.at(-1); if (!entry) return;
      if (entry.diskUndo) {
        const { id, path } = entry.diskUndo;
        const previous = entry.set.artifacts.find(item => item.path === path);
        await api('undo', { id, approved: true });
        if (previous) markWritten(path, previous.content);
      }
      if (currentSet.current !== initial) throw new InterfaceError('ui.app.changedReload');
      const artifacts = feature === null ? entry.set.artifacts : entry.set.artifacts.filter(a => inFeatureScope(a, feature));
      replaceSet(entry.set); setSelected(artifacts.some(item => item.path === selected) ? selected : artifacts[0]?.path ?? '');
      setUndo(h => h.slice(0, -1)); setFinding(undefined); setError(undefined); setFocusAfterMutation(true);
      setStatus('ui.app.undone');
    }); } catch (e) { fail(e); setFocusAfterMutation(true); }
  }
  async function saveNew() {
    try { await exclusive(async initial => {
      await api('save', { set: initial, approved: true });
      if (currentSet.current !== initial) throw new InterfaceError('ui.app.savedReload');
      setSaved(initial); setDisk(true); setError(undefined); setStatus('ui.app.saved');
    }); } catch (e) { fail(e); }
  }
  function edit(content: string) {
    if (operation.current || !artifact || !discardWording()) return;
    setUndo(h => [...h.slice(-49), { set }]);
    replaceSet({ ...set, artifacts: set.artifacts.map(a => a.path === artifact.path ? { ...a, content } : a) });
    setFinding(undefined);
  }
  const findings = assessment?.findings.filter(f => filter === 'all' || f.severity === filter) ?? [];
  // The same selectable features as every host: active features that contain a specification.
  const features = listFeatures(set.artifacts).map(f => f.id);
  // The feature narrowed in memory, else the local scope read from disk (null for everything).
  const openScope = feature ?? localRead.current;
  // Compare only with an earlier assessment of the same documents: local scopes of one work tree share its name.
  const previous = assessment && history.filter(h => h.report.name === assessment.name && h.scope === openScope && h.report.id !== assessment.id && samePaths(h.report, assessment)).at(-1)?.report;
  // A history row and the review name what was assessed: a feature, the changed set, or nothing for the whole of a source.
  const nameScope = (scope: string | null) => scope === CHANGED ? t(language, 'ui.app.historyChanged') : scope && featureName(language, scope);
  const scopeName = features.length > 1 || openScope !== null ? nameScope(openScope) ?? t(language, 'ui.common.allDocuments') : undefined;
  // Built-in samples are named in the view's language; the user's sets keep their own names.
  const displayName = awaitingFeature ? t(language, 'ui.app.localWorkTree') : sample ? sampleName(set.name, language) : set.name;
  const workspaceName = capture ? capture.project ?? sourceName(language, activeSource) : displayName;
  const showSources = tab === 'sources';
  // An open connection, with what was chosen for it, outlives a visit to another tab. It ends on Disconnect, on choosing
  // another source or when its time is up.
  const keepProvider = isProvider(source) && (visited === source || tab === 'analyze' && capture?.source === source);
  const version = assessment ? t(language, 'ui.app.versions', { engine: assessment.engineVersion, rubric: assessment.rubricVersion }) : t(language, 'ui.app.heuristic');
  const incomplete = t(language, 'ui.app.incomplete');
  const findingCount = (count: number) => t(language, 'ui.common.findings', { count });
  return <div className="app">
    <header className="topbar"><a className="brand" href="#" onClick={e => { e.preventDefault(); setTab('analyze'); }}><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M23 8A11 11 0 1 0 24 18" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M14 3v10l7 4" fill="none" stroke="#e9b454" strokeWidth="3"/></svg><strong>SpecTorque</strong><span>{t(language, 'ui.app.title')}</span></a><p className="workspace-name" title={workspaceName}><small>{t(language, 'ui.common.workspace')}</small><strong>{workspaceName}</strong></p><div className="header-right"><span className="connection"><i/>{t(language, local ? 'ui.app.connected' : 'ui.app.browserEngine')}</span>{connectedSource && <span className="connection open-connection" id="open-connection"><i/>{t(language, 'lifecycle.connection.providerConnected', { provider: sourceName(language, connectedSource) })}</span>}<LanguageToggle className="language" language={language} onChange={setLanguage}/><a href="https://github.com/jayanez/spec-torque" target="_blank" rel="noreferrer">GitHub ↗</a></div></header>
    <nav className="main-tabs" aria-label={t(language, 'ui.app.mainNavigation')}>{([['analyze', 'ui.app.tabAnalyze'], ['sources', 'lifecycle.connection.sources'], ['build', 'ui.app.tabBuild'], ['history', 'ui.app.tabHistory'], ['connect', 'ui.app.tabConnect']] as const).map(([id, key]) => <button key={id} disabled={pending && (id === 'build' || id === 'sources')} aria-describedby={id === 'sources' && connectedSource ? 'open-connection' : undefined} aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'active' : ''} onClick={() => { if (id === 'sources') openSources(); else if (id === 'analyze' && tab === 'sources') returnToAnalysis(); else setTab(id); }}>{t(language, key)}</button>)}<span className="version">{version}</span></nav>
    {error && <div className="notice error"><LimitHint language={language} message={error}/><div role="alert">{errorText(language, error)}<button onClick={() => setError(undefined)}>{t(language, 'ui.app.dismiss')}</button></div></div>}
    <p className="sr-only" role="status">{status === 'lifecycle.connection.expired' ? t(language, status) : emptyRepository ? t(language, 'lifecycle.connection.emptyRepository') : assessment || awaitingFeature ? status && t(language, status) : !error && t(language, 'ui.app.analyzing')}</p>
    <main className="single" hidden={tab !== 'build'}><Builder language={language} active={tab === 'build'} feature={disk ? feature : null} onCreate={next => load(next, 'draft')} onDraftChange={setBuilderDirty}/></main>
    {tab === 'history' ? <main className="single"><h1>{t(language, 'ui.app.historyTitle')}</h1><p>{limitText(language, 'ui.app.historyIntro')}<LimitHint language={language} message="ui.app.historyIntro"/></p>{history.filter(entry => !entry.demo).map((entry, i) => { const a = entry.report; const named = nameScope(entry.scope); return <div className="history-row" key={a.id + i}><strong>{a.name}{named ? ' · ' + named : ''}</strong><span>{a.summary.score === null ? incomplete : a.summary.score + '/' + a.summary.maximum}</span><span>{findingCount(a.findings.length)}</span><code>{a.id.slice(0, 12)}</code><span>{t(language, 'ui.app.rubric', { version: a.rubricVersion })}</span><button onClick={() => download('spectorque-' + a.id.slice(0, 8) + '.json', JSON.stringify(a, null, 2), 'application/json')}>{t(language, 'ui.app.export')}</button></div>; })}</main> : tab === 'connect' ? <Connect language={language} /> : null}
    {(showSources || keepProvider) && <SourcesPage open={showSources} language={language} activeSource={activeSource} connectedSource={connectedSource} source={source}
      onSource={next => { setError(undefined); if (next !== source) setVisited(undefined); setSource(next); }}
      local={local} providersEnabled={local && canConnectProviders()} pending={pending} atProviders={atProviders}>
      {isProvider(source) && <ProviderConnection key={source} provider={source} language={language} active={showSources}
        captured={capture?.source === source && session?.expiresAt === capture.session ? capture.scope : undefined} onRead={openCapture} onReading={setReading}
        onConnected={expiresAt => {
          if (expiresAt) setVisited(source);
          setSession(now => expiresAt ? { source, expiresAt } : now?.source === source ? undefined : now);
        }}
        onRefresher={refresh => { refreshCapture.current = refresh; }} onAttention={() => openSources()} onDisconnect={() => setVisited(undefined)}
        onExpiredAway={() => setStatus('lifecycle.connection.expired')}/>}
      {source === localSource && capture && <button onClick={() => { setCapture(undefined); returnToAnalysis(); }}>
        {t(language, 'lifecycle.connection.resumePrevious')}
      </button>}
      {source === 'snapshot' && <LifecycleSnapshot language={language} onRead={snapshot => openCapture(snapshot)}/>}
      <div ref={setSourceActions}/>
    </SourcesPage>}
    {tab === 'analyze' && capture && <SnapshotEvidence key={[capture.source, capture.snapshot.source.origin, capture.snapshot.source.projectId, capture.snapshot.scope].join('\n')} snapshot={capture.snapshot}
      imported={capture.source === 'snapshot'} limits={capture.limits} account={capture.account} project={capture.project} language={language} source={capture.source}
      expiresAt={session?.source === capture.source && session.expiresAt === capture.session ? session.expiresAt : undefined} refreshing={reading && source === capture.source} types={(capture.scope as { types?: TypeMapping[] } | undefined)?.types}
      onRefresh={types => {
        if (!capture.scope) return;
        const { types: applied, ...scope } = capture.scope as { types?: TypeMapping[] };
        const next = types ?? applied;
        refreshCapture.current?.({ ...scope, ...(next?.length && { types: next }) });
      }}
      onChangeSource={() => openSources()} onClose={() => { setCapture(undefined); returnToAnalysis(); }} headingRef={captureHeading}/>}
    <div className="workspace" style={panels.style} hidden={tab !== 'analyze' || Boolean(capture)}><SourcePanel source={source} activeSource={localSource} sourcesOpen={tab === 'sources'} onChangeSource={target => openSources(target)} controlsTarget={sourceActions} set={set} scoped={scoped} feature={feature} onFeature={changeFeature} selected={selected} language={language} local={local} pending={pending} panels={panels} displayName={displayName} onLoad={load} canAutoLoad={untouched} onPasteDraftChange={setPasteDirty} onSelect={openDocument} onError={fail} onClearError={() => setError(undefined)}/><main className="analysis">
      <div className="page-heading"><h1 ref={reviewHeading} tabIndex={-1} className="panel-title">{t(language, emptyRepository ? 'lifecycle.connection.emptyRepository' : 'ui.app.heading')}</h1>{!emptyRepository && <button disabled={pending} onClick={() => setTab('build')}>{t(language, 'ui.app.newSpec')}</button>}</div>
      {!awaitingFeature && scopeName && <p className="scope-name">{t(language, 'ui.app.scope')} <strong>{scopeName}</strong></p>}
      {emptyRepository && <EmptyRepository language={language} folder={displayName} onBuild={() => setTab('build')} onSource={openSources}
        onProvider={local && canConnectProviders() ? openProviders : undefined}/>}
      {awaitingFeature && <p className="empty">{t(language, 'ui.app.chooseFeature')}<LimitHint language={language} message="ui.app.chooseFeature"/></p>}
      {!emptyRepository && assessment && <><section className="overview" aria-label={t(language, 'ui.app.overview')}><div className="score"><span className="score-label">{t(language, 'ui.app.epicAssessment')}</span>{assessment.summary.score === null ? <div className="score-value incomplete">{incomplete}</div> : <div className="score-value">{hasConfirmations(credit) && credit.total !== null ? credit.total : assessment.summary.score}<span>/{assessment.summary.maximum}</span></div>}<span className="pill">{t(language, assessment.summary.score === null ? 'ui.app.partialAssessment' : 'ui.app.heuristicRubric')}</span><p>{t(language, 'ui.app.dimensionsAssessed', { assessed: assessment.summary.assessedDimensions })}</p>{hasConfirmations(credit) && assessment.summary.score !== null && <p>{t(language, 'ui.app.creditSplit', { automatic: assessment.summary.score.toFixed(1), confirmed: credit.confirmed.toFixed(1) })}</p>}{assessment.summary.score !== null && <p>{t(language, 'ui.app.reachable', { value: assessment.summary.reachable ?? '' })}</p>}<small>{t(language, 'ui.app.unknownsVisible')}</small></div><Radar assessment={assessment} language={language}/><div className="dimension-bars">{assessment.dimensions.map(d => { const share = messages.dimensionShare(d, credit); return <div key={d.id}><span><strong>{d.id}</strong> <span>{label(language, 'dimension', d.id)}</span></span><b>{d.score == null ? t(language, 'ui.app.unknown') : <>{share.score}<small>/3</small></>}</b><SegmentedTrack score={d.score} confirmed={share.confirmed} messages={messages}/></div>; })}<p className="bar-legend">{(hasConfirmations(credit) ? ['signal', 'verified', 'confirmed', 'missing'] as const : ['signal', 'verified', 'missing'] as const).map(part => <span key={part}><i className={part}/>{messages.segmentNames[part]}</span>)}</p></div></section>
      <div className="metrics-strip"><span><strong>{assessment.findings.length}</strong> {t(language, 'ui.app.findingsLabel', { count: assessment.findings.length })}</span><span><strong>{assessment.decisions.length}</strong> {t(language, 'ui.app.decisionMarkers', { count: assessment.decisions.length })}</span><span><strong>{assessment.traceability.length}</strong> {t(language, 'ui.app.references')}</span><span><strong>{assessment.summary.unknown}</strong> {t(language, 'ui.app.unassessed')}</span></div>
      <p className="method-note">{t(language, 'ui.app.methodNote')}</p>
      <div className="report-actions"><button onClick={() => download('spectorque-report.md', markdownReport(assessment, 'en', credit))}>↓ {t(language, 'ui.app.report')}</button><button onClick={() => download('spectorque-report.json', JSON.stringify(showsCredit(credit) ? { ...assessment, credit } : assessment, null, 2), 'application/json')}>↓ JSON</button><button onClick={() => { try { download('spectorque-artifacts.zip', artifactArchive(scoped), 'application/zip'); } catch (e) { fail(e); } }}>↓ {t(language, 'ui.common.artifacts')}</button><button disabled={pending || !undo.length} onClick={() => void undoLast()}>{t(language, 'ui.app.undo')}</button>{local && !disk && !sample && set.artifacts.length > 0 && <button disabled={pending} onClick={() => void saveNew()}>{t(language, 'ui.app.saveNew')}</button>}</div>
      </>}
      {/* The tabs outlive an analysis, so an edit or a failed analysis never hides them. */}
      {!emptyRepository && !awaitingFeature && <div className="work-tabs">{([['findings', 'ui.app.viewFindings'], ['checklist', 'ui.app.viewPractices'], ['traceability', 'ui.app.viewTraceability'], ['questions', 'ui.app.viewDecisions'], ['planning', 'ui.planning.title']] as const).map(([v, key]) => <button key={v} aria-pressed={view === v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>{t(language, key)}</button>)}{view === 'findings' && <select aria-label={t(language, 'ui.app.filterFindings')} value={filter} onChange={e => setFilter(e.target.value)}><option value="all">{t(language, 'ui.app.allSeverities')}</option><option value="error">{t(language, 'ui.app.errors')}</option><option value="warning">{t(language, 'ui.app.warnings')}</option></select>}</div>}
      {!emptyRepository && assessment && view !== 'planning' && (view === 'findings' ? <div className="findings-list">{findings.length ? findings.map(f => <button disabled={pending} className={'finding ' + (finding?.id === f.id ? 'selected' : '')} key={f.id} onClick={() => pickFinding(f)}><span className={'severity ' + f.severity}>{f.severity === 'error' ? '!' : '◐'}</span><div><span className="finding-meta">{f.practiceId} · {f.evidence[0]?.path}:{f.evidence[0]?.line}</span><strong>{messages.findingText(f)}</strong><p>{messages.findingSuggestion(f)}</p></div><span className="open-arrow">↗</span></button>) : <p className="empty">{t(language, 'ui.app.noFindings')}</p>}</div> : view === 'checklist' ? <div className="checklist">{credit && showsCredit(credit) && <section className="confirmations" aria-label={t(language, 'ui.confirm.heading')}><h3>{t(language, 'ui.confirm.list', { count: messages.shownConfirmations(credit).length })}</h3>{credit.problem && <p role="alert" className="refusal">{messages.confirmationProblem(credit)}</p>}<ul>{messages.shownConfirmations(credit).map(c => <li key={c.practiceId + c.confirmedAt + c.reviewer} className={'confirm-state ' + c.state}>{messages.confirmationLine(c)}</li>)}</ul></section>}{assessment.practices.map(p => <details key={p.id}><summary><span className={'status-dot ' + p.status}/><strong>{p.id}</strong> {label(language, 'practice', p.id)}<small>{label(language, 'status', p.status)}{credit?.records.some(r => r.practiceId === p.id && r.state === 'stale') ? ' · ' + t(language, 'ui.confirm.staleTag') : credit?.records.some(r => r.practiceId === p.id && r.state === 'credited') ? ' · ' + t(language, 'ui.confirm.confirmedTag') : ''}</small></summary><p>{messages.reasonText(p)}</p>{p.evidence.map(e => <blockquote key={e.path + e.line}>{e.path}:{e.line}<br/>{e.text}</blockquote>)}<p>{messages.suggestionText(p)}</p>{credit && <PracticeConfirm key={assessment.id + p.id} practice={p} assessment={assessment} records={credit.records} reviewer={reviewer} language={language} disk={disk} dirty={artifactsDirty} onReviewer={setReviewer} onConfirmed={refreshConfirmations}/>}</details>)}</div> : view === 'questions' ? <div className="findings-list">{assessment.decisions.length ? assessment.decisions.map((e, i) => <button disabled={pending} className="finding" key={e.path + e.line} onClick={() => pickFinding(messages.decisionFinding(e, i))}><div><span className="finding-meta">{e.path}:{e.line}</span><strong className="decision-text">{e.text}</strong></div></button>) : <p className="empty">{t(language, 'ui.app.noDecisions')}</p>}</div> : <div className="trace-list">{assessment.traceability.length ? assessment.traceability.map((link, i) => <p key={i}><span className={'pill ' + (link.resolved ? '' : 'warning')}>{t(language, link.resolved ? 'ui.app.linked' : 'ui.app.unresolved')}</span> {link.from}:{link.evidence.line} → <strong>{link.to}</strong></p>) : <p>{t(language, 'ui.app.noReferences')}</p>}<p className="fine">{t(language, 'ui.app.linkNote')}</p></div>)}
      {/* Mounted behind the other tabs, so its report is still there on return. */}
      {!emptyRepository && !awaitingFeature && <Planning shown={view === 'planning'} language={language} disk={disk} set={scoped} extras={planningExtras} feature={feature ?? (localRead.current === CHANGED ? null : localRead.current)} changed={!feature && localRead.current === CHANGED} select={selectSource}/>}
      {!emptyRepository && assessment && view !== 'planning' && previous && <p className="fine">{t(language, 'ui.app.previous')}: {previous.summary.score === null ? incomplete.toLowerCase() : previous.summary.score + '/' + previous.summary.maximum} · {findingCount(previous.findings.length)} · {previous.id.slice(0, 8)} · {t(language, 'ui.app.rubric', { version: previous.rubricVersion })}</p>}
    </main><aside ref={detailPanel} className={'detail-panel' + (panels.layout.right.collapsed ? ' collapsed' : '')}><div className="detail-content" ref={detailContent}><div className="panel-header"><h2 className="panel-title" ref={sourceHeading} tabIndex={-1}>{t(language, 'ui.common.sourceText')}</h2><span className="pill">{t(language, disk ? 'ui.common.workspace' : 'ui.app.inMemory')}</span><PanelToggle side="right" panels={panels} language={language} controls="source-panel-body"/></div><div className="panel-body" id="source-panel-body" hidden={panels.layout.right.collapsed}><section className="editor-panel"><p className="document-path">{selected || t(language, 'ui.app.selectArtifact')}</p><textarea disabled={pending} readOnly={!artifact} ref={editor} aria-label={t(language, 'ui.app.editor')} spellCheck={false} value={artifact?.content ?? ''} onChange={e => edit(e.target.value)} rows={15}/><p className="fine">{t(language, 'ui.app.directEdits')}</p></section><fieldset disabled={pending} className="mutation-controls"><ReviewPanel key={reviewContext} active={tab === 'analyze'} onDraftChange={setProposalDirty} onReject={() => setStatus('ui.app.proposalRejected')} artifact={artifact} finding={selectedFinding} clarification={clarification} local={local} disk={disk} language={language} onApply={accept} onError={fail}/></fieldset></div></div><PanelResizer side="right" panels={panels} language={language} panel={() => detailPanel.current}/></aside></div>
    <footer>SpecTorque · Apache-2.0 <span>{t(language, 'ui.app.footer')}</span></footer>
  </div>;
}

/** What a repository without specifications offers: the folder that was read and the ways to start. */
function EmptyRepository({ language, folder, onBuild, onSource, onProvider }: { language: Language; folder: string; onBuild: () => void; onSource: (source: WorkbenchSource) => void; onProvider?: () => void }) {
  const starts = [
    { id: 'new', icon: sourceIcons.draft, name: t(language, 'ui.app.newSpec'), hint: t(language, 'ui.app.start.new'), open: onBuild },
    { id: 'import', icon: sourceIcons.files, name: t(language, 'ui.source.importMenu'), hint: t(language, 'ui.app.start.import'), open: () => onSource('files') },
    ...(onProvider ? [{ id: 'provider', icon: sourceIcons['github-projects'], name: t(language, 'ui.app.start.providerName'), hint: t(language, 'ui.app.start.provider'), open: onProvider }] : []),
    { id: 'example', icon: sourceIcons.examples, name: t(language, 'lifecycle.connection.openExample'), hint: t(language, 'ui.app.start.example'), open: () => onSource('examples') },
  ];
  return <section className="empty-repository">
    <header><span className="source-emblem"><StrokeIcon path={sourceIcons.repository} size={24}/></span>
      <div><p>{t(language, 'ui.app.start.none')}</p>
        <p className="empty-folder">{t(language, 'ui.app.start.folder')} <strong>{folder}</strong></p></div></header>
    <ul>{starts.map(start => <li key={start.id}>
      <button type="button" aria-labelledby={`start-${start.id}`} aria-describedby={`start-${start.id}-hint`} onClick={start.open}>
        <span className="source-tile"><StrokeIcon path={start.icon} size={19}/></span>
        <span><strong id={`start-${start.id}`}>{start.name}</strong><small id={`start-${start.id}-hint`}>{start.hint}</small></span>
        <StrokeIcon path="M9 5l7 7-7 7" size={16}/>
      </button></li>)}</ul>
  </section>;
}

/** #172: a dimension's bar in three segments (signal, verified, missing), named in words for assistive technology. */
function SegmentedTrack({ score, confirmed, messages }: { score: number | null; confirmed: number; messages: ReturnType<typeof presentation> }) {
  if (score == null) return <div className="track"/>;
  const { signal, verified } = dimensionSegments(score);
  // #216: `score` is the automatic score; the confirmed share a person's confirmations add is drawn after the verified one.
  return <div className="track" role="img" aria-label={messages.segmentsText(score, confirmed)}><i className="signal" style={{ width: signal / 3 * 100 + '%' }}/><i className="verified" style={{ width: verified / 3 * 100 + '%' }}/>{confirmed > 0 && <i className="confirmed" style={{ width: confirmed / 3 * 100 + '%' }}/>}</div>;
}
