import { z } from 'zod';
import { boundedJson } from './http.js';
import { projectGuid, transport } from './lifecycle-read.js';
import { query } from './lifecycle-github-read.js';

/**
 * Bounded, read-only discovery for the Sources assistant: the lists a person picks a scope from after
 * authenticating. Every URL is built here from a validated tenant and fixed provider hosts; the client
 * never supplies a URL. Results are reduced to an identifier and display text.
 */
export interface DiscoveryOption { id: string; name: string; detail?: string; suggested?: boolean; disabled?: boolean }
export interface Discovery { options: DiscoveryOption[]; limited: boolean }
export interface Account { id: string; name: string }

type Get = ReturnType<typeof transport>;
const listLimit = 200;
const label = z.string().max(1000);
const clip = (value: string, max = 200) => value.length > max ? value.slice(0, max - 1) + '…' : value;

/**
 * Display length for provider text. Discovery returns the provider's text whole so the session can check it for a
 * reflected credential first: cutting a value before that check could let part of a credential through.
 */
export function presentable(listing: Discovery): Discovery {
  return { limited: listing.limited, options: listing.options.map(option => ({ ...option, name: clip(option.name),
    ...(option.detail === undefined ? {} : { detail: clip(option.detail) }) })) };
}
export const presentableName = (name: string) => clip(name);
const jiraProjectKey = /^[A-Z][A-Z0-9_]{0,63}$/;

function list(options: DiscoveryOption[], limited = false): Discovery {
  return { options: options.slice(0, listLimit), limited: limited || options.length > listLimit };
}

export const azureBase = (tenant: string) => 'https://dev.azure.com/' + tenant;

export async function azureAccount(get: Get, tenant: string): Promise<Account> {
  const user = z.object({ authenticatedUser: z.object({ id: projectGuid, providerDisplayName: label.optional() }) })
    .safeParse(await get(azureBase(tenant) + '/_apis/connectionData')).data?.authenticatedUser;
  if (!user || user.id === '00000000-0000-0000-0000-000000000000') throw new Error('Could not establish the Azure account.');
  return { id: user.id, name: user.providerDisplayName?.trim() || user.id };
}

export async function azureProjects(get: Get, tenant: string): Promise<Discovery> {
  const page = z.object({ value: z.array(z.object({ id: projectGuid, name: label.min(1) })).max(1000) })
    .parse(await get(azureBase(tenant) + '/_apis/projects?$top=' + (listLimit + 1) + '&api-version=7.1'));
  return list(page.value.map(project => ({ id: project.name, name: project.name }))
    .sort((a, b) => a.name.localeCompare(b.name)));
}

interface AreaNode { name: string; hasChildren?: boolean; children?: AreaNode[] }
const areaNode: z.ZodType<AreaNode> = z.lazy(() => z.object({ name: label.min(1), hasChildren: z.boolean().optional(), children: z.array(areaNode).max(500).optional() }));

export async function azureAreas(get: Get, tenant: string, project: string): Promise<Discovery> {
  const root = areaNode.parse(await get(azureBase(tenant) + '/' + encodeURIComponent(project) +
    '/_apis/wit/classificationnodes/areas?$depth=8&api-version=7.1'));
  const options: DiscoveryOption[] = [];
  // An area that is too deep or too long to list is not offered, and the list says it is incomplete.
  let omitted = false;
  const walk = (node: AreaNode, parent?: string) => {
    if (options.length > listLimit) return;
    const path = parent ? parent + '\\' + node.name : node.name;
    if (path.length <= 512) options.push({ id: path, name: path });
    else omitted = true;
    if (node.hasChildren && !node.children?.length) omitted = true;
    for (const child of node.children ?? []) walk(child, path);
  };
  walk(root);
  return list(options, omitted);
}

export async function azureItems(get: Get, tenant: string, project: string, area: string): Promise<Discovery> {
  const base = azureBase(tenant) + '/' + encodeURIComponent(project) + '/_apis/wit/';
  // The area is a WIQL string literal: a quote is doubled, and the query only reads what the credential can see.
  const found = z.object({ workItems: z.array(z.object({ id: z.number().int().positive() })).max(20_000) }).parse(
    await get(base + 'wiql?$top=' + (listLimit + 1) + '&api-version=7.1', { query:
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.AreaPath] = '" +
      area.replaceAll("'", "''") + "' AND [System.WorkItemType] IN ('User Story', 'Product Backlog Item', 'Requirement', 'Task')" +
      ' ORDER BY [System.Id]' }));
  const ids = found.workItems.slice(0, listLimit).map(item => item.id);
  if (!ids.length) return list([]);
  const rows = z.object({ value: z.array(z.object({ id: z.number().int().positive(), fields: z.record(z.string(), z.unknown()) })).max(listLimit) })
    .parse(await get(base + 'workitemsbatch?api-version=7.1',
      { ids, fields: ['System.Title', 'System.WorkItemType', 'System.State'], errorPolicy: 'Omit' }));
  const text = (value: unknown) => typeof value === 'string' ? value : '';
  return list(rows.value.filter(row => ids.includes(row.id)).map(row => ({
    id: String(row.id), name: text(row.fields['System.Title']) || String(row.id),
    detail: ['#' + row.id, text(row.fields['System.WorkItemType']), text(row.fields['System.State'])].filter(Boolean).join(' · '),
  })), found.workItems.length > listLimit);
}

/**
 * A classic API token authenticates on the site itself. A scoped (read-only) token is accepted only by the
 * Atlassian gateway, addressed by the site's cloud ID. The cloud ID lookup carries no credential.
 */
export async function jiraAccess(tenant: string, authorization: string, fetcher: typeof fetch) {
  const get = transport(authorization, fetcher);
  const site = 'https://' + tenant + '.atlassian.net';
  const myself = async (base: string): Promise<Account | undefined> => {
    const user = z.object({ accountId: z.string().min(1).max(128), displayName: label.optional() })
      .safeParse(await get(base + '/rest/api/3/myself')).data;
    return user && { id: user.accountId, name: user.displayName?.trim() || user.accountId };
  };
  // Only a refused or unknown credential suggests a scoped token. A rate limit or an outage is reported as itself.
  const direct = await myself(site).catch((error: unknown) => {
    if (error instanceof Error && /HTTP 40[13]\./.test(error.message)) return undefined;
    throw error;
  });
  if (direct) return { account: direct, base: site, get };
  const info = await fetcher(site + '/_edge/tenant_info', {
    headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  if (!info.ok) {
    await info.body?.cancel();
    throw new Error('Could not resolve the Jira site.');
  }
  const { cloudId } = z.object({ cloudId: projectGuid }).parse(await boundedJson(info, 10_000));
  const base = 'https://api.atlassian.com/ex/jira/' + cloudId.toLowerCase();
  const scoped = await myself(base);
  if (!scoped) throw new Error('Could not establish the Jira account.');
  return { account: scoped, base, get };
}

export async function jiraProjects(get: Get, base: string): Promise<Discovery> {
  const page = z.object({ isLast: z.boolean().optional(),
    values: z.array(z.object({ key: z.string().regex(jiraProjectKey), name: label })).max(listLimit) })
    .parse(await get(base + '/rest/api/3/project/search?maxResults=' + listLimit + '&orderBy=name'));
  return list(page.values.map(project => ({ id: project.key, name: project.name, detail: project.key })), page.isLast === false);
}

export async function jiraFields(get: Get, base: string): Promise<Discovery> {
  const fields = z.array(z.object({ id: z.string().max(256), name: label, custom: z.boolean().optional(),
    schema: z.object({ custom: z.string().max(256).optional() }).optional() })).max(5000).parse(await get(base + '/rest/api/3/field'));
  // The reader preserves Atlassian Document Format, which Jira stores for paragraph (textarea) custom fields.
  const options = fields.filter(field => /^customfield_[1-9][0-9]{0,14}$/.test(field.id) && field.schema?.custom?.endsWith(':textarea'))
    .map(field => ({ id: field.id, name: field.name, detail: field.id, suggested: /accept|criteri/i.test(field.name) }))
    .sort((a, b) => Number(b.suggested) - Number(a.suggested) || a.name.localeCompare(b.name));
  return list(options);
}

export async function jiraItems(get: Get, base: string, project: string): Promise<Discovery> {
  if (!jiraProjectKey.test(project)) throw new Error('Select a Jira project key.');
  const page = z.object({ nextPageToken: z.string().optional(), issues: z.array(z.object({
    key: z.string().min(1).max(100),
    fields: z.object({ summary: label.nullish(), status: z.object({ name: label }).nullish(),
      issuetype: z.object({ name: label, subtask: z.boolean() }).nullish() }),
  })).max(listLimit) }).parse(await get(base + '/rest/api/3/search/jql', {
    jql: 'project = "' + project + '" ORDER BY key ASC', maxResults: listLimit, fields: ['summary', 'issuetype', 'status'] }));
  return list(page.issues.map(({ key, fields }) => {
    const type = fields.issuetype;
    return { id: key, name: fields.summary || key,
      detail: [key, type?.name, fields.status?.name].filter(Boolean).join(' · '),
      // The reader observes stories, tasks and subtasks. Other types stay visible, not selectable.
      ...(type && (type.subtask || type.name === 'Task' || type.name === 'Story') ? {} : { disabled: true }) };
  }), Boolean(page.nextPageToken));
}

export async function githubAccess(token: string, fetcher: typeof fetch) {
  const { data } = await query(fetcher, token, `query {
    viewer { login name projectsV2(first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount nodes { number title closed }
    } }
  }`, {});
  const viewer = z.object({ login: z.string().min(1).max(39), name: label.nullish(),
    projectsV2: z.object({ totalCount: z.number().int().nonnegative(),
      nodes: z.array(z.object({ number: z.number().int().positive(), title: label, closed: z.boolean() }).nullable()).max(50) }),
  }).parse(data.viewer);
  const projects = viewer.projectsV2.nodes.filter(project => project !== null && !project.closed);
  return { login: viewer.login, account: { id: viewer.login, name: viewer.name?.trim() || viewer.login },
    projects: list(projects.map(project => ({ id: String(project!.number), name: project!.title || '#' + project!.number,
      detail: viewer.login + ' #' + project!.number })), viewer.projectsV2.totalCount > viewer.projectsV2.nodes.length) };
}
