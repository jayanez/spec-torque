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

export function sourceName(language: Language, source: WorkbenchSource) {
  const name = labels[source];
  return isProvider(source) ? name : t(language, name as MessageKey);
}

const groups: Array<{ name: MessageKey; entries: WorkbenchSource[] }> = [
  { name: 'lifecycle.connection.currentProject', entries: ['repository'] },
  { name: 'lifecycle.connection.files', entries: ['folder', 'files', 'draft', 'snapshot'] },
  { name: 'lifecycle.connection.online', entries: ['public-github', 'azure-devops', 'jira-cloud', 'github-projects'] },
  { name: 'lifecycle.connection.learn', entries: ['examples'] },
];

const icons: Record<WorkbenchSource, string> = {
  repository: 'M6 4v12m0-4c7 0 12-1 12-7M6 4a2 2 0 1 0 0-4a2 2 0 1 0 0 4m0 16a2 2 0 1 0 0-4a2 2 0 1 0 0 4m12-15a2 2 0 1 0 0-4a2 2 0 1 0 0 4',
  folder: 'M3 7V5h7l2 2h9v12H3zm0 4h18',
  files: 'M8 3h7l4 4v14H8zM15 3v5h4M5 7H3v12h2',
  draft: 'M4 20h5l11-11-5-5L4 15zM12 7l5 5',
  snapshot: 'M3 4h18v5H3zm2 5v11h14V9M9 13h6',
  'public-github': 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18m-9 9h18m-9-9c-5 5-5 13 0 18m0-18c5 5 5 13 0 18',
  'azure-devops': 'M4 5h16M4 12h16M4 19h16m-12-9v4m8-11v4',
  'jira-cloud': 'M12 3l9 9-9 9-9-9zm0 5l4 4-4 4-4-4z',
  'github-projects': 'M3 4h18v16H3zm0 5h18m-12 0v11m6-11v11',
  examples: 'M12 6C8 3 5 3 3 4v14c3-1 6-1 9 2c3-3 6-3 9-2V4c-2-1-5-1-9 2zm0 0v14',
};

export function SourcesPage({ open, language, activeSource, source, onSource, onBack, local, providersEnabled, pending, children }: {
  open: boolean;
  language: Language;
  activeSource: WorkbenchSource;
  source: WorkbenchSource;
  onSource: (source: WorkbenchSource) => void;
  onBack: () => void;
  local: boolean;
  providersEnabled: boolean;
  pending: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const detail = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { if (open) heading.current?.focus(); }, [open]);
  return <main className="sources-page" hidden={!open}>
    <header className="sources-heading">
      <div><h1 ref={heading} tabIndex={-1}>{t(language, 'lifecycle.connection.sources')}</h1>
        <p>{t(language, 'lifecycle.connection.chooseSource')}</p></div>
      <button onClick={onBack}>{t(language, 'lifecycle.connection.backAnalyze')}</button>
    </header>
    <div className="sources-layout">
      <nav className="sources-list" aria-label={t(language, 'lifecycle.connection.availableSources')}>
        {groups.map(group => <section key={group.name}>
          <h2>{t(language, group.name)}</h2>
          {group.entries.filter(id => !isProvider(id) || providersEnabled).map(id => <button key={id}
            type="button" aria-current={id === source ? 'true' : undefined}
            data-source-option={id} disabled={pending || (!local && (id === 'public-github' || id === 'repository'))}
            onClick={() => { onSource(id); if (window.matchMedia('(max-width: 640px)').matches) detail.current?.focus(); }}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[id]}/></svg>
            <span>{sourceName(language, id)}
              {id === 'public-github' && <small>{t(language, 'lifecycle.connection.publicHint')}</small>}
              {isProvider(id) && <small>{t(language, 'lifecycle.connection.readOnlyLabel')}</small>}
            </span>
          </button>)}
        </section>)}
      </nav>
      <section className="sources-detail" aria-labelledby="selected-source-heading">
        <p className="fine">{t(language, 'lifecycle.connection.activeSource')} <strong>{sourceName(language, activeSource)}</strong></p>
        <h2 ref={detail} tabIndex={-1} id="selected-source-heading">{sourceName(language, source)}</h2>
        {children}
      </section>
    </div>
  </main>;
}
