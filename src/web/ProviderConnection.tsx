import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import type { SourceSnapshotV1 } from '../core/lifecycle.js';
import { api, ApiError } from './api.js';
import { FeatureCombobox } from './FeatureCombobox.js';

const providers = {
  'azure-devops': 'Azure Boards',
  'jira-cloud': 'Jira Cloud',
  'github-projects': 'GitHub Projects',
} as const;
type Provider = keyof typeof providers;
export type WorkbenchSource = Provider | 'repository' | 'public-github' | 'folder' | 'files' | 'draft' | 'snapshot' | 'examples';
export const isProvider = (source: WorkbenchSource): source is Provider => Object.hasOwn(providers, source);

interface Option { id: string; name: string; detail?: string; suggested?: boolean; disabled?: boolean }
interface Listing { options: Option[]; limited: boolean }
interface Connection { connectionId: string; expiresAt: string; account: string; projects: Listing }
type Phase = 'connecting' | 'loading' | 'reading';

const errors: Record<string, MessageKey> = {
  'invalid-scope': 'lifecycle.connection.invalid',
  'scope-unverified': 'lifecycle.connection.invalid',
  'provider-access-denied': 'lifecycle.connection.denied',
  'provider-rate-limited': 'lifecycle.connection.rate',
  'session-expired': 'lifecycle.connection.expired',
  'scope-changed': 'lifecycle.connection.changed',
  'connection-limit': 'lifecycle.connection.limit',
  'read-in-progress': 'lifecycle.connection.busy',
};
const fieldErrors: Record<string, MessageKey> = {
  tenant: 'lifecycle.connection.fieldTenant',
  email: 'lifecycle.connection.fieldEmail',
  token: 'lifecycle.connection.fieldToken',
};
const tenantName = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const entraCommand = 'az account get-access-token --resource 499b84ac-1321-427f-aa17-267ca6975798 --query accessToken -o tsv';

/** A person may paste the address they have open instead of the bare name. */
function tenantOf(provider: Provider, value: string) {
  const text = value.trim().toLowerCase().replace(/^https?:\/\//, '');
  const match = provider === 'azure-devops'
    ? /^dev\.azure\.com\/([^/?#]+)/.exec(text) ?? /^([^./]+)\.visualstudio\.com/.exec(text)
    : /^([^./]+)\.atlassian\.net/.exec(text);
  return match ? match[1] : text.replace(/[/?#].*$/, '');
}

/** The provider's own page for creating a token. Only the organization a person typed is placed in it. */
function tokenPage(provider: Provider, tenant: string) {
  if (provider === 'github-projects') return 'https://github.com/settings/tokens/new?scopes=read:project&description=SpecTorque+read-only';
  if (provider === 'jira-cloud') return 'https://id.atlassian.com/manage-profile/security/api-tokens';
  return tenantName.test(tenant) ? 'https://dev.azure.com/' + tenant + '/_usersSettings/tokens' : undefined;
}

function disconnect(connectionId: string) {
  return api('lifecycle/disconnect', { connectionId }, true);
}

function Step({ index, title, state, done, heading, summary, children }: {
  index: number; title: string; state: 'done' | 'current' | 'todo'; done: string;
  heading?: React.Ref<HTMLHeadingElement>; summary?: ReactNode; children?: ReactNode;
}) {
  return <li className={'connect-step ' + state} aria-current={state === 'current' ? 'step' : undefined}>
    <span className="connect-step-mark" aria-hidden="true">{state === 'done' ? '✓' : index}</span>
    <div className="connect-step-body">
      <h3 ref={heading} tabIndex={-1}>{title}{state === 'done' && <span className="sr-only"> ({done})</span>}</h3>
      {summary}
      {children}
    </div>
  </li>;
}

export function ProviderConnection({ provider, language, active, hasCapture, onRead, onConnected, onRefresher, onAttention }: {
  provider: Provider; language: Language; active: boolean; hasCapture: boolean;
  onRead: (snapshot: SourceSnapshotV1, paginationLimited: boolean, account: string | null) => void;
  onConnected?: (expiresAt?: string) => void;
  /** Hands the owner a way to read the same scope again while this assistant is out of view. */
  onRefresher?: (refresh?: () => void) => void;
  /** A refresh that fails out of view needs the assistant on screen to show why. */
  onAttention?: () => void;
}) {
  const azure = provider === 'azure-devops';
  const github = provider === 'github-projects';
  const jira = provider === 'jira-cloud';
  const name = providers[provider];
  const id = useId();
  const [connection, setConnection] = useState<Connection>();
  const [phase, setPhase] = useState<Phase>();
  const [notice, setNotice] = useState<MessageKey>();
  const [invalid, setInvalid] = useState<string>();
  const [tenant, setTenant] = useState('');
  const [auth, setAuth] = useState<'pat' | 'entra'>('pat');
  const [copied, setCopied] = useState(false);
  const [project, setProject] = useState('');
  const [area, setArea] = useState('');
  const [criteriaField, setCriteriaField] = useState('');
  const [areas, setAreas] = useState<Listing>();
  const [fields, setFields] = useState<Listing>();
  const [items, setItems] = useState<Listing>();
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [manual, setManual] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const current = useRef<Connection | undefined>(undefined);
  const revision = useRef(0);
  const tokenInput = useRef<HTMLInputElement>(null);
  const scopeHeading = useRef<HTMLHeadingElement>(null);
  const credentialHeading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);

  function cancel() {
    revision.current++;
    const open = current.current;
    current.current = undefined;
    if (open) void disconnect(open.connectionId).catch(() => undefined);
  }

  function clear(message?: MessageKey) {
    cancel();
    setConnection(undefined);
    setPhase(undefined);
    setNotice(message);
    setProject(''); setArea(''); setCriteriaField('');
    setAreas(undefined); setFields(undefined); setItems(undefined);
    setSelected([]); setFilter(''); setManual('');
    // The controls a person was on are gone: put keyboard focus where the assistant starts again.
    if (active) requestAnimationFrame(() => credentialHeading.current?.focus());
  }

  useLayoutEffect(() => {
    const hide = () => clear();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      cancel();
    };
  }, []);

  useLayoutEffect(() => {
    if (active) return;
    revision.current++;
    setPhase(undefined);
    setNotice(undefined);
  }, [active]);

  useEffect(() => {
    onConnected?.(connection?.expiresAt);
    if (!connection) return;
    const expiry = Date.parse(connection.expiresAt);
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const timer = window.setTimeout(() => clear('lifecycle.connection.expired'), Math.max(0, expiry - Date.now()));
    return () => { window.clearInterval(tick); window.clearTimeout(timer); };
  }, [connection]);
  const refresh = useRef(() => {});
  useEffect(() => {
    onRefresher?.(() => refresh.current());
    return () => { onConnected?.(); onRefresher?.(); };
  }, []);

  function fail(error: unknown) {
    const reason = error instanceof ApiError ? error.reason : undefined;
    const field = error instanceof ApiError ? error.field : undefined;
    if (reason === 'invalid-request' && field && Object.hasOwn(fieldErrors, field)) {
      setInvalid(field);
      requestAnimationFrame(() => (form.current?.elements.namedItem(field) as HTMLElement | null)?.focus());
      return;
    }
    const key = reason && Object.hasOwn(errors, reason) ? errors[reason] : 'lifecycle.connection.unavailable';
    if (!active) onAttention?.();
    if (reason === 'session-expired' || reason === 'scope-changed' || reason === 'provider-access-denied') clear(key);
    else setNotice(key);
  }

  /** One provider operation at a time. A result that arrives after a change of source or scope is dropped. */
  async function run(next: Phase, task: (stale: () => boolean) => Promise<void>) {
    const operation = ++revision.current;
    setPhase(next);
    setNotice(undefined);
    setInvalid(undefined);
    try {
      await task(() => operation !== revision.current);
    } catch (error) {
      if (operation === revision.current) fail(error);
    } finally {
      if (operation === revision.current) setPhase(undefined);
    }
  }

  const lookup = (kind: 'areas' | 'fields' | 'items', scope: { project?: string; area?: string } = {}) =>
    api<Listing>('lifecycle/discover', { connectionId: current.current?.connectionId, kind, ...scope });

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase || current.current) return;
    const data = new FormData(event.currentTarget);
    const token = String(data.get('token') ?? '').trim();
    if (tokenInput.current) tokenInput.current.value = '';
    const request = github ? { provider, language, token }
      : azure ? { provider, language, tenant: tenantOf(provider, tenant), auth, token }
        : { provider, language, tenant: tenantOf(provider, tenant), email: String(data.get('email') ?? '').trim(), token };
    void run('connecting', async stale => {
      const result = await api<Connection>('lifecycle/connect', request);
      if (stale()) {
        void disconnect(result.connectionId).catch(() => undefined);
        return;
      }
      current.current = result;
      setConnection(result);
      const only = result.projects.options.length === 1 ? result.projects.options[0].id : '';
      if (jira) {
        const found = await lookup('fields');
        if (stale()) return;
        setFields(found);
        setCriteriaField(found.options.find(option => option.suggested)?.id ?? (found.options.length === 1 ? found.options[0].id : ''));
      }
      scopeHeading.current?.focus();
      if (only) await loadProject(only, stale);
    });
  }

  async function loadProject(next: string, stale: () => boolean) {
    setProject(next); setArea(''); setAreas(undefined); setItems(undefined); setSelected([]); setFilter('');
    if (github || !next) return;
    if (azure) {
      const found = await lookup('areas', { project: next });
      if (stale()) return;
      setAreas(found);
      const root = found.options[0]?.id;
      if (!root) return;
      setArea(root);
      const list = await lookup('items', { project: next, area: root });
      if (!stale()) setItems(list);
    } else {
      const list = await lookup('items', { project: next });
      if (!stale()) setItems(list);
    }
  }

  /** Loads whatever list is still missing for the choices already made, after a provider failure. */
  function reload() {
    void run('loading', async stale => {
      if (jira && !fields) {
        const found = await lookup('fields');
        if (stale()) return;
        setFields(found);
        setCriteriaField(found.options.find(option => option.suggested)?.id ?? (found.options.length === 1 ? found.options[0].id : ''));
      }
      if (!project || github) return;
      if (azure && area) {
        const list = await lookup('items', { project, area });
        if (!stale()) setItems(list);
      } else await loadProject(project, stale);
    });
  }

  function chooseArea(next: string) {
    setArea(next); setItems(undefined); setSelected([]); setFilter('');
    void run('loading', async stale => {
      const list = await lookup('items', { project, area: next });
      if (!stale()) setItems(list);
    });
  }

  function read() {
    if (phase || !current.current) return;
    const { connectionId, account } = current.current;
    const scope = github ? { project } : azure ? { project, area, ids: selected } : { project, criteriaField, ids: selected };
    void run('reading', async stale => {
      const result = await api<{ connectionId: string; snapshot: SourceSnapshotV1; paginationLimited: boolean }>('lifecycle/read', { connectionId, scope });
      if (stale() || result.connectionId !== connectionId) return;
      if (result.snapshot.items.length === 0) { setNotice('lifecycle.connection.empty'); if (!active) onAttention?.(); }
      else onRead(result.snapshot, result.paginationLimited, account);
    });
  }

  refresh.current = read;

  function toggle(itemId: string, on: boolean) {
    setSelected(list => on ? (list.includes(itemId) ? list : [...list, itemId]) : list.filter(entry => entry !== itemId));
  }

  function addManual() {
    const added = manual.split(/[\s,;]+/).map(entry => entry.trim()).filter(Boolean);
    setSelected(list => [...new Set([...list, ...added])].slice(0, 500));
    setManual('');
  }

  const busy = Boolean(phase);
  const incomplete = Boolean(connection) && !busy && ((jira && !fields) || (!github && Boolean(project) && !items));
  const scopeDone = Boolean(project && (github || (azure ? area : criteriaField)));
  const itemsDone = github || selected.length > 0;
  const ready = scopeDone && itemsDone;
  const remaining = connection ? Math.max(0, Math.ceil((Date.parse(connection.expiresAt) - now) / 1000)) : 0;
  const clock = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  const done = t(language, 'lifecycle.connection.stepDone');
  const page = tokenPage(provider, tenantOf(provider, tenant));
  const needle = filter.trim().toLowerCase();
  const listed = items?.options ?? [];
  const shown = needle ? listed.filter(option => (option.name + ' ' + (option.detail ?? '') + ' ' + option.id).toLowerCase().includes(needle)) : listed;
  const extra = selected.filter(itemId => !listed.some(option => option.id === itemId));
  const choice = (option: Option) => ({ value: option.id,
    label: option.detail && option.detail !== option.name ? option.name + ' · ' + option.detail : option.name });
  const projectName = connection?.projects.options.find(option => option.id === project)?.name ?? project;
  const fieldError = (field: string) => invalid === field
    ? <span className="field-error" id={id + '-' + field + '-error'}>{t(language, fieldErrors[field])}</span> : null;
  const described = (field: string, hint?: string) => [invalid === field && id + '-' + field + '-error', hint].filter(Boolean).join(' ') || undefined;

  return <section className="provider-connection">
    {notice && <p role="alert" className="refusal">{t(language, notice)}</p>}
    <ol className="connect-steps" aria-label={t(language, 'lifecycle.connection.steps')}>
      <Step index={1} title={t(language, 'lifecycle.connection.stepCredential')} done={done} heading={credentialHeading}
        state={connection ? 'done' : 'current'}
        summary={connection && <div className="connect-summary">
          <p><strong>{t(language, 'lifecycle.connection.connectedAs', { account: connection.account })}</strong>
            <span className="fine"> · {t(language, 'lifecycle.connection.expiresIn', { time: clock })}</span></p>
          <button type="button" onClick={() => clear()}>{t(language, 'lifecycle.connection.disconnect')}</button>
        </div>}>
        {!connection && <div className="connect-credential">
          <form ref={form} onSubmit={connect} autoComplete="off">
            <fieldset disabled={busy}>
              {!github && <label>{t(language, azure ? 'lifecycle.connection.organization' : 'lifecycle.connection.site')}
                <input name="tenant" required maxLength={200} autoCapitalize="off" spellCheck={false} value={tenant}
                  aria-invalid={invalid === 'tenant' || undefined} aria-describedby={described('tenant', id + '-tenant-hint')}
                  onChange={event => { setTenant(event.target.value); if (invalid === 'tenant') setInvalid(undefined); }}/>
                <span className="fine" id={id + '-tenant-hint'}>{t(language, azure ? 'lifecycle.connection.organizationHint' : 'lifecycle.connection.siteHint')}</span>
                {fieldError('tenant')}
              </label>}
              {jira && <label>{t(language, 'lifecycle.connection.email')}
                <input name="email" type="email" required maxLength={254} aria-invalid={invalid === 'email' || undefined} aria-describedby={described('email')}/>
                {fieldError('email')}
              </label>}
              {azure && <label>{t(language, 'lifecycle.connection.authentication')} <select name="auth" value={auth}
                onChange={event => setAuth(event.target.value === 'entra' ? 'entra' : 'pat')}>
                <option value="pat">{t(language, 'lifecycle.connection.pat')}</option>
                <option value="entra">{t(language, 'lifecycle.connection.entra')}</option>
              </select></label>}
              <label>{t(language, 'lifecycle.connection.token')}
                <input ref={tokenInput} name="token" type="password" autoComplete="off" required maxLength={8192}
                  aria-invalid={invalid === 'token' || undefined} aria-describedby={described('token', id + '-memory')}/>
                {fieldError('token')}
              </label>
              <button className="primary-action" type="submit">{t(language, 'lifecycle.connection.connect')}</button>
              <p className="fine" id={id + '-memory'}>{t(language, 'lifecycle.connection.memory')}</p>
            </fieldset>
            {phase === 'connecting' && <button type="button" onClick={() => clear()}>{t(language, 'lifecycle.connection.cancel')}</button>}
          </form>
          <aside className="token-help" aria-labelledby={id + '-help'}>
            <h4 id={id + '-help'}>{t(language, 'lifecycle.connection.tokenHelp')}</h4>
            {azure && auth === 'entra' ? <>
              <p>{t(language, 'lifecycle.connection.entraCommand')}</p>
              <code>{entraCommand}</code>
              <button type="button" onClick={() => void navigator.clipboard.writeText(entraCommand).then(() => setCopied(true), () => undefined)}>
                {t(language, copied ? 'lifecycle.connection.copied' : 'lifecycle.connection.copy')}
              </button>
            </> : <>
              {page ? <a className="token-link" href={page} target="_blank" rel="noopener noreferrer">
                {t(language, 'lifecycle.connection.createToken', { provider: github ? 'GitHub' : azure ? 'Azure DevOps' : 'Atlassian' })}
                <span aria-hidden="true"> ↗</span><span className="sr-only"> ({t(language, 'lifecycle.connection.newTab')})</span>
              </a> : <p className="fine">{t(language, 'lifecycle.connection.needOrganization')}</p>}
              <p><strong>{t(language, 'lifecycle.connection.permissions')}.</strong> {t(language, github ? 'lifecycle.connection.githubScopes'
                : azure ? 'lifecycle.connection.azureScopes' : 'lifecycle.connection.jiraScopes')}</p>
              {github && <p className="fine">{t(language, 'lifecycle.connection.githubWhy')}</p>}
            </>}
          </aside>
        </div>}
      </Step>

      <Step index={2} title={t(language, 'lifecycle.connection.stepScope')} done={done} heading={scopeHeading}
        state={!connection ? 'todo' : scopeDone ? 'done' : 'current'}>
        {connection && <fieldset aria-busy={busy || undefined} className="connect-scope">
          {connection.projects.options.length === 0 ? <p role="status">{t(language, 'lifecycle.connection.noProjects')}</p>
            : <FeatureCombobox label={t(language, github ? 'lifecycle.connection.githubProject' : 'lifecycle.connection.project')}
              placeholder={t(language, 'lifecycle.connection.search')} empty={t(language, 'lifecycle.connection.noMatch')}
              options={connection.projects.options.map(choice)} value={project}
              onChange={next => { if (!busy) void run('loading', stale => loadProject(next, stale)); }}/>}
          {azure && areas && <FeatureCombobox label={t(language, 'lifecycle.connection.area')}
            placeholder={t(language, 'lifecycle.connection.search')} empty={t(language, 'lifecycle.connection.noMatch')}
            options={areas.options.map(choice)} value={area} onChange={next => { if (!busy) chooseArea(next); }}/>}
          {jira && fields && (fields.options.length === 0 ? <p role="status">{t(language, 'lifecycle.connection.criteriaNone')}</p>
            : <FeatureCombobox label={t(language, 'lifecycle.connection.criteria')}
              placeholder={t(language, 'lifecycle.connection.search')} empty={t(language, 'lifecycle.connection.noMatch')}
              options={fields.options.map(option => ({ value: option.id, label: option.name + ' · ' + option.id +
                (option.suggested ? ' · ' + t(language, 'lifecycle.connection.suggested') : '') }))}
              value={criteriaField} onChange={setCriteriaField}/>)}
          {(connection.projects.limited || areas?.limited) && <p className="fine">{t(language, 'lifecycle.connection.listLimited', { count: 200 })}</p>}
          {github && <p className="fine">{t(language, 'lifecycle.connection.allCards')}</p>}
          {incomplete && <p><button type="button" onClick={reload}>{t(language, 'lifecycle.connection.retry')}</button></p>}
        </fieldset>}
      </Step>

      {!github && <Step index={3} title={t(language, 'lifecycle.connection.stepItems')} done={done}
        state={!scopeDone || !items ? 'todo' : itemsDone ? 'done' : 'current'}>
        {connection && project && items && <fieldset disabled={busy} className="item-picker">
          {listed.length === 0 && extra.length === 0 ? <p role="status">{t(language, 'lifecycle.connection.noItems')}</p> : <>
            <div className="item-picker-bar">
              <input type="search" value={filter} onChange={event => setFilter(event.target.value)}
                aria-label={t(language, 'lifecycle.connection.filterItems')} placeholder={t(language, 'lifecycle.connection.filterItems')}/>
              <button type="button" onClick={() => setSelected(list => [...new Set([...list, ...shown.filter(option => !option.disabled).map(option => option.id)])].slice(0, 500))}>
                {t(language, 'lifecycle.connection.selectAll')}</button>
              <button type="button" disabled={!selected.length} onClick={() => setSelected([])}>{t(language, 'lifecycle.connection.clearSelection')}</button>
              <span className="item-count" role="status">{t(language, 'lifecycle.connection.selected', { count: selected.length })}</span>
            </div>
            <ul className="item-list">
              {extra.map(itemId => <li key={itemId}><label><input type="checkbox" checked onChange={() => toggle(itemId, false)}/>
                <span><strong>{itemId}</strong></span></label></li>)}
              {shown.map(option => <li key={option.id}><label className={option.disabled ? 'unavailable' : undefined}>
                <input type="checkbox" disabled={option.disabled} checked={selected.includes(option.id)}
                  onChange={event => toggle(option.id, event.target.checked)}/>
                <span><strong>{option.name}</strong>
                  <small>{option.detail}{option.disabled && ' · ' + t(language, 'lifecycle.connection.unsupportedType')}</small></span>
              </label></li>)}
            </ul>
          </>}
          {items.limited && <p className="fine">{t(language, 'lifecycle.connection.listLimited', { count: 200 })}</p>}
          <details className="manual-ids">
            <summary>{t(language, 'lifecycle.connection.manualIds')}</summary>
            <div><label>{t(language, 'lifecycle.connection.ids')}
              <input value={manual} maxLength={4000} autoCapitalize="off" spellCheck={false} onChange={event => setManual(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addManual(); } }}/></label>
              <button type="button" disabled={!manual.trim()} onClick={addManual}>{t(language, 'lifecycle.connection.add')}</button></div>
          </details>
        </fieldset>}
      </Step>}

      <Step index={github ? 3 : 4} title={t(language, 'lifecycle.connection.stepRead')} done={done}
        state={ready ? 'current' : 'todo'}>
        {connection && ready && <>
          {<dl className="connect-review">
            <div><dt>{t(language, 'lifecycle.connection.account')}</dt><dd>{connection.account}</dd></div>
            <div><dt>{t(language, 'lifecycle.connection.scope')}</dt><dd>{azure ? area : jira ? projectName + ' · ' + criteriaField : projectName}</dd></div>
            {!github && <div><dt>{t(language, 'lifecycle.connection.items')}</dt><dd>{selected.length}</dd></div>}
          </dl>}
          <p className="fine">{t(language, 'lifecycle.connection.readOnly')}</p>
          <button className="primary-action" type="button" disabled={busy} onClick={read}>
            {t(language, hasCapture ? 'lifecycle.connection.refreshOpen' : 'lifecycle.connection.readOpen')}
          </button>
        </>}
      </Step>
    </ol>
    <p role="status" className="connect-status">{phase === 'connecting' ? t(language, 'lifecycle.connection.connecting')
      : phase === 'loading' ? t(language, 'lifecycle.connection.loading', { provider: name })
        : phase === 'reading' ? t(language, 'lifecycle.connection.reading') : ''}</p>
  </section>;
}
