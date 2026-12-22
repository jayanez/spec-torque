import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isProvider, providerNames, type WorkbenchSource } from './ProviderConnection.js';
import { Countdown } from './Countdown.js';
import { SourceCard } from './SourceCard.js';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t } from '../core/i18n.js';
import {
  inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot,
  snapshotText, type SourceSnapshotV1,
} from '../core/lifecycle.js';
import type { Language } from '../core/types.js';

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
    {failure && <p role="alert">{t(language, failure.messageKey)}</p>}
    {empty && <p role="status">{t(language, 'lifecycle.connection.empty')}</p>}
    <LifecycleCaptureGuide key={language} language={language} />
  </div>;
}


type Item = SourceSnapshotV1['items'][number];
type Evidence = Extract<Item['fields'][number], { coverage: 'observed' }>['evidence'];

/** Plain text of a captured value, for reading. The original stays available beside it, unchanged. */
function readable({ format, original }: Evidence): string {
  try {
    if (format === 'html') {
      const marked = original.replace(/<\/(?:li|p|div|h[1-6]|tr)>|<br\s*\/?>/gi, '$&\n');
      const text = new DOMParser().parseFromString(marked, 'text/html').body.textContent ?? '';
      return text.split('\n').map(line => line.trim()).filter(Boolean).join('\n') || original;
    }
    if (format === 'adf-json') {
      const lines: string[] = [];
      const walk = (node: unknown): string => {
        if (!node || typeof node !== 'object') return '';
        const { type, text, content } = node as { type?: unknown; text?: unknown; content?: unknown };
        const inner = (typeof text === 'string' ? text : '') + (Array.isArray(content) ? content.map(walk).join('') : '');
        if (type === 'paragraph' || type === 'heading') { lines.push(inner); return ''; }
        return inner;
      };
      const rest = walk(JSON.parse(original));
      return [...lines, rest].filter(Boolean).join('\n') || original;
    }
  } catch { /* An unreadable value is shown as captured. */ }
  return original;
}

function fieldLabel(field: Item['fields'][number]): { name: string; value?: string } {
  if (field.id.startsWith('project-field:') && field.coverage === 'observed') {
    try {
      const { name, value } = JSON.parse(field.evidence.original) as { name?: unknown; value?: unknown };
      if (typeof name === 'string') return { name, value: String(value) };
    } catch { /* Shown by its identifier. */ }
  }
  return { name: field.id };
}

function fieldKey(id: string) {
  return id === 'state' ? 'lifecycle.connection.fieldState' as const : id === 'body' ? 'lifecycle.connection.fieldBody' as const
    : id === 'Microsoft.VSTS.Common.AcceptanceCriteria' || id.startsWith('customfield_') ? 'lifecycle.connection.fieldCriteria' as const : undefined;
}

function itemTitle(item: Item) {
  const title = item.fields.find(field => field.id === 'title');
  return title?.coverage === 'observed' ? title.evidence.original : item.key ?? item.id;
}

/** The session whose end this view has already announced. */
let announcedExpiry: string | undefined;

export function SnapshotEvidence({ snapshot, language, imported, paginationLimited, account, source, expiresAt, onRefresh, onChangeSource, onClose, headingRef }: {
  snapshot: SourceSnapshotV1;
  language: Language;
  imported: boolean;
  paginationLimited: boolean;
  account: string | null;
  source: WorkbenchSource;
  /** When the provider session that read this capture ends; undefined once it has ended or for an imported file. */
  expiresAt?: string;
  onRefresh: () => void;
  onChangeSource: () => void;
  onClose: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [selected, setSelected] = useState('');
  const item = snapshot.items.find(entry => entry.id === selected);
  // Said here too: this view, not Sources, is where a person spends the session.
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    if (!expiresAt) return;
    // Once per session, however often this view opens. Not at once: a status that changes as it appears may go unread.
    if (announcedExpiry === expiresAt) return;
    const warn = window.setTimeout(() => { announcedExpiry = expiresAt; setSoon(true); }, Math.max(1000, Date.parse(expiresAt) - Date.now() - 120_000));
    return () => { window.clearTimeout(warn); setSoon(false); };
  }, [expiresAt]);
  const provider = (providerNames as Record<string, string>)[snapshot.source.provider] ?? snapshot.source.provider;
  const tenant = /^https:\/\/([^./]+)\.(?:visualstudio\.com|atlassian\.net)$/.exec(snapshot.source.origin)?.[1];
  const live = isProvider(source);
  const coverage = (value: 'complete' | 'partial' | 'observed' | 'absent' | 'unknown' | 'unsupported') =>
    <span className={'coverage ' + value}>{t(language, `lifecycle.${value}`)}</span>;
  return <section className="capture-workspace">
    <aside className="source-panel capture-items">
      <h2 className="panel-title">{t(language, 'lifecycle.connection.captureItems')}</h2>
      <SourceCard language={language} source={source} name={live ? provider : t(language, 'ui.source.importedSnapshot')}
        status={live ? 'readOnly' : 'offline'} onChange={onChangeSource} facts={[
          { icon: 'scope', text: (live ? '' : provider + ' · ') + (tenant ? tenant + ' › ' : '') + snapshot.scope },
          !live && { icon: 'clock', text: t(language, 'ui.source.capturedOn', { at: new Date(snapshot.capturedAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) }) },
          { icon: 'items', text: t(language, 'ui.source.itemsCoverage', { count: snapshot.items.length, coverage: t(language, `lifecycle.${snapshot.coverage}`) }) },
          live && { icon: 'account', text: expiresAt ? <>{account ? account + ' · ' : ''}<Countdown expiresAt={expiresAt}>{time => t(language, 'ui.source.sessionLeft', { time })}</Countdown></>
            : t(language, 'ui.source.sessionExpired') },
        ]}>
        {!live ? <button type="button" onClick={onClose}>{t(language, 'lifecycle.clear')}</button>
          : expiresAt ? <button type="button" onClick={onRefresh}>{t(language, 'ui.source.refresh')}</button>
            : <button type="button" onClick={onChangeSource}>{t(language, 'ui.source.reconnect')}</button>}
      </SourceCard>
      {live && <button type="button" className="quiet-action" onClick={onClose}>{t(language, 'lifecycle.connection.resumePrevious')}</button>}
      <div className="file-list">
        <button aria-pressed={!item} className={item ? undefined : 'selected'} onClick={() => setSelected('')}>
          <span><strong>{t(language, 'lifecycle.summary')}</strong><small>{snapshot.items.length} · {snapshot.scope}</small></span>
        </button>
        {snapshot.items.map(entry => <button key={entry.id} aria-pressed={entry.id === selected} title={entry.id}
          className={entry.id === selected ? 'selected' : undefined} onClick={() => setSelected(entry.id)}>
          <span><strong>{itemTitle(entry)}</strong>
            <small>{entry.key ?? entry.id} · {t(language, `lifecycle.connection.kind.${entry.kind}`)} · {t(language, `lifecycle.${entry.coverage}`)}</small></span>
        </button>)}
      </div>
    </aside>
    <main className="analysis">
      <div className="page-heading"><h1 className="panel-title" tabIndex={-1} ref={headingRef}>{t(language, 'lifecycle.connection.captureEvidence')}</h1>
        <span className="pill">{t(language, 'lifecycle.connection.readOnlyLabel')}</span></div>
      <p role="status" className="sr-only">{soon ? t(language, 'lifecycle.connection.expiresSoon') : t(language, 'lifecycle.loaded')}</p>
      <section className="provenance" aria-labelledby="provenance-heading">
        <h2 id="provenance-heading">{t(language, 'lifecycle.connection.provenance')}</h2>
        <dl>
          <div><dt>{t(language, 'lifecycle.connection.provider')}</dt><dd>{provider}<small>{snapshot.source.origin}</small></dd></div>
          <div><dt>{t(language, 'lifecycle.connection.scope')}</dt><dd>{snapshot.scope}<small>{snapshot.source.projectId}</small></dd></div>
          {account && <div><dt>{t(language, 'lifecycle.connection.account')}</dt><dd>{account}</dd></div>}
          <div><dt>{t(language, 'lifecycle.connection.capturedAt')}</dt><dd>{new Date(snapshot.capturedAt).toLocaleString(language)}</dd></div>
          <div><dt>{t(language, 'lifecycle.connection.revision')}</dt><dd><code title={snapshot.revision.value}>{snapshot.revision.value.slice(0, 12)}</code></dd></div>
          <div className="wide"><dt>{t(language, 'lifecycle.connection.coverage')}</dt><dd>{coverage(snapshot.coverage)}
            <small>{t(language, snapshot.coverage === 'complete' ? 'lifecycle.connection.coverageComplete'
              : snapshot.coverage === 'partial' ? 'lifecycle.connection.coveragePartial' : 'lifecycle.connection.coverageUnknown')}</small></dd></div>
        </dl>
        {paginationLimited && <p role="status" className="callout">{t(language, 'lifecycle.connection.pagination')}</p>}
      </section>
      {item ? <section className="capture-item" aria-labelledby="capture-item-heading">
        <h2 id="capture-item-heading">{itemTitle(item)}</h2>
        <p className="fine">{item.key ?? item.id} · {t(language, `lifecycle.connection.kind.${item.kind}`)} · {coverage(item.coverage)}</p>
        {item.dependencies.length > 0 && <p className="fine">{t(language, 'lifecycle.connection.dependsOn')} {item.dependencies.join(', ')}</p>}
        <h3>{t(language, 'lifecycle.connection.fields')}</h3>
        <ul className="capture-fields">{item.fields.filter(field => field.id !== 'title').map(field => {
          const { name, value } = fieldLabel(field);
          const known = fieldKey(field.id);
          return <li key={field.id}>
            <div><strong>{known ? t(language, known) : name}</strong>{known && <code className="fine">{field.id}</code>}{coverage(field.coverage)}</div>
            {field.coverage === 'observed' && <blockquote>{value ?? readable(field.evidence)}</blockquote>}
          </li>;
        })}</ul>
      </section> : <section aria-labelledby="capture-list-heading">
        <h2 id="capture-list-heading">{t(language, 'lifecycle.connection.items')} <span className="fine">{snapshot.items.length}</span></h2>
        <ul className="capture-overview">{snapshot.items.map(entry => <li key={entry.id}>
          <button className="finding" onClick={() => setSelected(entry.id)}>
            <span><strong>{itemTitle(entry)}</strong>
              <span className="finding-meta">{entry.key ?? entry.id} · {t(language, `lifecycle.connection.kind.${entry.kind}`)}</span></span>
            {coverage(entry.coverage)}<span className="open-arrow" aria-hidden="true">›</span>
          </button></li>)}</ul>
      </section>}
      <details className="capture-raw">
        <summary>{t(language, 'lifecycle.connection.rawEvidence')}</summary>
        <pre>{snapshotText(inspectSourceSnapshot(snapshot, item?.id), language, imported)}</pre>
      </details>
    </main>
  </section>;
}
