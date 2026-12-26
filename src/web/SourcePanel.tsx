import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkbenchSource } from './ProviderConnection.js';
import { classifyArtifact, documentUnits, fitsReadLimit, READ_LIMIT, type DocumentUnit } from '../core/artifacts.js';
import { t } from '../core/i18n.js';
import type { Artifact, ArtifactSet, Language } from '../core/types.js';
import { InterfaceError } from './errors.js';
import { api, ApiError } from './api.js';
import { selectMarkdownFiles, selectProjectFolder } from './import-selection.js';
import { sampleSet } from './samples.js';
import { sourceName } from './SourcesPage.js';
import { ActionIcon, SourceCard, type SourceFact, type SourceStatus } from './SourceCard.js';
import { DocumentList, type DocumentScope } from './DocumentList.js';
import { PanelResizer, PanelToggle, type PanelLayout } from './Panels.js';
import { LimitHint } from './LimitHint.js';
// The changed set as a local scope; a NUL never occurs in a feature ID.
export const CHANGED = '\0changed';
interface LocalInfo { total: number; features: DocumentUnit[]; preselected: string | null; changed: boolean }
const scopeOf = (choice: string | null): DocumentScope => choice === null ? 'all' : choice === CHANGED ? 'changed' : { feature: choice };
// A choice, and so the large-tree empty state that asks for it, needs more than one feature.
const choosable = (info: LocalInfo) => info.features.length > 1;
// `index`: an empty set standing in for a work tree too large to read at once, until a feature is chosen.
export type ImportKind = 'file' | 'workspace' | 'draft' | 'sample' | 'index';
export function SourcePanel({ source, activeSource, displayName, sourcesOpen, controlsTarget, onChangeSource, set, scoped, feature, onFeature, selected, language, local, pending, panels, onLoad, canAutoLoad, onSelect, onError, onClearError, onPasteDraftChange }: { source: WorkbenchSource; activeSource: WorkbenchSource; displayName: string; sourcesOpen: boolean; onChangeSource: (target?: WorkbenchSource) => void; controlsTarget: HTMLDivElement | null; set: ArtifactSet; scoped: ArtifactSet; feature: string | null; onFeature: (feature: string | null) => void; selected: string; language: Language; local: boolean; pending: boolean; panels: PanelLayout; onLoad: (set: ArtifactSet, kind?: ImportKind, auto?: boolean, localScope?: string | null, planningExtras?: Artifact[], origin?: WorkbenchSource, keep?: boolean) => boolean; canAutoLoad: () => boolean; onPasteDraftChange: (dirty: boolean) => void; onSelect: (path: string) => void; onError: (error: unknown) => void; onClearError: () => void }) {
  const input = useRef<HTMLInputElement>(null); const folderInput = useRef<HTMLInputElement>(null); const aside = useRef<HTMLElement>(null);
  const collapsed = panels.layout.left.collapsed;
  const [repo, setRepo] = useState(''); const sourceRequest = useRef(0); const [busy, setBusy] = useState(false); const [text, setText] = useState('');
  const previous = useRef({ source, sourcesOpen });
  useLayoutEffect(() => {
    if (previous.current.source === source && previous.current.sourcesOpen === sourcesOpen) return;
    previous.current = { source, sourcesOpen };
    // Leaving a source cancels the read it asked for. The startup read (request 0) was asked for by none, so it goes on:
    // only another read or load supersedes it.
    if (sourceRequest.current) sourceRequest.current++;
    setBusy(false); setReading(undefined);
  }, [source, sourcesOpen]);
  // What is being read from disk. `again`: the open scope, asked for with Refresh.
  const [reading, setReading] = useState<{ scope: DocumentScope; again: boolean }>();
  const [localInfo, setLocalInfo] = useState<LocalInfo>();
  // Where the open set came from, for the source card: when the work tree was read, and which public repository.
  const [readAt, setReadAt] = useState<Date>(); const [loadedRepo, setLoadedRepo] = useState('');
  // The loaded local scope: undefined before a load, null for the whole work tree, CHANGED, else a feature ID.
  const [localScope, setLocalScope] = useState<string | null>();
  // Set once the server reports its preselected feature gone from disk, so Reload reads what is left instead.
  // Any other failure (no connection, a server error) keeps the preselection for the next Reload.
  const preselectionGone = useRef(false);
  async function importFiles(list: FileList | null, kind: 'files' | 'folder') {
    if (!list?.length) return;
    const request = ++sourceRequest.current; setReading(undefined);
    try {
      // Capture only the selected inputs before awaiting a read. The change handler resets the live FileList.
      const { name, selected } = kind === 'folder' ? selectProjectFolder(list) : selectMarkdownFiles(list);
      const artifacts: Artifact[] = [];
      const planningExtras: Artifact[] = [];
      for (const { file, path, document } of selected) {
        const content = await file.text();
        if (request !== sourceRequest.current) return;
        (document ? artifacts : planningExtras).push(classifyArtifact(path, content));
      }
      onLoad({ name, artifacts }, 'file', false, null, planningExtras, kind);
    } catch (e) { if (request === sourceRequest.current) onError(e); }
  }
  // Large workspaces load one feature at a time; the index itself never reads document content.
  // Without a choice, this reads what the server was started for: its preselected feature or changed
  // set, or the whole work tree when it fits one read. Above the limit it reads nothing and offers the picker.
  async function loadLocal(choice?: string | null, auto = false, again = false) {
    // Startup always yields to an explicit selection, even if the server connects after the selection.
    const request = auto ? 0 : ++sourceRequest.current;
    if (!auto) setReading({ scope: scopeOf(choice ?? null), again });
    let info: LocalInfo | undefined;
    let target: string | null | undefined;
    try {
      info = await api<LocalInfo>('features');
      if (request !== sourceRequest.current) return;
      // A startup read never displaces work already started.
      if (auto && !canAutoLoad()) { setLocalInfo(info); return; }
      // The whole tree is read only while it fits; otherwise fall back to the preselection, the only feature or the choice.
      const whole = fitsReadLimit(info) ? null : info.features.length === 1 ? info.features[0].id : undefined;
      target = choice === null ? whole : choice !== undefined ? choice : info.changed ? CHANGED : (preselectionGone.current ? null : info.preselected) ?? whole;
      // Reload read the index: an earlier failed read is no longer the current state.
      if (target === undefined) { setLocalInfo(info); setLocalScope(undefined); if (!auto) onClearError(); standIn(info, auto); return; }
      const loaded = await api<ArtifactSet>(target === CHANGED ? 'workspace?changed=1' : target ? 'workspace?feature=' + encodeURIComponent(target) : 'workspace');
      if (request !== sourceRequest.current) return;
      // The picker updates with the load, so it never flashes while a read is in flight.
      setLocalInfo(info);
      if (onLoad(loaded, 'workspace', auto, target, [], undefined, again)) { setLocalScope(target); setReadAt(new Date()); }
    } catch (e) {
      if (request !== sourceRequest.current) return;
      if (info) setLocalInfo(info);
      // The feature is gone: the next Refresh reads what is left instead of asking for it again.
      if (e instanceof ApiError && e.reason === 'feature' && (choice === undefined || choice === localScope)) {
        if (target === info?.preselected) preselectionGone.current = true;
        setLocalScope(undefined);
      }
      if (info) standIn(info);
      onError(e);
    } finally {
      if (!auto && request === sourceRequest.current) setReading(undefined);
      // Keep the startup index available for manual use after an import supersedes its workspace read.
      if (auto && request !== sourceRequest.current && info) {
        const index = info;
        setLocalInfo(previous => previous ?? index);
      }
    }
  }
  // #177: until a feature is chosen, an empty state stands in for a work tree too large to read at once, so the untouched
  // sample is not read as its assessment. Offered only with a choice (more than one feature). Unless a person asked for the
  // work tree, `load` refuses it once anything else was loaded or work has started.
  function standIn(info: LocalInfo, auto = true) {
    if (!fitsReadLimit(info) && choosable(info)) onLoad({ name: '', artifacts: [] }, 'index', auto);
  }
  useEffect(() => { if (local) void loadLocal(undefined, true); }, [local]);
  // A work tree read whole is narrowed in memory, like every other source. Otherwise another choice is another read.
  const memory = activeSource !== 'repository' || localScope === null || !localInfo;
  const loadedUnits = useMemo(() => documentUnits(set.artifacts), [set]);
  const units = memory ? loadedUnits : localInfo.features;
  const scope: DocumentScope = memory ? feature === null ? 'all' : { feature } : localScope === undefined ? 'none' : scopeOf(localScope);
  const fits = !!localInfo && fitsReadLimit(localInfo);
  async function remote(source = repo, again = false) {
    const request = ++sourceRequest.current; setReading(undefined);
    setBusy(true);
    try {
      const workspace = await api<ArtifactSet>('github', { source });
      if (request !== sourceRequest.current) return;
      if (workspace.artifacts.length === 0) onError(new InterfaceError('lifecycle.connection.empty'));
      else if (onLoad(workspace, 'file', false, null, [], 'public-github', again)) setLoadedRepo(source.trim());
    } catch (e) {
      if (request === sourceRequest.current) onError(e);
    } finally {
      if (request === sourceRequest.current) setBusy(false);
    }
  }
  const importFolder = source === 'folder';
  const importAction = <>
    <p>{t(language, importFolder ? 'ui.source.importFolderHint' : 'ui.source.importFilesHint')}</p>
    <button type="button" onClick={() => (importFolder ? folderInput.current : input.current)?.click()}>
      <ActionIcon name={importFolder ? 'folder' : 'file'}/>{t(language, importFolder ? 'ui.source.importFolder' : 'ui.source.import')}
    </button>
  </>;
  const reloadAction = <button disabled={!local || pending} type="button" onClick={() => void loadLocal(localScope, false, activeSource === 'repository')}><ActionIcon name="reload"/>{t(language, 'ui.source.reload')}</button>;
  const draftPanel = <div className="paste"><label className="field"><span>{t(language, 'ui.source.specText')}</span><textarea value={text} rows={5} onChange={e => { setText(e.target.value); onPasteDraftChange(Boolean(e.target.value)); }}/></label><button disabled={!text.trim()} onClick={() => { if (onLoad({ name: t(language, 'ui.source.pastedName'), artifacts: [classifyArtifact('spec.md', text)] }, 'draft')) { setText(''); onPasteDraftChange(false); } }}>{t(language, 'ui.source.analyzeText')}</button></div>;
  const publicRepository = <form className="public-repo" onSubmit={event => {
    event.preventDefault();
    if (repo.trim() && local && !busy) void remote();
  }}><label className="field repo-field"><span>{t(language, 'ui.source.repository')}</span>
    <input value={repo} onChange={e => setRepo(e.target.value)} placeholder="owner/repo"/>
  </label><button type="submit" disabled={!repo.trim() || busy || !local}>
    {t(language, busy ? 'ui.source.importing' : 'ui.source.findArtifacts')}
  </button></form>;
  const examples = <>
    <button onClick={() => onLoad(sampleSet(false, language), 'sample')}>{t(language, 'ui.source.ambiguousDraft')}</button>
    <button onClick={() => onLoad(sampleSet(true), 'sample')}>{t(language, 'ui.source.fullSample')}</button>
  </>;
  const controls = source === 'repository' ? reloadAction : source === 'public-github' ? publicRepository
    : (source === 'files' || source === 'folder') ? importAction : source === 'draft' ? draftPanel
      : source === 'examples' ? examples : null;
  const held = memory ? set.artifacts.length : localInfo.total;
  const count: SourceFact = { icon: 'files', text: [units.length > 1 && t(language, 'ui.source.features', { count: units.length }),
    t(language, 'ui.source.documents', { count: held })].filter(Boolean).join(' · ') };
  const kept: SourceFact = { icon: 'local', text: t(language, 'ui.source.notUploaded') };
  const cardStatus: Partial<Record<WorkbenchSource, SourceStatus>> = { repository: 'disk', draft: 'unsaved', 'public-github': 'noToken', examples: 'demo' };
  const cardFacts: Array<SourceFact | false | undefined> = activeSource === 'repository' ? [
    { icon: 'folder', text: displayName },
    count, readAt && { icon: 'clock', text: t(language, 'ui.source.readAt', { time: readAt.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }) }) },
  ] : activeSource === 'folder' ? [{ icon: 'folder', text: set.name }, count, kept]
    : activeSource === 'files' ? [count, kept]
      : activeSource === 'draft' ? [{ icon: 'files', text: t(language, 'ui.source.draftLines', { count: (set.artifacts[0]?.content ?? '').split('\n').length }) }, { icon: 'note', text: t(language, 'ui.source.notAFile') }]
        : activeSource === 'public-github' ? [{ icon: 'folder', text: loadedRepo || set.name }, count]
          : [{ icon: 'files', text: displayName }, { icon: 'note', text: t(language, 'ui.source.notYours') }];
  const again = reading?.again ?? false;
  return <aside ref={aside} className={'source-panel' + (collapsed ? ' collapsed' : '')}>
    {controlsTarget && controls && createPortal(
      <fieldset disabled={pending} className="source-toolbar-fields">{controls}</fieldset>, controlsTarget)}
    <p aria-live="polite" className="sr-only">{reading && t(language, again ? 'ui.source.refreshing' : 'ui.source.reading')}</p>
    <div className="capture-items-body">
    <div className="panel-header"><h2 className="panel-title">{t(language, 'ui.common.artifacts')}</h2><PanelToggle side="left" panels={panels} language={language} controls="artifacts-panel-body"/></div>
    {collapsed ? <div className="active-source">
      <button disabled={pending} aria-label={t(language, 'lifecycle.connection.changeSource')} onClick={() => onChangeSource()}><ActionIcon name="switch"/></button>
    </div> : <SourceCard language={language} source={activeSource} name={sourceName(language, activeSource)} status={cardStatus[activeSource] ?? 'memory'}
      facts={cardFacts} disabled={pending} onChange={() => onChangeSource()}>
      {activeSource === 'repository' && !sourcesOpen && <button disabled={!local || pending} type="button" className={again ? 'refreshing' : undefined} aria-disabled={again || undefined}
        aria-label={t(language, 'ui.source.reload')} onClick={() => { if (!again) void loadLocal(localScope, false, true); }}>
        <ActionIcon name="reload"/>{t(language, again ? 'ui.source.refreshing' : 'ui.source.refresh')}</button>}
      {activeSource === 'folder' && <button disabled={pending} type="button" onClick={() => folderInput.current?.click()}><ActionIcon name="folder"/>{t(language, 'ui.source.reimport')}</button>}
      {activeSource === 'files' && <button disabled={pending} type="button" onClick={() => input.current?.click()}><ActionIcon name="file"/>{t(language, 'ui.source.reimport')}</button>}
      {activeSource === 'public-github' && loadedRepo && <button disabled={pending || !local} type="button" className={busy ? 'refreshing' : undefined} aria-disabled={busy || undefined}
        onClick={() => { if (!busy) void remote(loadedRepo, true); }}><ActionIcon name="reload"/>{t(language, busy ? 'ui.source.refreshing' : 'ui.source.refresh')}</button>}
      {activeSource === 'examples' && <button disabled={pending} type="button" onClick={() => onChangeSource('examples')}>{t(language, 'ui.source.anotherExample')}</button>}
    </SourceCard>}
    {/* Only the content is disabled while an operation is pending; the panel can still collapse. */}
    <fieldset disabled={pending} className="panel-body mutation-controls" id="artifacts-panel-body" hidden={collapsed}>
    <input ref={input} type="file" accept=".md" multiple hidden onChange={e => { void importFiles(e.target.files, 'files'); e.target.value = ''; }}/>
    <input ref={node => { folderInput.current = node; if (node) node.webkitdirectory = true; }} type="file" hidden onChange={e => { void importFiles(e.target.files, 'folder'); e.target.value = ''; }}/>
    {!local && <p className="fine">{t(language, 'ui.source.startServer')}</p>}
    {scope === 'none' && localInfo && !fits && <p className="fine">{t(language, 'ui.source.tooManyDocuments', { total: localInfo.total, limit: READ_LIMIT })}<LimitHint language={language} message="ui.source.tooManyDocuments"/></p>}
    {/* Another source starts with an empty search. A refresh, or another feature of the repository, keeps it. */}
    <DocumentList key={activeSource === 'repository' ? activeSource : activeSource + '\n' + set.name} language={language} units={units} artifacts={scoped.artifacts} scope={scope} readAll={memory ? set.artifacts : undefined} whole={memory || fits}
      changed={activeSource === 'repository' && Boolean(localInfo?.changed)} document={selected} reading={again ? undefined : reading?.scope} disabled={pending} onDocument={onSelect}
      onScope={next => {
        if (next === 'changed') void loadLocal(CHANGED);
        else if (memory) onFeature(next === 'all' ? null : next.feature);
        else void loadLocal(next === 'all' ? null : next.feature);
      }}/>
    <p className="privacy-note">◉ {t(language, 'ui.source.privacy')}</p></fieldset>
    </div>
    <PanelResizer side="left" panels={panels} language={language} panel={() => aside.current}/>
  </aside>;
}
