import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import { isProvider, type WorkbenchSource } from './ProviderConnection.js';

const labels: Record<WorkbenchSource, MessageKey | 'Azure Boards' | 'Jira Cloud' | 'GitHub Projects'> = {
  repository: 'lifecycle.connection.repository',
  folder: 'ui.source.importFolder',
  files: 'ui.source.import',
  draft: 'ui.source.reviewDraft',
  snapshot: 'lifecycle.heading',
  'public-github': 'lifecycle.connection.publicGitHub',
  'azure-devops': 'Azure Boards',
  'jira-cloud': 'Jira Cloud',
  'github-projects': 'GitHub Projects',
  examples: 'ui.source.samples',
};

/** A source or fact glyph: a single stroke path in a 24 × 24 box. */
export function StrokeIcon({ path, size }: { path: string; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

export function sourceName(language: Language, source: WorkbenchSource) {
  const name = labels[source];
  return isProvider(source) ? name : t(language, name as MessageKey);
}

const groups: Array<{ name: MessageKey; entries: WorkbenchSource[] }> = [
  { name: 'lifecycle.connection.currentProject', entries: ['repository'] },
  { name: 'lifecycle.connection.files', entries: ['folder', 'files', 'draft', 'snapshot'] },
  { name: 'lifecycle.connection.online', entries: ['public-github', 'github-projects', 'azure-devops', 'jira-cloud'] },
  { name: 'lifecycle.connection.learn', entries: ['examples'] },
];

// One stroke glyph per source, drawn for a 24 × 24 box. Providers are shown by what they hold, not by a vendor mark.
export const sourceIcons: Record<WorkbenchSource, string> = {
  repository: 'M3 7V5h7l2 2h9v12H3zM10 11l-2 2 2 2m4-4l2 2-2 2',
  folder: 'M3 19V5h6l2 2h8v3M3 19l3-9h16l-3 9z',
  files: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6m-6 4h6',
  draft: 'M9 4H6v17h5M15 4h3v6M9 3h6v3H9zM9 11h4M13 21l1-3 6-6 2 2-6 6z',
  snapshot: 'M14 3v4h4M14 3H7v9m7-9l4 4v14H7v-3M3 15h8m-3-3l3 3-3 3',
  'public-github': 'M21 11a9 9 0 1 0-10 9.9M3.6 9h16.8M3.6 15H12M11.5 3a17 17 0 0 0 0 18M12.5 3c1.6 2.6 2.4 5.4 2.5 8M17 16l-2 2 2 2m3-4l2 2-2 2',
  'github-projects': 'M3 4h18v16H3zM9 4v16M15 4v16M5 8h2m4 0h2m4 0h2M5 11h2m4 0h2',
  'azure-devops': 'M4 4h6m4 0h6M4 8h6v12H4zm10 0h6v7h-6z',
  'jira-cloud': 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v2m0 2v2m0 2v2',
  examples: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7.5 15h9',
};

export function SourcesPage({ open, language, activeSource, connectedSource, source, onSource, local, providersEnabled, pending, atProviders, children }: {
  open: boolean;
  language: Language;
  activeSource: WorkbenchSource;
  connectedSource?: WorkbenchSource;
  source: WorkbenchSource;
  onSource: (source: WorkbenchSource) => void;
  local: boolean;
  providersEnabled: boolean;
  pending: boolean;
  /** Opened to choose a provider: the first one takes the focus instead of the page heading. */
  atProviders: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const detail = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const first = atProviders ? list.current?.querySelector<HTMLButtonElement>(`[data-source-option="${groups.flatMap(group => group.entries).find(isProvider)}"]`) : null;
    // The ring shows after a mouse click too: nothing else on the page points to the providers.
    if (first) first.focus({ focusVisible: true });
    else heading.current?.focus();
  }, [open]);
  return <main className="sources-page" hidden={!open}>
    <h1 className="sr-only" ref={heading} tabIndex={-1}>{t(language, 'lifecycle.connection.sources')}</h1>
    <div className="sources-layout">
      <nav className="sources-list" ref={list} aria-label={t(language, 'lifecycle.connection.availableSources')}>
        {groups.map(group => <section key={group.name}>
          <h2>{t(language, group.name)}</h2>
          {group.entries.filter(id => !isProvider(id) || providersEnabled).map(id => <button key={id}
            type="button" aria-current={id === source ? 'true' : undefined}
            data-source-option={id} disabled={pending || (!local && (id === 'public-github' || id === 'repository'))}
            onClick={() => { onSource(id); if (window.matchMedia('(max-width: 640px)').matches) detail.current?.focus(); }}>
            <span className="source-tile"><StrokeIcon path={sourceIcons[id]} size={17}/></span>
            <span>{sourceName(language, id)}
              {id === 'public-github' && <small>{t(language, 'lifecycle.connection.publicHint')}</small>}
              {isProvider(id) && <small>{t(language, 'lifecycle.connection.readOnlyLabel')}</small>}
            </span>
            {id === activeSource ? <em className="source-badge in-use">{t(language, 'lifecycle.connection.inUse')}</em>
              : id === connectedSource && <em className="source-badge">{t(language, 'lifecycle.connection.connectedBadge')}</em>}
          </button>)}
        </section>)}
      </nav>
      <section className="sources-detail" aria-labelledby="selected-source-heading">
        <header className="sources-detail-heading">
          <span className="source-emblem"><StrokeIcon path={sourceIcons[source]} size={22}/></span>
          <div><h2 ref={detail} tabIndex={-1} id="selected-source-heading">{sourceName(language, source)}</h2>
            <p>{t(language, `lifecycle.connection.about.${source}`)}</p></div>
          {isProvider(source) && <span className="pill">{t(language, 'lifecycle.connection.readOnlyLabel')}</span>}
        </header>
        {children}
      </section>
    </div>
  </main>;
}
