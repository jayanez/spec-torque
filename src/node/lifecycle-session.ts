import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { credentials, readLifecycleProvider, transport, webLabel } from './lifecycle-read.js';
import { readPersonalGitHubProject } from './lifecycle-github-read.js';
import {
  azureAccount, azureAreas, azureItems, azureProjects, githubAccess, jiraAccess, jiraFields, jiraItems, jiraProjects,
  presentable, presentableName,
  type Account, type Discovery,
} from './lifecycle-discover.js';

const language = z.enum(['en', 'es']);
const token = z.string().regex(/^[!-~]{8,8192}$/);
// A project or area is placed in a provider URL path or query literal: no separators, escapes or control characters.
const project = z.string().min(1).max(100).refine(value => value === value.trim() && value !== '.' && value !== '..' &&
  !/[\\/%\p{Cc}\p{Cf}]/u.test(value));
const area = z.string().min(1).max(512).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value));
const ids = z.array(z.string().min(1).max(80)).min(1).max(500);
const credential = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('azure-devops'), tenant: webLabel, auth: z.enum(['entra', 'pat']), token, language }),
  z.strictObject({ provider: z.literal('jira-cloud'), tenant: webLabel, email: z.email().max(254).regex(/^[!-~]+$/), token, language }),
  z.strictObject({ provider: z.literal('github-projects'), token, language }),
]);
const connectionId = z.string().regex(/^[a-f0-9]{64}$/);
const handle = z.strictObject({ connectionId });
const discovery = z.strictObject({ connectionId, kind: z.enum(['areas', 'fields', 'items']), project: project.optional(), area: area.optional() });
const reading = z.strictObject({ connectionId, scope: z.unknown() });
const scopes = {
  'azure-devops': z.strictObject({ project, area, ids }),
  'jira-cloud': z.strictObject({ project, criteriaField: z.string().regex(/^customfield_[1-9][0-9]{0,14}$/), ids }),
  'github-projects': z.strictObject({ project: z.string().regex(/^[1-9][0-9]{0,9}$/) }),
};
const lifetime = 30 * 60_000;
const maxConnections = 12;

type Credential = z.infer<typeof credential>;
type Session = {
  input: Credential;
  controller: AbortController;
  timer: ReturnType<typeof setTimeout>;
  expiresAt: number;
  busy: boolean;
  /** The GitHub login the credential authenticates as: the owner of the personal Projects it may read. */
  login?: string;
  /** The Jira REST base verified at connection: the site, or the Atlassian gateway for a scoped token. */
  jiraBase?: string;
  /** The provider's identity for each project read in this session: a later read that finds another one is a change. */
  projects: Map<string, string>;
};

function credentialEnv(input: Credential): NodeJS.ProcessEnv {
  switch (input.provider) {
    case 'azure-devops':
      return input.auth === 'entra' ? { SPECTORQUE_AZURE_ACCESS_TOKEN: input.token } : { AZURE_DEVOPS_PAT: input.token };
    case 'jira-cloud':
      return { SPECTORQUE_JIRA_EMAIL: input.email, SPECTORQUE_JIRA_API_TOKEN: input.token };
    case 'github-projects':
      return { SPECTORQUE_GITHUB_TOKEN: input.token };
  }
}

/** `field` names the input a person can correct, when the request itself shows which one it is. */
function failure(status: number, reason: string, error?: z.ZodError) {
  const field = error?.issues[0]?.path.find(part => typeof part === 'string' && part !== 'scope');
  return { status, value: { error: 'Lifecycle connection request failed.', reason, ...(field ? { field: String(field) } : {}) } };
}

export function lifecycleSessions(fetcher: typeof fetch = fetch, ttl = lifetime) {
  const entries = new Map<string, Session>();
  function remove(id: string) {
    const session = entries.get(id);
    if (!session) return;
    entries.delete(id);
    clearTimeout(session.timer);
    session.controller.abort();
    session.input.token = '';
  }

  async function operation(path: string, body: unknown) {
    const schemas = { connect: credential, discover: discovery, read: reading, disconnect: handle };
    if (!Object.hasOwn(schemas, path)) return failure(404, 'unknown-operation');
    const schema = schemas[path as keyof typeof schemas];
    const request = schema.safeParse(body);
    if (!request.success) return failure(400, path === 'connect' ? 'invalid-request' : 'invalid-scope', request.error);
    const connecting = path === 'connect';
    const id = 'connectionId' in request.data ? request.data.connectionId : randomBytes(32).toString('hex');
    if (path === 'disconnect') {
      remove(id);
      return { status: 200, value: { disconnected: true } };
    }
    if (connecting) {
      if (entries.size >= maxConnections) return failure(429, 'connection-limit');
      const timer = setTimeout(() => remove(id), ttl);
      timer.unref();
      entries.set(id, { input: request.data as Credential, controller: new AbortController(), timer,
        expiresAt: Date.now() + ttl, busy: false, projects: new Map() });
    }
    const session = entries.get(id);
    if (!session || session.expiresAt <= Date.now()) {
      remove(id);
      return failure(410, 'session-expired');
    }
    if (session.busy) return failure(409, 'read-in-progress');
    session.busy = true;
    const { input, controller } = session;
    const env = credentialEnv(input);
    const secret = input.token;
    const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    // The status of the last provider response decides how a failure is reported.
    let upstreamStatus: number | undefined;
    let networkFailed = false;
    const guardedFetch: typeof fetch = async (url, init) => {
      deadline.throwIfAborted();
      try {
        const response = await fetcher(url, { ...init, redirect: 'manual',
          signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline });
        upstreamStatus = response.ok ? undefined : response.headers.get('x-ratelimit-remaining') === '0' ? 429 : response.status;
        return response;
      } catch (error) {
        networkFailed = true;
        throw error;
      }
    };
    const get = () => transport(credentials(input as Exclude<Credential, { provider: 'github-projects' }>, env), guardedFetch);
    try {
      // The provider's text, whole: it is checked for a reflected credential before any of it is shortened for display.
      let value: object;
      let shown: (() => object) | undefined;
      if (connecting) {
        let account: Account;
        let projects: Discovery;
        if (input.provider === 'github-projects') {
          const access = await githubAccess(secret, guardedFetch);
          session.login = access.login;
          ({ account, projects } = access);
        } else if (input.provider === 'azure-devops') {
          account = await azureAccount(get(), input.tenant);
          projects = await azureProjects(get(), input.tenant);
        } else {
          const access = await jiraAccess(input.tenant, credentials(input, env), guardedFetch);
          session.jiraBase = access.base;
          account = access.account;
          projects = await jiraProjects(access.get, access.base);
        }
        value = { connectionId: id, expiresAt: new Date(session.expiresAt).toISOString(), account: account.name, projects };
        shown = () => ({ ...value, account: presentableName(account.name), projects: presentable(projects) });
      } else if (path === 'discover') {
        const { kind, project: selected, area: selectedArea } = request.data as z.infer<typeof discovery>;
        let found: Discovery | undefined;
        if (input.provider === 'azure-devops' && selected) {
          if (kind === 'areas') found = await azureAreas(get(), input.tenant, selected);
          if (kind === 'items' && selectedArea) found = await azureItems(get(), input.tenant, selected, selectedArea);
        } else if (input.provider === 'jira-cloud' && session.jiraBase) {
          if (kind === 'fields') found = await jiraFields(get(), session.jiraBase);
          if (kind === 'items' && selected) found = await jiraItems(get(), session.jiraBase, selected);
        }
        if (!found) {
          session.busy = false;
          return failure(400, 'invalid-scope');
        }
        value = { connectionId: id, ...found };
        const listing = found;
        shown = () => ({ connectionId: id, ...presentable(listing) });
      } else {
        const scope = scopes[input.provider].safeParse((request.data as z.infer<typeof reading>).scope);
        if (!scope.success) {
          session.busy = false;
          return failure(400, 'invalid-scope', scope.error);
        }
        let paginationLimited = false;
        const snapshot = input.provider === 'github-projects'
          ? await readPersonalGitHubProject(session.login ?? '', scope.data.project, input.language, env, guardedFetch,
            () => { paginationLimited = true; })
          : input.provider === 'azure-devops'
            ? await readLifecycleProvider({ provider: input.provider, tenant: input.tenant, language: input.language,
              ...(scope.data as z.infer<typeof scopes['azure-devops']>) }, env, guardedFetch)
            : await readLifecycleProvider({ provider: input.provider, tenant: input.tenant, language: input.language,
              ...(scope.data as z.infer<typeof scopes['jira-cloud']>),
              ...(session.jiraBase?.startsWith('https://api.atlassian.com/') ? { apiBase: session.jiraBase } : {}) }, env, guardedFetch);
        // Pinned per project, not per selection: choosing other items or coming back to a project must still notice a replacement.
        const known = session.projects.get(scope.data.project);
        if (known && known !== snapshot.source.projectId) {
          remove(id);
          return failure(409, 'scope-changed');
        }
        session.projects.set(scope.data.project, snapshot.source.projectId);
        value = { connectionId: id, snapshot, paginationLimited };
      }
      if (!entries.has(id) || session.expiresAt <= Date.now()) {
        remove(id);
        return failure(410, 'session-expired');
      }
      const basic = input.provider === 'jira-cloud' ? Buffer.from(input.email + ':' + secret).toString('base64')
        : Buffer.from(':' + secret).toString('base64');
      const serialized = JSON.stringify(value);
      const escapedSecret = JSON.stringify(secret).slice(1, -1);
      const escapedEvidence = JSON.stringify(escapedSecret).slice(1, -1);
      if ([escapedSecret, escapedEvidence, basic].some(candidate => serialized.includes(candidate))) {
        remove(id);
        return failure(502, 'unsafe-provider-response');
      }
      return { status: 200, value: shown?.() ?? value };
    } catch {
      const timedOut = deadline.aborted;
      const expired = controller.signal.aborted || session.expiresAt <= Date.now();
      if (expired || connecting || upstreamStatus === 401) remove(id);
      if (expired) return failure(410, 'session-expired');
      if (upstreamStatus === 429) return failure(429, 'provider-rate-limited');
      if (timedOut || networkFailed || (upstreamStatus !== undefined && upstreamStatus >= 500)) return failure(502, 'provider-unavailable');
      // A credential that authenticates nothing, or a provider answer that is not the account, ends the connection attempt.
      if (connecting || upstreamStatus === 401 || upstreamStatus === 403) return failure(403, 'provider-access-denied');
      return failure(422, 'scope-unverified');
    } finally {
      session.busy = false;
    }
  }

  return { operation, close: () => { for (const id of entries.keys()) remove(id); } };
}
