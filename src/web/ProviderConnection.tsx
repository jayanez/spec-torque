import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import type { SourceSnapshotV1 } from '../core/lifecycle.js';
import { api, ApiError } from './api.js';
import { FeatureCombobox } from './FeatureCombobox.js';
import { Countdown } from './Countdown.js';
import type { CaptureLimits } from './capture-model.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import { Hint } from './Hint.js';
import { ActionIcon } from './SourceCard.js';
import { LimitHint } from './LimitHint.js';
import { explain, limitText, PROJECTS_HINT } from './limit-hints.js';
import { TypeMapper } from './TypeMapper.js';
import { allParentsUnread, childrenToAdd, forest, mergeMappings, readable, typeRows, type ItemType, type Node } from './selector-model.js';
import type { TypeMapping } from '../core/lifecycle-kinds.js';

export const providerNames = {
  'azure-devops': 'Azure Boards',
  'jira-cloud': 'Jira Cloud',
  'github-projects': 'GitHub Projects',
} as const;
type Provider = keyof typeof providerNames;
export type WorkbenchSource = Provider | 'repository' | 'public-github' | 'folder' | 'files' | 'draft' | 'snapshot' | 'examples';
export const isProvider = (source: WorkbenchSource): source is Provider => Object.hasOwn(providerNames, source);

interface Option { id: string; name: string; detail?: string; suggested?: boolean; disabled?: boolean; type?: ItemType; parent?: string | null }
interface Listing { options: Option[]; limited: boolean; unread?: { type: string; count: number }[]; uncounted?: boolean; refused?: boolean; unreadLevels?: boolean }
interface Connection { connectionId: string; expiresAt: string; account: string; accountId: string; projects: Listing }
type Phase = 'connecting' | 'loading' | 'reading';

const errors: Record<string, MessageKey> = {
  'invalid-scope': 'lifecycle.connection.invalid',
  'scope-unverified': 'lifecycle.connection.invalid',
  'account-unverified': 'lifecycle.connection.denied',
  'provider-access-denied': 'lifecycle.connection.refused',
  'read-project-missing': 'lifecycle.connection.readProjectMissing',
  'provider-rate-limited': 'lifecycle.connection.rate',
  'provider-wait-too-long': 'lifecycle.connection.wait',
  'session-expired': 'lifecycle.connection.expired',
  'credential-rejected': 'lifecycle.connection.rejected',
  'scope-changed': 'lifecycle.connection.changed',
  'connection-limit': 'lifecycle.connection.limit',
  'read-in-progress': 'lifecycle.connection.busy',
};
/** Once it is open, a refusal is about one project or area, and the connection stays. */
const openErrors: Record<Provider, Record<string, MessageKey>> = {
  'github-projects': errors,
  'azure-devops': { ...errors, 'provider-access-denied': 'lifecycle.connection.refusedAzure' },
  'jira-cloud': { ...errors, 'provider-access-denied': 'lifecycle.connection.refusedJira' },
};
/** Before a connection opens, a refusal is about the credential just entered. Each provider has its own likely causes. */
const connectErrors: Record<Provider, Record<string, MessageKey>> = {
  'github-projects': { ...errors, 'credential-rejected': 'lifecycle.connection.tokenRejected', 'provider-access-denied': 'lifecycle.connection.tokenForbidden' },
  'azure-devops': { ...errors, 'credential-rejected': 'lifecycle.connection.tokenRejectedAzure', 'provider-access-denied': 'lifecycle.connection.tokenForbidden' },
  'jira-cloud': { ...errors, 'credential-rejected': 'lifecycle.connection.tokenRejectedJira', 'provider-access-denied': 'lifecycle.connection.tokenForbidden' },
};
const fieldErrors: Record<string, MessageKey> = {
  tenant: 'lifecycle.connection.fieldTenant',
  email: 'lifecycle.connection.fieldEmail',
  token: 'lifecycle.connection.fieldToken',
};
const authKinds = { pat: 'lifecycle.connection.pat', entra: 'lifecycle.connection.entra',
  scoped: 'lifecycle.connection.scoped', classic: 'lifecycle.connection.classic' } as const;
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

export function ProviderConnection({ provider, language, active, captured, onRead, onReading, onConnected, onRefresher, onAttention, onDisconnect, onExpiredAway }: {
  provider: Provider; language: Language; active: boolean;
  /** The scope of the capture that is open, when this connection read it. */
  captured?: object;
  onRead: (snapshot: SourceSnapshotV1, limits: CaptureLimits, account: string | null, scope: object, project?: string) => void;
  /** A read started or ended: it can take many seconds, and may have been asked for from the capture. */
  onReading?: (reading: boolean) => void;
  onConnected?: (expiresAt?: string) => void;
  /** Hands the owner a way to read a capture's scope again while this assistant is out of view. */
  onRefresher?: (refresh?: (scope: object) => void) => void;
  /** A refresh that fails out of view needs the assistant on screen to show why. */
  onAttention?: () => void;
  /** The person ended the connection, so nothing of it is waiting. */
  onDisconnect?: () => void;
  /** The session ran out while this assistant was out of view, where its own message is not read. */
  onExpiredAway?: () => void;
}) {
  const azure = provider === 'azure-devops';
  const github = provider === 'github-projects';
  const jira = provider === 'jira-cloud';
  const name = providerNames[provider];
  const id = useId();
  const [connection, setConnection] = useState<Connection>();
  const [phase, setPhase] = useState<Phase>();
  const [notice, setNotice] = useState<MessageKey>();
  const [invalid, setInvalid] = useState<string>();
  const [tenant, setTenant] = useState('');
  const [email, setEmail] = useState('');
  const [auth, setAuth] = useState<'pat' | 'entra' | 'scoped' | 'classic'>(jira ? 'scoped' : 'pat');
  const [copied, setCopied] = useState(false);
  const [project, setProject] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [area, setArea] = useState('');
  const [criteriaField, setCriteriaField] = useState('');
  const [areas, setAreas] = useState<Listing>();
  const [fields, setFields] = useState<Listing>();
  const [items, setItems] = useState<Listing>();
  const [selected, setSelected] = useState<string[]>([]);
  /** Items asked for beyond the limit of one read, and so not added. */
  const [cut, setCut] = useState(0);
  const [filter, setFilter] = useState('');
  const [manual, setManual] = useState('');
  /** What a person chose for the types of this project that the provider's rule gives no kind. */
  const [mappings, setMappings] = useState<TypeMapping[]>([]);
  const [soon, setSoon] = useState(false);
  const current = useRef<Connection | undefined>(undefined);
  const revision = useRef(0);
  const tokenInput = useRef<HTMLInputElement>(null);
  const scopeHeading = useRef<HTMLHeadingElement>(null);
  const credentialHeading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const inView = useRef(active);
  // Whose choices are kept: the organization or site, and the account, of the last connection.
  const owner = useRef('');
  const section = useRef<HTMLElement>(null);

  function cancel() {
    revision.current++;
    const open = current.current;
    current.current = undefined;
    if (open) void disconnect(open.connectionId).catch(() => undefined);
  }

  /** Ends the connection. `keep` leaves the choices in place, so a session that ran out does not cost the selection. */
  function clear(message?: MessageKey, keep = false) {
    cancel();
    setConnection(undefined);
    setPhase(undefined);
    setNotice(message);
    setAreas(undefined); setFields(undefined); setItems(undefined); setFilter('');
    if (!keep) { setProject(''); setOpenOnly(false); setArea(''); setCriteriaField(''); setSelected([]); setManual(''); setMappings([]); }
    // The controls a person was on are gone: put keyboard focus where the assistant starts again.
    // Focus moves only when it was here or nowhere: a session that runs out must not pull a person from another control.
    const here = document.activeElement;
    if (active && (here === document.body || section.current?.contains(here))) credentialHeading.current?.focus();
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
    inView.current = active;
    if (active) return;
    // A token typed and not sent does not wait in a form that nobody sees.
    if (tokenInput.current) tokenInput.current.value = '';
    revision.current++;
    reloaded.current = false;
    setPhase(undefined);
    setNotice(undefined);
  }, [active]);

  useEffect(() => {
    onConnected?.(connection?.expiresAt);
    if (!connection) return;
    const left = Date.parse(connection.expiresAt) - Date.now();
    // Said once, two minutes ahead, so the end of the session is not a surprise to someone who cannot see the clock.
    const warn = window.setTimeout(() => setSoon(true), Math.max(0, left - 120_000));
    const timer = window.setTimeout(() => {
      clear('lifecycle.connection.expired', true);
      if (!inView.current) onExpiredAway?.();
    }, Math.max(0, left));
    return () => { window.clearTimeout(warn); window.clearTimeout(timer); setSoon(false); };
  }, [connection]);
  const reading = phase === 'reading';
  useEffect(() => {
    if (!reading) return;
    onReading?.(true);
    return () => onReading?.(false);
  }, [reading]);
  const refresh = useRef<(scope: object) => void>(() => {});
  useEffect(() => {
    onRefresher?.(scope => refresh.current(scope));
    return () => { onConnected?.(); onRefresher?.(); };
  }, []);

  function fail(error: unknown) {
    const reason = error instanceof ApiError ? error.reason : undefined;
    const field = error instanceof ApiError ? error.field : undefined;
    if (!current.current && field && Object.hasOwn(fieldErrors, field)) {
      setInvalid(field);
      return;
    }
    const known = (current.current ? openErrors : connectErrors)[provider];
    const key = reason && Object.hasOwn(known, reason) ? known[reason] : 'lifecycle.connection.unavailable';
    if (!active) onAttention?.();
    // The server has closed these sessions. A refusal on one project or area leaves the connection, and the choices, in place.
    if (reason === 'session-expired' || reason === 'credential-rejected') clear(key, true);
    else if (reason === 'scope-changed' || reason === 'unsafe-provider-response') clear(key);
    // A connection that did not open leaves what was chosen for the next attempt.
    else if (!current.current) clear(key, true);
    else setNotice(key);
  }

  // Once the form is enabled again, the refused field takes focus. If the control a person pressed is gone or was
  // disabled meanwhile, focus returns to the step they are on and never falls to the page.
  const wasBusy = useRef(false);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const itemCount = useRef<HTMLSpanElement>(null);
  const reloaded = useRef(false);
  useEffect(() => {
    if (phase) { wasBusy.current = true; return; }
    if (!wasBusy.current || !active) return;
    wasBusy.current = false;
    const again = reloaded.current ? reloadButton.current : null;
    reloaded.current = false;
    const field = invalid && form.current?.elements.namedItem(invalid);
    if (field instanceof HTMLElement) field.focus();
    else if (document.activeElement === document.body) (again ?? (connection ? scopeHeading : credentialHeading).current)?.focus();
  }, [phase]);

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
        : { provider, language, tenant: tenantOf(provider, tenant), auth, email: email.trim(), token };
    void run('connecting', async stale => {
      const result = await api<Connection>('lifecycle/connect', request);
      if (stale()) {
        void disconnect(result.connectionId).catch(() => undefined);
        return;
      }
      current.current = result;
      setConnection(result);
      const from = tenantOf(provider, tenant) + '\n' + result.accountId;
      const same = owner.current === from;
      owner.current = from;
      const only = result.projects.options.length === 1 ? result.projects.options[0].id : '';
      // A session that ran out keeps the project that was chosen: its lists are loaded again for the new one. If the new
      // connection does not have it, or is another account or organization, it is forgotten before anything else can fail.
      const kept = same && result.projects.options.some(option => option.id === project);
      const again = kept ? project : only;
      if (!kept) { setProject(''); setArea(''); setSelected([]); setMappings([]); }
      if (!same) setCriteriaField('');
      if (jira && !await loadFields(stale)) return;
      scopeHeading.current?.focus();
      if (again) await loadProject(again, stale, kept);
    });
  }

  async function loadFields(stale: () => boolean) {
    const found = await lookup('fields');
    if (stale()) return false;
    setFields(found);
    // A field that the site suggests is chosen; with none, the description is used, and a person can still choose one.
    setCriteriaField(now => found.options.some(option => option.id === now) ? now : found.options.find(option => option.suggested)?.id ?? '');
    return true;
  }

  async function loadItems(scope: { project: string; area?: string }, stale: () => boolean) {
    const list = await lookup('items', scope);
    if (!stale()) setItems(list);
  }

  async function loadProject(next: string, stale: () => boolean, keep = false) {
    setProject(next); setAreas(undefined); setItems(undefined); setFilter('');
    if (!keep) { setArea(''); setSelected([]); setMappings([]); }
    if (github || !next) return;
    if (!azure) return loadItems({ project: next }, stale);
    const found = await lookup('areas', { project: next });
    if (stale()) return;
    setAreas(found);
    const kept = keep && found.options.some(option => option.id === area);
    const chosen = kept ? area : found.options[0]?.id;
    if (keep && !kept) setSelected([]);
    if (!chosen) return;
    setArea(chosen);
    await loadItems({ project: next, area: chosen }, stale);
  }

  /** Loads whatever list is still missing for the choices already made, after a provider failure. */
  function reload() {
    void run('loading', async stale => {
      if (jira && !fields && !await loadFields(stale)) return;
      if (!project || github) return;
      if (azure && area && areas) await loadItems({ project, area }, stale);
      else await loadProject(project, stale, true);
    });
  }

  /** Asks for the items again, for what was added at the provider meanwhile. The list and the selection stay until it answers. */
  function reloadItems() {
    reloaded.current = true;
    void run('loading', stale => loadItems({ project, ...(azure && { area }) }, stale));
  }

  function chooseArea(next: string) {
    setArea(next); setItems(undefined); setSelected([]); setFilter('');
    void run('loading', stale => loadItems({ project, area: next }, stale));
  }

  const chosen: object = { ...(github ? { project, ...(openOnly && { openOnly }) } : azure ? { project, area, ids: selected }
    : { project, ...(criteriaField && { criteriaField }), ids: selected }), ...(mappings.length && { types: mappings }) };
  function read(scope: object = chosen) {
    if (phase || !current.current) return;
    const { connectionId, account, projects } = current.current;
    // A read asked for from the capture can map other types: the next read of this project keeps them, and also what
    // was chosen here and no read has used yet.
    if ('project' in scope && scope.project === project) {
      const types = (value: object | undefined) => (value as { types?: TypeMapping[] } | undefined)?.types ?? [];
      setMappings(mine => mergeMappings(types(captured), types(scope), mine));
    }
    void run('reading', async stale => {
      const result = await api<{ connectionId: string; snapshot: SourceSnapshotV1 } & CaptureLimits>('lifecycle/read', { connectionId, scope });
      if (stale() || result.connectionId !== connectionId) return;
      if (result.snapshot.items.length === 0) { setNotice('lifecycle.connection.empty'); if (!active) onAttention?.(); }
      else {
        const { paginationLimited, fieldLimited, cardLimit, sizeLimit, excluded, withoutRepo } = result;
        const requested = 'ids' in scope && Array.isArray(scope.ids) ? scope.ids.length : undefined;
        // By the scope that was read: a refresh from the capture may not be of the project chosen here now.
        const title = 'project' in scope ? projects.options.find(option => option.id === scope.project)?.name : undefined;
        onRead(result.snapshot, { paginationLimited, fieldLimited, cardLimit, sizeLimit, excluded, withoutRepo, requested }, account, scope, title);
      }
    });
  }

  refresh.current = read;

  // The notice stays while the selection is full: with room again, or another scope, it no longer applies.
  useEffect(() => { if (selected.length < LIFECYCLE_ITEM_LIMIT) setCut(0); }, [selected]);

  /** Adds what one read can hold, says how much it leaves out, and returns it. */
  function add(ids: string[]) {
    const all = [...new Set([...selected, ...ids])];
    const left = all.slice(LIFECYCLE_ITEM_LIMIT);
    setSelected(all.slice(0, LIFECYCLE_ITEM_LIMIT));
    setCut(left.length);
    return left;
  }

  function toggle(itemId: string, on: boolean) {
    if (on) add([itemId]);
    else setSelected(list => list.filter(entry => entry !== itemId));
  }

  /** An item whose type is no longer read leaves the selection. One that was added by hand stays. */
  function map(next: TypeMapping[]) {
    setMappings(next);
    const hidden = new Set(items?.options.filter(option => readable(option, mappings) && !readable(option, next)).map(option => option.id));
    setSelected(list => list.filter(entry => !hidden.has(entry)));
  }

  function addManual() {
    const added = manual.split(/[\s,;]+/).map(entry => entry.trim()).filter(Boolean);
    // What does not fit stays in the field, so it is not lost.
    setManual(add(added).join(', '));
  }

  const busy = Boolean(phase);
  const incomplete = Boolean(connection) && !busy && ((jira && !fields) || (!github && Boolean(project) && !items));
  const scopeDone = Boolean(project && (github || (azure ? area : fields)));
  const itemsDone = github || selected.length > 0;
  const ready = Boolean(connection) && scopeDone && itemsDone;
  const done = t(language, 'lifecycle.connection.stepDone');
  const page = tokenPage(provider, tenantOf(provider, tenant));
  const needle = filter.trim().toLowerCase();
  const listed = (items?.options ?? []).filter(option => readable(option, mappings));
  const typesNotRead = items ? typeRows(items, mappings) : [];
  const shown = needle ? listed.filter(option => (option.name + ' ' + (option.detail ?? '') + ' ' + option.id).toLowerCase().includes(needle)) : listed;
  const extra = selected.filter(itemId => !listed.some(option => option.id === itemId));
  const orphans = allParentsUnread(listed);
  // How many of the children one read can still take.
  const children = childrenToAdd(items?.options ?? [], selected, mappings);
  const adding = Math.min(children.length, LIFECYCLE_ITEM_LIMIT - selected.length);
  const branch = (nodes: Node<Option>[]) => nodes.map(({ option, parentUnread, children: below }) => <li key={option.id}>
    <label><input type="checkbox" checked={selected.includes(option.id)} onChange={event => toggle(option.id, event.target.checked)}/>
      <span><strong>{option.name}</strong>
        <small>{option.detail}{parentUnread && !orphans && <> · <span className="unread-parent">{t(language, 'lifecycle.connection.parentNotRead')}</span></>}</small></span>
    </label>
    {below.length > 0 && <ul>{branch(below)}</ul>}
  </li>);
  const choice = (option: Option) => ({ value: option.id,
    label: option.detail && option.detail !== option.name ? option.name + ' · ' + option.detail : option.name });
  const projectName = connection?.projects.options.find(option => option.id === project)?.name ?? project;
  const fieldLabel = ({ id: fieldId, name: fieldName, suggested }: Option) => fieldName
    // Two fields of one name are told apart by their identifier.
    + (fields!.options.filter(option => option.name === fieldName).length > 1 ? ' · ' + fieldId : '')
    + (suggested ? ' · ' + t(language, 'lifecycle.connection.suggested') : '');
  const criteria = fields?.options.find(option => option.id === criteriaField);
  const fieldError = (field: string) => invalid === field
    ? <span className="field-error" id={id + '-' + field + '-error'}>{t(language, fieldErrors[field])}</span> : null;
  const described = (field: string, hint?: string) => [invalid === field && id + '-' + field + '-error', hint].filter(Boolean).join(' ') || undefined;

  const reloadList = <button type="button" ref={reloadButton} onClick={reloadItems}><ActionIcon name="reload"/>{t(language, 'lifecycle.connection.reloadItems')}</button>;

  return <section className="provider-connection" ref={section}>
    {notice && <div className="with-hint"><p role="alert" className="refusal">{t(language, notice)}</p><LimitHint language={language} message={notice}/></div>}
    <ol className="connect-steps" role="list" aria-label={t(language, 'lifecycle.connection.steps')}>
      <Step index={1} title={t(language, 'lifecycle.connection.stepCredential')} done={done} heading={credentialHeading}
        state={connection ? 'done' : 'current'}
        summary={connection && <div className="connect-summary">
          <p><strong>{t(language, 'lifecycle.connection.connectedAs', { account: connection.account })}</strong>
            <span className="fine"> · <Countdown expiresAt={connection.expiresAt}>{time => t(language, 'lifecycle.connection.expiresIn', { time })}</Countdown></span></p>
          <button type="button" onClick={() => { clear(); onDisconnect?.(); }}>{t(language, 'lifecycle.connection.disconnect')}</button>
        </div>}>
        {!connection && <div className="connect-credential">
          <form ref={form} onSubmit={connect} autoComplete="off">
            <fieldset disabled={busy}>
              {!github && <div className="connect-field">
                <label htmlFor={id + '-tenant'}>{t(language, azure ? 'lifecycle.connection.organization' : 'lifecycle.connection.site')}</label>
                <input id={id + '-tenant'} name="tenant" required maxLength={200} autoCapitalize="off" spellCheck={false} value={tenant}
                  aria-invalid={invalid === 'tenant' || undefined} aria-describedby={described('tenant', id + '-tenant-hint')}
                  onChange={event => { setTenant(event.target.value); if (invalid === 'tenant') setInvalid(undefined); }}/>
                <span className="fine" id={id + '-tenant-hint'}>{t(language, azure ? 'lifecycle.connection.organizationHint' : 'lifecycle.connection.siteHint')}</span>
                {fieldError('tenant')}
              </div>}
              {jira && <div className="connect-field">
                <label htmlFor={id + '-email'}>{t(language, 'lifecycle.connection.email')}</label>
                <input id={id + '-email'} name="email" type="email" autoComplete="email" required maxLength={254} value={email}
                  onChange={event => { setEmail(event.target.value); if (invalid === 'email') setInvalid(undefined); }}
                  aria-invalid={invalid === 'email' || undefined} aria-describedby={described('email')}/>
                {fieldError('email')}
              </div>}
              {!github && <div className="connect-field">
                <label htmlFor={id + '-auth'}>{t(language, 'lifecycle.connection.authentication')}</label>
                <select id={id + '-auth'} name="auth" value={auth} onChange={event => { setAuth(event.target.value as typeof auth); setCopied(false); }}>
                  {(azure ? ['pat', 'entra'] as const : ['scoped', 'classic'] as const).map(kind =>
                    <option key={kind} value={kind}>{t(language, authKinds[kind])}</option>)}
                </select>
              </div>}
              <div className="connect-field">
                <label htmlFor={id + '-token'}>{t(language, 'lifecycle.connection.token')}</label>
                <input id={id + '-token'} ref={tokenInput} name="token" type="password" autoComplete="off" required maxLength={8192}
                  aria-invalid={invalid === 'token' || undefined} aria-describedby={described('token', id + '-memory')}/>
                {fieldError('token')}
              </div>
              <button className="primary" type="submit">{t(language, 'lifecycle.connection.connect')}</button>
              <p className="fine" id={id + '-memory'}>{t(language, 'lifecycle.connection.memory')}</p>
            </fieldset>
            {phase === 'connecting' && <button type="button" onClick={() => clear()}>{t(language, 'lifecycle.connection.cancel')}</button>}
          </form>
          <div className="token-help" role="group" aria-labelledby={id + '-help'}>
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
                : azure ? 'lifecycle.connection.azureScopes' : auth === 'classic' ? 'lifecycle.connection.jiraClassicHelp' : 'lifecycle.connection.jiraScopes')}</p>
              {github && <p className="fine">{t(language, 'lifecycle.connection.githubWhy')}</p>}
            </>}
          </div>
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
          {jira && fields && <FeatureCombobox label={t(language, 'lifecycle.connection.criteria')}
            placeholder={t(language, 'lifecycle.connection.search')} empty={t(language, 'lifecycle.connection.noMatch')}
            options={[{ value: '', label: t(language, 'lifecycle.connection.noCriteriaOption') },
              ...fields.options.map(option => ({ value: option.id, label: fieldLabel(option) }))]}
            value={criteriaField} onChange={setCriteriaField}/>}
          {(connection.projects.limited || areas?.limited || fields?.limited) && <p className="fine">{t(language, 'lifecycle.connection.scopeLimited')}
            {github ? <Hint language={language} title={explain(language, PROJECTS_HINT).title}>{explain(language, PROJECTS_HINT).why}</Hint>
              : <LimitHint language={language} message="lifecycle.connection.scopeLimited"/>}</p>}
          {github && <div className="open-only">
            <label><input type="checkbox" checked={openOnly} aria-describedby={id + '-open'} onChange={event => setOpenOnly(event.target.checked)}/>
              {t(language, 'lifecycle.connection.openOnly')}</label>
            <span className="fine" id={id + '-open'}>{t(language, 'lifecycle.connection.openOnlyHint')}</span></div>}
          {github && <p className="fine">{limitText(language, openOnly ? 'lifecycle.connection.openCards' : 'lifecycle.connection.allCards')}
            <LimitHint language={language} message={openOnly ? 'lifecycle.connection.openCards' : 'lifecycle.connection.allCards'}/></p>}
          {incomplete && <p><button type="button" onClick={reload}>{t(language, 'lifecycle.connection.retry')}</button></p>}
        </fieldset>}
      </Step>

      {!github && <Step index={3} title={t(language, 'lifecycle.connection.stepItems')} done={done}
        state={!connection || !scopeDone ? 'todo' : itemsDone ? 'done' : 'current'}>
        {/* In the page before the list arrives, so that what it then says is announced. */}
        {connection && scopeDone && <p className="fine levels-notice" role="status">{items?.refused ? t(language, 'lifecycle.connection.refused')
          : items?.unreadLevels && t(language, 'lifecycle.connection.levelsUnread')}</p>}
        {connection && scopeDone && items && <fieldset disabled={busy} className="item-picker">
          {areas?.options.some(option => option.id.startsWith(area + '\\')) && <p className="fine">{t(language, 'lifecycle.connection.areaOnly')}</p>}
          <TypeMapper language={language} rows={typesNotRead} mappings={mappings} title="h4" onChange={map}/>
          {listed.length === 0 && extra.length === 0 ? <div className="item-picker-bar">
            {typesNotRead.length === 0 && <p role="status">{t(language, 'lifecycle.connection.noItems')}</p>}{reloadList}</div> : <>
            <div className="item-picker-bar">
              <input type="search" value={filter} onChange={event => setFilter(event.target.value)}
                aria-label={t(language, 'lifecycle.connection.filterItems')} placeholder={t(language, 'lifecycle.connection.filterItems')}/>
              <button type="button" onClick={() => add(shown.map(option => option.id))}>
                {t(language, 'lifecycle.connection.selectAll')}</button>
              <button type="button" disabled={!selected.length} onClick={() => setSelected([])}>{t(language, 'lifecycle.connection.clearSelection')}</button>
              {adding > 0 && <span className="add-children">
                {/* The button goes once it has added: focus moves to the count, which says the result. */}
                <button type="button" onClick={() => { add(children); itemCount.current?.focus(); }}>{t(language, 'lifecycle.connection.addChildren', { count: adding })}</button>
                <Hint language={language} title={t(language, 'lifecycle.connection.addChildrenTitle')}>{t(language, 'lifecycle.connection.childrenLevels')}</Hint></span>}
              {reloadList}
              <span className="item-count" role="status" ref={itemCount} tabIndex={-1}>{t(language, 'lifecycle.connection.selected', { count: selected.length })}</span>
            </div>
            {orphans && <p className="fine">{t(language, 'lifecycle.reading.allItems.parent.unknown')}</p>}
            <ul className="item-list">
              {extra.map(itemId => <li key={itemId}><label><input type="checkbox" checked onChange={() => toggle(itemId, false)}/>
                <span><strong>{itemId}</strong></span></label></li>)}
              {branch(forest(shown, listed))}
            </ul>
          </>}
          {items.limited && <p className="fine">{t(language, 'lifecycle.connection.listLimited')}<LimitHint language={language} message="lifecycle.connection.listLimited"/></p>}
        </fieldset>}
        {/* Also when the list could not be loaded: a person may know what to read. */}
        {connection && scopeDone && <fieldset disabled={busy}>
          <div className="with-hint"><p role="status" className="selection-cut">{cut > 0 && limitText(language, 'lifecycle.connection.cut', { count: cut })}</p>
            {cut > 0 && <LimitHint language={language} message="lifecycle.connection.cut"/>}</div>
          {incomplete && <p className="fine"><span role="status">{t(language, 'lifecycle.connection.selected', { count: selected.length })}{selected.length > 0 && ': ' + selected.join(', ')}</span>{' '}
            <button type="button" disabled={!selected.length} onClick={() => setSelected([])}>{t(language, 'lifecycle.connection.clearSelection')}</button></p>}
          <details className="manual-ids">
            <summary>{t(language, 'lifecycle.connection.manualIds')}</summary>
            <div><label>{t(language, 'lifecycle.connection.ids')}
              <input value={manual} maxLength={40000} autoCapitalize="off" spellCheck={false} onChange={event => setManual(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addManual(); } }}/></label>
              <button type="button" disabled={!manual.trim()} onClick={addManual}>{t(language, 'lifecycle.connection.add')}</button></div>
          </details>
        </fieldset>}
      </Step>}

      <Step index={github ? 3 : 4} title={t(language, 'lifecycle.connection.stepRead')} done={done}
        state={ready ? 'current' : 'todo'}>
        {connection && ready && <>
          <dl className="connect-review">
            <div><dt>{t(language, 'lifecycle.connection.account')}</dt><dd>{connection.account}</dd></div>
            <div><dt>{t(language, 'lifecycle.connection.scope')}</dt><dd>{azure ? area : jira ? projectName + (criteria ? ' · ' + fieldLabel(criteria) : '')
              : projectName + (openOnly ? ' · ' + t(language, 'lifecycle.connection.openOnly') : '')}</dd></div>
            {!github && <div><dt>{t(language, 'lifecycle.connection.items')}</dt><dd>{selected.length}</dd></div>}
          </dl>
          <p className="fine">{t(language, 'lifecycle.connection.readOnly')}</p>
          <button className="primary" type="button" disabled={busy} onClick={() => read()}>
            {t(language, captured && JSON.stringify(captured) === JSON.stringify(chosen) ? 'lifecycle.connection.refreshOpen' : 'lifecycle.connection.readOpen')}
          </button>
        </>}
      </Step>
    </ol>
    <p role="status" className="connect-status">{phase === 'connecting' ? t(language, 'lifecycle.connection.connecting')
      : phase === 'loading' ? t(language, 'lifecycle.connection.loading', { provider: name })
        : phase === 'reading' ? t(language, 'lifecycle.connection.reading') : soon ? t(language, 'lifecycle.connection.expiresSoon') : ''}</p>
  </section>;
}
