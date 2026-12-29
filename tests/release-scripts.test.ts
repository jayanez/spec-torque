import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync, zipSync } from 'fflate';
import { readArtifact, readTar } from '../scripts/release/archive.mjs';
import { escapeRegExp, parseArgs } from '../scripts/release/cli.mjs';
import { artifactKey, delta, isRuntimePath } from '../scripts/release/delta.mjs';
import { dateChangelog, isDate, issueBody } from '../scripts/release/prepare.mjs';
import { globToRegExp, loadSurfaces, planFor, versionOnly } from '../scripts/release/qualification-plan.mjs';
import { CAPTURES, DESCRIBED, evaluate, type ReadinessInput } from '../scripts/release/readiness.mjs';
import { directoryRows, isNotFound, openRows, phase } from '../scripts/release/status.mjs';
import { addDays, formatTime, measurementRows, parseSums, verify, writeRows } from '../scripts/release/verify-published.mjs';

const bytes = (text: string) => new TextEncoder().encode(text);

/** A ustar archive of regular files, enough for the reader under test. */
function tar(files: Record<string, string>) {
  const blocks: Uint8Array[] = [];
  for (const [name, content] of Object.entries(files)) {
    const header = new Uint8Array(512);
    header.set(bytes(name), 0);
    header.set(bytes(content.length.toString(8).padStart(11, '0')), 124);
    header[156] = 48;
    const body = new Uint8Array(Math.ceil(content.length / 512) * 512);
    body.set(bytes(content));
    blocks.push(header, body);
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const block of blocks) { out.set(block, offset); offset += block.length; }
  return out;
}

async function artifacts(files: Record<string, Record<string, string>>) {
  const dir = await mkdtemp(join(tmpdir(), 'release-delta-'));
  for (const [name, content] of Object.entries(files)) {
    const data = name.endsWith('.tgz')
      ? gzipSync(tar(content))
      : zipSync(Object.fromEntries(Object.entries(content).map(([k, v]) => [k, bytes(v)])));
    await writeFile(join(dir, name), data);
  }
  return dir;
}

test('argument parsing separates flags, valued options and positionals', () => {
  const { positional, flags, values } = parseArgs(['0.6.0', '--json', '--date', '2027-01-02'], ['date']);
  assert.deepEqual(positional, ['0.6.0']);
  assert.ok(flags.has('json'));
  assert.equal(values.date, '2027-01-02');
  assert.throws(() => parseArgs(['--date'], ['date']), /needs a value/u);
  assert.ok(new RegExp(`^${escapeRegExp('0.6.0+(x)')}$`, 'u').test('0.6.0+(x)'));
  assert.ok(!new RegExp(`^${escapeRegExp('0.6.0')}$`, 'u').test('0x6y0'), 'dots match only dots');
});

test('archives are read without extraction, tar and zip alike', async () => {
  const files = readTar(tar({ 'package/a.js': 'x', 'package/README.md': 'y' }));
  assert.deepEqual([...files.keys()], ['package/a.js', 'package/README.md']);
  const dir = await artifacts({ 'p-1.0.0.zip': { 'dist/a.js': '1', 'docs/': '' } });
  try {
    assert.deepEqual([...(await readArtifact(join(dir, 'p-1.0.0.zip'))).keys()], ['dist/a.js']);
  } finally { await rm(dir, { recursive: true }); }
});

test('delta pairs artifacts across versions and separates runtime from documentation', async () => {
  assert.equal(artifactKey('spectorque-claude-0.5.0.tgz'), artifactKey('spectorque-claude-0.6.0.tgz'));
  assert.ok(isRuntimePath('package/dist/cli.js') && isRuntimePath('web-dist/index.html') && !isRuntimePath('package/README.md'));
  // Manifests, hooks, MCP configuration and agent instructions change what runs; only notices, docs and images do not.
  for (const path of ['package/package.json', 'hooks/hooks.json', '.mcp.json', '.claude-plugin/plugin.json', 'skills/review/SKILL.md', 'speckit.spectorque.review.md', 'package/unknown.bin']) {
    assert.ok(isRuntimePath(path), `${path} is runtime`);
  }
  for (const path of ['LICENSE', 'THIRD_PARTY_NOTICES', 'package/CHANGELOG.md', 'docs/guide.md', 'assets/icon.png']) assert.ok(!isRuntimePath(path), `${path} is documentation`);
  const base = await artifacts({ 'spectorque-0.5.0.tgz': { 'package/dist/cli.js': 'a', 'package/README.md': 'old' }, 'x-0.5.0.zip': { 'runtime/m.mjs': 'm' } });
  const docs = await artifacts({ 'spectorque-0.6.0.tgz': { 'package/dist/cli.js': 'a', 'package/README.md': 'new' }, 'x-0.6.0.zip': { 'runtime/m.mjs': 'm' } });
  const code = await artifacts({ 'spectorque-0.6.0.tgz': { 'package/dist/cli.js': 'b', 'package/README.md': 'old' }, 'x-0.6.0.zip': { 'runtime/m.mjs': 'm' } });
  try {
    const onlyDocs = await delta(base, docs);
    assert.equal(onlyDocs.runtimeChanged, false);
    assert.deepEqual(onlyDocs.artifacts.find(a => a.artifact === 'spectorque-0.6.0.tgz')!.files, [{ path: 'package/README.md', change: 'changed', kind: 'other' }]);
    assert.equal(onlyDocs.artifacts.find(a => a.artifact === 'x-0.6.0.zip')!.status, 'identical');
    assert.equal((await delta(base, code)).runtimeChanged, true);
    const added = await artifacts({ 'spectorque-0.6.0.tgz': { 'package/dist/cli.js': 'a', 'package/README.md': 'old' }, 'x-0.6.0.zip': { 'runtime/m.mjs': 'm' }, 'speckit-0.6.0.zip': { 'README.md': 'docs only' } });
    try {
      const result = await delta(base, added);
      assert.equal(result.runtimeChanged, false, 'a new docs-only artifact is not a runtime change');
      assert.deepEqual(result.artifacts.find(a => a.status === 'added')!.files, [{ path: 'README.md', change: 'added', kind: 'other' }]);
    } finally { await rm(added, { recursive: true }); }
    const manifest = await artifacts({ 'spectorque-0.6.0.tgz': { 'package/dist/cli.js': 'a', 'package/README.md': 'old', 'package/package.json': '{}' }, 'x-0.6.0.zip': { 'runtime/m.mjs': 'm' } });
    try { assert.equal((await delta(base, manifest)).runtimeChanged, true, 'a new package.json is a runtime change'); } finally { await rm(manifest, { recursive: true }); }
    const twice = await artifacts({ 'spectorque-0.9.0.tgz': { 'a.js': 'a' }, 'spectorque-0.10.0.tgz': { 'a.js': 'b' } });
    try { await assert.rejects(delta(base, twice), /two builds of the same artifact/u); } finally { await rm(twice, { recursive: true }); }
  } finally { for (const dir of [base, docs, code]) await rm(dir, { recursive: true }); }
});

test('the surface map names real workflows and every pattern matches a tracked file', async () => {
  const surfaces = await loadSurfaces();
  const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split(/\r?\n/u).filter(Boolean);
  for (const surface of surfaces) {
    for (const workflow of surface.workflows) assert.ok(existsSync(`.github/workflows/${workflow}`), `${surface.id}: ${workflow} exists`);
    for (const pattern of surface.paths) assert.ok(tracked.some(file => globToRegExp(pattern).test(file)), `${surface.id}: ${pattern} matches a tracked file`);
  }
});

test('a version bump alone is not a change for the qualification plan', () => {
  const bump = 'diff --git a/x/package.json b/x/package.json\n--- a/x/package.json\n+++ b/x/package.json\n@@ -3 +3 @@\n-  "version": "0.5.0",\n+  "version": "0.5.1",\n';
  assert.equal(versionOnly(bump), true);
  assert.equal(versionOnly(bump + '@@ -9 +9 @@\n-    "dep": "^1.0.0"\n+    "dep": "^2.0.0"\n'), false, 'a dependency change is a change');
  assert.equal(versionOnly(''), false, 'no diff is not a version-only diff');
  assert.deepEqual(planFor(['integrations/pi/README.md', 'integrations/pi/LICENSE'], [{ id: 'pi', title: 'Pi', paths: ['integrations/pi/**'], workflows: ['qualify-pi.yml'], interactive: [{ id: 'thinkrail', title: 'ThinkRail', record: 'doc' }] }]).interactive, [], 'package documentation asks for no interactive row');
});

test('the qualification plan asks only for surfaces whose files changed', () => {
  assert.ok(globToRegExp('src/web/**').test('src/web/a/b.tsx'));
  assert.ok(!globToRegExp('scripts/package-*.mjs').test('scripts/release/x.mjs'));
  const surfaces = [
    { id: 'web', title: 'Web', paths: ['src/web/**'], workflows: ['qualify-vscode.yml'], interactive: [{ id: 'voiceover', title: 'VoiceOver', record: 'doc' }] },
    { id: 'pi', title: 'Pi', paths: ['integrations/pi/**', 'skills/**'], workflows: ['qualify-pi.yml'], interactive: [] },
    { id: 'claude', title: 'Claude', paths: ['skills/**'], workflows: ['qualify-claude.yml', 'qualify-pi.yml'], interactive: [{ id: 'desktop', title: 'Desktop', record: 'log' }] },
  ];
  assert.deepEqual(planFor(['README.md', 'docs/a.md', 'tests/x.test.ts'], surfaces), { surfaces: [], workflows: [], interactive: [], unmatched: [] });
  assert.deepEqual(planFor(['scripts/build.mjs', 'src/web/x.ts'], surfaces).unmatched, ['scripts/build.mjs'], 'a shipped file no surface covers is reported');
  const testOnly = planFor(['integrations/pi/tests/host.ts'], surfaces);
  assert.deepEqual(testOnly.workflows, ['qualify-pi.yml'], 'a test-only change still runs the surface workflows');
  assert.deepEqual(planFor(['src/web/tests/x.ts', 'integrations/vscode/tests/host.ts'], [{ ...surfaces[0], paths: ['src/web/**', 'integrations/vscode/**'] }]).interactive.map(r => r.id), ['voiceover'], 'src/web is shipped, so its row stays');
  assert.deepEqual(planFor(['integrations/vscode/tests/host.ts'], [{ ...surfaces[0], paths: ['integrations/vscode/**'] }]).interactive, [], 'a test-only change asks for no interactive row');
  const plan = planFor(['skills/a/SKILL.md'], surfaces);
  assert.deepEqual(plan.workflows, ['qualify-claude.yml', 'qualify-pi.yml']);
  assert.deepEqual(plan.interactive.map(r => r.id), ['desktop']);
});

test('the Claude walkthrough pane reader belongs to the Claude surface and asks for no interactive row', async () => {
  const plan = planFor(['scripts/pane-field.mjs', 'scripts/pane-field.d.mts'], await loadSurfaces());
  assert.deepEqual(plan.unmatched, []);
  assert.deepEqual(plan.surfaces.map(s => s.id), ['claude']);
  assert.ok(plan.workflows.includes('qualify-claude.yml'));
  assert.deepEqual(plan.interactive, [], 'no artifact ships or runs it');
});

const ready: ReadinessInput = {
  version: '0.6.0',
  readme: "# X\r\n## What's new in 0.6.0\r\n",
  changelog: '# Changelog\r\n\r\n## 0.6.0 — 2027-01-10\r\n',
  compatibility: '## 0.6.0 candidate qualification\n',
  today: '2027-01-12',
  released: '0.6.0',
  versionCopies: [{ path: 'server.json', value: '0.6.0' }],
  releasedCopies: [{ path: 'CITATION.cff', field: 'version', value: '0.6.0' }, { path: 'CITATION.cff', field: 'date', value: '2027-01-10' }],
  pins: [{ file: 'README.md', sha: 'a'.repeat(40), path: 'docs/assets/x.png', exists: true, current: true as boolean | null }],
  docs: { stale: [], texts: [{ path: 'docs/a.md', content: 'The 0.5.0 candidate. ThinkRail gallery candidate.' }] },
  captures: { stale: [] },
};
const failing = (input: ReadinessInput) => evaluate(input).filter(c => !c.ok).map(c => `${c.level}:${c.id}`);

test('readiness passes a coherent tree, CRLF checkouts included', () => {
  assert.deepEqual(failing(ready), []);
});

test('readiness reproduces each late fix of 0.5.0', () => {
  assert.deepEqual(failing({ ...ready, readme: "## What's new in 0.5.0\n" }), ['error:readme-whats-new']);
  assert.deepEqual(failing({ ...ready, changelog: '## 0.6.0 — Unreleased\n' }), ['error:changelog-dated', 'error:released-catalogs']);
  assert.deepEqual(failing({ ...ready, today: '2027-01-09' }), ['error:changelog-dated']);
  assert.deepEqual(failing({ ...ready, releasedCopies: [{ path: '.agents/plugins/marketplace.json', field: 'version', value: '0.5.0' }] }), ['error:released-catalogs']);
  assert.deepEqual(failing({ ...ready, versionCopies: [{ path: 'integrations/pi/package.json', value: '0.5.0' }] }), ['error:version-copies']);
  assert.deepEqual(failing({ ...ready, compatibility: '## 0.5.0\n' }), ['warning:compatibility-row']);
  assert.deepEqual(failing({ ...ready, compatibility: '## 10.6.0\n## 0.6.01\n' }), ['warning:compatibility-row'], 'only the exact version counts');
  assert.deepEqual(failing({ ...ready, pins: [{ ...ready.pins[0], current: false, removed: true }] }), ['warning:pinned-images-current']);
  assert.deepEqual(failing({ ...ready, pins: [{ ...ready.pins[0], exists: false, current: null }] }), ['error:pinned-images-exist']);
  assert.deepEqual(failing({ ...ready, pins: [{ ...ready.pins[0], current: false }] }), ['warning:pinned-images-current']);
  assert.deepEqual(failing({ ...ready, pins: [{ ...ready.pins[0], file: 'docs/compatibility.md', current: false }] }), [], 'qualification records keep their pins');
  assert.deepEqual(failing({ ...ready, captures: { stale: ['docs/assets/workbench/analyze.jpg'] } }), ['warning:captures-fresh']);
});

test('readiness asks for a review of texts older than the product, and for pinned README images', () => {
  assert.deepEqual(failing({ ...ready, docs: { ...ready.docs, stale: [{ path: 'README.md', commits: ['abc1234'] }] } }), ['warning:docs-fresh']);
  assert.deepEqual(failing({ ...ready, readme: `${ready.readme}[![Analyze](docs/assets/workbench/analyze.jpg)](docs/assets/workbench/analyze.jpg)\n` }), ['error:readme-images-pinned']);
  assert.deepEqual(failing({ ...ready, readme: `${ready.readme}<img src="docs/assets/brand/icon-128.png" width="72">\n` }), ['error:readme-images-pinned']);
  for (const content of ['## Workbench 0.6.0 candidate', 'the installed 0.6.0\ncandidate', 'the candidate for 0.6.0', 'Esta guía corresponde al candidato\ninstalado de 0.6.0.', 'la versión candidata 0.6.0'])
    assert.deepEqual(failing({ ...ready, docs: { stale: [], texts: [{ path: 'docs/a.md', content }] } }), ['error:candidate-wording']);
  assert.deepEqual(failing({ ...ready, docs: { stale: [], texts: [{ path: 'docs/a.md', content: 'The 10.6.0 candidate. Another candidate. 0.6.0 adds sources.' }] } }), []);
  // A renamed file would silence its text or capture for good.
  const assets = execFileSync('git', ['ls-files', '--', 'docs/assets'], { encoding: 'utf8' }).split('\n');
  for (const [pattern, sources] of CAPTURES) {
    assert.ok(assets.some(path => pattern.test(path)), `${pattern} matches a capture`);
    assert.deepEqual(sources.filter(path => !existsSync(path)), []);
  }
  const paths = Object.entries(DESCRIBED).flatMap(([path, sources]) => [path, ...sources]).filter(path => !path.startsWith(':(') && !path.includes('*'));
  assert.deepEqual(paths.filter(path => !existsSync(path)), []);
});

test('publication checks compare every asset and tarball with SHA256SUMS', async () => {
  const tgz = bytes('tarball');
  const { createHash } = await import('node:crypto');
  const hex = createHash('sha256').update(tgz).digest('hex');
  assert.deepEqual([...parseSums(`${hex}  spectorque-0.6.0.tgz\r\n`)], [['spectorque-0.6.0.tgz', hex]]);
  const integrity = `sha512-${createHash('sha512').update(tgz).digest('base64')}`;
  const names = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'];
  const sums = names.map(n => `${hex}  ${n}-0.6.0.tgz`).join('\n');
  const at = '2027-01-12T10:00:00Z';
  const routes = (latest: string): Record<string, unknown> => ({
    'https://api.github.com/repos/jayanez/spec-torque/releases/tags/v0.6.0': {
      draft: false, prerelease: false, published_at: at,
      assets: [{ name: 'SHA256SUMS', browser_download_url: 'sums' }, ...names.map(n => ({ name: `${n}-0.6.0.tgz`, browser_download_url: 'tgz' }))],
    },
    sums: sums, tgz,
    ...Object.fromEntries(names.map(n => [`https://registry.npmjs.org/${n}`, { 'dist-tags': { latest }, versions: { '0.6.0': { dist: { integrity } } }, time: { '0.6.0': at } }])),
    'https://open-vsx.org/api/jayanez/spectorque/0.6.0': { version: '0.6.0', timestamp: at },
    'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery': { results: [{ extensions: [{ versions: [{ version: '0.6.0', lastUpdated: at, properties: [] }] }] }] },
    'https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque': { servers: [{ server: { name: 'io.github.jayanez/spectorque', version: '0.6.0' }, _meta: { 'io.modelcontextprotocol.registry/official': { publishedAt: at } } }] },
  });
  const fake = (table: Record<string, unknown>) => (async (url: string) => {
    const body = table[url];
    if (body === undefined) return new Response('missing', { status: 404 });
    return new Response(body instanceof Uint8Array ? Buffer.from(body) : typeof body === 'string' ? body : JSON.stringify(body));
  }) as typeof fetch;
  const good = await verify('0.6.0', { fetch: fake(routes('0.6.0')), token: '' });
  assert.ok(good.ok, JSON.stringify(good.checks.filter(c => !c.ok)));
  const stale = await verify('0.6.0', { fetch: fake(routes('0.5.0')), token: '' });
  assert.deepEqual(stale.checks.filter(c => !c.ok).map(c => c.id), names.map(n => `npm:${n}`));
  const failed = async (table: Record<string, unknown>) => (await verify('0.6.0', { fetch: fake(table), token: '' })).checks.filter(c => !c.ok).map(c => `${c.id}: ${c.detail}`);
  const release = routes('0.6.0')['https://api.github.com/repos/jayanez/spec-torque/releases/tags/v0.6.0'] as { assets: { name: string; browser_download_url: string }[] };
  assert.match((await failed({ ...routes('0.6.0'), sums: '' })).join(), /github-release: SHA256SUMS lists no assets/u);
  assert.match((await failed({ ...routes('0.6.0'), 'https://api.github.com/repos/jayanez/spec-torque/releases/tags/v0.6.0': { ...release, assets: [...release.assets, { name: 'extra.zip', browser_download_url: 'tgz' }] } })).join(), /extra\.zip is not in SHA256SUMS/u);
  assert.match((await failed({ ...routes('0.6.0'), tgz: bytes('tampered') })).join(), /digest differs/u);
  const paged = { ...routes('0.6.0'),
    'https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque': { servers: [{ server: { name: 'io.github.jayanez/spectorque', version: '0.5.0' } }], metadata: { nextCursor: 'n 2' } },
    'https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque&cursor=n%202': (routes('0.6.0') as Record<string, unknown>)['https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque'] };
  assert.deepEqual(await failed(paged), [], 'the MCP Registry entry on a later page is found');

  const rows = measurementRows(good);
  assert.deepEqual(rows.map(r => r.surface), ['npm packages', 'VS Code Marketplace', 'Open VSX', 'MCP Registry', 'Pi package directory']);
  assert.equal(addDays(at, 7), '2027-01-19');
  assert.match(formatTime(at), /^2027-01-12 11:00:00 (CET|GMT\+1) \/ 10:00:00Z$/u);
});

test('measurement rows update this version, fill Pending and keep earlier releases', () => {
  const table = [
    '| Surface | Listing/version | Published at | Publication observation | +7 days | +30 days |',
    '|---|---|---|---|---|---|',
    '| npm packages | 0.5.0: old | 2026-12-15 | Done | a | b |',
    '| Open VSX | Pending | Pending | Pending | Pending | Pending |',
    '| MCP Registry | `io` 0.6.0 | stale | Pending | c | d |',
  ].join('\r\n');
  const out = writeRows(table, [
    { surface: 'npm packages', cells: ['0.6.0', 't', 'Pending', 'x', 'y'] },
    { surface: 'Open VSX', cells: ['0.6.0', 't', 'Pending', 'x', 'y'] },
    { surface: 'MCP Registry', cells: ['`io` 0.6.0', 't', 'Pending', 'x', 'y'] },
  ], '0.6.0');
  assert.ok(!/[^\r]\n/u.test(out), 'CRLF line endings are kept');
  assert.deepEqual(out.split('\r\n').slice(2), [
    '| npm packages | 0.5.0: old | 2026-12-15 | Done | a | b |',
    '| npm packages | 0.6.0 | t | Pending | x | y |',
    '| Open VSX | 0.6.0 | t | Pending | x | y |',
    '| MCP Registry | `io` 0.6.0 | t | Pending | x | y |',
  ]);
  assert.throws(() => writeRows(table, [{ surface: 'Nowhere', cells: [] }], '0.6.0'), /no "Nowhere" row/u);
});

test('a later direct check for the same surface cannot receive a release row', () => {
  const schedule = [
    '| Surface | Listing/version | Published at | Publication observation | +7 days | +30 days |',
    '|---|---|---|---|---|---|',
    '| Open VSX | 0.5.5 | 2026-12-20 | Pending | 2026-12-27 | 2027-01-19 |',
  ].join('\n');
  const evidence = [
    '', '', '## Direct checks', '',
    '| Surface | CET / UTC | Evidence |',
    '|---|---|---|',
    '| Open VSX | 23:12 / 22:12 | 0.5.5 |',
  ].join('\n');
  const rows = [{ surface: 'Open VSX', cells: ['0.6.0', 't', 'Pending', 'x', 'y'] }];
  const out = writeRows(schedule + evidence, rows, '0.6.0');
  assert.equal(out, schedule + '\n| Open VSX | 0.6.0 | t | Pending | x | y |' + evidence);
  assert.equal(writeRows(out, rows, '0.6.0'), out);
  assert.throws(() => writeRows(evidence, rows, '0.6.0'), /no listing schedule table/u);
});

test('status names the phase and who acts next', () => {
  const base = { version: '0.6.0', branch: true, pr: { state: 'OPEN', url: 'pr' }, candidate: { status: 'completed', conclusion: 'success', url: 'run' }, tag: false, releaseRun: null, releaseWaiting: false, release: null, postRelease: null, issue: { state: 'OPEN', url: 'issue', body: '- [x] done', labels: [] } };
  const at = (overrides: object) => { const p = phase({ ...base, ...overrides }); return `${p.phase}/${p.who}`; };
  assert.equal(at({ branch: false, pr: null }), 'prepare/Any operator');
  assert.equal(at({ candidate: { status: 'in_progress' } }), 'candidate/Automation');
  assert.equal(at({ candidate: { status: 'completed', conclusion: 'failure', url: 'run' } }), 'candidate/Any operator');
  assert.equal(at({ issue: { ...base.issue, body: '## Phases\n- [ ] publish\n\n## Qualification\n- [ ] Desktop row' } }), 'qualify/Owner');
  assert.equal(at({ issue: { ...base.issue, body: '## Phases\n- [ ] publish\n- [ ] verify' } }), 'approve/Owner', 'phase checkboxes are not qualification rows');
  assert.equal(openRows('## Qualification\r\n- [ ] a\r\n- [x] b\r\n## Notes\r\n- [ ] c'), 1);
  assert.ok(isNotFound({ stderr: 'release not found' }) && isNotFound({ message: 'gh: Not Found (HTTP 404)' }));
  assert.ok(!isNotFound({ stderr: 'HTTP 401: Bad credentials' }) && !isNotFound({ message: 'error connecting to api.github.com' }));
  assert.equal(at({}), 'approve/Owner');
  assert.equal(at({ pr: { state: 'MERGED' } }), 'publish/Automation');
  assert.equal(at({ pr: { state: 'CLOSED', url: 'pr' } }), 'prepare/Any operator');
  assert.equal(at({ tag: true, releaseWaiting: true, releaseRun: { url: 'r', status: 'waiting' } }), 'publish/Owner');
  assert.equal(at({ tag: true, release: { url: 'x' } }), 'verify/Automation');
  assert.equal(at({ tag: true, release: { url: 'x' }, issue: { ...base.issue, labels: [{ name: 'release-blocked' }] } }), 'verify/Any operator');
  assert.equal(at({ tag: true, release: { url: 'x' }, issue: { ...base.issue, state: 'CLOSED' } }), 'follow-up/Automation');
});

test('status reads the per-release directories issue in the follow-up phase', () => {
  const released = { version: '0.6.0', branch: true, pr: { state: 'MERGED', url: 'pr' }, candidate: null, tag: true, releaseRun: null, releaseWaiting: false, release: { url: 'x' }, postRelease: null, issue: { state: 'CLOSED', url: 'issue', body: '', labels: [] } };
  const withDirectories = (body: string | null | undefined) => phase({ ...released, directories: { number: 9, state: 'OPEN', url: 'https://example.test/9', title: 'directories: v0.6.0', body } });
  assert.deepEqual(withDirectories('- [ ] Anthropic scan\n- [x] OpenAI upload\n  - [ ] Submit'), { phase: 'follow-up', who: 'Owner', next: '2 directory step(s) open in https://example.test/9. listing-reminders.yml opens the +7 and +30 day measurement issues.' });
  assert.deepEqual(withDirectories('- [x] Anthropic scan\n- [x] OpenAI upload'), { phase: 'follow-up', who: 'Automation', next: 'Released; directory steps done. listing-reminders.yml opens the +7 and +30 day measurement issues.' });
  // A closed issue is done whatever its boxes say.
  const closed = phase({ ...released, directories: { number: 9, state: 'CLOSED', url: 'u', title: 'directories: v0.6.0', body: '- [ ] left open' } });
  assert.deepEqual([closed.who, closed.next], ['Automation', 'Released; directory steps done. listing-reminders.yml opens the +7 and +30 day measurement issues.']);
  assert.equal(directoryRows({ state: 'CLOSED', body: '- [ ] a' }), 0);
  assert.equal(withDirectories('- [x] a').phase, 'follow-up');
  assert.match(withDirectories(null).next, /^Released; directory steps done\./u, 'an issue with no boxes has no open step');
  // No issue (older releases, or post-release.yml has not opened it yet): the existing text stays.
  assert.match(phase({ ...released, directories: null }).next, /^Released\. listing-reminders\.yml opens the \+7 and \+30 day measurement issues\.$/u);
  assert.match(phase(released).next, /^Released\. listing-reminders/u);
  assert.equal(directoryRows(null), null);
  assert.equal(directoryRows({ body: '- [ ] a\r\n- [ ] b\r\n- [x] c' }), 2);
  // While the release is still verifying, the directories issue does not change the phase.
  assert.equal(phase({ ...released, issue: { ...released.issue, state: 'OPEN' }, directories: { url: 'u', body: '- [ ] a' } }).phase, 'verify');
});

test('prepare dates the unreleased section and lists the qualification rows', () => {
  assert.equal(dateChangelog('# C\r\n\r\n## 0.6.0 — Unreleased\r\n', '0.6.0', '2027-01-10'), '# C\r\n\r\n## 0.6.0 — 2027-01-10\r\n');
  assert.equal(dateChangelog('## 0.6.0\n', '0.6.0', '2027-01-10'), '## 0.6.0 — 2027-01-10\n');
  assert.throws(() => dateChangelog('## 0.5.0 — 2026-12-15\n', '0.6.0', '2027-01-10'), /needs a "## 0.6.0 — Unreleased"/u);
  assert.ok(isDate('2027-02-28') && !isDate('2027-02-30') && !isDate('2026-13-45') && !isDate('27-1-1'));
  const body = issueBody('0.6.0', { base: 'v0.5.0', changed: 3, surfaces: [], workflows: [], unmatched: [], interactive: [{ id: 'desktop', title: 'Desktop', record: 'log', surface: 'claude' }] }, 'v0.5.0');
  assert.match(body, /- \[ \] Desktop \(`desktop`; record in log\)/u);
  assert.match(body, /release:status -- 0\.6\.0/u);
});
