import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { LifecycleSnapshotError, type CaptureLimit } from '../core/lifecycle.js';
import { typeMappings } from '../core/lifecycle-profile.js';
import { CONNECTION_LIMIT, CONNECTION_MINUTES, LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import { credentials, jiraCriteriaField, readableProject, readLifecycleProvider, transport, webLabel } from './lifecycle-read.js';
import { paced, type Hold } from './lifecycle-transport.js';
import { LifecycleWaitError } from '../core/lifecycle-provider.js';
import { GitHubAccessError, readPersonalGitHubProject } from './lifecycle-github-read.js';
import {
  azureAccount, azureAreas, azureItems, azureProjects, githubAccess, jiraAccess, jiraAccount, jiraFields, jiraItems, jiraProjects,
  clip, jiraProjectKeyPattern, presentable,
  type Account, type Discovery,
} from './lifecycle-discover.js';

const language = z.enum(['en', 'es']);
const token = z.string().regex(/^[!-~]{8,8192}$/);
// A project or area is placed in a provider URL path or query literal: no separators, escapes or control characters.
const project = z.string().refine(value => value === value.trim() && readableProject(value));
const area = z.string().min(1).max(512).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value));
const ids = z.array(z.string().min(1).max(80)).min(1).max(LIFECYCLE_ITEM_LIMIT);
const credential = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('azure-devops'), tenant: webLabel, auth: z.enum(['entra', 'pat']), token, language }),
  z.strictObject({ provider: z.literal('jira-cloud'), tenant: webLabel, auth: z.enum(['scoped', 'classic']), email: z.email().max(254).regex(/^[!-~]+$/), token, language }),
  z.strictObject({ provider: z.literal('github-projects'), token, language }),
]);
const connectionId = z.string().regex(/^[a-f0-9]{64}$/);
const handle = z.strictObject({ connectionId });
const discovery = z.strictObject({ connectionId, kind: z.enum(['areas', 'fields', 'items']), project: project.optional(), area: area.optional() });
const reading = z.strictObject({ connectionId, scope: z.unknown() });
// What a person chose to read a type as. The same rules as the `types` of a source profile.
const types = typeMappings.optional();
const scopes = {
  'azure-devops': z.strictObject({ project, area, ids, types }),
  'jira-cloud': z.strictObject({ project, criteriaField: z.string().regex(jiraCriteriaField).optional(), ids, types }),
  'github-projects': z.strictObject({ project: z.string().regex(/^[1-9][0-9]{0,9}$/), openOnly: z.boolean().optional(), types }),
};
const lifetime = CONNECTION_MINUTES * 60_000;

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
  /** What the provider asked with Retry-After: the next request of the session waits for it. */
  hold: Hold;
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
function failure(status: number, reason: string, error?: z.ZodError | string) {
  const field = typeof error === 'string' ? error : error?.issues[0]?.path.find(part => typeof part === 'string' && part !== 'scope');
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

  /** `gone` aborts the provider requests of an operation whose caller is no longer waiting for the answer. */
  async function operation(path: string, body: unknown, gone?: AbortSignal) {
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
      if (entries.size >= CONNECTION_LIMIT) return failure(429, 'connection-limit');
      const timer = setTimeout(() => remove(id), ttl);
      timer.unref();
      entries.set(id, { input: request.data as Credential, controller: new AbortController(), timer,
        expiresAt: Date.now() + ttl, busy: false, projects: new Map(),
        hold: { until: 0 } });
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
    // A Jira read asks the provider about one issue at a time, so a large selection needs minutes, not seconds.
    const duration = path === 'read' ? 300_000 : 30_000;
    const ends = Math.min(Date.now() + duration, session.expiresAt);
    const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(duration), ...(gone ? [gone] : [])]);
    // The status of the last provider response decides how a failure is reported.
    let upstreamStatus: number | undefined;
    let networkFailed = false;
    // A reader may carry on after one refused request and return what it has. The credential is still no longer good.
    let refused = false;
    // While connecting: the account answered, so a later refusal is about what the credential may see.
    let identified = false;
    // The permissions of a classic GitHub token, which GitHub lists in every answer. Other tokens have no such list.
    let granted: Set<string> | undefined;
    const guardedFetch: typeof fetch = async (url, init) => {
      // What an earlier request met does not explain how this one ends: a reader may have tolerated it.
      upstreamStatus = undefined;
      networkFailed = false;
      deadline.throwIfAborted();
      let response: Response;
      try {
        response = await fetcher(url, { ...init, redirect: 'manual',
          signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline });
      } catch (error) {
        networkFailed = true;
        throw error;
      }
      // A redirect or a 203 is how a provider answers a credential it no longer accepts: a sign-in page, never data.
      // The Jira site lookup carries no credential, so a redirect there is about the site.
      const signIn = new Headers(init?.headers).has('Authorization')
        && (response.status === 203 || (response.status >= 300 && response.status < 400));
      // GitHub answers a spent GraphQL limit with a 200 and no data. Elsewhere a 200 is an answer, whatever limit it leaves.
      const spent = response.headers.get('x-ratelimit-remaining') === '0' && (!response.ok || input.provider === 'github-projects');
      const listed = input.provider === 'github-projects' ? response.headers.get('x-oauth-scopes') : null;
      if (listed !== null) granted = new Set(listed.split(',').map(scope => scope.trim()));
      // A secondary limit of GitHub is a 200 or a 403 that asks for a wait, and not a lack of permission.
      const secondary = input.provider === 'github-projects' && response.headers.has('retry-after')
        && (response.ok || response.status === 403);
      upstreamStatus = signIn || response.status === 401 ? 401 : spent || secondary ? 429 : response.ok ? undefined : response.status;
      // Only GitHub's reader carries on after a refused page. A refused optional request elsewhere (the Jira history
      // of a token without that scope) costs that evidence, not the session.
      refused ||= signIn || (upstreamStatus === 401 && input.provider === 'github-projects');
      if (signIn) {
        await response.body?.cancel();
        // Jira's list keeps its earlier pages when a request fails, and must not take this refusal for a failure.
        if (input.provider === 'jira-cloud') return new Response(null, { status: 401 });
        throw new Error('The provider answered with a sign-in page.');
      }
      return response;
    };
    const operationFetch = paced(guardedFetch, { hold: session.hold, signal: deadline, deadline: ends });
    const get = () => transport(credentials(input as Exclude<Credential, { provider: 'github-projects' }>, env), operationFetch);
    /**
     * Azure DevOps and Atlassian refuse a token that lacks a permission just as they refuse an expired one. The account
     * needs none of the permissions of a project, so its answer tells the two apart. Without that answer the session ends.
     */
    const stillAccepted = async () => {
      if (connecting) return identified;
      try {
        if (input.provider === 'azure-devops') await azureAccount(get(), input.tenant);
        else if (input.provider === 'jira-cloud' && session.jiraBase) await jiraAccount(get(), session.jiraBase);
        else return false;
        return true;
      } catch { return false; }
    };
    try {
      // The provider's text, whole: it is checked for a reflected credential before any of it is shortened for display.
      let value: object;
      let shown: (() => object) | undefined;
      if (connecting) {
        let account: Account;
        let projects: Discovery;
        if (input.provider === 'github-projects') {
          const access = await githubAccess(secret, operationFetch);
          session.login = access.login;
          ({ account, projects } = access);
        } else if (input.provider === 'azure-devops') {
          account = await azureAccount(get(), input.tenant);
          identified = true;
          projects = await azureProjects(get(), input.tenant);
        } else {
          const access = await jiraAccess(input.tenant, input.auth === 'scoped', credentials(input, env), operationFetch);
          session.jiraBase = access.base;
          account = access.account;
          identified = true;
          projects = await jiraProjects(access.get, access.base);
        }
        value = { connectionId: id, expiresAt: new Date(session.expiresAt).toISOString(), account: account.name, accountId: account.id, projects };
        shown = () => ({ ...value, account: clip(account.name), projects: presentable(projects) });
      } else if (path === 'discover') {
        const { kind, project: selected, area: selectedArea } = request.data as z.infer<typeof discovery>;
        if (input.provider === 'jira-cloud' && kind === 'items' && !jiraProjectKeyPattern.test(selected ?? '')) return failure(400, 'invalid-scope', 'project');
        let found: Discovery | undefined;
        if (input.provider === 'azure-devops' && selected) {
          if (kind === 'areas') found = await azureAreas(get(), input.tenant, selected);
          if (kind === 'items' && selectedArea) found = await azureItems(get(), input.tenant, selected, selectedArea);
        } else if (input.provider === 'jira-cloud' && session.jiraBase) {
          if (kind === 'fields') found = await jiraFields(get(), session.jiraBase);
          if (kind === 'items' && selected) found = await jiraItems(get(), session.jiraBase, selected);
        }
        if (!found) return failure(400, 'invalid-scope');
        value = { connectionId: id, ...found };
        const listing = found;
        shown = () => ({ connectionId: id, ...presentable(listing) });
      } else {
        const scope = scopes[input.provider].safeParse((request.data as z.infer<typeof reading>).scope);
        if (!scope.success) return failure(400, 'invalid-scope', scope.error);
        let paginationLimited = false;
        const limits: { fieldLimited?: true; cardLimit?: { kept: number; total: number }; sizeLimit?: { kept: number; total: number };
          excluded?: number } = {};
        const onLimit = (limit: CaptureLimit) => {
          paginationLimited ||= limit.kind !== 'size';
          if (limit.kind === 'fields') limits.fieldLimited = true;
          else limits[limit.kind === 'cards' ? 'cardLimit' : 'sizeLimit'] = { kept: limit.kept, total: limit.total };
        };
        // The mappings of the request, for the source that is read. They are kept nowhere.
        const { types: mapped, ...selection } = scope.data;
        const profile = mapped && { types: mapped };
        const snapshot = input.provider === 'github-projects'
          ? await readPersonalGitHubProject(session.login ?? '', scope.data.project, input.language, env, operationFetch, onLimit,
            (scope.data as z.infer<typeof scopes['github-projects']>).openOnly ? count => { limits.excluded = count; } : undefined, profile)
          : input.provider === 'azure-devops'
            ? await readLifecycleProvider({ provider: input.provider, tenant: input.tenant, language: input.language,
              ...(selection as Omit<z.infer<typeof scopes['azure-devops']>, 'types'>), profile }, env, operationFetch, onLimit)
            : await readLifecycleProvider({ provider: input.provider, tenant: input.tenant, language: input.language,
              ...(selection as Omit<z.infer<typeof scopes['jira-cloud']>, 'types'>), profile,
              ...(session.jiraBase?.startsWith('https://api.atlassian.com/') ? { apiBase: session.jiraBase } : {}) }, env, operationFetch, onLimit);
        // Pinned per project, not per selection: choosing other items or coming back to a project must still notice a replacement.
        const known = session.projects.get(scope.data.project);
        if (known && known !== snapshot.source.projectId) {
          remove(id);
          return failure(409, 'scope-changed');
        }
        session.projects.set(scope.data.project, snapshot.source.projectId);
        value = { connectionId: id, snapshot, paginationLimited, ...limits, ...(granted && !granted.has('repo') ? { withoutRepo: true } : {}) };
      }
      if (refused) refused = !await stillAccepted();
      // A reader may return what it had when its requests were cut off. An answer nobody waited for, or one that ran out
      // of time, is not a capture.
      upstreamStatus = undefined;
      deadline.throwIfAborted();
      if (!entries.has(id) || session.expiresAt <= Date.now()) {
        remove(id);
        return failure(410, 'session-expired');
      }
      if (refused) {
        remove(id);
        return failure(403, 'credential-rejected');
      }
      const basic = input.provider === 'jira-cloud' ? Buffer.from(input.email + ':' + secret).toString('base64')
        : Buffer.from(':' + secret).toString('base64');
      const serialized = JSON.stringify(value);
      const escapedSecret = JSON.stringify(secret).slice(1, -1);
      const escapedEvidence = JSON.stringify(escapedSecret).slice(1, -1);
      // The start of a long credential counts too: a provider may reflect it cut short.
      // A JWT starts with its public header and with claims that other tokens share, so the middle of its claims stands for it.
      const claims = secret.startsWith('eyJ') ? secret.split('.')[1] ?? '' : undefined;
      const sample = claims === undefined ? secret.slice(0, 24) : claims.slice(Math.floor(claims.length / 2)).slice(0, 24);
      const head = secret.length > 24 && sample.length === 24 ? JSON.stringify(sample).slice(1, -1) : undefined;
      const start = head ? [head, JSON.stringify(head).slice(1, -1)] : [];
      if ([escapedSecret, escapedEvidence, basic, ...start].some(candidate => serialized.includes(candidate))) {
        remove(id);
        return failure(502, 'unsafe-provider-response');
      }
      return { status: 200, value: shown?.() ?? value };
    } catch (error) {
      // Every answer arrived and the data is what cannot be used: an optional request refused on the way does not explain it.
      if (error instanceof LifecycleSnapshotError) {
        upstreamStatus = undefined;
        networkFailed = false;
      }
      // Asking for the account again changes both.
      const answered = upstreamStatus;
      const offline = networkFailed;
      const denied = (refused || answered === 401) && await stillAccepted();
      const timedOut = deadline.aborted;
      const expired = controller.signal.aborted || session.expiresAt <= Date.now();
      const rejected = !denied && (refused || answered === 401);
      if (expired || connecting || rejected) remove(id);
      if (expired) return failure(410, 'session-expired');
      // The session is gone with its credential, and the answer says so. A refusal on one project leaves it open.
      if (rejected) return failure(403, 'credential-rejected');
      if (error instanceof LifecycleWaitError) return failure(429, 'provider-wait-too-long');
      if (answered === 429) return failure(429, 'provider-rate-limited');
      if (timedOut || offline || (answered !== undefined && answered >= 500)) return failure(502, 'provider-unavailable');
      if (error instanceof GitHubAccessError && granted && !granted.has('read:project') && !granted.has('project')) return failure(403, 'read-project-missing');
      if (answered === 401 || answered === 403 || error instanceof GitHubAccessError) return failure(403, 'provider-access-denied');
      // No such organization or site: the name is what a person can correct.
      // With a credential a redirect is a 401 above, so this one answered the Jira site lookup.
      const redirected = answered !== undefined && answered < 400;
      if (connecting && input.provider !== 'github-projects' && (answered === 404 || redirected)) return failure(422, 'scope-unverified', 'tenant');
      // A provider answer that is not the account ends the connection attempt.
      if (connecting) return failure(403, 'account-unverified');
      return failure(422, 'scope-unverified');
    } finally {
      session.busy = false;
    }
  }

  return { operation, close: () => { for (const id of entries.keys()) remove(id); } };
}
