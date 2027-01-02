// The provider connections of CLI commands: how `lifecycle-read` and `lifecycle-list` leave, and the lists that
// `lifecycle-list` shows. The list operations are the ones of the Workbench; this only checks the scope that a person gave.
// Nothing is requested unless a person runs the command.
import { LifecycleChoiceError } from '../core/lifecycle-defaults.js';
import type { ListKind, ProviderList } from '../core/lifecycle-list.js';
import { readableArea, readableProject, webLabel } from '../core/lifecycle-provider.js';
import { azureAreaInProject, azureBase, azureOrigin, azureProject } from './lifecycle-azure.js';
import { azureAreas, azureItems, jiraFields, jiraItems, jiraProjectKeyPattern } from './lifecycle-discover.js';
import { jiraApiBase, jiraOrigin, jiraProject } from './lifecycle-jira.js';
import { credentials, type LifecycleReadRequest } from './lifecycle-read.js';
import { isSignIn, paced, reflectsCredential, transport } from './lifecycle-transport.js';

type Provider = ProviderList['provider'];
/** What each provider can list. GitHub Projects has no such list: a read takes the whole Project. */
const KINDS: Record<Provider, readonly ListKind[]> = {
  'azure-devops': ['areas', 'types', 'items'], 'jira-cloud': ['fields', 'types', 'items'], 'github-projects': [],
};

export interface ListRequest {
  provider: Provider;
  kind: ListKind;
  tenant: string;
  project?: string;
  area?: string;
  /** A Jira API token with scopes, which goes to the Atlassian gateway of the site and nowhere else. */
  scoped?: boolean;
}

/** A fetcher that reports a sign-in answer to a request with a credential as HTTP 401, as a session does. */
export const signInAsRefusal = (fetcher: typeof fetch): typeof fetch => async (url, init) => {
  const response = await fetcher(url, init);
  if (!isSignIn(init, response)) return response;
  await response.body?.cancel();
  return new Response(null, { status: 401 });
};

/** The fetcher of one CLI command: a sign-in answer is a refused credential, and its requests share one total wait. */
export const cliFetcher = () => paced(signInAsRefusal(fetch));

/** A read with a Jira token with scopes: the gateway of the site is where every request with the token goes. The site
 *  is asked which one it is without a credential, and only when there is one to send. */
export async function scopedRead(request: LifecycleReadRequest, fetcher: typeof fetch): Promise<LifecycleReadRequest> {
  credentials(request, process.env);
  return request.provider === 'jira-cloud' ? { ...request, apiBase: await jiraApiBase(request.tenant, true, fetcher) } : request;
}

/** Refuses an output that holds the credential of the environment, as a session does. */
export function requireNoCredential(output: string, env: NodeJS.ProcessEnv) {
  const secrets = [[env.SPECTORQUE_AZURE_ACCESS_TOKEN], [env.AZURE_DEVOPS_PAT], [env.SPECTORQUE_GITHUB_TOKEN],
    [env.SPECTORQUE_JIRA_API_TOKEN, env.SPECTORQUE_JIRA_EMAIL]];
  // A token that a provider accepts has more characters than these, and a short one would match ordinary text.
  if (secrets.some(([secret, user]) => secret && secret.length >= 8 && reflectsCredential(output, secret, user))) {
    throw new LifecycleChoiceError('lifecycle.list.unsafeResponse', {});
  }
}

/** The failures of a provider that a person can act on, in their language. Any other error stays as it is. */
export function providerFailure(error: unknown, listing = false): unknown {
  const status = error instanceof Error ? /returned HTTP (\d{3})/.exec(error.message)?.[1] : undefined;
  // A 403 of GitHub can be a rate limit, which its own message says.
  if (status === '401' || (status === '403' && !(error as Error).message.startsWith('GitHub'))) return new LifecycleChoiceError('lifecycle.list.credential', { status });
  if (listing && (status === '400' || status === '404')) return new LifecycleChoiceError('lifecycle.list.rejectedScope', { status });
  // A list that cannot be parsed is an answer that is not the one that was asked for.
  if (listing && (error as Error | undefined)?.name === 'ZodError') return new LifecycleChoiceError('lifecycle.list.invalidAnswer', {});
  return error;
}

function checkScope({ provider, kind, tenant, project, area }: ListRequest) {
  if (provider === 'github-projects') throw new LifecycleChoiceError('lifecycle.list.github', {});
  if (!KINDS[provider].includes(kind)) {
    throw new LifecycleChoiceError('lifecycle.list.noKind', { provider, kind, kinds: KINDS[provider].join(', ') });
  }
  const needs = { project: kind !== 'fields', area: provider === 'azure-devops' && (kind === 'items' || kind === 'types') };
  for (const [option, value] of [['--project', project], ['--area', area]] as const) {
    const needed = needs[option.slice(2) as keyof typeof needs];
    if (needed !== (value !== undefined)) throw new LifecycleChoiceError(needed ? 'lifecycle.list.needs' : 'lifecycle.list.takesNo', { kind, option });
  }
  const invalid = !webLabel.safeParse(tenant).success ? '--tenant'
    : project !== undefined && (!readableProject(project) || provider === 'jira-cloud' && !jiraProjectKeyPattern.test(project)) ? '--project'
      : area !== undefined && !readableArea(area) ? '--area' : undefined;
  if (invalid) throw new LifecycleChoiceError('lifecycle.list.invalidScope', { option: invalid });
}

/** One list of the selected scope. An unknown scope is an error: it never asks for a wider one. */
export async function listLifecycle(request: ListRequest, env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): Promise<ProviderList> {
  checkScope(request);
  const { provider, kind, tenant, project, area, scoped } = request;
  const authorization = credentials({ provider: provider as 'azure-devops' | 'jira-cloud' }, env);
  const operation = paced(signInAsRefusal(fetcher));
  const unknownProject = () => new LifecycleChoiceError('lifecycle.list.unknownProject', { project: JSON.stringify(project) });
  const result = (origin: string, listing: ProviderList['listing']): ProviderList =>
    ({ provider, kind, origin, project, area, listedAt: new Date().toISOString(), listing });
  try {
    if (provider === 'azure-devops') {
      const get = transport(authorization, operation);
      const found = await azureProject(get, tenant, project!);
      if (!found) throw unknownProject();
      if (area !== undefined && !azureAreaInProject(area, found.name)) {
        throw new LifecycleChoiceError('lifecycle.list.unknownArea', { area: JSON.stringify(area), project: JSON.stringify(found.name) });
      }
      return result(azureOrigin(tenant), kind === 'areas' ? await azureAreas(get, tenant, project!) : await azureItems(get, tenant, project!, area!));
    }
    const base = await jiraApiBase(tenant, Boolean(scoped), operation);
    const get = transport(authorization, operation);
    if (kind === 'fields') return result(jiraOrigin(tenant), await jiraFields(get, base));
    if (!await jiraProject(get, base, project!)) throw unknownProject();
    return result(jiraOrigin(tenant), await jiraItems(get, base, project!));
  } catch (error) {
    throw providerFailure(error, true);
  }
}
