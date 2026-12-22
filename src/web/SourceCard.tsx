import type { ReactNode } from 'react';
import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import type { WorkbenchSource } from './ProviderConnection.js';
import { sourceIcons } from './SourcesPage.js';

const FACT_ICONS = {
  folder: 'M3 7V5h7l2 2h9v12H3z',
  files: 'M8 3h7l4 4v14H8zM15 3v5h4M5 7H3v12h2',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18m0 4v5l3 2',
  local: 'M5 12a7 7 0 0 1 13-3a4.5 4.5 0 0 1 1 8.5M3 3l18 18M8 19h7',
  scope: 'M12 3v5m0 0H6v5m6-5h6v5M4 13h4v5H4zm6 0h4v5h-4zm6 0h4v5h-4z',
  items: 'M4 6l1.5 1.5L8 5m-4 7l1.5 1.5L8 11m-4 7l1.5 1.5L8 17m3-11h9m-9 6h9m-9 6h9',
  account: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-4 4-6 8-6s8 2 8 6',
  note: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18m0 8v5m0-8v.5',
};
export type SourceFact = { icon: keyof typeof FACT_ICONS; text: string };
export type SourceStatus = 'disk' | 'memory' | 'unsaved' | 'noToken' | 'readOnly' | 'offline' | 'demo';
const tones: Record<SourceStatus, string> = {
  disk: 'ok', memory: 'plain', unsaved: 'warn', noToken: 'info', readOnly: 'info', offline: 'plain', demo: 'plain',
};

function Icon({ path, size }: { path: string; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

/** What is open and where it came from: one status word, up to three facts, and the source's own action. */
export function SourceCard({ language, source, name, status, facts, disabled, onChange, children }: {
  language: Language; source: WorkbenchSource; name: string; status: SourceStatus; facts: Array<SourceFact | false | undefined>;
  disabled?: boolean; onChange: () => void; children?: ReactNode;
}) {
  return <section className="source-card" aria-label={t(language, 'lifecycle.connection.activeSource')}>
    <header><Icon path={sourceIcons[source]} size={18}/><strong>{name}</strong>
      <span className={'source-status ' + tones[status]}>{t(language, `ui.source.status.${status}`)}</span></header>
    <ul>{facts.filter(fact => !!fact).slice(0, 3).map(fact => <li key={fact.icon}><Icon path={FACT_ICONS[fact.icon]} size={14}/><span>{fact.text}</span></li>)}</ul>
    <div className="source-card-actions">
      <button type="button" disabled={disabled} aria-label={t(language, 'lifecycle.connection.changeSource')} onClick={onChange}>{t(language, 'ui.source.change')}</button>
      {children}
    </div>
  </section>;
}
