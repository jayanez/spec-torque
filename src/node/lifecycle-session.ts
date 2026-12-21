import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { readLifecycleAccount, readLifecycleProvider } from './lifecycle-read.js';
import { checkGitHubLifecycleConnection, readPersonalGitHubProject } from './lifecycle-github-read.js';

const language = z.enum(['en', 'es']);
const tenant = z.string().min(1).max(63);
const project = z.string().min(1).max(100);
const token = z.string().regex(/^[!-~]{8,8192}$/);
const ids = z.array(z.string().min(1).max(80)).min(1).max(500);
const connection = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('azure-devops'), tenant, project, ids, language,
    area: z.string().min(1).max(512), auth: z.enum(['entra', 'pat']), token }),
  z.strictObject({ provider: z.literal('jira-cloud'), tenant, project, ids, language,
    criteriaField: z.string().max(32), email: z.email().max(254).regex(/^[!-~]+$/), token }),
  z.strictObject({ provider: z.literal('github-projects'), tenant, project, language, token }),
]);
const handle = z.strictObject({ connectionId: z.string().regex(/^[a-f0-9]{64}$/) });
const lifetime = 30 * 60_000;
const maxConnections = 12;

type Selection = z.infer<typeof connection>;
type Session = {
  input: Selection;
  controller: AbortController;
  timer: ReturnType<typeof setTimeout>;
  expiresAt: number;
  projectId?: string;
  busy: boolean;
};

function credentialEnv(input: Selection): NodeJS.ProcessEnv {
  switch (input.provider) {
    case 'azure-devops':
      return input.auth === 'entra' ? { SPECTORQUE_AZURE_ACCESS_TOKEN: input.token } : { AZURE_DEVOPS_PAT: input.token };
    case 'jira-cloud':
      return { SPECTORQUE_JIRA_EMAIL: input.email, SPECTORQUE_JIRA_API_TOKEN: input.token };
    case 'github-projects':
      return { SPECTORQUE_GITHUB_TOKEN: input.token };
  }
}

function failure(status: number, reason: string) {
  return { status, value: { error: 'Lifecycle connection request failed.', reason } };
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
    const connecting = path === 'connect';
    if (!connecting && path !== 'read' && path !== 'disconnect') return failure(404, 'unknown-operation');
    const parsed = connecting ? connection.safeParse(body) : undefined;
    const existing = connecting ? undefined : handle.safeParse(body);
    if (parsed?.success === false || existing?.success === false) return failure(400, 'invalid-scope');
    const id = existing?.data?.connectionId ?? randomBytes(32).toString('hex');
    if (path === 'disconnect') {
      remove(id);
      return { status: 200, value: { disconnected: true } };
    }
    if (parsed?.success) {
      if (entries.size >= maxConnections) return failure(429, 'connection-limit');
      const timer = setTimeout(() => remove(id), ttl);
      timer.unref();
      entries.set(id, { input: parsed.data, controller: new AbortController(), timer,
        expiresAt: Date.now() + ttl, busy: false });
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
    let upstreamStatus: number | undefined;
    let networkFailed = false;
    const guardedFetch: typeof fetch = async (url, init) => {
      deadline.throwIfAborted();
      try {
        const response = await fetcher(url, { ...init, redirect: 'manual',
          signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline });
        if (!response.ok) upstreamStatus = response.headers.get('x-ratelimit-remaining') === '0' ? 429 : response.status;
        return response;
      } catch (error) {
        networkFailed = true;
        throw error;
      }
    };
    try {
      const githubProbe = connecting && input.provider === 'github-projects'
        ? await checkGitHubLifecycleConnection(input.tenant, input.project, secret, guardedFetch)
        : undefined;
      let paginationLimited = false;
      const snapshot = githubProbe ? undefined : input.provider === 'github-projects'
        ? await readPersonalGitHubProject(input.tenant, input.project, input.language, env, guardedFetch,
          () => { paginationLimited = true; })
        : await readLifecycleProvider(input, env, guardedFetch);
      const projectId = githubProbe?.projectId ?? snapshot?.source.projectId;
      if (session.projectId && session.projectId !== projectId) {
        remove(id);
        return failure(409, 'scope-changed');
      }
      let account = githubProbe?.account ?? null;
      if (connecting && input.provider !== 'github-projects') {
        if (snapshot?.coverage === 'unknown') throw new Error('No selected items could be verified.');
        upstreamStatus = undefined;
        account = await readLifecycleAccount(input, env, guardedFetch) ?? null;
      }
      if (!entries.has(id) || session.expiresAt <= Date.now()) {
        remove(id);
        return failure(410, 'session-expired');
      }
      session.projectId = projectId;
      const value = connecting
        ? { connectionId: id, expiresAt: new Date(session.expiresAt).toISOString(),
          account, coverage: snapshot?.coverage ?? 'unknown', scope: githubProbe?.scope ?? snapshot?.scope }
        : { connectionId: id, snapshot, paginationLimited };
      const basic = input.provider === 'jira-cloud' ? Buffer.from(input.email + ':' + secret).toString('base64')
        : Buffer.from(':' + secret).toString('base64');
      const serialized = JSON.stringify(value);
      const escapedSecret = JSON.stringify(secret).slice(1, -1);
      const escapedEvidence = JSON.stringify(escapedSecret).slice(1, -1);
      if ([escapedSecret, escapedEvidence, basic].some(candidate => serialized.includes(candidate))) {
        remove(id);
        return failure(502, 'unsafe-provider-response');
      }
      return { status: 200, value };
    } catch {
      const timedOut = deadline.aborted;
      const expired = controller.signal.aborted || session.expiresAt <= Date.now();
      if (expired || connecting || upstreamStatus === 401) remove(id);
      if (expired) return failure(410, 'session-expired');
      if (upstreamStatus === 401 || upstreamStatus === 403) return failure(403, 'provider-access-denied');
      if (upstreamStatus === 429) return failure(429, 'provider-rate-limited');
      if (upstreamStatus === 404 || upstreamStatus === undefined && !timedOut && !networkFailed) {
        return failure(422, 'scope-unverified');
      }
      return failure(502, 'provider-unavailable');
    } finally {
      session.busy = false;
    }
  }

  return { operation, close: () => { for (const id of entries.keys()) remove(id); } };
}
