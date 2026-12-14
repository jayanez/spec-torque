import { useEffect, useRef, useState } from 'react';
import { byCodePoint, classifyArtifact, excludedPath, fitsReadLimit, isFrameworkTemplate, isSpecCandidate, listFeatures, READ_LIMIT } from '../core/artifacts.js';
import { isPlanningExtraPath } from '../core/planning-native.js';
import { label, t } from '../core/i18n.js';
import type { Artifact, ArtifactSet, Language } from '../core/types.js';
import type { FeatureSummary } from '../core/artifacts.js';
import { api, ApiError } from './api.js';
import { InterfaceError } from './errors.js';
import { sampleSet } from './samples.js';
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
export function SourcePanel({ set, selected, language, local, pending, panels, onLoad, canAutoLoad, onSelect, onError, onClearError, onPasteDraftChange }: { set: ArtifactSet; selected: string; language: Language; local: boolean; pending: boolean; panels: PanelLayout; onLoad: (set: ArtifactSet, kind?: ImportKind, auto?: boolean, localScope?: string | null, planningExtras?: Artifact[]) => boolean; canAutoLoad: () => boolean; onPasteDraftChange: (dirty: boolean) => void; onSelect: (path: string) => void; onError: (error: unknown) => void; onClearError: () => void }) {
  const input = useRef<HTMLInputElement>(null); const folderInput = useRef<HTMLInputElement>(null); const aside = useRef<HTMLElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const collapsed = panels.layout.left.collapsed;
  const [repo, setRepo] = useState(''); const localRequest = useRef(0); const [busy, setBusy] = useState(false); const [paste, setPaste] = useState(false); const [text, setText] = useState('');
  const [localInfo, setLocalInfo] = useState<LocalInfo>();
  // The loaded local scope: undefined before a load, null for the whole work tree, CHANGED, else a feature ID.
  const [localScope, setLocalScope] = useState<string | null>();
  // Set once the server reports its preselected feature gone from disk, so Reload reads what is left instead.
  // Any other failure (no connection, a server error) keeps the preselection for the next Reload.
  const preselectionGone = useRef(false);
  function closeImport() {
    setImportOpen(false);
    importButton.current?.focus();
  }
  function chooseImport(picker: HTMLInputElement | null) {
    closeImport();
    picker?.click();
  }
  async function files(list: FileList | null) {
    if (!list?.length) return;
    // FileList is live: the input is reset while File.text() is still pending.
    const selectedFiles = Array.from(list);
    try {
      if (selectedFiles.length > 500) throw new InterfaceError('ui.source.tooManyFiles');
      const artifacts: Artifact[] = [];
      for (const f of selectedFiles) {
        if (f.size > 1_000_000 || !f.name.endsWith('.md')) throw new InterfaceError('ui.source.notMarkdown');
        // H92 (#92): an imported folder drops framework templates, as workspace discovery does. H153 (#153): a file the
        // user selected (no folder path) is explicit input and is read, even when it is named like a Spec Kit command.
        const path = f.webkitRelativePath || f.name;
        if (f.webkitRelativePath && isFrameworkTemplate(path)) continue;
        artifacts.push(classifyArtifact(path, await f.text()));
      }
      if (!artifacts.length) throw new InterfaceError('ui.source.onlyTemplates');
      if (new Set(artifacts.map(a => a.path)).size !== artifacts.length) throw new InterfaceError('ui.source.duplicateNames');
      onLoad({ name: selectedFiles[0].name, artifacts });
    } catch (e) { onError(e); }
  }
  async function folder(list: FileList | null) {
    if (!list?.length) return;
    try {
      // webkitRelativePath includes the selected directory name. Planning references are relative to its root.
      const name = list[0].webkitRelativePath.split('/')[0];
      const selected = Array.from(list, file => {
        const path = file.webkitRelativePath.slice(name.length + 1);
        return { file, path, document: isSpecCandidate(path, true) };
      }).filter(({ path, document }) => path && !path.includes('\\')
        && !path.split('/').some(segment => !segment || segment === '.' || segment === '..')
        && !excludedPath(path) && !isFrameworkTemplate(path) && (document || isPlanningExtraPath(path)));
      if (!selected.some(({ document }) => document)) throw new InterfaceError('ui.source.noFolderDocuments');
      if (selected.length > READ_LIMIT) throw new InterfaceError('ui.source.tooManyFiles');
      if (new Set(selected.map(({ path }) => path)).size !== selected.length) throw new InterfaceError('ui.source.duplicateNames');
      if (selected.some(({ file }) => file.size > 1_000_000)) throw new InterfaceError('ui.source.folderFileTooLarge');
      const artifacts: Artifact[] = [];
      const planningExtras: Artifact[] = [];
      for (const { file, path, document } of selected.sort((a, b) => byCodePoint(a.path, b.path))) {
        (document ? artifacts : planningExtras).push(classifyArtifact(path, await file.text()));
      }
      onLoad({ name, artifacts }, 'file', false, null, planningExtras);
    } catch (e) { onError(e); }
  }
  // Large workspaces load one feature at a time; the index itself never reads document content.
  // Without a choice, this reads what the server was started for: its preselected feature or changed
  // set, or the whole work tree when it fits one read. Above the limit it reads nothing and offers the picker.
  async function loadLocal(choice?: string | null, auto = false) {
    // Only the latest local load may replace the artifacts; an earlier, slower one is dropped.
    const request = ++localRequest.current;
    let info: LocalInfo | undefined;
    let target: string | null | undefined;
    try {
      info = await api<LocalInfo>('features');
      if (request !== localRequest.current) return;
      // On connect, an empty work tree keeps the sample, and nothing replaces work already started.
      if (auto && (info.total === 0 || !canAutoLoad())) { setLocalInfo(info); return; }
      // The whole tree is read only while it fits; otherwise fall back to the preselection or the picker.
      const whole = fitsReadLimit(info) ? null : undefined;
      target = choice === null ? whole : choice !== undefined ? choice : info.changed ? CHANGED : (preselectionGone.current ? null : info.preselected) ?? whole;
      // Reload read the index: an earlier failed read is no longer the current state.
      if (target === undefined) { setLocalInfo(info); setLocalScope(undefined); if (!auto) onClearError(); standIn(info); return; }
      const loaded = await api<ArtifactSet>(target === CHANGED ? 'workspace?changed=1' : target ? 'workspace?feature=' + encodeURIComponent(target) : 'workspace');
      if (request !== localRequest.current) return;
      // The picker updates with the load, so it never flashes while a read is in flight.
      setLocalInfo(info);
      if (onLoad(loaded, 'workspace', auto, target)) setLocalScope(target);
    } catch (e) {
      if (request !== localRequest.current) return;
      if (info) setLocalInfo(info);
      if (choice === undefined && info?.preselected && target === info.preselected && e instanceof ApiError && e.reason === 'feature') preselectionGone.current = true;
      if (info) standIn(info);
      onError(e);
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
  const picker = local && localInfo && choosable(localInfo) && localScope !== null;
  const fits = !!localInfo && fitsReadLimit(localInfo);
  async function remote() { setBusy(true); try { onLoad(await api<ArtifactSet>('github', { source: repo })); } catch (e) { onError(e); } finally { setBusy(false); } }
  return <aside ref={aside} className={'source-panel' + (collapsed ? ' collapsed' : '')}>
    <div className="panel-header"><h2 className="panel-title">{t(language, 'ui.common.artifacts')}</h2><PanelToggle side="left" panels={panels} language={language} controls="artifacts-panel-body"/></div>
    {/* Only the content is disabled while an operation is pending; the panel can still collapse. */}
    <fieldset disabled={pending} className="panel-body mutation-controls" id="artifacts-panel-body" hidden={collapsed}><p className="muted">{loadedFeatures.length === 1 && loadedFeatures[0].id !== '(root)' ? loadedFeatures[0].id : t(language, 'ui.source.reviewOne')}</p>
    <div className="source-actions">
      <div className="source-import" onKeyDown={e => {
        if (e.key !== 'Escape' || !importOpen) return;
        e.preventDefault();
        closeImport();
      }}>
        <button ref={importButton} type="button" aria-expanded={importOpen}
          aria-controls="source-import-options" onClick={() => setImportOpen(open => !open)}>
          <ActionIcon name="import"/>{t(language, 'ui.source.importMenu')} <span className="source-import-chevron" aria-hidden="true">▾</span>
        </button>
        <div id="source-import-options" className="source-import-options" hidden={!importOpen}>
          <div>
            <button type="button" aria-describedby="source-import-folder-hint" onClick={() => chooseImport(folderInput.current)}><ActionIcon name="folder"/>{t(language, 'ui.source.importFolder')}</button>
            <p id="source-import-folder-hint" className="fine">{t(language, 'ui.source.importFolderHint')}</p>
          </div>
          <div>
            <button type="button" aria-describedby="source-import-files-hint" onClick={() => chooseImport(input.current)}><ActionIcon name="file"/>{t(language, 'ui.source.import')}</button>
            <p id="source-import-files-hint" className="fine">{t(language, 'ui.source.importFilesHint')}</p>
          </div>
        </div>
      </div>
      <button type="button" aria-expanded={paste} aria-controls="source-draft-panel"
        onClick={() => setPaste(open => !open)}><ActionIcon name="draft"/>{t(language, 'ui.source.reviewDraft')}</button>
      {local && <button type="button" onClick={() => void loadLocal(localScope)}><ActionIcon name="reload"/>{t(language, 'ui.source.reload')}</button>}
    </div>
    <input ref={input} type="file" accept=".md" multiple hidden onChange={e => { void files(e.target.files); e.target.value = ''; }}/>
    <input ref={node => { folderInput.current = node; if (node) node.webkitdirectory = true; }} type="file" hidden onChange={e => { void folder(e.target.files); e.target.value = ''; }}/>
    <div id="source-draft-panel" className="paste" hidden={!paste}><label className="field"><span>{t(language, 'ui.source.specText')}</span><textarea value={text} rows={5} onChange={e => { setText(e.target.value); onPasteDraftChange(Boolean(e.target.value)); }}/></label><button disabled={!text.trim()} onClick={() => { if (onLoad({ name: t(language, 'ui.source.pastedName'), artifacts: [classifyArtifact('spec.md', text)] }, 'draft')) { setText(''); onPasteDraftChange(false); setPaste(false); } }}>{t(language, 'ui.source.analyzeText')}</button></div>
    {picker && <FeatureCombobox label={t(language, 'ui.source.feature')} placeholder={t(language, 'ui.source.featureSearch')}
      empty={t(language, 'ui.source.featureEmpty')} value={localScope === null ? WHOLE_TREE : localScope ?? ''}
      options={[...(fits ? [{ value: WHOLE_TREE, label: t(language, 'ui.common.allDocuments') }] : []), ...localInfo.features.map(f => ({ value: f.id, label: f.layout ? f.id : t(language, 'ui.source.otherFeature', { id: f.id }) }))]}
      onChange={value => void loadLocal(value === WHOLE_TREE ? null : value)}/>}
    {picker && localScope === undefined && !fits && <p className="fine">{t(language, 'ui.source.tooManyDocuments', { total: localInfo.total, limit: READ_LIMIT })}</p>}
    <label className="field repo-field"><span>{t(language, 'ui.source.repository')}</span><input value={repo} onChange={e => setRepo(e.target.value)} placeholder="owner/repo"/></label><button disabled={!repo.trim() || busy || !local} onClick={() => void remote()}>{t(language, busy ? 'ui.source.importing' : 'ui.source.findArtifacts')}</button>
    {!local && <p className="fine">{t(language, 'ui.source.startServer')}</p>}
    <div className="file-heading"><strong>{t(language, 'ui.source.files', { count: set.artifacts.length })}</strong><span>{t(language, 'ui.source.formats', { count: new Set(set.artifacts.map(a => a.framework)).size })}</span></div>
    <div className="file-list">{set.artifacts.map(a => <button key={a.path} title={a.path} aria-pressed={selected === a.path} className={selected === a.path ? 'selected' : ''} onClick={() => onSelect(a.path)}><span className="file-icon">{a.role === 'tasks' ? '☑' : a.role === 'plan' ? '◇' : '≡'}</span><span><strong>{a.path.split('/').at(-1)}</strong><small>{label(language, 'role', a.role)} · {a.framework}{a.archived && ' · ' + t(language, 'ui.source.archived')}</small></span></button>)}</div>
    <details className="samples"><summary>{t(language, 'ui.source.samples')}</summary><button onClick={() => onLoad(sampleSet(false, language), 'sample')}>{t(language, 'ui.source.ambiguousDraft')}</button><button onClick={() => onLoad(sampleSet(true), 'sample')}>{t(language, 'ui.source.fullSample')}</button></details>
    <p className="privacy-note">◉ {t(language, 'ui.source.privacy')}</p></fieldset>
    <PanelResizer side="left" panels={panels} language={language} panel={() => aside.current}/>
  </aside>;
}

const ICON_PATHS = {
  // Tray with an arrow coming in: bring files from disk.
  import: 'M8 2v8m0 0L5 7m3 3 3-3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2',
  folder: 'M2 5h4l1-2h3l1 2h3v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z',
  file: 'M9 2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6zM9 2v4h4M6 9h4m-4 2h4',
  draft: 'M7 3H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3M7 10l.5-2.5L12 3l2 2-4.5 4.5z',
  // Circular arrow: read the local workspace again.
  reload: 'M13 8a5 5 0 1 1-1.46-3.54M13 2.5v3h-3',
};

/** Decorative icon for a source action; the button text stays the accessible name. */
function ActionIcon({ name }: { name: keyof typeof ICON_PATHS }) {
  return <svg className="action-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={ICON_PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
