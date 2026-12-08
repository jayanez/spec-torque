import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { exitCodeFor, main, renderSummary, runSweep, type Report } from '../scripts/channels-sweep.mjs';

// Live responses recorded on 2026-12-08 from every endpoint the sweep reads, trimmed to the fields it uses.
// "-shape" entries record a listing this project does not have yet (a stable Marketplace version, a published
// Open VSX extension) so the positive paths run against real response shapes.
type Recorded = { method: string; url: string; status: number; body: unknown };
const recorded = JSON.parse(await readFile(new URL('./fixtures/channels/recorded.json', import.meta.url), 'utf8')).responses as Record<string, Recorded>;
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
    return new Response(JSON.stringify(entry.body), { status: entry.status, headers: { 'content-type': 'application/json' } });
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
  assert.deepEqual(codes(report).filter(code => code.startsWith('openvsx')), ['openvsx-no-stable-listing', 'openvsx-namespace-unverified']);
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
  assert.equal(remote.calls.filter(c => new URL(c.url).hostname === 'api.github.com').length, 2);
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

test('the workflow is read-only: no write permission, secret, token exchange or publishing', async () => {
  const text = await readFile('.github/workflows/channels-sweep.yml', 'utf8');
  assert.match(text, /^permissions:\n {2}contents: read\n/mu);
  assert.equal([...text.matchAll(/^ *permissions:/gmu)].length, 1, 'one workflow-level permissions block, nothing wider per job');
  assert.doesNotMatch(text, /secrets\./u);
  assert.doesNotMatch(text, /id-token|contents: write|issues: write|pull-requests: write|environment:/u);
  assert.doesNotMatch(text, /npm (?:publish|dist-tag)|vsce|ovsx|mcp-publisher|gh (?:issue|release|pr|api)/u);
  assert.match(text, /schedule:\n\s+- cron: '[^']+'/u);
  assert.match(text, /workflow_dispatch:/u);
  const uses = [...text.matchAll(/uses: (\S+)/gu)].map(m => m[1]);
  assert.deepEqual([...new Set(uses)].sort(), ['actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4']);
  assert.match(text, /if: always\(\)/u, 'the summary and the artifact are kept when the sweep fails');
});
