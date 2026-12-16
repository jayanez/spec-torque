// Read-only sweep of every place a SpecTorque release is listed (issue #8).
// It publishes nothing, changes no tag and writes nothing to a registry: it reads public endpoints, writes a JSON
// report and a Markdown summary, and flags drift as information. A channel it cannot read is reported as
// `unreachable` (or `unexpected` when the answer has the wrong shape) and the run exits 2: never a silent pass.
// The `directories` section (Anthropic distribution ref, Pi gallery, ThinkRail catalog, skills.sh, Awesome OpenCode
// eligibility) is informational only: its findings carry `directory-` codes in `report.directories.findings`, never in
// `report.findings`, and an unreadable directory endpoint is listed in `report.directories.problems`, never in
// `report.problems`. So neither changes the exit code nor the drift count post-release.yml waits on (it reads
// `.findings[]` of the JSON and the exit code); a third-party directory outage cannot block a release.
// Usage: node scripts/channels-sweep.mts [--json file] [--summary file] [--expected-version x.y.z]
import { realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const NPM_PACKAGES = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'] as const;
const MCP_NAME = 'io.github.jayanez/spectorque';
const MCP_META = 'io.modelcontextprotocol.registry/official';
const REPOSITORY = 'jayanez/spec-torque';
const EXTENSION = { publisher: 'jayanez', name: 'spectorque' } as const;
const PRE_RELEASE_PROPERTY = 'Microsoft.VisualStudio.Code.PreRelease';
// Marketplace query flags: IncludeVersions (1) + IncludeVersionProperties (16). The property carries the pre-release marker.
const MARKETPLACE_FLAGS = 17;
const AWESOME_OPENCODE_STARS = 25;
const PI_PACKAGE = 'pi-spectorque';
const CLAUDE_BRANCH = 'claude-plugin';
const VERSION = /^[0-9][0-9A-Za-z.+-]{0,63}$/;
const TAG = /^[0-9A-Za-z][0-9A-Za-z._+/-]{0,99}$/;

export type Status = 'ok' | 'absent' | 'unreachable' | 'unexpected';
export type ChannelKey = 'npm' | 'mcpRegistry' | 'github' | 'vscodeMarketplace' | 'openVsx';
export interface Finding { code: string; channel: ChannelKey; message: string }
export interface Problem { channel: ChannelKey; status: 'unreachable' | 'unexpected'; detail: string }

export type DirectoryKey = 'claudeDistribution' | 'piGallery' | 'thinkrailCatalog' | 'skillsSh' | 'awesomeOpencode';
export interface DirectoryFinding { code: string; channel: DirectoryKey; message: string }
export interface DirectoryProblem { channel: DirectoryKey; status: 'unreachable' | 'unexpected'; detail: string }
export interface Directories {
  claudeDistribution: { status: Status; detail?: string; branchCommit?: string; tagCommit?: string; tag: string };
  piGallery: { status: Status; detail?: string; version?: string };
  thinkrailCatalog: { status: Status; detail?: string; version?: string };
  skillsSh: { status: Status; detail?: string; skills?: number };
  awesomeOpencode: { status: Status; detail?: string; stars?: number; threshold: number };
  findings: DirectoryFinding[];
  problems: DirectoryProblem[];
}

export interface NpmPackage { name: string; status: Status; latest?: string; next?: string; detail?: string }
export interface Report {
  schema: 1;
  generatedAt: string;
  expectedVersion: string;
  channels: {
    npm: { status: Status; packages: NpmPackage[] };
    mcpRegistry: {
      status: Status; name: string; detail?: string; truncated?: boolean;
      versions: { version: string; status: string; isLatest: boolean }[]; latest?: string; latestStatus?: string;
    };
    github: {
      status: Status; repository: string; detail?: string; truncated?: boolean;
      releases: { tag: string; prerelease: boolean; draft: boolean; publishedAt: string | null }[]; latestStable: string | null;
    };
    vscodeMarketplace: {
      status: Status; extension: string; detail?: string; versionsTruncated?: boolean;
      versions: { version: string; preRelease: boolean }[]; latestStable: string | null; latestPreRelease: string | null;
    };
    openVsx: {
      status: Status; extension: string; detail?: string; version?: string; preRelease?: boolean; namespaceVerified: boolean | null;
    };
  };
  findings: Finding[];
  problems: Problem[];
  /** Informational: see the header. Always present in new reports; a JSON file stored by an older version lacks it. */
  directories: Directories;
}

export interface SweepOptions {
  fetch?: typeof fetch;
  expectedVersion: string;
  githubToken?: string;
  now?: () => Date;
  /** Tries per request; only network errors, HTTP 5xx and 429 are retried. */
  attempts?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
}

type Outcome = { kind: 'ok'; body: unknown } | { kind: 'absent' } | { kind: 'unreachable' | 'unexpected'; detail: string };
type Context = Required<Pick<SweepOptions, 'fetch' | 'attempts' | 'retryDelayMs' | 'timeoutMs'>> & Pick<SweepOptions, 'githubToken'>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const unexpected = (detail: string): Outcome => ({ kind: 'unexpected', detail });

function describeError(error: unknown) {
  const cause = error instanceof Error && isRecord(error.cause) && typeof error.cause.code === 'string' ? ` (${error.cause.code})` : '';
  const text = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, ' ').slice(0, 160);
  return `${text}${cause}`;
}

/** `HTTP 403`, with what GitHub or npm say about a rate limit, so an hourly limit does not look like an outage. */
function httpDetail(response: Response) {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = Number(response.headers.get('x-ratelimit-reset'));
  const retry = response.headers.get('retry-after');
  const limited = remaining === '0' ? `, rate limit used up${reset > 0 ? `, resets ${new Date(reset * 1000).toISOString()}` : ''}` : retry && /^\d{1,6}$/u.test(retry) ? `, retry after ${retry} s` : '';
  return `HTTP ${response.status}${limited}`;
}

/** A 404 means `absent` only when the body is JSON, as the registries answer; an HTML page or an empty body is `unexpected`. */
async function request(context: Context, url: string, init: RequestInit = {}, notFound: 'absent' | 'unexpected' = 'absent', format: 'json' | 'text' = 'json'): Promise<Outcome> {
  const headers = new Headers(init.headers);
  headers.set('User-Agent', 'spectorque-channels-sweep');
  // The token raises the GitHub rate limit on shared runners. It never leaves api.github.com.
  if (context.githubToken && new URL(url).hostname === 'api.github.com') headers.set('Authorization', `Bearer ${context.githubToken}`);
  let failure = 'no attempt was made';
  for (let attempt = 1; attempt <= context.attempts; attempt++) {
    if (attempt > 1) await delay(context.retryDelayMs);
    try {
      const response = await context.fetch(url, { ...init, headers, signal: AbortSignal.timeout(context.timeoutMs) });
      if (response.status >= 500 || response.status === 429) { failure = httpDetail(response); await response.body?.cancel(); continue; }
      if (response.status === 404) {
        if (notFound === 'unexpected') { await response.body?.cancel(); return unexpected('HTTP 404 from an endpoint that answers 200 for a missing item'); }
        const body = await response.text(); // a stalled or reset body is an outage: it reaches the retry loop below
        // A gallery page answers 404 in HTML for a package it does not list: that is absence, not a broken endpoint.
        if (format === 'text') return { kind: 'absent' };
        try { JSON.parse(body); return { kind: 'absent' }; } catch { return unexpected('HTTP 404 without a JSON error body'); }
      }
      if (!response.ok) { await response.body?.cancel(); return { kind: 'unreachable', detail: httpDetail(response) }; }
      const text = await response.text();
      if (format === 'text') return { kind: 'ok', body: text };
      try { return { kind: 'ok', body: JSON.parse(text) }; } catch { return unexpected('the response is not JSON'); }
    } catch (error) {
      failure = describeError(error);
    }
  }
  return { kind: 'unreachable', detail: failure };
}

const ORDER: Status[] = ['ok', 'absent', 'unexpected', 'unreachable'];
const worst = (statuses: Status[]): Status => statuses.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'ok');
const failed = (outcome: Outcome): outcome is Extract<Outcome, { kind: 'unreachable' | 'unexpected' }> => outcome.kind === 'unreachable' || outcome.kind === 'unexpected';
/** One status and one detail for several requests of a channel: unreachable outranks unexpected, and no cause is lost. */
function joinFailures(outcomes: Outcome[]): { status: 'unreachable' | 'unexpected'; detail: string } | undefined {
  const failures = outcomes.filter(failed);
  if (failures.length === 0) return undefined;
  return { status: failures.some(f => f.kind === 'unreachable') ? 'unreachable' : 'unexpected', detail: failures.map(f => f.detail).join('; ') };
}
const safeVersion = (value: unknown): value is string => typeof value === 'string' && VERSION.test(value);

/** Compares dotted numeric versions; a pre-release suffix (`0.3.2-1`) sorts below its release, as in semver. */
function compareVersions(a: string, b: string) {
  const split = (version: string) => {
    const [core, ...suffix] = version.replace(/\+.*$/u, '').split('-');
    return { numbers: core.split('.').map(part => (/^\d+$/u.test(part) ? Number(part) : -1)), pre: suffix.join('-') };
  };
  const [x, y] = [split(a), split(b)];
  for (let i = 0; i < Math.max(x.numbers.length, y.numbers.length); i++) {
    const difference = (x.numbers[i] ?? 0) - (y.numbers[i] ?? 0);
    if (difference) return difference;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === '' || y.pre === '') return x.pre === '' ? 1 : -1;
  // Dot-separated identifiers: numbers compare as numbers and sort below words, a shorter list sorts below a longer one.
  const [p, q] = [x.pre.split('.'), y.pre.split('.')];
  for (let i = 0; i < Math.min(p.length, q.length); i++) {
    if (p[i] === q[i]) continue;
    const [m, n] = [/^\d+$/u.test(p[i]), /^\d+$/u.test(q[i])];
    if (m && n) return Number(p[i]) - Number(q[i]);
    if (m !== n) return m ? -1 : 1;
    return p[i] < q[i] ? -1 : 1;
  }
  return p.length - q.length;
}
const highest = (versions: string[]) => versions.reduce<string | null>((best, version) => (best === null || compareVersions(version, best) > 0 ? version : best), null);

async function sweepNpm(context: Context): Promise<Report['channels']['npm']> {
  const packages = await Promise.all(NPM_PACKAGES.map(async (name): Promise<NpmPackage> => {
    const outcome = await request(context, `https://registry.npmjs.org/-/package/${name}/dist-tags`);
    if (outcome.kind === 'absent') return { name, status: 'absent', detail: 'package not found' };
    if (failed(outcome)) return { name, status: outcome.kind, detail: outcome.detail };
    const tags = outcome.body;
    const valid = isRecord(tags) && [tags.latest, tags.next].every(tag => tag === undefined || safeVersion(tag));
    if (!valid) return { name, status: 'unexpected', detail: 'dist-tags are not a map of version strings' };
    return { name, status: 'ok', latest: tags.latest as string | undefined, next: tags.next as string | undefined };
  }));
  // A registry answering 404 for all five packages looks like a moved endpoint, not five unpublished packages.
  if (packages.every(p => p.status === 'absent')) return { status: 'unexpected', packages: packages.map(p => ({ ...p, status: 'unexpected' as const, detail: 'all five packages answered 404' })) };
  return { status: worst(packages.map(p => p.status)), packages };
}

async function sweepMcp(context: Context): Promise<Report['channels']['mcpRegistry']> {
  const base = { name: MCP_NAME, versions: [] as Report['channels']['mcpRegistry']['versions'] };
  const outcome = await request(context, `https://registry.modelcontextprotocol.io/v0/servers/${encodeURIComponent(MCP_NAME)}/versions`);
  if (outcome.kind === 'absent') return { ...base, status: 'absent', detail: 'server not found' };
  if (failed(outcome)) return { ...base, status: outcome.kind, detail: outcome.detail };
  const body = outcome.body;
  if (!isRecord(body) || !Array.isArray(body.servers)) return { ...base, status: 'unexpected', detail: 'no servers list in the response' };
  const versions: typeof base.versions = [];
  for (const entry of body.servers) {
    const server = isRecord(entry) && isRecord(entry.server) ? entry.server : undefined;
    const meta = isRecord(entry) && isRecord(entry._meta) && isRecord(entry._meta[MCP_META]) ? entry._meta[MCP_META] : undefined;
    if (!server || !meta || server.name !== MCP_NAME || !safeVersion(server.version) || typeof meta.status !== 'string' || typeof meta.isLatest !== 'boolean') {
      return { ...base, status: 'unexpected', detail: 'a version entry is not this server or lacks server.version or the official status metadata' };
    }
    versions.push({ version: server.version, status: meta.status.slice(0, 40), isLatest: meta.isLatest });
  }
  if (versions.length === 0) return { ...base, status: 'unexpected', detail: 'the registry answered 200 with no versions' };
  const latest = versions.filter(v => v.isLatest);
  const truncated = isRecord(body.metadata) && typeof body.metadata.nextCursor === 'string' && body.metadata.nextCursor !== '';
  // On a partial list the latest marker may sit on a page that was not read: report the truncation, not a broken API.
  if (truncated && latest.length === 0) return { ...base, status: 'ok', versions, truncated };
  if (latest.length !== 1) return { ...base, versions, status: 'unexpected', detail: `${latest.length} versions are marked latest, expected one` };
  return { ...base, status: 'ok', versions, latest: latest[0].version, latestStatus: latest[0].status, ...(truncated ? { truncated } : {}) };
}

type GithubResult = Report['channels']['github'];

/** A release published between the two reads makes them disagree: read again once before calling the channel unexpected. */
async function sweepGithub(context: Context): Promise<GithubResult> {
  let read = await readGithub(context);
  if (read.contradiction) { await delay(context.retryDelayMs); read = await readGithub(context); }
  const { contradiction: _, ...result } = read;
  return result;
}

async function readGithub(context: Context): Promise<GithubResult & { contradiction?: true }> {
  const base = { repository: REPOSITORY, releases: [] as Report['channels']['github']['releases'], latestStable: null as string | null };
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const root = `https://api.github.com/repos/${REPOSITORY}/releases`;
  const [list, latest] = await Promise.all([request(context, `${root}?per_page=100`, { headers }), request(context, `${root}/latest`, { headers })]);
  const problem = joinFailures([list, latest]);
  if (problem) return { ...base, ...problem };
  if (list.kind === 'absent') return { ...base, status: 'unexpected', detail: 'the repository answered 404 for its own releases' };
  if (list.kind !== 'ok' || !Array.isArray(list.body)) return { ...base, status: 'unexpected', detail: 'the releases list is not an array' };
  const releases: typeof base.releases = [];
  for (const item of list.body) {
    if (!isRecord(item) || typeof item.tag_name !== 'string' || !TAG.test(item.tag_name) || typeof item.prerelease !== 'boolean' || typeof item.draft !== 'boolean') {
      return { ...base, status: 'unexpected', detail: 'a release lacks a usable tag_name, prerelease or draft field' };
    }
    releases.push({ tag: item.tag_name, prerelease: item.prerelease, draft: item.draft, publishedAt: typeof item.published_at === 'string' ? item.published_at.slice(0, 30) : null });
  }
  // One page of 100 is read. A full page may hide older releases, so the cross-checks below are skipped and a finding says so.
  const truncated = list.body.length >= 100;
  const extra = truncated ? { truncated } : {};
  // /releases/latest answers 404 while no stable (non-prerelease, non-draft) release exists.
  if (latest.kind === 'absent') {
    if (releases.some(r => !r.prerelease && !r.draft)) return { ...base, releases, status: 'unexpected', contradiction: true, detail: 'the list has a stable release but releases/latest answered 404' };
    return { ...base, ...extra, status: 'ok', releases };
  }
  if (latest.kind !== 'ok' || !isRecord(latest.body) || typeof latest.body.tag_name !== 'string' || !TAG.test(latest.body.tag_name)) {
    return { ...base, releases, status: 'unexpected', detail: 'releases/latest has no usable tag_name' };
  }
  const tag = latest.body.tag_name;
  if (!truncated && !releases.some(r => r.tag === tag && !r.prerelease && !r.draft)) {
    return { ...base, releases, status: 'unexpected', contradiction: true, detail: `releases/latest names ${tag}, which is not a stable release in the list` };
  }
  return { ...base, ...extra, releases, status: 'ok', latestStable: tag };
}

async function sweepMarketplace(context: Context): Promise<Report['channels']['vscodeMarketplace']> {
  const id = `${EXTENSION.publisher}.${EXTENSION.name}`;
  const base = { extension: id, versions: [] as Report['channels']['vscodeMarketplace']['versions'], latestStable: null as string | null, latestPreRelease: null as string | null };
  const query = { filters: [{ criteria: [{ filterType: 7, value: id }], pageNumber: 1, pageSize: 1 }], assetTypes: [], flags: MARKETPLACE_FLAGS };
  const outcome = await request(context, 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=7.2-preview.1;excludeUrls=true' },
    body: JSON.stringify(query),
  }, 'unexpected');
  if (failed(outcome)) return { ...base, status: outcome.kind, detail: outcome.detail };
  if (outcome.kind !== 'ok') return { ...base, status: 'unexpected', detail: 'unexpected HTTP 404' };
  const results = isRecord(outcome.body) ? outcome.body.results : undefined;
  const extensions = Array.isArray(results) && isRecord(results[0]) ? results[0].extensions : undefined;
  if (!Array.isArray(extensions)) return { ...base, status: 'unexpected', detail: 'no results[0].extensions in the response' };
  // The gallery answers 200 with an empty list for a missing extension.
  if (extensions.length === 0) return { ...base, status: 'absent', detail: 'extension not found' };
  const extension = extensions[0];
  const publisher = isRecord(extension) && isRecord(extension.publisher) ? extension.publisher.publisherName : undefined;
  if (!isRecord(extension) || publisher !== EXTENSION.publisher || extension.extensionName !== EXTENSION.name || !Array.isArray(extension.versions) || extension.versions.length === 0) {
    return { ...base, status: 'unexpected', detail: `the answer is not ${id} with a versions list` };
  }
  const byVersion = new Map<string, boolean>(); // one entry per version: platform builds repeat it
  for (const entry of extension.versions) {
    if (!isRecord(entry) || !safeVersion(entry.version) || !Array.isArray(entry.properties)) {
      // Without the property list a pre-release would read as stable.
      return { ...base, status: 'unexpected', detail: 'a version entry lacks a usable version or properties list' };
    }
    if (!entry.properties.every(p => isRecord(p) && typeof p.key === 'string' && typeof p.value === 'string')) {
      return { ...base, status: 'unexpected', detail: 'a version property is not a key and value pair' };
    }
    const pre = entry.properties.some(p => p.key === PRE_RELEASE_PROPERTY && p.value === 'true');
    byVersion.set(entry.version, (byVersion.get(entry.version) ?? false) || pre);
  }
  const versions = [...byVersion].map(([version, preRelease]) => ({ version, preRelease }));
  return {
    ...base, status: 'ok', versions,
    latestStable: highest(versions.filter(v => !v.preRelease).map(v => v.version)),
    latestPreRelease: highest(versions.filter(v => v.preRelease).map(v => v.version)),
    ...(extension.versionsTruncated === true ? { versionsTruncated: true } : {}),
  };
}

async function sweepOpenVsx(context: Context): Promise<Report['channels']['openVsx']> {
  const base = { extension: `${EXTENSION.publisher}/${EXTENSION.name}`, namespaceVerified: null as boolean | null };
  const root = 'https://open-vsx.org/api';
  const [extension, namespace] = await Promise.all([request(context, `${root}/${EXTENSION.publisher}/${EXTENSION.name}`), request(context, `${root}/${EXTENSION.publisher}`)]);
  const problem = joinFailures([extension, namespace]);
  if (problem) return { ...base, ...problem };
  let namespaceVerified: boolean | null = null;
  if (namespace.kind === 'ok') {
    if (!isRecord(namespace.body) || typeof namespace.body.verified !== 'boolean') return { ...base, status: 'unexpected', detail: 'the namespace answer has no boolean verified field' };
    namespaceVerified = namespace.body.verified;
  }
  if (extension.kind === 'absent') return { ...base, namespaceVerified, status: 'absent', detail: namespace.kind === 'absent' ? 'extension not found; namespace not found' : 'extension not found' };
  if (namespace.kind === 'absent') return { ...base, status: 'unexpected', detail: 'the extension exists but its namespace answered 404' };
  const body = extension.kind === 'ok' ? extension.body : undefined;
  if (!isRecord(body) || body.namespace !== EXTENSION.publisher || body.name !== EXTENSION.name || !safeVersion(body.version) || typeof body.preRelease !== 'boolean') {
    return { ...base, namespaceVerified, status: 'unexpected', detail: 'the extension answer is not this extension or lacks a usable version or a boolean preRelease' };
  }
  return { ...base, namespaceVerified, status: 'ok', version: body.version, preRelease: body.preRelease };
}

const GITHUB_HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
type Ref = { kind: 'absent' } | { kind: 'ok'; type: string; sha: string } | { kind: 'failed'; status: 'unreachable' | 'unexpected'; detail: string };
const SHA = /^[0-9a-f]{40,64}$/u;

async function readRef(context: Context, path: string): Promise<Ref> {
  const outcome = await request(context, `https://api.github.com/repos/${REPOSITORY}/git/${path}`, { headers: GITHUB_HEADERS });
  if (outcome.kind === 'absent') return { kind: 'absent' };
  if (failed(outcome)) return { kind: 'failed', status: outcome.kind, detail: outcome.detail };
  const object = isRecord(outcome.body) && isRecord(outcome.body.object) ? outcome.body.object : undefined;
  if (!object || typeof object.type !== 'string' || typeof object.sha !== 'string' || !SHA.test(object.sha)) return { kind: 'failed', status: 'unexpected', detail: `${path} has no object with a type and sha` };
  return { kind: 'ok', type: object.type, sha: object.sha };
}

/** The distribution branch and the tag of the expected version, both resolved to commits. */
async function sweepClaudeDistribution(context: Context, expectedVersion: string): Promise<Directories['claudeDistribution']> {
  const tag = `claude-plugin/v${expectedVersion}`;
  const base = { tag };
  const [branch, tagRef] = await Promise.all([readRef(context, `ref/heads/${CLAUDE_BRANCH}`), readRef(context, `ref/tags/${tag}`)]);
  if (branch.kind === 'failed') return { ...base, status: branch.status, detail: branch.detail };
  if (tagRef.kind === 'failed') return { ...base, status: tagRef.status, detail: tagRef.detail };
  if (branch.kind === 'absent' || tagRef.kind === 'absent') {
    return { ...base, status: 'absent', detail: branch.kind === 'absent' && tagRef.kind === 'absent' ? `neither the branch ${CLAUDE_BRANCH} nor the tag ${tag} exists` : branch.kind === 'absent' ? `the branch ${CLAUDE_BRANCH} does not exist` : `the tag ${tag} does not exist` };
  }
  let tagCommit = tagRef.sha;
  if (tagRef.type === 'tag') {
    const annotated = await request(context, `https://api.github.com/repos/${REPOSITORY}/git/tags/${tagRef.sha}`, { headers: GITHUB_HEADERS });
    if (annotated.kind === 'absent') return { ...base, status: 'unexpected', detail: 'the annotated tag object answered 404' };
    if (failed(annotated)) return { ...base, status: annotated.kind, detail: annotated.detail };
    const target = isRecord(annotated.body) && isRecord(annotated.body.object) ? annotated.body.object : undefined;
    if (!target || target.type !== 'commit' || typeof target.sha !== 'string' || !SHA.test(target.sha)) return { ...base, status: 'unexpected', detail: 'the annotated tag does not point at a commit' };
    tagCommit = target.sha;
  } else if (tagRef.type !== 'commit') return { ...base, status: 'unexpected', detail: `the tag ref points at a ${tagRef.type}` };
  if (branch.type !== 'commit') return { ...base, status: 'unexpected', detail: `the branch ref points at a ${branch.type}` };
  return { ...base, status: 'ok', branchCommit: branch.sha, tagCommit };
}

/** The gallery page shows `Package` then `Version` as a definition list; no API is documented, so the markup is the marker. */
async function sweepPiGallery(context: Context): Promise<Directories['piGallery']> {
  const outcome = await request(context, `https://pi.dev/packages/${PI_PACKAGE}`, {}, 'absent', 'text');
  if (outcome.kind === 'absent') return { status: 'absent', detail: 'package page not found' };
  if (failed(outcome)) return { status: outcome.kind, detail: outcome.detail };
  const match = /<dt>Package<\/dt>\s*<dd><code>pi-spectorque<\/code><\/dd>\s*<dt>Version<\/dt>\s*<dd><code>([^<]{1,64})<\/code>/u.exec(String(outcome.body));
  if (!match || !safeVersion(match[1])) return { status: 'unexpected', detail: 'the page has no Package and Version fields for pi-spectorque' };
  return { status: 'ok', version: match[1] };
}

/** ThinkRail publishes its extensions index as /extensions/catalog.json (the page links it). */
async function sweepThinkrail(context: Context): Promise<Directories['thinkrailCatalog']> {
  const outcome = await request(context, 'https://thinkrail.ai/extensions/catalog.json', {}, 'unexpected');
  if (failed(outcome)) return { status: outcome.kind, detail: outcome.detail };
  const extensions = outcome.kind === 'ok' && isRecord(outcome.body) ? outcome.body.extensions : undefined;
  if (!Array.isArray(extensions) || !extensions.every(item => isRecord(item) && typeof item.name === 'string')) return { status: 'unexpected', detail: 'no extensions list of named entries in the catalog' };
  const entry = extensions.find(item => (item as Record<string, unknown>).name === PI_PACKAGE) as Record<string, unknown> | undefined;
  if (!entry) return { status: 'absent', detail: `${PI_PACKAGE} is not in the catalog` };
  if (!safeVersion(entry.version)) return { status: 'unexpected', detail: 'the catalog entry has no usable version' };
  return { status: 'ok', version: entry.version };
}

/** `source` of a result is the repository the install telemetry attributes the skill to. */
async function sweepSkillsSh(context: Context): Promise<Directories['skillsSh']> {
  const outcome = await request(context, `https://www.skills.sh/api/search?q=${encodeURIComponent(REPOSITORY)}`);
  if (outcome.kind === 'absent') return { status: 'unexpected', detail: 'HTTP 404 from a search endpoint' };
  if (failed(outcome)) return { status: outcome.kind, detail: outcome.detail };
  const skills = isRecord(outcome.body) ? outcome.body.skills : undefined;
  if (!Array.isArray(skills) || !skills.every(item => isRecord(item) && typeof item.source === 'string')) return { status: 'unexpected', detail: 'no skills list of results with a source' };
  const own = skills.filter(item => (item as Record<string, unknown>).source === REPOSITORY).length;
  return own > 0 ? { status: 'ok', skills: own } : { status: 'absent', skills: 0, detail: `no result has the source ${REPOSITORY}` };
}

/** Awesome OpenCode asks for at least 25 stars on the project's repository. */
async function sweepAwesomeOpencode(context: Context): Promise<Directories['awesomeOpencode']> {
  const base = { threshold: AWESOME_OPENCODE_STARS };
  const outcome = await request(context, `https://api.github.com/repos/${REPOSITORY}`, { headers: GITHUB_HEADERS }, 'unexpected');
  if (failed(outcome)) return { ...base, status: outcome.kind, detail: outcome.detail };
  const stars = outcome.kind === 'ok' && isRecord(outcome.body) ? outcome.body.stargazers_count : undefined;
  if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0) return { ...base, status: 'unexpected', detail: 'the repository answer has no integer stargazers_count' };
  return { ...base, status: 'ok', stars };
}

function directoryFindings(directories: Directories, expectedVersion: string): DirectoryFinding[] {
  const findings: DirectoryFinding[] = [];
  const add = (channel: DirectoryKey, code: string, message: string) => findings.push({ code, channel, message });
  const { claudeDistribution: claude, piGallery: pi, thinkrailCatalog: thinkrail, skillsSh, awesomeOpencode: awesome } = directories;
  if (claude.status === 'absent') add('claudeDistribution', 'directory-claude-missing', `Anthropic distribution for ${expectedVersion} is missing: ${claude.detail}.`);
  if (claude.status === 'ok' && claude.branchCommit !== claude.tagCommit) add('claudeDistribution', 'directory-claude-branch-differs', `The branch ${CLAUDE_BRANCH} is at ${claude.branchCommit?.slice(0, 12)}, the tag ${claude.tag} at ${claude.tagCommit?.slice(0, 12)}.`);
  if (pi.status === 'absent') add('piGallery', 'directory-pi-absent', `${PI_PACKAGE} is not shown in the Pi gallery.`);
  if (pi.status === 'ok' && pi.version !== expectedVersion) add('piGallery', 'directory-pi-version', `The Pi gallery shows ${pi.version}, the repository version is ${expectedVersion}.`);
  if (thinkrail.status === 'absent') add('thinkrailCatalog', 'directory-thinkrail-absent', `${PI_PACKAGE} is not in the ThinkRail catalog.`);
  if (thinkrail.status === 'ok' && thinkrail.version !== expectedVersion) add('thinkrailCatalog', 'directory-thinkrail-version', `The ThinkRail catalog shows ${thinkrail.version}, the repository version is ${expectedVersion}.`);
  if (skillsSh.status === 'absent') add('skillsSh', 'directory-skills-sh-absent', `skills.sh lists no skill whose source is ${REPOSITORY}.`);
  if (awesome.status === 'ok' && (awesome.stars ?? 0) < awesome.threshold) add('awesomeOpencode', 'directory-awesome-opencode-ineligible', `${REPOSITORY} has ${awesome.stars} stars; Awesome OpenCode asks for ${awesome.threshold}.`);
  return findings;
}

async function sweepDirectories(context: Context, expectedVersion: string): Promise<Directories> {
  const [claudeDistribution, piGallery, thinkrailCatalog, skillsSh, awesomeOpencode] = await Promise.all([
    sweepClaudeDistribution(context, expectedVersion), sweepPiGallery(context), sweepThinkrail(context), sweepSkillsSh(context), sweepAwesomeOpencode(context),
  ]);
  const directories: Directories = { claudeDistribution, piGallery, thinkrailCatalog, skillsSh, awesomeOpencode, findings: [], problems: [] };
  directories.findings = directoryFindings(directories, expectedVersion);
  for (const key of ['claudeDistribution', 'piGallery', 'thinkrailCatalog', 'skillsSh', 'awesomeOpencode'] as const) {
    const value = directories[key];
    if (value.status === 'unreachable' || value.status === 'unexpected') directories.problems.push({ channel: key, status: value.status, detail: value.detail ?? '' });
  }
  return directories;
}

function findDrift(report: Report): Finding[] {
  const { npm, mcpRegistry: mcp, github, vscodeMarketplace: vsc, openVsx } = report.channels;
  const findings: Finding[] = [];
  const add = (channel: ChannelKey, code: string, message: string) => findings.push({ code, channel, message });

  for (const pkg of npm.packages) {
    if (pkg.status === 'absent') add('npm', 'npm-package-absent', `${pkg.name} is not published.`);
    if (pkg.status === 'ok' && pkg.latest !== report.expectedVersion) {
      add('npm', 'npm-latest-differs-from-repo', `${pkg.name}: latest is ${pkg.latest ?? 'missing'}, the repository version is ${report.expectedVersion}.`);
    }
  }
  const latests = new Set(npm.packages.filter(p => p.status === 'ok').map(p => p.latest ?? 'missing'));
  if (latests.size > 1) add('npm', 'npm-packages-disagree', `The five packages do not share one latest: ${[...latests].join(', ')}.`);

  const reference = npm.packages.find(p => p.name === 'spectorque' && p.status === 'ok')?.latest;
  if (reference === undefined) add('npm', 'npm-reference-missing', 'The npm latest of spectorque is unavailable, so the other channels were not compared with it.');
  const differs = (value: string | null | undefined, subject: string) => (reference !== undefined && value && value !== reference ? `${subject} is ${value}, npm latest is ${reference}.` : undefined);

  if (mcp.status === 'absent') add('mcpRegistry', 'mcp-server-absent', `${mcp.name} is not listed in the MCP Registry.`);
  if (mcp.status === 'ok') {
    if (mcp.latest !== undefined && mcp.latestStatus !== 'active') add('mcpRegistry', 'mcp-latest-not-active', `The latest registry version ${mcp.latest} has status ${mcp.latestStatus}.`);
    const message = differs(mcp.latest, 'The MCP Registry latest version');
    if (message) add('mcpRegistry', 'mcp-latest-differs-from-npm', message);
    if (mcp.truncated) add('mcpRegistry', 'mcp-versions-truncated', 'The registry has more versions than one page; the list is partial.');
  }

  if (github.status === 'ok') {
    if (github.latestStable === null) add('github', 'github-no-stable-release', 'No stable GitHub release exists: /releases/latest returns none.');
    else {
      const message = differs(github.latestStable.replace(/^v/u, ''), 'The latest stable GitHub release');
      if (message) add('github', 'github-stable-differs-from-npm', message);
    }
    if (github.truncated) add('github', 'github-releases-truncated', 'The repository has 100 or more releases; only the newest page was read.');
    else if (reference !== undefined && !github.releases.some(r => r.tag === `v${reference}` && !r.draft)) add('github', 'github-release-missing-for-npm', `No GitHub release v${reference} exists for the npm latest.`);
  }

  if (vsc.status === 'absent') add('vscodeMarketplace', 'vscode-extension-absent', `${vsc.extension} is not listed on the VS Code Marketplace.`);
  if (vsc.status === 'ok') {
    if (vsc.versionsTruncated) add('vscodeMarketplace', 'vscode-versions-truncated', 'The Marketplace version list is truncated; the stable and pre-release versions may be incomplete.');
    if (vsc.latestStable === null) add('vscodeMarketplace', 'vscode-no-stable-listing', `Every listed Marketplace version is a pre-release (${vsc.versions.map(v => v.version).join(', ') || 'none'}); the stable listing is missing.`);
    else {
      const message = differs(vsc.latestStable, 'The latest stable Marketplace version');
      if (message) add('vscodeMarketplace', 'vscode-stable-differs-from-npm', message);
    }
  }

  if (openVsx.status === 'absent') add('openVsx', 'openvsx-extension-absent', `${openVsx.extension} is not on Open VSX.`);
  if (openVsx.version !== undefined) {
    if (openVsx.preRelease) add('openVsx', 'openvsx-newest-is-prerelease', `The newest Open VSX version ${openVsx.version} is a pre-release; a stable listing is not confirmed.`);
    const message = differs(openVsx.version, 'The latest Open VSX version');
    if (message) add('openVsx', 'openvsx-latest-differs-from-npm', message);
  }
  if (openVsx.namespaceVerified === false) add('openVsx', 'openvsx-namespace-unverified', `The Open VSX namespace ${EXTENSION.publisher} is not verified; trusted publishing stays unavailable.`);
  return findings;
}

export async function runSweep(options: SweepOptions): Promise<Report> {
  const context: Context = {
    fetch: options.fetch ?? fetch, githubToken: options.githubToken,
    attempts: options.attempts ?? 3, retryDelayMs: options.retryDelayMs ?? 2_000, timeoutMs: options.timeoutMs ?? 15_000,
  };
  const [npm, mcpRegistry, github, vscodeMarketplace, openVsx, directories] = await Promise.all([
    sweepNpm(context), sweepMcp(context), sweepGithub(context), sweepMarketplace(context), sweepOpenVsx(context), sweepDirectories(context, options.expectedVersion),
  ]);
  const report: Report = {
    schema: 1, generatedAt: (options.now ?? (() => new Date()))().toISOString(), expectedVersion: options.expectedVersion,
    channels: { npm, mcpRegistry, github, vscodeMarketplace, openVsx }, findings: [], problems: [], directories,
  };
  report.findings = findDrift(report);
  for (const [channel, value] of Object.entries(report.channels) as [ChannelKey, { status: Status; detail?: string; packages?: NpmPackage[] }][]) {
    if (value.status === 'unreachable' || value.status === 'unexpected') {
      const detail = value.packages ? value.packages.filter(p => p.status === 'unreachable' || p.status === 'unexpected').map(p => `${p.name}: ${p.detail}`).join('; ') : value.detail ?? '';
      report.problems.push({ channel, status: value.status, detail });
    }
  }
  return report;
}

/** 0 when every channel was read (drift is informational); 2 when any channel was unreachable or unexpected. Directories never count. */
export const exitCodeFor = (report: Report) => (report.problems.length ? 2 : 0);

const md = (value: unknown) => String(value ?? '').replace(/[\r\n]+/gu, ' ').replace(/[\\`|<>*_[\]]/gu, c => `\\${c}`);
const table = (header: string[], rows: unknown[][]) => [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map(row => `| ${row.map(md).join(' | ')} |`)].join('\n');
const yesNo = (value: boolean | null | undefined) => (value === null || value === undefined ? 'unknown' : value ? 'yes' : 'no');
const CHANNEL_LABEL: Record<ChannelKey, string> = { npm: 'npm', mcpRegistry: 'MCP Registry', github: 'GitHub releases', vscodeMarketplace: 'VS Code Marketplace', openVsx: 'Open VSX' };

const DIRECTORY_LABEL: Record<DirectoryKey, string> = { claudeDistribution: 'Anthropic distribution ref', piGallery: 'Pi gallery', thinkrailCatalog: 'ThinkRail catalog', skillsSh: 'skills.sh', awesomeOpencode: 'Awesome OpenCode eligibility' };

/** Directories are informational: they never change the exit code or the drift count. */
function renderDirectories(directories: Directories | undefined): string[] {
  if (!directories) return ['### Directories', '', 'Not read.'];
  const { claudeDistribution: claude, piGallery: pi, thinkrailCatalog: thinkrail, skillsSh, awesomeOpencode: awesome } = directories;
  const rows: unknown[][] = [
    [DIRECTORY_LABEL.claudeDistribution, claude.status, claude.status === 'ok' ? `${claude.tag} at ${claude.tagCommit?.slice(0, 12)}` : claude.detail ?? ''],
    [DIRECTORY_LABEL.piGallery, pi.status, pi.version ?? pi.detail ?? ''],
    [DIRECTORY_LABEL.thinkrailCatalog, thinkrail.status, thinkrail.version ?? thinkrail.detail ?? ''],
    [DIRECTORY_LABEL.skillsSh, skillsSh.status, skillsSh.status === 'ok' ? `${skillsSh.skills} result(s) from ${REPOSITORY}` : skillsSh.detail ?? ''],
    [DIRECTORY_LABEL.awesomeOpencode, awesome.status, awesome.stars === undefined ? awesome.detail ?? '' : `${awesome.stars} of ${awesome.threshold} stars`],
  ];
  return [
    '### Directories (informational)', '',
    'Read-only. These findings and read failures never change the exit code or the drift the release waits on. Anthropic and OpenAI portals have no public API and are tracked by hand in docs/directory-candidates.md.', '',
    table(['Directory', 'Status', 'Detail'], rows), '',
    ...(directories.findings.length ? directories.findings.map(f => `- \`${f.code}\`: ${md(f.message)}`) : ['No directory findings.']),
    '',
  ];
}

export function renderSummary(report: Report): string {
  const { npm, mcpRegistry: mcp, github, vscodeMarketplace: vsc, openVsx } = report.channels;
  const lines = [
    '## Release channels sweep',
    '',
    `Read-only snapshot at ${md(report.generatedAt)}. Repository version: ${md(report.expectedVersion)}. Nothing was published, retagged or commented on.`,
    '',
  ];
  if (report.problems.length) {
    lines.push('### Channels that could not be read', '', table(['Channel', 'Status', 'Detail'], report.problems.map(p => [CHANNEL_LABEL[p.channel], p.status, p.detail])), '');
  }
  const section = (title: string, status: Status, detail: string | undefined, body: string[]) => {
    const unread = status === 'unreachable' || status === 'unexpected';
    lines.push(`### ${title}`, '', `Status: ${status}${detail ? ` (${md(detail)})` : ''}`, '', ...(unread ? ['Not read: no listing data is shown for this channel.'] : body), '');
  };
  section('npm', npm.status, undefined, [table(['Package', 'Status', 'latest', 'next'], npm.packages.map(p => [p.name, p.status === 'ok' ? 'ok' : `${p.status}${p.detail ? `: ${p.detail}` : ''}`, p.latest ?? '', p.next ?? '']))]);
  section('MCP Registry', mcp.status, mcp.detail, [mcp.name, '', table(['Version', 'Status', 'Latest'], mcp.versions.map(v => [v.version, v.status, v.isLatest ? 'yes' : '']))]);
  section('GitHub releases', github.status, github.detail, [`Latest stable release: ${github.latestStable ? md(github.latestStable) : 'none'}`, '', table(['Tag', 'Pre-release', 'Draft', 'Published'], github.releases.slice(0, 10).map(r => [r.tag, yesNo(r.prerelease), yesNo(r.draft), r.publishedAt ?? '']))]);
  section('VS Code Marketplace', vsc.status, vsc.detail, [`${vsc.extension}: latest stable ${vsc.latestStable ?? 'none'}, latest pre-release ${vsc.latestPreRelease ?? 'none'}`, '', table(['Version', 'Channel'], vsc.versions.map(v => [v.version, v.preRelease ? 'pre-release' : 'stable']))]);
  section('Open VSX', openVsx.status, openVsx.detail, [table(['Extension', 'Version', 'Pre-release', 'Namespace verified'], [[openVsx.extension, openVsx.version ?? 'not listed', yesNo(openVsx.preRelease), yesNo(openVsx.namespaceVerified)]])]);
  lines.push('### Informational drift', '', ...(report.findings.length ? report.findings.map(f => `- \`${f.code}\` (${CHANNEL_LABEL[f.channel]}): ${md(f.message)}`) : ['None.']));
  if (report.problems.length) lines.push('', `Drift was not computed for: ${report.problems.map(p => CHANNEL_LABEL[p.channel]).join(', ')}.`);
  lines.push('', ...renderDirectories(report.directories));
  lines.push('');
  return lines.join('\n');
}

export interface MainDependencies extends Partial<Pick<SweepOptions, 'fetch' | 'now' | 'attempts' | 'retryDelayMs' | 'timeoutMs'>> { env?: NodeJS.ProcessEnv }

export async function main(argv: string[], dependencies: MainDependencies = {}): Promise<number> {
  const usage = 'Usage: node scripts/channels-sweep.mts [--json <file>] [--summary <file>] [--expected-version <x.y.z>]';
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!['--json', '--summary', '--expected-version'].includes(flag) || !value || value.startsWith('--')) { console.error(usage); return 1; }
    values[flag] = value;
  }
  const expected = values['--expected-version'] ?? JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
  if (!/^\d+\.\d+\.\d+$/u.test(expected)) { console.error(`The expected version must be major.minor.patch, got "${expected}".\n${usage}`); return 1; }
  const env = dependencies.env ?? process.env;
  const report = await runSweep({ ...dependencies, expectedVersion: expected, githubToken: env.GH_TOKEN || env.GITHUB_TOKEN || undefined });
  const summary = renderSummary(report);
  for (const [flag, content] of [['--json', `${JSON.stringify(report, null, 2)}\n`], ['--summary', summary]] as const) {
    if (values[flag] === undefined) continue;
    await mkdir(dirname(values[flag]), { recursive: true });
    await writeFile(values[flag], content);
  }
  console.log(summary);
  return exitCodeFor(report);
}

// Real paths on both sides: a symlinked checkout or /tmp alias must not turn the entry point into a silent no-op.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
