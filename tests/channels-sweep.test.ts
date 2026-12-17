import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { exitCodeFor, main, renderSummary, runSweep, type Report } from '../scripts/channels-sweep.mjs';

// Live responses recorded on 2026-12-08 from every endpoint the sweep reads, trimmed to the fields it uses.
// "-shape" entries record a listing this project does not have yet (a stable Marketplace version, a published
// Open VSX extension) so the positive paths run against real response shapes.
type Recorded = { method: string; url: string; status: number; body?: unknown; text?: string };
const recorded = JSON.parse(await readFile(new URL('./fixtures/channels/recorded.json', import.meta.url), 'utf8')).responses as Record<string, Recorded>;
const directoryRecordings = JSON.parse(await readFile(new URL('./fixtures/channels/directories.json', import.meta.url), 'utf8')).responses as Record<string, Recorded>;
const clone = <T>(value: T): T => structuredClone(value);

const packages = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'];
const VSX_QUERY = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';
const OPEN_VSX = 'https://open-vsx.org/api/jayanez/spectorque';

type Handler = Recorded | Error | ((init: RequestInit | undefined) => Recorded | Error);
interface Call { method: string; url: string; headers: Headers; body?: string }

/** A fetch that answers from recordings. `overrides` replace the response of one URL (or one recording label). */
function fakeFetch(overrides: Record<string, Handler> = {}) {
  const calls: Call[] = [];
  const byUrl = new Map<string, Recorded>();
  // The state of this project's own listings. The "-shape" and "missing" recordings are reused only through overrides.
  const own = [...packages.map(name => `npm:${name}`), 'mcp:versions', 'github:releases', 'github:latest', 'vscode:spectorque', 'openvsx:spectorque', 'openvsx:namespace'];
  for (const label of own) byUrl.set(`${recorded[label].method} ${recorded[label].url}`, recorded[label]);
  // The directories as recorded on 2026-12-16: no Anthropic distribution yet, Pi and ThinkRail at 0.5.1, no skills.sh result, 2 stars.
  for (const label of ['claude:branch', 'claude:tag', 'pi:page', 'thinkrail:catalog', 'skills:empty', 'github:repo']) byUrl.set(`GET ${directoryRecordings[label].url}`, directoryRecordings[label]);
  const impl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ method, url, headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? init.body : undefined });
    const key = `${method} ${url}`;
    const override = overrides[key] ?? overrides[url];
    const chosen = typeof override === 'function' ? override(init) : override;
    if (chosen instanceof Error) throw chosen;
    const entry = chosen ?? byUrl.get(key);
    if (!entry) throw new Error(`No recording for ${key}`);
    return new Response(entry.text ?? JSON.stringify(entry.body), { status: entry.status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch: impl as typeof fetch, calls };
}

const answer = (status: number, body: unknown): Recorded => ({ method: 'GET', url: '', status, body });
const options = (extra: Record<string, unknown> = {}, overrides: Record<string, Handler> = {}) => {
  const remote = fakeFetch(overrides);
  return { remote, args: { fetch: remote.fetch, expectedVersion: '0.3.2', now: () => new Date('2026-12-08T06:17:00.000Z'), attempts: 1, retryDelayMs: 0, ...extra } };
};
const codes = (report: Report) => report.findings.map(f => f.code);

test('the recorded 2026-12-08 state: npm and MCP Registry agree, no stable listing exists elsewhere', async () => {
  const { args } = options();
  const report = await runSweep(args);
  assert.equal(report.schema, 1);
  assert.equal(report.generatedAt, '2026-12-08T06:17:00.000Z');
  assert.deepEqual(report.channels.npm.packages.map(p => [p.name, p.status, p.latest, p.next]), packages.map(name => [name, 'ok', '0.3.2', '0.3.2']));
  assert.equal(report.channels.mcpRegistry.status, 'ok');
  assert.equal(report.channels.mcpRegistry.latest, '0.3.2');
  assert.equal(report.channels.mcpRegistry.latestStatus, 'active');
  assert.equal(report.channels.github.status, 'ok');
  assert.equal(report.channels.github.latestStable, null);
  assert.deepEqual(report.channels.github.releases.slice(0, 2).map(r => [r.tag, r.prerelease]), [['v0.3.2', true], ['v0.3.1', true]]);
  assert.equal(report.channels.vscodeMarketplace.status, 'ok');
  assert.deepEqual(report.channels.vscodeMarketplace.versions.map(v => [v.version, v.preRelease]), [['0.3.2', true], ['0.3.1', true], ['0.3.0', true]]);
  assert.equal(report.channels.vscodeMarketplace.latestStable, null);
  assert.equal(report.channels.openVsx.status, 'absent');
  assert.equal(report.channels.openVsx.namespaceVerified, true);
  // Drift is informational: the three missing stable listings and the Open VSX gap, nothing about npm or the registry.
  assert.deepEqual(codes(report), ['github-no-stable-release', 'vscode-no-stable-listing', 'openvsx-extension-absent']);
  assert.equal(exitCodeFor(report), 0);
  assert.deepEqual(report.problems, []);
});

test('npm latest that differs from the repository version is reported once per package', async () => {
  const { args } = options({ expectedVersion: '0.3.3' });
  const report = await runSweep(args);
  assert.deepEqual(codes(report).filter(code => code === 'npm-latest-differs-from-repo').length, packages.length);
  assert.match(report.findings.find(f => f.code === 'npm-latest-differs-from-repo')!.message, /spectorque.*latest is 0\.3\.2.*repository version is 0\.3\.3/);
  assert.equal(exitCodeFor(report), 0);
});

test('packages that disagree on latest are flagged and every other channel is compared with spectorque', async () => {
  const dist = clone(recorded['npm:spectorque-codex'].body) as Record<string, string>;
  dist.latest = '0.3.1';
  const { args } = options({}, { [recorded['npm:spectorque-codex'].url]: answer(200, dist) });
  const report = await runSweep(args);
  assert.ok(codes(report).includes('npm-packages-disagree'));
  assert.ok(!codes(report).includes('mcp-latest-differs-from-npm'));
});

test('MCP Registry findings: a latest that differs from npm and a version that is not active', async () => {
  const body = clone(recorded['mcp:versions'].body) as { servers: { server: { version: string }; _meta: Record<string, { status: string; isLatest: boolean }> }[] };
  const official = 'io.modelcontextprotocol.registry/official';
  body.servers.forEach(s => { s._meta[official].isLatest = s.server.version === '0.3.1'; });
  const { args } = options({}, { [recorded['mcp:versions'].url]: answer(200, body) });
  assert.ok(codes(await runSweep(args)).includes('mcp-latest-differs-from-npm'));
  body.servers.forEach(s => { s._meta[official].isLatest = s.server.version === '0.3.2'; if (s.server.version === '0.3.2') s._meta[official].status = 'deprecated'; });
  const second = options({}, { [recorded['mcp:versions'].url]: answer(200, body) });
  const report = await runSweep(second.args);
  assert.equal(report.channels.mcpRegistry.latestStatus, 'deprecated');
  assert.ok(codes(report).includes('mcp-latest-not-active'));
});

test('an unknown MCP server is absent, not a pass', async () => {
  const { args } = options({}, { [recorded['mcp:versions'].url]: recorded['mcp:missing'] });
  const report = await runSweep(args);
  assert.equal(report.channels.mcpRegistry.status, 'absent');
  assert.ok(codes(report).includes('mcp-server-absent'));
});

test('stable listings on every channel leave no finding', async () => {
  const stableVsx = clone(recorded['vscode:stable-shape'].body) as { results: { extensions: { publisher: { publisherName: string }; extensionName: string; versions: { version: string; properties?: unknown[] }[] }[] }[] };
  const extension = stableVsx.results[0].extensions[0];
  extension.publisher.publisherName = 'jayanez';
  extension.extensionName = 'spectorque';
  extension.versions = [{ version: '0.3.2', properties: [] }];
  const release = { tag_name: 'v0.3.2', name: 'SpecTorque 0.3.2', draft: false, prerelease: false, published_at: '2026-12-04T07:47:15Z', html_url: 'https://github.com/jayanez/spec-torque/releases/tag/v0.3.2' };
  const open = clone(recorded['openvsx:present-shape'].body) as Record<string, unknown>;
  Object.assign(open, { namespace: 'jayanez', name: 'spectorque', version: '0.3.2', preRelease: false });
  const { args } = options({}, {
    [`POST ${VSX_QUERY}`]: answer(200, stableVsx),
    [recorded['github:releases'].url]: answer(200, [release]),
    [recorded['github:latest'].url]: answer(200, release),
    [OPEN_VSX]: answer(200, open),
  });
  const report = await runSweep(args);
  assert.deepEqual(report.findings, []);
  assert.equal(report.channels.github.latestStable, 'v0.3.2');
  assert.equal(report.channels.vscodeMarketplace.latestStable, '0.3.2');
  assert.equal(report.channels.openVsx.status, 'ok');
  assert.equal(report.channels.openVsx.version, '0.3.2');
  assert.equal(report.channels.openVsx.preRelease, false);
});

test('a Marketplace version without the pre-release property counts as stable, "true" does not', async () => {
  const body = clone(recorded['vscode:spectorque'].body) as { results: { extensions: { versions: { version: string; properties?: unknown[] }[] }[] }[] };
  body.results[0].extensions[0].versions[1].properties = [];
  const { args } = options({}, { [`POST ${VSX_QUERY}`]: answer(200, body) });
  const report = await runSweep(args);
  assert.equal(report.channels.vscodeMarketplace.latestStable, '0.3.1');
  assert.equal(report.channels.vscodeMarketplace.latestPreRelease, '0.3.2');
  assert.ok(!codes(report).includes('vscode-no-stable-listing'));
  // Stable 0.3.1 is listed but npm latest is 0.3.2: the stable listing lags the current version.
  assert.ok(codes(report).includes('vscode-stable-differs-from-npm'));
});

test('Open VSX: a pre-release latest and an unverified namespace are informational', async () => {
  const open = clone(recorded['openvsx:present-shape'].body) as Record<string, unknown>;
  Object.assign(open, { namespace: 'jayanez', name: 'spectorque', version: '0.3.2', preRelease: true });
  const { args } = options({}, {
    [OPEN_VSX]: answer(200, open),
    'https://open-vsx.org/api/jayanez': answer(200, { name: 'jayanez', verified: false }),
  });
  const report = await runSweep(args);
  assert.deepEqual(codes(report).filter(code => code.startsWith('openvsx')), ['openvsx-newest-is-prerelease', 'openvsx-namespace-unverified']);
});

test('a network error is reported as unreachable for that channel only, and fails the run', async () => {
  const { args } = options({}, { [OPEN_VSX]: new TypeError('fetch failed') });
  const report = await runSweep(args);
  assert.equal(report.channels.openVsx.status, 'unreachable');
  assert.match(report.channels.openVsx.detail ?? '', /fetch failed/);
  assert.equal(report.channels.npm.status, 'ok');
  assert.deepEqual(report.problems.map(p => [p.channel, p.status]), [['openVsx', 'unreachable']]);
  assert.equal(exitCodeFor(report), 2);
  const summary = renderSummary(report);
  assert.match(summary, /unreachable/);
  assert.match(summary, /Open VSX/);
});

test('an HTTP 503 or 429 is unreachable after the retries, and a recovery on retry is a pass', async () => {
  let hits = 0;
  const flaky = options({ attempts: 3 }, { [recorded['npm:pi-spectorque'].url]: () => (++hits < 3 ? answer(503, 'unavailable') : recorded['npm:pi-spectorque']) });
  const recovered = await runSweep(flaky.args);
  assert.equal(hits, 3);
  assert.equal(recovered.channels.npm.status, 'ok');
  for (const status of [503, 429, 500]) {
    const { args } = options({ attempts: 2 }, { [recorded['npm:pi-spectorque'].url]: answer(status, 'nope') });
    const report = await runSweep(args);
    const pi = report.channels.npm.packages.find(p => p.name === 'pi-spectorque')!;
    assert.equal(pi.status, 'unreachable', String(status));
    assert.match(pi.detail ?? '', new RegExp(String(status)));
    assert.equal(exitCodeFor(report), 2);
  }
});

test('a client error other than 404 is not an absence', async () => {
  const { args } = options({}, { [recorded['github:releases'].url]: answer(403, { message: 'API rate limit exceeded' }) });
  const report = await runSweep(args);
  assert.equal(report.channels.github.status, 'unreachable');
  assert.match(report.channels.github.detail ?? '', /403/);
});

test('a response that does not have the expected shape is unexpected, never a silent pass', async () => {
  const cases: [string, string, Handler][] = [
    ['npm', recorded['npm:spectorque'].url, answer(200, { latest: 7 })],
    ['mcpRegistry', recorded['mcp:versions'].url, answer(200, { servers: 'none' })],
    ['github', recorded['github:releases'].url, answer(200, { releases: [] })],
    ['vscodeMarketplace', `POST ${VSX_QUERY}`, answer(200, { results: [] })],
    ['openVsx', OPEN_VSX, answer(200, { version: { nested: true } })],
  ];
  for (const [channel, url, handler] of cases) {
    const { args } = options({}, { [url]: handler });
    const report = await runSweep(args);
    assert.equal((report.channels as Record<string, { status: string }>)[channel].status, 'unexpected', channel);
    assert.equal(exitCodeFor(report), 2, channel);
  }
});

test('a non-JSON body from an OK response is unexpected', async () => {
  const remote = fakeFetch();
  const wrapped = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) === OPEN_VSX) return new Response('<html>maintenance</html>', { status: 200 });
    return remote.fetch(input, init);
  }) as typeof fetch;
  const report = await runSweep({ fetch: wrapped, expectedVersion: '0.3.2', attempts: 1, retryDelayMs: 0 });
  assert.equal(report.channels.openVsx.status, 'unexpected');
});

test('version strings from a remote are validated before they reach the report or the summary', async () => {
  const dist = { latest: '0.3.2|<img src=x>', next: '0.3.2' };
  const { args } = options({}, { [recorded['npm:spectorque'].url]: answer(200, dist) });
  const report = await runSweep(args);
  assert.equal(report.channels.npm.packages[0].status, 'unexpected');
  assert.ok(!JSON.stringify(report).includes('<img'));
  assert.ok(!renderSummary(report).includes('<img'));
});

test('the sweep only reads: GET requests plus the Marketplace query, and the token reaches api.github.com only', async () => {
  const { remote, args } = options({ githubToken: 'test-token' });
  await runSweep(args);
  const posts = remote.calls.filter(c => c.method !== 'GET');
  assert.deepEqual(posts.map(c => [c.method, c.url]), [['POST', VSX_QUERY]]);
  for (const call of remote.calls) {
    const authorized = call.headers.has('authorization');
    assert.equal(authorized, new URL(call.url).hostname === 'api.github.com', call.url);
  }
  // The two release reads plus the directories' two refs and the repository (the annotated tag only when the tag exists).
  assert.equal(remote.calls.filter(c => new URL(c.url).hostname === 'api.github.com').length, 5);
  const query = JSON.parse(posts[0].body ?? '{}');
  assert.equal(query.filters[0].criteria[0].value, 'jayanez.spectorque');
  assert.equal(query.flags & 16, 16, 'asks for version properties, which carry the pre-release flag');
});

test('no token means no Authorization header anywhere', async () => {
  const { remote, args } = options();
  await runSweep(args);
  assert.ok(remote.calls.every(c => !c.headers.has('authorization')));
});

test('the summary tables each channel, lists informational drift and leaves out markdown from remotes', async () => {
  const { args } = options();
  const summary = renderSummary(await runSweep(args));
  for (const heading of ['npm', 'MCP Registry', 'GitHub releases', 'VS Code Marketplace', 'Open VSX']) assert.match(summary, new RegExp(`### ${heading}`));
  assert.match(summary, /Informational drift/);
  assert.match(summary, /read-only/i);
  assert.match(summary, /\| spectorque-codex \| ok \| 0\.3\.2 \| 0\.3\.2 \|/);
});

test('the CLI writes the JSON artifact and the summary even when a channel is unreachable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sweep-'));
  const { args } = options({}, { [OPEN_VSX]: new TypeError('fetch failed') });
  const code = await main(['--json', join(dir, 'sweep.json'), '--summary', join(dir, 'summary.md'), '--expected-version', '0.3.2'], { fetch: args.fetch, now: args.now, attempts: 1, retryDelayMs: 0 });
  assert.equal(code, 2);
  const json = JSON.parse(await readFile(join(dir, 'sweep.json'), 'utf8'));
  assert.equal(json.channels.openVsx.status, 'unreachable');
  assert.match(await readFile(join(dir, 'summary.md'), 'utf8'), /unreachable/);
});

test('the CLI reads the repository version when none is given and rejects bad arguments', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sweep-'));
  const { args } = options();
  const base = { fetch: args.fetch, now: args.now, attempts: 1, retryDelayMs: 0 };
  assert.equal(await main(['--json', join(dir, 'a.json')], base), 0);
  const repoVersion = JSON.parse(await readFile('package.json', 'utf8')).version;
  assert.equal(JSON.parse(await readFile(join(dir, 'a.json'), 'utf8')).expectedVersion, repoVersion);
  assert.equal(await main(['--expected-version', 'latest'], base), 1);
  assert.equal(await main(['--bogus'], base), 1);
  assert.equal(await main(['--json'], base), 1);
});

const vsxBody = (versions: unknown[], extra: Record<string, unknown> = {}) => ({
  results: [{ extensions: [{ publisher: { publisherName: 'jayanez' }, extensionName: 'spectorque', versions, ...extra }] }],
});
const pre = [{ key: 'Microsoft.VisualStudio.Code.PreRelease', value: 'true' }];
const release = (tag: string, extra: Record<string, unknown> = {}) => ({ tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-04T07:47:15Z', ...extra });

test('every drift code is raised by its own condition', async () => {
  const run = async (overrides: Record<string, Handler>) => runSweep(options({}, overrides).args);
  // npm: one package missing is drift, not a failure.
  let report = await run({ [recorded['npm:pi-spectorque'].url]: recorded['npm:missing'] });
  assert.ok(codes(report).includes('npm-package-absent'));
  assert.equal(report.channels.npm.status, 'absent');
  assert.equal(exitCodeFor(report), 0);
  // GitHub: the stable release lags npm, and a draft does not count as the release.
  const stable = release('v0.3.1');
  report = await run({ [recorded['github:releases'].url]: answer(200, [stable, release('v0.3.2', { draft: true })]), [recorded['github:latest'].url]: answer(200, stable) });
  assert.ok(codes(report).includes('github-stable-differs-from-npm'));
  assert.ok(codes(report).includes('github-release-missing-for-npm'));
  // GitHub: a full page of 100 may hide releases and is flagged instead of cross-checked.
  const page = Array.from({ length: 100 }, (_, i) => release(`v0.0.${i}`, { prerelease: true }));
  report = await run({ [recorded['github:releases'].url]: answer(200, page) });
  assert.ok(codes(report).includes('github-releases-truncated'));
  assert.ok(!codes(report).includes('github-release-missing-for-npm'));
  // MCP Registry: more pages than the one read.
  const mcp = clone(recorded['mcp:versions'].body) as { metadata: Record<string, unknown> };
  mcp.metadata.nextCursor = 'abc';
  report = await run({ [recorded['mcp:versions'].url]: answer(200, mcp) });
  assert.ok(codes(report).includes('mcp-versions-truncated'));
  // Marketplace: truncated list, stable behind npm, missing extension.
  report = await run({ [`POST ${VSX_QUERY}`]: answer(200, vsxBody([{ version: '0.3.1', properties: [] }], { versionsTruncated: true })) });
  assert.deepEqual(codes(report).filter(c => c.startsWith('vscode')), ['vscode-versions-truncated', 'vscode-stable-differs-from-npm']);
  report = await run({ [`POST ${VSX_QUERY}`]: recorded['vscode:missing'] });
  assert.equal(report.channels.vscodeMarketplace.status, 'absent');
  assert.ok(codes(report).includes('vscode-extension-absent'));
  assert.equal(exitCodeFor(report), 0);
  // Open VSX: the newest version differs from npm.
  const open = clone(recorded['openvsx:present-shape'].body) as Record<string, unknown>;
  Object.assign(open, { namespace: 'jayanez', name: 'spectorque', version: '0.3.1', preRelease: false });
  report = await run({ [OPEN_VSX]: answer(200, open) });
  assert.ok(codes(report).includes('openvsx-latest-differs-from-npm'));
});

test('a 404 is "absent" only with a JSON body, and the Marketplace gallery never answers 404', async () => {
  const replacing = (match: string, response: () => Response) => (async (input: string | URL | Request, init?: RequestInit) => (String(input) === match ? response() : fakeFetch().fetch(input, init))) as typeof fetch;
  const base = { expectedVersion: '0.3.2', attempts: 1, retryDelayMs: 0 };
  const htmlPage = () => new Response('<html>Not Found</html>', { status: 404 });
  for (const [channel, url] of [['openVsx', OPEN_VSX], ['mcpRegistry', recorded['mcp:versions'].url], ['github', recorded['github:releases'].url]] as const) {
    const report = await runSweep({ ...base, fetch: replacing(url, htmlPage) });
    assert.equal(report.channels[channel].status, 'unexpected', channel);
  }
  const gallery = replacing(VSX_QUERY, () => new Response('{}', { status: 404 }));
  assert.equal((await runSweep({ ...base, fetch: gallery })).channels.vscodeMarketplace.status, 'unexpected');
});

test('five 404s from npm look like a moved endpoint, not five unpublished packages', async () => {
  const overrides = Object.fromEntries(packages.map(name => [recorded[`npm:${name}`].url, recorded['npm:missing']]));
  const report = await runSweep(options({}, overrides).args);
  assert.equal(report.channels.npm.status, 'unexpected');
  assert.equal(exitCodeFor(report), 2);
});

test('contradictory or incomplete answers are unexpected, not a quiet absence', async () => {
  const official = 'io.modelcontextprotocol.registry/official';
  const cases: Record<string, Handler>[] = [
    { [recorded['github:releases'].url]: answer(404, { message: 'Not Found' }) },
    { [recorded['github:latest'].url]: answer(404, { message: 'Not Found' }), [recorded['github:releases'].url]: answer(200, [release('v0.3.2')]) },
    { [recorded['github:latest'].url]: answer(200, release('v9.9.9')) },
    { 'https://open-vsx.org/api/jayanez': answer(404, { error: 'not found' }), [OPEN_VSX]: answer(200, { ...(recorded['openvsx:present-shape'].body as object), namespace: 'jayanez', name: 'spectorque', preRelease: false }) },
    { 'https://open-vsx.org/api/jayanez': answer(200, { verified: 'yes' }) },
    { [recorded['mcp:versions'].url]: answer(200, { servers: [] }) },
    { [recorded['mcp:versions'].url]: answer(200, { servers: [{ server: { name: 'io.github.jayanez/spectorque', version: '0.3.2' }, _meta: { [official]: { status: 'active', isLatest: false } } }] }) },
    { [`POST ${VSX_QUERY}`]: answer(200, vsxBody([])) },
    { [`POST ${VSX_QUERY}`]: answer(200, vsxBody([{ version: '0.3.2' }])) },
    { [`POST ${VSX_QUERY}`]: answer(200, vsxBody([{ version: '0.3.2', properties: 'x' }])) },
    { [`POST ${VSX_QUERY}`]: answer(200, { results: [{ extensions: [{ publisher: { publisherName: 'someone' }, extensionName: 'spectorque', versions: [{ version: '1.0.0', properties: [] }] }] }] }) },
  ];
  for (const overrides of cases) {
    const report = await runSweep(options({}, overrides).args);
    assert.equal(exitCodeFor(report), 2, JSON.stringify(Object.keys(overrides)));
    assert.deepEqual(report.problems.map(p => p.status), ['unexpected'], JSON.stringify(Object.keys(overrides)));
  }
});

test('Marketplace platform builds of one version merge, and only the value "true" marks a pre-release', async () => {
  const body = vsxBody([
    { version: '0.10.0', targetPlatform: 'win32-x64', properties: pre },
    { version: '0.10.0', targetPlatform: 'linux-x64', properties: [] },
    { version: '0.9.0', properties: [{ key: pre[0].key, value: 'false' }] },
    { version: '0.3.2', properties: [] },
  ]);
  const report = await runSweep(options({}, { [`POST ${VSX_QUERY}`]: answer(200, body) }).args);
  assert.deepEqual(report.channels.vscodeMarketplace.versions, [{ version: '0.10.0', preRelease: true }, { version: '0.9.0', preRelease: false }, { version: '0.3.2', preRelease: false }]);
  // Numeric, not lexicographic: 0.10.0 is above 0.9.0 although "0.9.0" sorts later as text.
  assert.equal(report.channels.vscodeMarketplace.latestPreRelease, '0.10.0');
  assert.equal(report.channels.vscodeMarketplace.latestStable, '0.9.0');
});

test('transient failures are retried and permanent ones are not', async () => {
  const url = recorded['npm:pi-spectorque'].url;
  const counting = (responses: (Recorded | Error)[]) => {
    let hits = 0;
    return { hits: () => hits, handler: (() => responses[Math.min(hits++, responses.length - 1)]) as Handler };
  };
  const network = counting([new TypeError('fetch failed'), new TypeError('fetch failed'), recorded['npm:pi-spectorque']]);
  assert.equal((await runSweep(options({ attempts: 3 }, { [url]: network.handler }).args)).channels.npm.status, 'ok');
  assert.equal(network.hits(), 3);
  const limited = counting([answer(429, 'slow down'), recorded['npm:pi-spectorque']]);
  assert.equal((await runSweep(options({ attempts: 3 }, { [url]: limited.handler }).args)).channels.npm.status, 'ok');
  assert.equal(limited.hits(), 2);
  for (const status of [403, 400, 404]) {
    const permanent = counting([answer(status, status === 404 ? 'Not Found' : { message: 'no' })]);
    await runSweep(options({ attempts: 3 }, { [url]: permanent.handler }).args);
    assert.equal(permanent.hits(), 1, String(status));
  }
});

test('a request that never answers ends as unreachable at the timeout, and a retry waits', async () => {
  const url = recorded['npm:pi-spectorque'].url;
  const hanging = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) !== url) return fakeFetch().fetch(input, init);
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)));
  }) as typeof fetch;
  const started = Date.now();
  const keepAlive = setTimeout(() => undefined, 10_000); // AbortSignal.timeout does not hold the event loop open; a real socket does
  const report = await runSweep({ fetch: hanging, expectedVersion: '0.3.2', attempts: 2, retryDelayMs: 200, timeoutMs: 10 }).finally(() => clearTimeout(keepAlive));
  const pi = report.channels.npm.packages.find(p => p.name === 'pi-spectorque')!;
  assert.equal(pi.status, 'unreachable');
  assert.match(pi.detail ?? '', /timed out|abort/iu);
  assert.ok(Date.now() - started >= 200, 'the retry waited for retryDelayMs');
});

test('a failing npm package does not hide the others, and the report names every unreadable one', async () => {
  const { args } = options({}, {
    [recorded['npm:spectorque'].url]: answer(503, 'down'),
    [recorded['npm:pi-spectorque'].url]: answer(200, { latest: 7 }),
  });
  const report = await runSweep(args);
  const [problem] = report.problems;
  assert.equal(problem.status, 'unreachable');
  assert.match(problem.detail, /spectorque: HTTP 503/);
  assert.match(problem.detail, /pi-spectorque: dist-tags are not/);
  // Without spectorque there is no reference version: cross-channel comparisons are skipped, not guessed.
  assert.ok(!codes(report).some(code => code.endsWith('differs-from-npm')));
});

test('the summary escapes pipes, backticks, markup and newlines and shows at most ten releases', async () => {
  const many = Array.from({ length: 12 }, (_, i) => release(`v0.0.${i}`, { prerelease: true }));
  const { args } = options({}, {
    [recorded['github:releases'].url]: answer(200, many),
    [OPEN_VSX]: new TypeError('bad | `x` <b>y</b>\nsecond line'),
  });
  const summary = renderSummary(await runSweep(args));
  const row = summary.split('\n').find(line => line.includes('bad'))!;
  assert.ok(row.includes('bad \\| \\`x\\` \\<b\\>y\\</b\\> second line'), row);
  assert.equal(summary.split('\n').filter(line => /^\| v0\.0\./u.test(line)).length, 10);
});

test('the CLI writes into new folders, reads GH_TOKEN before GITHUB_TOKEN and rejects a flag without a value', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sweep-'));
  const first = fakeFetch();
  const base = { attempts: 1, retryDelayMs: 0 };
  assert.equal(await main(['--json', join(dir, 'nested', 'deeper', 'sweep.json')], { ...base, fetch: first.fetch, env: { GITHUB_TOKEN: 'from-github-token' } }), 0);
  const githubCalls = first.calls.filter(c => new URL(c.url).hostname === 'api.github.com');
  assert.equal(githubCalls.length, 5);
  assert.ok(githubCalls.every(c => c.headers.get('authorization') === 'Bearer from-github-token'));
  const second = fakeFetch();
  await main([], { ...base, fetch: second.fetch, env: { GH_TOKEN: 'a', GITHUB_TOKEN: 'b' } });
  assert.equal(second.calls.find(c => new URL(c.url).hostname === 'api.github.com')!.headers.get('authorization'), 'Bearer a');
  assert.equal(await main(['--json', '--summary', 'x.md'], { ...base, fetch: first.fetch }), 1);
});

test('the script starts as the workflow starts it: Node type stripping, no flags', () => {
  const run = spawnSync(process.execPath, ['scripts/channels-sweep.mts', '--bogus'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Usage: node scripts\/channels-sweep\.mts/);
});

test('the workflow is read-only and never hides a failed sweep', async () => {
  const text = (await readFile('.github/workflows/channels-sweep.yml', 'utf8')).replace(/\r\n/gu, '\n'); // a Windows checkout converts line endings
  const lines = text.split('\n').filter(line => !line.trimStart().startsWith('#')); // comments may say "no secrets"
  const code = lines.join('\n');
  // Permissions: one workflow-level block holding exactly contents: read, and nothing per job.
  const at = lines.indexOf('permissions:');
  assert.ok(at >= 0);
  assert.deepEqual(lines.slice(at, at + 3), ['permissions:', '  contents: read', 'concurrency:']);
  assert.equal(lines.filter(line => /permissions:/u.test(line)).length, 1);
  // Triggers: schedule, manual and pull requests on named paths; never pull_request_target or push.
  const triggers = lines.slice(lines.indexOf('on:') + 1, at).filter(line => /^ {2}\S/u.test(line)).map(line => line.trim());
  assert.deepEqual(triggers, ['schedule:', 'workflow_dispatch:', 'pull_request:']);
  // No secret, credential, write or publishing verb.
  assert.doesNotMatch(code, /\bsecrets\b|id-token|environment:|pull_request_target|continue-on-error/u);
  assert.doesNotMatch(code, /\b(?:curl|wget|vsce|ovsx|mcp-publisher|gh)\b|git (?:push|tag|commit|config)|npm (?:publish|dist-tag|login|token)/u);
  assert.match(code, /persist-credentials: false/u);
  for (const path of ['.github/workflows/channels-sweep.yml', 'scripts/channels-sweep.mts', 'tests/channels-sweep.test.ts', 'tests/fixtures/channels/**']) assert.ok(code.includes(`- '${path}'`), `pull_request path ${path}`);
  assert.match(code, /timeout-minutes: \d+/u);
  assert.match(code, /node scripts\/channels-sweep\.mts "\$\{args\[@\]\}"/u);
  assert.doesNotMatch(code, /GH_TOKEN|GITHUB_TOKEN|github\.token/u); // least privilege: the sweep reads public data unauthenticated
  // Expressions only in concurrency, env and the manual input: never interpolated into a script.
  const expressions = lines.filter(line => line.includes('${{'));
  assert.deepEqual(expressions.map(line => line.trim().split(':')[0]), ['group', 'EXPECTED_VERSION']);
  // The sweep fails the job on an unreadable channel, and the summary and artifact are kept anyway.
  assert.match(code, /set -euo pipefail/u);
  assert.doesNotMatch(code, /\|\| true|\|\| :/u);
  assert.equal(lines.filter(line => line.trim() === 'if: always()').length, 2);
  const uses = [...text.matchAll(/uses: (\S+)/gu)].map(m => m[1]);
  assert.deepEqual([...new Set(uses)].sort(), ['actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4']);
});

test('review fixes: truncation without a latest marker, a stalled 404 body, a release race and pre-release ordering', async () => {
  // MCP Registry: the latest marker may sit on a page that was not read. That is truncation, not a changed API.
  const official = 'io.modelcontextprotocol.registry/official';
  const page = { servers: [{ server: { name: 'io.github.jayanez/spectorque', version: '0.3.1' }, _meta: { [official]: { status: 'active', isLatest: false } } }], metadata: { nextCursor: 'next' } };
  let report = await runSweep(options({}, { [recorded['mcp:versions'].url]: answer(200, page) }).args);
  assert.equal(report.channels.mcpRegistry.status, 'ok');
  assert.deepEqual(codes(report).filter(code => code.startsWith('mcp')), ['mcp-versions-truncated']);
  // A 404 whose body never arrives is an outage to retry, not a changed API.
  const stalled = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) !== OPEN_VSX) return fakeFetch().fetch(input, init);
    return new Response(new ReadableStream({ start(controller) { init?.signal?.addEventListener('abort', () => controller.error(init.signal!.reason)); } }), { status: 404 });
  }) as typeof fetch;
  const keepAlive = setTimeout(() => undefined, 10_000);
  report = await runSweep({ fetch: stalled, expectedVersion: '0.3.2', attempts: 2, retryDelayMs: 0, timeoutMs: 30 }).finally(() => clearTimeout(keepAlive));
  assert.equal(report.channels.openVsx.status, 'unreachable');
  // A release published between the two GitHub reads: the list is read again once before the channel is called unexpected.
  const fresh = release('v0.3.3');
  let reads = 0;
  const racing = options({}, {
    [recorded['github:releases'].url]: () => answer(200, ++reads === 1 ? [release('v0.3.2', { prerelease: true })] : [fresh, release('v0.3.2', { prerelease: true })]),
    [recorded['github:latest'].url]: answer(200, fresh),
  });
  report = await runSweep(racing.args);
  assert.equal(report.channels.github.status, 'ok');
  assert.equal(report.channels.github.latestStable, 'v0.3.3');
  // A pre-release sorts below its release.
  const body = vsxBody([{ version: '0.3.2-1', properties: [] }, { version: '0.3.2', properties: [] }]);
  report = await runSweep(options({}, { [`POST ${VSX_QUERY}`]: answer(200, body) }).args);
  assert.equal(report.channels.vscodeMarketplace.latestStable, '0.3.2');
});

test('a second request that fails is never hidden by the first channel answer', async () => {
  // Open VSX: extension 404, namespace 503. GitHub: list fine, /releases/latest 503 or 403.
  let report = await runSweep(options({}, { 'https://open-vsx.org/api/jayanez': answer(503, 'down') }).args);
  assert.equal(report.channels.openVsx.status, 'unreachable');
  assert.equal(exitCodeFor(report), 2);
  const htmlNamespace = (async (input: string | URL | Request, init?: RequestInit) => (String(input) === 'https://open-vsx.org/api/jayanez'
    ? new Response('<html>maintenance</html>') : fakeFetch({ [OPEN_VSX]: answer(503, 'down') }).fetch(input, init))) as typeof fetch;
  report = await runSweep({ fetch: htmlNamespace, expectedVersion: '0.3.2', attempts: 1, retryDelayMs: 0 });
  assert.equal(report.channels.openVsx.status, 'unreachable', 'unreachable outranks unexpected');
  assert.match(report.channels.openVsx.detail ?? '', /503.*not JSON/s, 'both causes are kept');
  for (const status of [503, 429, 403]) {
    report = await runSweep(options({}, { [recorded['github:latest'].url]: answer(status, 'x') }).args);
    assert.equal(report.channels.github.status, 'unreachable', String(status));
    assert.match(report.channels.github.detail ?? '', new RegExp(String(status)));
  }
});

test('an unreadable channel raises no drift about itself, and the summary says it was not read', async () => {
  const outages: [string, string, Handler][] = [
    ['mcpRegistry', 'mcp', answer(503, 'x')], ['github', 'github', new TypeError('fetch failed')], ['vscodeMarketplace', 'vscode', answer(200, { results: [] })], ['openVsx', 'openvsx', new TypeError('fetch failed')],
  ];
  const urls: Record<string, string> = { mcpRegistry: recorded['mcp:versions'].url, github: recorded['github:releases'].url, vscodeMarketplace: `POST ${VSX_QUERY}`, openVsx: OPEN_VSX };
  for (const [channel, prefix, handler] of outages) {
    const report = await runSweep(options({}, { [urls[channel]]: handler }).args);
    assert.deepEqual(report.findings.filter(f => f.code.startsWith(prefix)), [], channel);
    const summary = renderSummary(report);
    assert.match(summary, /Not read: no listing data/);
    assert.match(summary, /Drift was not computed for: /);
    assert.match(summary, /### Channels that could not be read/);
  }
});

test('npm cross-checks ignore failed packages, and a missing reference says the comparison was skipped', async () => {
  let report = await runSweep(options({}, { [recorded['npm:pi-spectorque'].url]: answer(503, 'x') }).args);
  assert.ok(!codes(report).includes('npm-packages-disagree'));
  assert.ok(!codes(report).includes('npm-latest-differs-from-repo'));
  report = await runSweep(options({}, { [recorded['npm:spectorque-codex'].url]: answer(200, { next: '0.3.2' }) }).args);
  assert.match(report.findings.find(f => f.code === 'npm-latest-differs-from-repo')!.message, /latest is missing/);
  assert.ok(codes(report).includes('npm-packages-disagree'));
  // The reference package is down while the registry lists 0.3.1: no comparison, and a finding that says so.
  const old = clone(recorded['mcp:versions'].body) as { servers: { server: { version: string }; _meta: Record<string, { isLatest: boolean }> }[] };
  old.servers.forEach(entry => { entry._meta['io.modelcontextprotocol.registry/official'].isLatest = entry.server.version === '0.3.1'; });
  report = await runSweep(options({}, { [recorded['npm:spectorque'].url]: answer(503, 'x'), [recorded['mcp:versions'].url]: answer(200, old) }).args);
  assert.ok(!codes(report).includes('mcp-latest-differs-from-npm'));
  assert.ok(codes(report).includes('npm-reference-missing'));
  // An absent package is reported once.
  report = await runSweep(options({}, { [recorded['npm:pi-spectorque'].url]: recorded['npm:missing'] }).args);
  assert.deepEqual(codes(report).filter(code => code.startsWith('npm')), ['npm-package-absent']);
});

test('pre-release suffixes order as semver identifiers', async () => {
  const stable = async (...versions: string[]) => (await runSweep(options({}, { [`POST ${VSX_QUERY}`]: answer(200, vsxBody(versions.map(version => ({ version, properties: [] })))) }).args)).channels.vscodeMarketplace.latestStable;
  assert.equal(await stable('0.3.2-9', '0.3.2-10'), '0.3.2-10');
  assert.equal(await stable('0.3.2-rc.2', '0.3.2-rc.10'), '0.3.2-rc.10');
  assert.equal(await stable('0.3.2-rc.1', '0.3.2-1'), '0.3.2-rc.1', 'words sort above numbers');
  assert.equal(await stable('0.3.2-rc', '0.3.2-rc.1'), '0.3.2-rc.1', 'a longer list sorts above its prefix');
  assert.equal(await stable('0.3.2+build.5', '0.3.1'), '0.3.2+build.5');
});

test('the answer must be this server, this extension and this namespace', async () => {
  const official = 'io.modelcontextprotocol.registry/official';
  const other = { servers: [{ server: { name: 'io.github.someone/else', version: '0.3.2' }, _meta: { [official]: { status: 'active', isLatest: true } } }] };
  assert.equal((await runSweep(options({}, { [recorded['mcp:versions'].url]: answer(200, other) }).args)).channels.mcpRegistry.status, 'unexpected');
  const open = { ...(recorded['openvsx:present-shape'].body as object), version: '0.3.2', preRelease: false };
  assert.equal((await runSweep(options({}, { [OPEN_VSX]: answer(200, open) }).args)).channels.openVsx.status, 'unexpected', 'redhat.java is not jayanez.spectorque');
  const mislabeled = { ...open, namespace: 'jayanez', name: 'spectorque' };
  for (const bad of [{ version: '0.3.2<b>' }, { preRelease: 'false' }]) {
    assert.equal((await runSweep(options({}, { [OPEN_VSX]: answer(200, { ...mislabeled, ...bad }) }).args)).channels.openVsx.status, 'unexpected', JSON.stringify(bad));
  }
  const body = vsxBody([{ version: '0.3.2', properties: [{ key: pre[0].key }] }]);
  assert.equal((await runSweep(options({}, { [`POST ${VSX_QUERY}`]: answer(200, body) }).args)).channels.vscodeMarketplace.status, 'unexpected');
});

test('rate limits are named, and the CLI rejects empty values and a symlinked entry path still runs', async () => {
  const limited = Object.assign(answer(403, { message: 'API rate limit exceeded' }), {});
  const wrapped = (async (input: string | URL | Request, init?: RequestInit) => (String(input) === recorded['github:releases'].url
    ? new Response('{}', { status: limited.status, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1796370111' } })
    : fakeFetch().fetch(input, init))) as typeof fetch;
  const report = await runSweep({ fetch: wrapped, expectedVersion: '0.3.2', attempts: 1, retryDelayMs: 0 });
  assert.match(report.channels.github.detail ?? '', /HTTP 403, rate limit used up, resets 2026-12-0\dT/);
  const base = { fetch: fakeFetch().fetch, attempts: 1, retryDelayMs: 0 };
  assert.equal(await main(['--json', ''], base), 1);
  assert.equal(await main(['--bogus', 'x'], base), 1);
  assert.equal(await main(['--expected-version', '1.2'], base), 1);
  assert.equal(await main(['--expected-version', '1.2.3-rc.1'], base), 1);
  assert.equal(await main([], { ...base, env: { GH_TOKEN: '' } }), 0);
  const dir = await mkdtemp(join(tmpdir(), 'sweep-'));
  await symlink(process.cwd(), join(dir, 'checkout'));
  const run = spawnSync(process.execPath, [join(dir, 'checkout', 'scripts', 'channels-sweep.mts'), '--bogus'], { encoding: 'utf8' });
  assert.equal(run.status, 1, 'the entry point ran through the symlink: ' + run.stderr);
});

// Directories: informational. Their findings and failures stay out of `findings`, `problems` and the exit code.
const dir = (label: string) => directoryRecordings[label];
const REPO_API = 'https://api.github.com/repos/jayanez/spec-torque';
const directoryOptions = (overrides: Record<string, Handler> = {}) => options({ expectedVersion: '0.5.1' }, overrides);
const directoryCodes = (report: Report) => report.directories.findings.map(f => f.code);

test('directories as recorded on 2026-12-16: no Anthropic distribution, Pi and ThinkRail current, skills.sh empty, 2 stars', async () => {
  const report = await runSweep(directoryOptions().args);
  const d = report.directories;
  assert.deepEqual([d.claudeDistribution.status, d.piGallery.status, d.thinkrailCatalog.status, d.skillsSh.status, d.awesomeOpencode.status], ['absent', 'ok', 'ok', 'absent', 'ok']);
  assert.equal(d.piGallery.version, '0.5.1');
  assert.equal(d.awesomeOpencode.stars, 2);
  assert.deepEqual(directoryCodes(report), ['directory-claude-missing', 'directory-skills-sh-absent', 'directory-awesome-opencode-ineligible']);
  assert.match(d.findings[2].message, /2 stars.*25/);
  assert.deepEqual(d.problems, []);
  // post-release.yml counts `.findings[]` and the exit code: neither may see a directory.
  assert.ok(report.findings.every(f => !f.code.startsWith('directory-')));
  assert.equal(exitCodeFor(report), 0);
  const summary = renderSummary(report);
  assert.match(summary, /### Directories \(informational\)/);
  assert.match(summary, /directory-claude-missing/);
});

test('the Anthropic distribution is ok only when the branch and the dereferenced tag name one commit', async () => {
  const same = await runSweep(directoryOptions({
    [dir('claude:branch-shape').url]: dir('claude:branch-shape'),
    [dir('claude:tag-shape').url]: dir('claude:tag-shape'),
    [dir('claude:annotated-shape').url]: dir('claude:annotated-shape'),
  }).args);
  assert.equal(same.directories.claudeDistribution.status, 'ok');
  assert.equal(same.directories.claudeDistribution.branchCommit, same.directories.claudeDistribution.tagCommit);
  assert.deepEqual(directoryCodes(same).filter(code => code.startsWith('directory-claude')), []);

  const moved = clone(dir('claude:branch-shape'));
  (moved.body as { object: { sha: string } }).object.sha = 'a'.repeat(40);
  const differs = await runSweep(directoryOptions({
    [moved.url]: moved, [dir('claude:tag-shape').url]: dir('claude:tag-shape'), [dir('claude:annotated-shape').url]: dir('claude:annotated-shape'),
  }).args);
  assert.equal(differs.directories.claudeDistribution.status, 'ok');
  assert.ok(directoryCodes(differs).includes('directory-claude-branch-differs'));

  const branchOnly = await runSweep(directoryOptions({ [dir('claude:branch-shape').url]: dir('claude:branch-shape') }).args);
  assert.equal(branchOnly.directories.claudeDistribution.status, 'absent');
  assert.match(branchOnly.directories.claudeDistribution.detail ?? '', /tag claude-plugin\/v0\.5\.1 does not exist/);
  assert.ok(directoryCodes(branchOnly).includes('directory-claude-missing'));

  const lightweight = await runSweep(directoryOptions({
    [dir('claude:branch-shape').url]: dir('claude:branch-shape'),
    [dir('claude:tag-shape').url]: answer(200, { object: { sha: dir('claude:branch-shape').body && (dir('claude:branch-shape').body as { object: { sha: string } }).object.sha, type: 'commit' } }),
  }).args);
  assert.equal(lightweight.directories.claudeDistribution.status, 'ok', 'a lightweight tag names the commit directly');
});

test('each directory endpoint has its own unreachable and unexpected outcome, and none changes the exit code', async () => {
  const cases: [Exclude<keyof Report['directories'], 'findings' | 'problems'>, string, Handler, string][] = [
    ['claudeDistribution', dir('claude:branch').url, answer(200, { object: { type: 'commit' } }), 'unexpected'],
    ['claudeDistribution', dir('claude:tag').url, answer(500, {}), 'unreachable'],
    ['piGallery', dir('pi:page').url, { ...dir('pi:page'), text: '<html>redesigned</html>' }, 'unexpected'],
    ['piGallery', dir('pi:page').url, { ...dir('pi:page'), text: dir('pi:page').text!.replace('<code>0.5.1</code>', '<code>1.0<b></code>') }, 'unexpected'],
    ['piGallery', dir('pi:page').url, new Error('socket hang up'), 'unreachable'],
    ['thinkrailCatalog', dir('thinkrail:catalog').url, answer(200, { extensions: 'none' }), 'unexpected'],
    ['thinkrailCatalog', dir('thinkrail:catalog').url, answer(404, {}), 'unexpected'],
    ['thinkrailCatalog', dir('thinkrail:catalog').url, answer(503, {}), 'unreachable'],
    ['skillsSh', dir('skills:empty').url, answer(200, { skills: [{ name: 'x' }] }), 'unexpected'],
    ['skillsSh', dir('skills:empty').url, answer(200, { results: [] }), 'unexpected'],
    ['skillsSh', dir('skills:empty').url, new Error('timeout'), 'unreachable'],
    ['awesomeOpencode', REPO_API, answer(200, { stargazers_count: '2' }), 'unexpected'],
    ['awesomeOpencode', REPO_API, answer(404, { message: 'Not Found' }), 'unexpected'],
    ['awesomeOpencode', REPO_API, answer(403, { message: 'rate limit' }), 'unreachable'],
  ];
  for (const [channel, url, handler, status] of cases) {
    const report = await runSweep(directoryOptions({ [url]: handler }).args);
    assert.equal(report.directories[channel].status, status, `${channel} ${url}`);
    assert.equal(report.directories.problems.filter(p => p.channel === channel).length, 1, channel);
    assert.deepEqual(report.problems, [], 'a directory never becomes a channel problem');
    assert.equal(exitCodeFor(report), 0, channel);
  }
});

test('Pi, ThinkRail, skills.sh and Awesome OpenCode findings follow their data', async () => {
  const stale = { ...dir('pi:page'), text: dir('pi:page').text!.replace('0.5.1', '0.5.0') };
  const thinkrail = clone(dir('thinkrail:catalog'));
  (thinkrail.body as { extensions: { name: string; version: string }[] }).extensions[1].version = '0.4.0';
  const missingPage = { ...dir('pi:page'), status: 404, text: '<html>Not found</html>' };
  const behind = await runSweep(directoryOptions({ [stale.url]: stale, [thinkrail.url]: thinkrail }).args);
  assert.ok(directoryCodes(behind).includes('directory-pi-version'));
  assert.ok(directoryCodes(behind).includes('directory-thinkrail-version'));
  assert.match(behind.directories.findings.find(f => f.code === 'directory-pi-version')!.message, /shows 0\.5\.0.*0\.5\.1/);
  const gone = await runSweep(directoryOptions({ [missingPage.url]: missingPage, [thinkrail.url]: answer(200, { extensions: [{ name: 'other' }] }) }).args);
  assert.equal(gone.directories.piGallery.status, 'absent');
  assert.ok(directoryCodes(gone).includes('directory-pi-absent') && directoryCodes(gone).includes('directory-thinkrail-absent'));

  const hit = await runSweep(directoryOptions({ [dir('skills:hit-shape').url]: dir('skills:hit-shape') }).args);
  assert.equal(hit.directories.skillsSh.status, 'ok');
  assert.equal(hit.directories.skillsSh.skills, 1);
  assert.ok(!directoryCodes(hit).includes('directory-skills-sh-absent'));
  const other = await runSweep(directoryOptions({ [dir('skills:hit-shape').url]: answer(200, { skills: [{ source: 'someone/else' }] }) }).args);
  assert.equal(other.directories.skillsSh.status, 'absent');

  const starred = await runSweep(directoryOptions({ [REPO_API]: answer(200, { stargazers_count: 25 }) }).args);
  assert.ok(!directoryCodes(starred).includes('directory-awesome-opencode-ineligible'), '25 stars meet the threshold');
});

test('every directory endpoint down still leaves the exit code, the channel problems and the drift findings untouched', async () => {
  const urls = ['claude:branch', 'claude:tag', 'pi:page', 'thinkrail:catalog', 'skills:empty', 'github:repo'].map(label => dir(label).url);
  const baseline = await runSweep(directoryOptions().args);
  const down = await runSweep(directoryOptions(Object.fromEntries(urls.map(url => [url, new Error('offline')]))).args);
  assert.equal(down.directories.problems.length, 5);
  assert.equal(exitCodeFor(down), exitCodeFor(baseline));
  assert.deepEqual(down.findings, baseline.findings);
  assert.deepEqual(down.problems, baseline.problems);
  assert.match(renderSummary(down), /### Directories \(informational\)[\s\S]*unreachable/);
});

test('the directory requests are plain GETs, and the token reaches api.github.com only', async () => {
  const { remote, args } = directoryOptions();
  await runSweep({ ...args, githubToken: 'test-token' });
  const directoryCalls = remote.calls.filter(call => /pi\.dev|thinkrail|skills\.sh|git\/ref|spec-torque$/.test(call.url));
  assert.ok(directoryCalls.length >= 5);
  for (const call of directoryCalls) {
    assert.equal(call.method, 'GET');
    assert.equal(call.headers.has('authorization'), new URL(call.url).hostname === 'api.github.com', call.url);
  }
});
