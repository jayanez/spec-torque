import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import type { SourceSnapshotV1 } from '../core/lifecycle.js';
import { api, ApiError } from './api.js';
import { SnapshotEvidence } from './LifecycleSnapshot.js';

const providers = {
  'azure-devops': 'Azure Boards',
  'jira-cloud': 'Jira Cloud',
  'github-projects': 'GitHub Projects',
} as const;
type Provider = keyof typeof providers;
const localSources = {
  repository: 'lifecycle.connection.repository',
  'public-github': 'lifecycle.connection.publicGitHub',
  files: 'lifecycle.connection.files',
  draft: 'ui.source.reviewDraft',
  snapshot: 'lifecycle.heading',
  examples: 'ui.source.samples',
} as const satisfies Record<string, MessageKey>;
export type WorkbenchSource = Provider | keyof typeof localSources;
export const isProvider = (source: WorkbenchSource): source is Provider => Object.hasOwn(providers, source);

interface Connection {
  connectionId: string;
  expiresAt: string;
  account: string | null;
  scope: string;
}

const errors: Record<string, MessageKey> = {
  'invalid-request': 'lifecycle.connection.invalid',
  'invalid-scope': 'lifecycle.connection.invalid',
  'scope-unverified': 'lifecycle.connection.invalid',
  'provider-access-denied': 'lifecycle.connection.denied',
  'provider-rate-limited': 'lifecycle.connection.rate',
  'session-expired': 'lifecycle.connection.expired',
  'scope-changed': 'lifecycle.connection.changed',
  'connection-limit': 'lifecycle.connection.limit',
  'read-in-progress': 'lifecycle.connection.busy',
};

export function SourceSelector({ language, source, onSource, local, providersEnabled, disabled }: {
  language: Language;
  source: WorkbenchSource;
  local: boolean;
  providersEnabled: boolean;
  disabled: boolean;
  onSource: (source: WorkbenchSource) => void;
}) {
  return <label>{t(language, 'lifecycle.connection.source')} <select disabled={disabled} value={source} onChange={e => {
      const value = e.currentTarget.value;
      if (Object.hasOwn(localSources, value) || Object.hasOwn(providers, value)) onSource(value as WorkbenchSource);
    }}>
      {Object.entries(localSources).map(([id, name]) => <option disabled={id === 'public-github' && !local} value={id} key={id}>{t(language, name)}</option>)}
      {providersEnabled && Object.entries(providers).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
    </select></label>;
}

function disconnect(connectionId: string) {
  return api('lifecycle/disconnect', { connectionId }, true);
}

export function ProviderConnection({ provider, language }: { provider: Provider; language: Language }) {
  const [connection, setConnection] = useState<Connection>();
  const [capture, setCapture] = useState<{ snapshot: SourceSnapshotV1; paginationLimited: boolean }>();
  const [phase, setPhase] = useState<'connecting' | 'reading'>();
  const [notice, setNotice] = useState<MessageKey>();
  const current = useRef<Connection | undefined>(undefined);
  const revision = useRef(0);
  const tokenInput = useRef<HTMLInputElement>(null);

  function cancel() {
    revision.current++;
    const active = current.current;
    current.current = undefined;
    if (active) void disconnect(active.connectionId).catch(() => undefined);
  }

  function clear(message?: MessageKey) {
    cancel();
    setConnection(undefined);
    setCapture(undefined);
    setPhase(undefined);
    setNotice(message);
  }

  useEffect(() => {
    const hide = () => clear();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      cancel();
    };
  }, []);

  useEffect(() => {
    if (!connection) return;
    const timer = window.setTimeout(() => clear('lifecycle.connection.expired'),
      Math.max(0, Date.parse(connection.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [connection]);

  function fail(error: unknown) {
    const reason = error instanceof ApiError ? error.reason : undefined;
    const key = reason && Object.hasOwn(errors, reason) ? errors[reason] : 'lifecycle.connection.unavailable';
    if (reason === 'session-expired' || reason === 'scope-changed' || reason === 'provider-access-denied') clear(key);
    else setNotice(key);
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase || current.current) return;
    const fields = new FormData(event.currentTarget);
    const field = (name: string) => String(fields.get(name) ?? '').trim();
    const common = { provider, language, tenant: field('tenant'), project: field('project'), token: field('token') };
    fields.delete('token');
    if (tokenInput.current) tokenInput.current.value = '';
    if (provider !== 'github-projects') common.tenant = common.tenant.toLowerCase();
    const ids = field('ids').split(',').map(id => id.trim());
    const request = provider === 'azure-devops' ? { ...common, ids, area: field('area'), auth: field('auth') }
      : provider === 'jira-cloud' ? { ...common, ids, email: field('email'), criteriaField: field('criteriaField') }
        : common;
    const operation = ++revision.current;
    setPhase('connecting');
    setNotice(undefined);
    try {
      const result = await api<Connection>('lifecycle/connect', request);
      if (operation !== revision.current) {
        void disconnect(result.connectionId).catch(() => undefined);
        return;
      }
      current.current = result;
      setConnection(result);
    } catch (error) {
      if (operation === revision.current) fail(error);
    } finally {
      if (operation === revision.current) setPhase(undefined);
    }
  }

  async function read() {
    if (phase || !current.current) return;
    const { connectionId } = current.current;
    const operation = ++revision.current;
    setPhase('reading');
    setNotice(undefined);
    try {
      const result = await api<{ connectionId: string; snapshot: SourceSnapshotV1; paginationLimited: boolean }>('lifecycle/read', { connectionId });
      if (operation === revision.current && result.connectionId === connectionId) setCapture(result);
    } catch (error) {
      if (operation === revision.current) {
        setCapture(undefined);
        fail(error);
      }
    } finally {
      if (operation === revision.current) setPhase(undefined);
    }
  }

  const azure = provider === 'azure-devops';
  const github = provider === 'github-projects';
  return <section className="lifecycle-snapshot provider-connection">
    <h1>{providers[provider]}</h1>
    <p>{t(language, 'lifecycle.connection.readOnly')}</p>
    <form onSubmit={event => void connect(event)} autoComplete="off">
      <fieldset disabled={Boolean(phase || connection)}>
        <legend>{t(language, 'lifecycle.connection.scope')}</legend>
        <label>{t(language, github ? 'lifecycle.connection.owner' : azure ? 'lifecycle.connection.organization' : 'lifecycle.connection.site')}
          <input name="tenant" required maxLength={63} autoCapitalize="off" spellCheck={false} />
        </label>
        <label>{t(language, github ? 'lifecycle.connection.number' : 'lifecycle.connection.project')}
          <input name="project" required maxLength={100} inputMode={github ? 'numeric' : 'text'} autoCapitalize="off" spellCheck={false} />
        </label>
        {azure && <label>{t(language, 'lifecycle.connection.area')} <input name="area" required maxLength={512} /></label>}
        {provider === 'jira-cloud' && <label>{t(language, 'lifecycle.connection.criteria')}
          <input name="criteriaField" required placeholder="customfield_12345" maxLength={32} />
        </label>}
        {!github && <label>{t(language, 'lifecycle.connection.ids')}
          <input name="ids" required maxLength={40500} autoCapitalize="off" spellCheck={false} />
        </label>}
        {azure && <label>{t(language, 'lifecycle.connection.authentication')} <select name="auth">
          <option value="entra">{t(language, 'lifecycle.connection.entra')}</option>
          <option value="pat">{t(language, 'lifecycle.connection.pat')}</option>
        </select></label>}
        {provider === 'jira-cloud' && <label>{t(language, 'lifecycle.connection.email')}
          <input name="email" type="email" required maxLength={254} />
        </label>}
        <label>{t(language, 'lifecycle.connection.token')}
          <input ref={tokenInput} name="token" type="password" autoComplete="off" required maxLength={8192} />
        </label>
        {!connection && <button type="submit">{t(language, 'lifecycle.connection.connect')}</button>}
      </fieldset>
    </form>
    <p role="status">{phase === 'connecting' ? t(language, 'lifecycle.connection.connecting')
      : phase === 'reading' ? t(language, 'lifecycle.connection.reading')
        : connection && t(language, 'lifecycle.connection.connected', {
          scope: connection.scope,
          account: connection.account ?? t(language, 'lifecycle.unknown'),
          expires: new Date(connection.expiresAt).toLocaleTimeString(language),
        })}</p>
    {notice && <p role="alert">{t(language, notice)}</p>}
    {(phase === 'connecting' || connection) && <div className="lifecycle-snapshot-actions">
      {connection && <button type="button" disabled={Boolean(phase)} onClick={() => void read()}>
        {t(language, capture ? 'lifecycle.connection.refresh' : 'lifecycle.connection.read')}
      </button>}
      <button type="button" onClick={() => clear()}>
        {t(language, connection ? 'lifecycle.connection.disconnect' : 'lifecycle.connection.cancel')}
      </button>
    </div>}
    {capture && <>
      {capture.snapshot.items.length === 0 && <p role="status">{t(language, 'lifecycle.connection.empty')}</p>}
      {capture.paginationLimited && <p role="status">{t(language, 'lifecycle.connection.pagination')}</p>}
      <SnapshotEvidence key={capture.snapshot.capturedAt} snapshot={capture.snapshot} language={language} />
    </>}
  </section>;
}
