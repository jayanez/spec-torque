import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkbenchSource } from './ProviderConnection.js';
import { classifyArtifact, fitsReadLimit, listFeatures, READ_LIMIT } from '../core/artifacts.js';
import { label, t } from '../core/i18n.js';
import type { Artifact, ArtifactSet, Language } from '../core/types.js';
import type { FeatureSummary } from '../core/artifacts.js';
import { InterfaceError } from './errors.js';
import { api, ApiError } from './api.js';
import { selectMarkdownFiles, selectProjectFolder } from './import-selection.js';
import { sampleSet } from './samples.js';
import { sourceName } from './SourcesPage.js';
import { SourceCard, type SourceFact, type SourceStatus } from './SourceCard.js';
import { FeatureCombobox } from './FeatureCombobox.js';
import { PanelResizer, PanelToggle, type PanelLayout } from './Panels.js';
const WHOLE_TREE = '*';
// The changed set as a local scope; a NUL never occurs in a feature ID.
export const CHANGED = '\0changed';
interface LocalInfo { total: number; features: FeatureSummary[]; preselected: string | null; changed: boolean }
// The feature picker, and so the large-tree empty state that points to it, needs more than one feature.
const choosable = (info: LocalInfo) => info.features.length > 1;
// `index`: an empty set standing in for a work tree too large to read at once, until a feature is chosen.
export type ImportKind = 'file' | 'workspace' | 'draft' | 'sample' | 'index';
export function SourcePanel({ source, activeSource, displayName, sourcesOpen, controlsTarget, onChangeSource, set, selected, language, local, pending, panels, onLoad, canAutoLoad, onSelect, onError, onClearError, onPasteDraftChange }: { source: WorkbenchSource; activeSource: WorkbenchSource; displayName: string; sourcesOpen: boolean; onChangeSource: (target?: WorkbenchSource) => void; controlsTarget: HTMLDivElement | null; set: ArtifactSet; selected: string; language: Language; local: boolean; pending: boolean; panels: PanelLayout; onLoad: (set: ArtifactSet, kind?: ImportKind, auto?: boolean, localScope?: string | null, planningExtras?: Artifact[], origin?: WorkbenchSource) => boolean; canAutoLoad: () => boolean; onPasteDraftChange: (dirty: boolean) => void; onSelect: (path: string) => void; onError: (error: unknown) => void; onClearError: () => void }) {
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
    setBusy(false);
  }, [source, sourcesOpen]);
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
    const request = ++sourceRequest.current;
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
  async function loadLocal(choice?: string | null, auto = false) {
    // Startup always yields to an explicit selection, even if the server connects after the selection.
    const request = auto ? 0 : ++sourceRequest.current;
    let info: LocalInfo | undefined;
    let target: string | null | undefined;
    try {
      info = await api<LocalInfo>('features');
      if (request !== sourceRequest.current) return;
      // A startup read never displaces work already started.
      if (auto && !canAutoLoad()) { setLocalInfo(info); return; }
      // The whole tree is read only while it fits; otherwise fall back to the preselection or the picker.
      const whole = fitsReadLimit(info) ? null : undefined;
      target = choice === null ? whole : choice !== undefined ? choice : info.changed ? CHANGED : (preselectionGone.current ? null : info.preselected) ?? whole;
      // Reload read the index: an earlier failed read is no longer the current state.
      if (target === undefined) { setLocalInfo(info); setLocalScope(undefined); if (!auto) onClearError(); standIn(info); return; }
      const loaded = await api<ArtifactSet>(target === CHANGED ? 'workspace?changed=1' : target ? 'workspace?feature=' + encodeURIComponent(target) : 'workspace');
      if (request !== sourceRequest.current) return;
      // The picker updates with the load, so it never flashes while a read is in flight.
      setLocalInfo(info);
      if (onLoad(loaded, 'workspace', auto, target)) { setLocalScope(target); setReadAt(new Date()); }
    } catch (e) {
      if (request !== sourceRequest.current) return;
      if (info) setLocalInfo(info);
      if (choice === undefined && info?.preselected && target === info.preselected && e instanceof ApiError && e.reason === 'feature') preselectionGone.current = true;
      if (info) standIn(info);
      onError(e);
    } finally {
      // Keep the startup index available for manual use after an import supersedes its workspace read.
      if (auto && request !== sourceRequest.current && info) {
        const index = info;
        setLocalInfo(previous => previous ?? index);
      }
    }
  }
  // #177: until a feature is chosen, an empty state stands in for a work tree too large to read at once, so the untouched
  // sample is not read as its assessment. Offered only with the picker (more than one feature); `load` refuses it once
  // anything else was loaded or work has started.
  function standIn(info: LocalInfo) {
    if (!fitsReadLimit(info) && choosable(info)) onLoad({ name: '', artifacts: [] }, 'index', true);
  }
  useEffect(() => { if (local) void loadLocal(undefined, true); }, [local]);
  const loadedFeatures = listFeatures(set.artifacts);
  // The whole work tree is narrowed in memory with "Artifact set"; otherwise this picker reads another scope.
  const picker = (sourcesOpen ? source : activeSource) === 'repository' && local && localInfo && choosable(localInfo) && localScope !== null;
  const fits = !!localInfo && fitsReadLimit(localInfo);
  async function remote(source = repo) {
    const request = ++sourceRequest.current;
    setBusy(true);
    try {
      const workspace = await api<ArtifactSet>('github', { source });
      if (request !== sourceRequest.current) return;
      if (workspace.artifacts.length === 0) onError(new InterfaceError('lifecycle.connection.empty'));
      else if (onLoad(workspace, 'file', false, null, [], 'public-github')) setLoadedRepo(source.trim());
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
  const reloadAction = <button disabled={!local || pending} type="button" onClick={() => void loadLocal(localScope)}><ActionIcon name="reload"/>{t(language, 'ui.source.reload')}</button>;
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
  const localControls = <>
    {sourcesOpen && reloadAction}
    {picker && <FeatureCombobox label={t(language, 'ui.source.feature')} placeholder={t(language, 'ui.source.featureSearch')}
      empty={t(language, 'ui.source.featureEmpty')} value={localScope === null ? WHOLE_TREE : localScope ?? ''}
      options={[...(fits ? [{ value: WHOLE_TREE, label: t(language, 'ui.common.allDocuments') }] : []), ...localInfo.features.map(f => ({ value: f.id, label: f.layout ? f.id : t(language, 'ui.source.otherFeature', { id: f.id }) }))]}
      onChange={value => void loadLocal(value === WHOLE_TREE ? null : value)}/>}
    {picker && localScope === undefined && !fits && <p className="fine">{t(language, 'ui.source.tooManyDocuments', { total: localInfo.total, limit: READ_LIMIT })}</p>}
  </>;
  const controls = source === 'repository' ? localControls : source === 'public-github' ? publicRepository
    : (source === 'files' || source === 'folder') ? importAction : source === 'draft' ? draftPanel
      : source === 'examples' ? examples : null;
  const count: SourceFact = { icon: 'files', text: t(language, 'ui.source.files', { count: set.artifacts.length }) + ' · ' +
    t(language, 'ui.source.formats', { count: new Set(set.artifacts.map(a => a.framework)).size }) };
  const kept: SourceFact = { icon: 'local', text: t(language, 'ui.source.notUploaded') };
  const cardStatus: Partial<Record<WorkbenchSource, SourceStatus>> = { repository: 'disk', draft: 'unsaved', 'public-github': 'noToken', examples: 'demo' };
  const cardFacts: Array<SourceFact | false | undefined> = activeSource === 'repository' ? [
    { icon: 'folder', text: typeof localScope === 'string' && localScope !== CHANGED ? localScope : loadedFeatures.length === 1 && loadedFeatures[0].id !== '(root)' ? loadedFeatures[0].id : t(language, 'ui.common.allDocuments') },
    count, readAt && { icon: 'clock', text: t(language, 'ui.source.readAt', { time: readAt.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }) }) },
  ] : activeSource === 'folder' ? [{ icon: 'folder', text: set.name }, count, kept]
    : activeSource === 'files' ? [count, kept]
      : activeSource === 'draft' ? [{ icon: 'files', text: t(language, 'ui.source.draftLines', { count: (set.artifacts[0]?.content ?? '').split('\n').length }) }, { icon: 'note', text: t(language, 'ui.source.notAFile') }]
        : activeSource === 'public-github' ? [{ icon: 'folder', text: loadedRepo || set.name }, count]
          : [{ icon: 'files', text: displayName }, { icon: 'note', text: t(language, 'ui.source.notYours') }];
  return <aside ref={aside} className={'source-panel' + (collapsed ? ' collapsed' : '')}>
    {controlsTarget && controls && createPortal(
      <fieldset disabled={pending} className="source-toolbar-fields">{controls}</fieldset>, controlsTarget)}
    <div className="panel-header"><h2 className="panel-title">{t(language, 'ui.common.artifacts')}</h2><PanelToggle side="left" panels={panels} language={language} controls="artifacts-panel-body"/></div>
    {collapsed ? <div className="active-source">
      <button disabled={pending} aria-label={t(language, 'lifecycle.connection.changeSource')} onClick={() => onChangeSource()}><ActionIcon name="switch"/></button>
    </div> : <SourceCard language={language} source={activeSource} name={sourceName(language, activeSource)} status={cardStatus[activeSource] ?? 'memory'}
      facts={cardFacts} disabled={pending} onChange={() => onChangeSource()}>
      {activeSource === 'repository' && !sourcesOpen && <button disabled={!local || pending} type="button" aria-label={t(language, 'ui.source.reload')} onClick={() => void loadLocal(localScope)}><ActionIcon name="reload"/>{t(language, 'ui.source.reloadShort')}</button>}
      {activeSource === 'folder' && <button disabled={pending} type="button" onClick={() => folderInput.current?.click()}>{t(language, 'ui.source.reimport')}</button>}
      {activeSource === 'files' && <button disabled={pending} type="button" onClick={() => input.current?.click()}>{t(language, 'ui.source.reimport')}</button>}
      {activeSource === 'public-github' && loadedRepo && <button disabled={pending || busy || !local} type="button" onClick={() => void remote(loadedRepo)}>{t(language, 'ui.source.refresh')}</button>}
      {activeSource === 'examples' && <button disabled={pending} type="button" onClick={() => onChangeSource('examples')}>{t(language, 'ui.source.anotherExample')}</button>}
    </SourceCard>}
    {/* Only the content is disabled while an operation is pending; the panel can still collapse. */}
    <fieldset disabled={pending} className="panel-body mutation-controls" id="artifacts-panel-body" hidden={collapsed}>{!(loadedFeatures.length === 1 && loadedFeatures[0].id !== '(root)') && <p className="muted">{t(language, 'ui.source.reviewOne')}</p>}
    <input ref={input} type="file" accept=".md" multiple hidden onChange={e => { void importFiles(e.target.files, 'files'); e.target.value = ''; }}/>
    <input ref={node => { folderInput.current = node; if (node) node.webkitdirectory = true; }} type="file" hidden onChange={e => { void importFiles(e.target.files, 'folder'); e.target.value = ''; }}/>
    {!sourcesOpen && picker && localControls}
    {!local && <p className="fine">{t(language, 'ui.source.startServer')}</p>}
    <div className="file-heading"><strong>{t(language, 'ui.source.files', { count: set.artifacts.length })}</strong><span>{t(language, 'ui.source.formats', { count: new Set(set.artifacts.map(a => a.framework)).size })}</span></div>
    <div className="file-list">{set.artifacts.map(a => <button key={a.path} title={a.path} aria-pressed={selected === a.path} className={selected === a.path ? 'selected' : ''} onClick={() => onSelect(a.path)}><span className="file-icon">{a.role === 'tasks' ? '☑' : a.role === 'plan' ? '◇' : '≡'}</span><span><strong>{a.path.split('/').at(-1)}</strong><small>{label(language, 'role', a.role)} · {a.framework}{a.archived && ' · ' + t(language, 'ui.source.archived')}</small></span></button>)}</div>
    <p className="privacy-note">◉ {t(language, 'ui.source.privacy')}</p></fieldset>
    <PanelResizer side="left" panels={panels} language={language} panel={() => aside.current}/>
  </aside>;
}

const ICON_PATHS = {
  switch: 'M2 5h12m-3-3 3 3-3 3M14 11H2m3-3-3 3 3 3',
  folder: 'M2 5h4l1-2h3l1 2h3v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z',
  file: 'M9 2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6zM9 2v4h4M6 9h4m-4 2h4',
  // Circular arrow: read the local workspace again.
  reload: 'M13 8a5 5 0 1 1-1.46-3.54M13 2.5v3h-3',
};

/** Decorative icon for a source action; the button text stays the accessible name. */
function ActionIcon({ name }: { name: keyof typeof ICON_PATHS }) {
  return <svg className="action-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={ICON_PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
