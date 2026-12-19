import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { zipSync } from 'fflate';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import {
  BLOCK_BYTES, BRANCH, HELD_BYTES, MAX_ENTRIES, buildDistribution, checkAnthropicLayout, checkAssetDigests, committedFiles, compareTrees,
  OBSERVATION_COLUMNS, report, checkRemoteUrl, distributionReadme, decide, newerThan, openRepo, publishDistribution, redact, remoteStatus, extractCommitted, git, observationRows, prepareDirectories, prepareRepo, tagFor, writeObservationRows, hasObservation, patchRowKeys, withoutPushUrl, type Result,
} from '../scripts/release/directory-artifacts.mjs';

const bytes = (text: string, size = 0) => new TextEncoder().encode(size ? text.repeat(Math.ceil(size / text.length)).slice(0, size) : text);
const entries = (extra: Record<string, Uint8Array> = {}) => ({
  '.claude-plugin/plugin.json': bytes('{"name":"spectorque","version":"1.2.3"}'),
  'README.md': bytes('readme\n'),
  'skills/spec-review/SKILL.md': bytes('skill\n'),
  'dist/empty.js': bytes(''),
  ...extra,
});

test('the layout check blocks what the portal rejects and only reports what holds a version for review', () => {
  assert.deepEqual(checkAnthropicLayout(entries()), { blocking: [], holds: [], files: 4 });
  const clean = checkAnthropicLayout(entries({ 'dist/cli.js': bytes('x', HELD_BYTES), 'dist/small.js': bytes('x', HELD_BYTES - 1), 'assets/big.png': bytes('x', HELD_BYTES * 4), 'assets/font.woff2': bytes('x', HELD_BYTES * 2) }));
  assert.deepEqual(clean.blocking, []);
  assert.equal(clean.holds.length, 1, 'a non-media file of 256 KiB or more is held; one byte less, images and fonts are not');
  assert.match(clean.holds[0], /^dist\/cli\.js: 256\.0 KiB/u);
  for (const name of ['assets/icon.ico', 'assets/pic.bmp', 'assets/pic.avif']) {
    assert.equal(checkAnthropicLayout(entries({ [name]: bytes('x', HELD_BYTES) })).holds.length, 1, `${name} is not treated as media`);
  }

  for (const [name, extra] of [
    ['.DS_Store', { '.DS_Store': bytes('x') }],
    ['nested system file', { 'assets/Thumbs.db': bytes('x') }],
    ['desktop.ini', { 'desktop.ini': bytes('x') }],
    ['__MACOSX/', { '__MACOSX/._README.md': bytes('x') }],
    ['.gitattributes', { 'dist/.gitattributes': bytes('x') }],
    ['node_modules/', { 'dist/node_modules/pkg/index.js': bytes('x') }],
    ['5 MiB file', { 'assets/huge.png': bytes('x', BLOCK_BYTES) }],
  ] as const) {
    assert.equal(checkAnthropicLayout(entries(extra)).blocking.length, 1, name);
  }
  assert.equal(checkAnthropicLayout(entries({ 'dist/big.js': bytes('x', BLOCK_BYTES - 1) })).blocking.length, 0, 'just under 5 MiB is held, not blocked');
  assert.equal(checkAnthropicLayout(entries({ 'dist/big.js': bytes('x', BLOCK_BYTES - 1) })).holds.length, 1);

  const many = Object.fromEntries(Array.from({ length: 513 }, (_, i) => [`files/${i}.txt`, bytes('x')]));
  assert.deepEqual(checkAnthropicLayout(many).holds, ['more than 512 files (513)']);
  assert.equal(checkAnthropicLayout(Object.fromEntries(Array.from({ length: 512 }, (_, i) => [`files/${i}.txt`, bytes('x')]))).holds.length, 0);
  const tooMany = Object.fromEntries(Array.from({ length: MAX_ENTRIES }, (_, i) => [`f/${i}`, bytes('')]));
  assert.ok(checkAnthropicLayout(tooMany).blocking.some(problem => /10000 entries/u.test(problem)));
});

test('assets are accepted only when SHA256SUMS lists them and the bytes match', () => {
  const data = bytes('zip bytes');
  const digest = createHash('sha256').update(data).digest('hex');
  const assets = new Map([['a.zip', data]]);
  assert.deepEqual(checkAssetDigests(new Map([['a.zip', digest]]), assets, ['a.zip']), { 'a.zip': digest });
  assert.throws(() => checkAssetDigests(new Map(), assets, ['a.zip']), /not listed in SHA256SUMS/u);
  assert.throws(() => checkAssetDigests(new Map([['a.zip', '0'.repeat(64)]]), assets, ['a.zip']), /does not match SHA256SUMS/u);
  assert.throws(() => checkAssetDigests(new Map([['a.zip', digest]]), new Map(), ['a.zip']), /not a release asset/u);
});

test('the idempotence decision: unchanged, tagged tip, new commit, or a failure for a different tree', () => {
  assert.equal(decide({ tag: 'claude-plugin/v1', tagTree: 't1', tipTree: 't1', tree: 't1' }), 'unchanged');
  // An older version after a newer tip: refused, unless its tag already holds the identical tree.
  assert.throws(() => decide({ tipTree: 't2', tree: 't1', version: '1.2.3', tipVersion: '1.2.4' }), /greater version/u);
  assert.throws(() => decide({ tipTree: 't2', tree: 't1', version: '1.2.4', tipVersion: '1.2.4' }), /greater version/u);
  assert.equal(decide({ tipTree: 't2', tree: 't1', version: '1.10.0', tipVersion: '1.9.9' }), 'created', 'versions compare numerically');
  assert.equal(decide({ tag: 'claude-plugin/v1.2.3', tagTree: 't1', tipTree: 't2', tree: 't1', version: '1.2.3', tipVersion: '1.2.4' }), 'unchanged');
  assert.equal(decide({ tipTree: 't1', tree: 't1', version: '1.2.4', tipVersion: '1.2.4' }), 'tagged-tip');
  assert.equal(decide({ tag: 'claude-plugin/v1', tagTree: 't1', tipTree: 't2', tree: 't1' }), 'unchanged', 'a later release moved the tip; the old tag still matches');
  assert.throws(() => decide({ tag: 'claude-plugin/v1', tagTree: 't1', tipTree: 't1', tree: 't2' }), /different tree.*immutable/u);
  assert.equal(decide({ tipTree: 't1', tree: 't1' }), 'tagged-tip');
  assert.equal(decide({ tipTree: 't0', tree: 't1' }), 'created');
  assert.equal(decide({ tree: 't1' }), 'created');
});

const sample = (version: string, extra: Record<string, Uint8Array> = {}) => ({
  version, zip: `spectorque-claude-${version}.zip`, digest: createHash('sha256').update(version).digest('hex'),
  entries: entries({ '.claude-plugin/plugin.json': bytes(`{"version":"${version}"}`), ...extra }), publishedAt: '2026-12-16T10:03:12Z',
});

async function withRepo<T>(body: (repo: string) => Promise<T> | T) {
  const dir = await mkdtemp(join(tmpdir(), 'directory-artifacts-test-'));
  try { return await body(prepareRepo(join(dir, 'work.git'))); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('git plumbing: a deterministic commit and annotated tag, idempotent, and a different tree is refused', async () => {
  await withRepo(async repo => {
    const first = buildDistribution(repo, sample('1.2.3'));
    assert.equal(first.state, 'created');
    assert.equal(first.tag, 'claude-plugin/v1.2.3');
    assert.equal(first.branchParent, undefined);
    assert.equal(git(repo, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), first.commit);
    assert.equal(git(repo, ['cat-file', '-t', 'refs/tags/claude-plugin/v1.2.3']).toString().trim(), 'tag', 'an annotated tag');
    assert.equal(git(repo, ['rev-parse', 'refs/tags/claude-plugin/v1.2.3^{commit}']).toString().trim(), first.commit);

    const identity = git(repo, ['log', '-1', '--format=%an <%ae>|%cn <%ce>|%aI|%cI|%B', first.commit]).toString();
    assert.match(identity, /^jayanez <7823750\+jayanez@users\.noreply\.github\.com>\|jayanez <7823750\+jayanez@users\.noreply\.github\.com>\|2026-12-16T10:03:12Z\|2026-12-16T10:03:12Z\|SpecTorque 1\.2\.3 Claude plugin bundle\n\nspectorque-claude-1\.2\.3\.zip sha256 [0-9a-f]{64}/u);
    assert.doesNotMatch(identity, /Co-Authored|Generated/iu);
    const tagObject = git(repo, ['cat-file', '-p', 'refs/tags/claude-plugin/v1.2.3']).toString();
    assert.match(tagObject, /^tagger jayanez <7823750\+jayanez@users\.noreply\.github\.com> \d+ \+0000$/mu);
    assert.deepEqual(git(repo, ['ls-tree', '--name-only', first.commit]).toString().trim().split('\n'), ['README.md', 'claude-plugin']);
    assert.match(git(repo, ['show', `${first.commit}:README.md`]).toString(), /generated from `spectorque-claude-1\.2\.3\.zip`.*Do not edit/su);

    // The same inputs elsewhere give the same commit.
    await withRepo(other => assert.equal(buildDistribution(other, sample('1.2.3')).commit, first.commit));

    // Same payload again: nothing is created.
    const again = buildDistribution(repo, sample('1.2.3'));
    assert.deepEqual([again.state, again.commit], ['unchanged', first.commit]);
    assert.equal(git(repo, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim(), '1');

    // Same version, other bytes: the immutable tag refuses.
    assert.throws(() => buildDistribution(repo, sample('1.2.3', { 'dist/empty.js': bytes('changed') })), /different tree/u);
    assert.equal(git(repo, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), first.commit, 'a refused run leaves the branch alone');

    // The next version is a child commit with its own tag, fast-forward only.
    const next = buildDistribution(repo, { ...sample('1.2.4'), publishedAt: '2026-12-20T08:00:00Z' });
    assert.equal(next.state, 'created');
    assert.equal(next.branchParent, first.commit);
    assert.equal(git(repo, ['merge-base', '--is-ancestor', first.commit, next.commit], { allowFail: true }) !== undefined, true);
    assert.equal(git(repo, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim(), '2');
    assert.equal(buildDistribution(repo, sample('1.2.3')).state, 'unchanged', 'the earlier tag still matches after the tip moved');
  });
});

test('git plumbing: a tip that already holds the tree gets its tag, and nested paths and odd names survive', async () => {
  await withRepo(async repo => {
    const input = sample('2.0.0', { 'web-dist/assets/a b.js': bytes('x'), 'web-dist/assets/ü.css': bytes('y') });
    const first = buildDistribution(repo, input);
    git(repo, ['tag', '-d', first.tag]);
    const tagged = buildDistribution(repo, input);
    assert.deepEqual([tagged.state, tagged.commit], ['tagged-tip', first.commit]);
    assert.equal(git(repo, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim(), '1', 'no new commit');
    assert.equal(git(repo, ['cat-file', '-t', 'refs/tags/claude-plugin/v2.0.0']).toString().trim(), 'tag');
  });
});

test('the committed tree is read back from git archive and compared with the ZIP byte for byte', async () => {
  await withRepo(async repo => {
    const input = sample('3.0.0', { 'web-dist/assets/workbench.js': bytes('console.log(1)\r\n') });
    const { commit } = buildDistribution(repo, input);
    const committed = committedFiles(repo, commit);
    assert.deepEqual(committed.badModes, []);
    assert.deepEqual(compareTrees(committed.files, input.entries, committed.badModes), []);
    assert.deepEqual([...committed.files.keys()].sort(), Object.keys(input.entries).sort());
    const extracted = await mkdtemp(join(tmpdir(), 'directory-extract-'));
    try {
      const folder = await extractCommitted(committed, extracted);
      assert.equal(folder, join(extracted, 'claude-plugin'));
      const back = new Map<string, Uint8Array>();
      for (const name of await readdir(folder, { recursive: true })) {
        if ((await stat(join(folder, name))).isFile()) back.set(name.split(sep).join('/'), await readFile(join(folder, name)));
      }
      assert.deepEqual(compareTrees(back, input.entries), []);
    } finally { await rm(extracted, { recursive: true, force: true }); }

    const problems = compareTrees(committed.files, { ...input.entries, 'dist/empty.js': bytes('other'), 'extra.txt': bytes('x') });
    assert.ok(problems.includes('dist/empty.js: bytes differ from the ZIP'));
    assert.ok(problems.includes('extra.txt: missing from the commit'));
    const dropped = new Map(committed.files);
    dropped.delete('README.md');
    dropped.set('stray.txt', bytes('x'));
    const both = compareTrees(dropped, input.entries);
    assert.ok(both.includes('README.md: missing from the commit') && both.includes('stray.txt: not in the ZIP'));
    assert.ok(compareTrees(committed.files, input.entries, ['link']).includes('link: mode is not 100644'));
  });
});

test('--atomic pushes the branch and the tag together, and never rewrites the branch', async () => {
  await withRepo(async repo => {
    const remote = await mkdtemp(join(tmpdir(), 'directory-remote-'));
    try {
      git(remote, ['init', '--bare', '-q', remote]);
      const first = buildDistribution(repo, sample('4.0.0'));
      git(repo, ['push', '--atomic', remote, `${first.commit}:refs/heads/${BRANCH}`, `refs/tags/${first.tag}`]);
      assert.equal(git(remote, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), first.commit);
      assert.equal(git(remote, ['rev-parse', `refs/tags/${first.tag}^{commit}`]).toString().trim(), first.commit);
      // A fresh work repository fetches what exists and so continues from the remote tip.
      await withRepo(async fresh => {
        prepareRepo(fresh, remote);
        const next = buildDistribution(fresh, { ...sample('4.0.1'), publishedAt: '2026-12-21T00:00:00Z' });
        assert.equal(next.branchParent, first.commit);
        assert.equal(buildDistribution(fresh, sample('4.0.0')).state, 'unchanged', 'the fetched tag is recognised');
      });
      // A divergent history is rejected by git itself: the push has no force.
      await withRepo(async other => {
        const diverged = buildDistribution(other, sample('4.0.0', { 'dist/empty.js': bytes('x') }));
        assert.throws(() => git(other, ['push', '--atomic', remote, `${diverged.commit}:refs/heads/${BRANCH}`, `refs/tags/${diverged.tag}`]), /rejected|failed/u);
      });
    } finally { await rm(remote, { recursive: true, force: true }); }
  });
});

test('--push without DIRECTORY_PUSH_URL is refused before anything is read', async () => {
  const saved = process.env.DIRECTORY_PUSH_URL;
  delete process.env.DIRECTORY_PUSH_URL;
  try {
    await assert.rejects(prepareDirectories('0.0.1', { push: true, release: { publishedAt: '', bytes: async () => { throw new Error('read'); } } }), /DIRECTORY_PUSH_URL/u);
  } finally { if (saved !== undefined) process.env.DIRECTORY_PUSH_URL = saved; }
});

const result = (state: NonNullable<Result['claude']>['state'] = 'created'): Result => ({
  version: '0.5.1',
  claude: { asset: 'spectorque-claude-0.5.1.zip', sha256: 'a'.repeat(64), commit: 'b'.repeat(40), tag: tagFor('0.5.1'), branchParent: null, state, holds: [], files: 19, tree: 'c'.repeat(40), clientValidated: true, remote: 'pushed', published: true, pushed: true },
  codexSkills: { asset: 'spectorque-codex-skills-0.5.1.zip', sha256: 'd'.repeat(64), ok: true },
  observations: [],
});
const TABLE = [
  '# Candidates', '', '## Directory observations', '',
  '| Directory | Version | Artifact (file, SHA-256) | Ref / commit | Prepared | Verified | Submitted | Validation / review | Published | Evidence |',
  '|---|---|---|---|---|---|---|---|---|---|',
  '| Anthropic plugin directory | 0.5.1 | — | — | Not observed | Not observed | Not observed | Not observed | Not observed | — |',
  '| OpenAI plugin directory | 0.5.1 | — | — | Not observed | Not observed | Not observed | Not observed | Not observed | — |',
  '| skills.sh | 0.5.1 | — | — | — | — | — | — | Not observed | — |',
  '', 'After the table.', '',
].join('\n');

test('observation rows record artifact, ref, Prepared and Verified, and the writer keeps manual cells and other versions', () => {
  const rows = observationRows(result(), '2026-12-16');
  assert.deepEqual(rows.map(r => r.directory), ['Anthropic plugin directory', 'OpenAI plugin directory']);
  assert.equal(rows[0].cells.ref, '`claude-plugin/v0.5.1` @ `bbbbbbbbbbbb`');
  assert.equal(rows[0].cells.prepared, '2026-12-16 created');
  assert.equal(rows[0].cells.verified, '2026-12-16 passed');
  assert.equal(rows[1].cells.ref, '—');
  const local = observationRows({ ...result(), claude: { ...result().claude!, published: false, remote: 'not-pushed' } }, '2026-12-16');
  assert.equal(local[0].cells.ref, undefined, 'no Ref until the remote has it');
  assert.match(writeObservationRows(TABLE.replace('| — | — | Not observed | Not observed | Not observed | Not observed | Not observed | — |\n| OpenAI', '| — | `kept` | Not observed | Not observed | Not observed | Not observed | Not observed | — |\n| OpenAI'), local).split('\n')[6], /`kept`/u);
  assert.match(observationRows({ ...result(), claude: { ...result().claude!, clientValidated: false } }, '2026-12-16')[0].cells.verified, /without `claude plugin validate`/u);
  assert.match(observationRows({ ...result(), codexSkills: { ...result().codexSkills, ok: false } }, '2026-12-16')[1].cells.verified, /failed/u);

  const written = writeObservationRows(TABLE, rows);
  const lines = written.split('\n');
  assert.match(lines[6], /^\| Anthropic plugin directory \| 0\.5\.1 \| `spectorque-claude-0\.5\.1\.zip` `a{64}` \| `claude-plugin\/v0\.5\.1` @ `bbbbbbbbbbbb` \| 2026-12-16 created \| 2026-12-16 passed \| Not observed \| Not observed \| Not observed \| — \|$/u);
  assert.equal(lines.length, TABLE.split('\n').length, 'rows of the same version are updated in place');
  assert.ok(written.endsWith('After the table.\n'));

  // A manual cell survives a rerun.
  const submitted = written.replace('| Not observed | Not observed | Not observed | — |\n| OpenAI', '| 2026-12-17 submitted | Held for a reviewer | Not observed | — |\n| OpenAI');
  assert.match(writeObservationRows(submitted, rows).split('\n')[6], /2026-12-17 submitted \| Held for a reviewer/u);

  // Another version adds a row after that directory's last row; other directories stay.
  const next = { ...result(), version: '0.5.2' };
  const added = writeObservationRows(written, observationRows(next, '2027-01-05')).split('\n');
  assert.equal(added.length, lines.length + 2);
  assert.match(added[7], /^\| Anthropic plugin directory \| 0\.5\.2 \|/u);
  assert.match(added[6], /\| 0\.5\.1 \|/u);
  assert.match(added[9], /^\| OpenAI plugin directory \| 0\.5\.2 \|/u);
  assert.match(added[10], /^\| skills\.sh \|/u);

  const crlf = writeObservationRows(TABLE.replaceAll('\n', '\r\n'), rows);
  assert.ok(crlf.includes('\r\n') && !/[^\r]\n/u.test(crlf));
  assert.throws(() => writeObservationRows('# no table', rows), /no "Directory observations" section/u);
});

test('the real observations table has the documented columns and takes the automatic rows', async () => {
  const markdown = await readFile('docs/directory-candidates.md', 'utf8');
  const section = markdown.slice(markdown.indexOf('## Directory observations'));
  const header = section.split(/\r?\n/u).find(line => line.startsWith('|'))!;
  assert.deepEqual(header.replace(/^\||\|$/gu, '').split('|').map(cell => cell.trim()), OBSERVATION_COLUMNS);
  for (const directory of ['Anthropic plugin directory', 'OpenAI plugin directory', 'OpenCode ecosystem', 'Awesome OpenCode', 'opencode.cafe', 'mcp.so', 'skills.sh']) {
    assert.ok(section.includes(`| ${directory} | 0.5.1 |`), directory);
  }
  const written = writeObservationRows(markdown, observationRows(result(), '2026-12-16'));
  assert.equal(written.split(/\r?\n/u).length, markdown.split(/\r?\n/u).length, 'the 0.5.1 rows are updated in place');
  assert.match(written, /\| Anthropic plugin directory \| 0\.5\.1 \| `spectorque-claude-0\.5\.1\.zip`/u);
});

// ---- review fixes: ordering, remote-based push decision, redaction, checkout version ----

test('versions compare numerically and an older version cannot follow a newer tip', async () => {
  assert.ok(newerThan('1.10.0', '1.9.9') && !newerThan('1.2.3', '1.2.3') && !newerThan('0.9.9', '1.0.0'));
  await withRepo(async repo => {
    const v124 = buildDistribution(repo, { ...sample('1.2.4'), publishedAt: '2026-12-20T00:00:00Z' });
    assert.throws(() => buildDistribution(repo, sample('1.2.3')), /Refusing 1\.2\.3: .* already at 1\.2\.4/u);
    assert.equal(git(repo, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), v124.commit, 'the branch did not move back');
    assert.throws(() => git(repo, ['rev-parse', '--verify', 'refs/tags/claude-plugin/v1.2.3']));
    // An older release whose tag already exists with the identical tree is simply unchanged.
    assert.equal(buildDistribution(repo, sample('1.2.5')).state, 'created');
    assert.equal(buildDistribution(repo, { ...sample('1.2.4'), publishedAt: '2026-12-20T00:00:00Z' }).state, 'unchanged');
  });
});

test('idempotence compares the root tree, so a changed README is a different tree under an existing tag', async () => {
  await withRepo(async repo => {
    const input = sample('5.0.0');
    buildDistribution(repo, input);
    assert.throws(() => buildDistribution(repo, { ...input, digest: 'f'.repeat(64) }), /different tree/u);
  });
});

test('credentials in a URL are hidden in git errors and only https push URLs are accepted', async () => {
  assert.equal(redact('fatal: unable to access https://x-access-token:ghs_abc123@github.com/o/r.git/'), 'fatal: unable to access https://***@github.com/o/r.git/');
  assert.equal(redact('git push https://user:pass@example.com/r.git failed'), 'git push https://***@example.com/r.git failed');
  assert.equal(redact('https://github.com/o/r.git'), 'https://github.com/o/r.git');
  await withRepo(repo => {
    const failing = 'https://user:secret-pass@127.0.0.1:1/none.git';
    try { git(repo, ['ls-remote', failing]); assert.fail('ls-remote should fail'); } catch (error) {
      assert.doesNotMatch((error as Error).message, /secret-pass|user:/u);
      assert.match((error as Error).message, /\*\*\*@/u);
    }
  });
  assert.throws(() => checkRemoteUrl('http://example.com/r.git'), /https:\/\//u);
  assert.throws(() => checkRemoteUrl('file:///tmp/r.git'), /https:\/\//u);
  assert.throws(() => checkRemoteUrl(undefined), /https:\/\//u);
  assert.equal(checkRemoteUrl('https://github.com/o/r.git'), 'https://github.com/o/r.git');
  assert.equal(checkRemoteUrl('file:///tmp/r.git', { allowFileUrl: true }), 'file:///tmp/r.git');
  await assert.rejects(prepareDirectories('0.0.1', { push: true, pushUrl: 'http://example.com/r.git', release: { publishedAt: '', bytes: async () => { throw new Error('read'); } } }), /https:\/\//u);
});

test('the push decision comes from the remote: a built-but-unpushed work repo is pushed later, and a published tag is unchanged', async () => {
  await withRepo(async repo => {
    const remoteDir = await mkdtemp(join(tmpdir(), 'directory-remote-'));
    try {
      git(remoteDir, ['init', '--bare', '-q', remoteDir]);
      const url = pathToFileURL(remoteDir).href;
      const first = buildDistribution(repo, sample('6.0.0'));
      // A previous run built it locally without pushing: the remote has nothing, so the next run pushes.
      assert.deepEqual(publishDistribution(repo, first, { push: false, pushUrl: url }), { remote: 'not-pushed', published: false });
      assert.deepEqual(publishDistribution(repo, first, { push: true, pushUrl: url, allowFileUrl: true }), { remote: 'pushed', published: true });
      assert.equal(git(remoteDir, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), first.commit);
      assert.equal(git(remoteDir, ['cat-file', '-t', 'refs/tags/claude-plugin/v6.0.0']).toString().trim(), 'tag');
      assert.deepEqual(publishDistribution(repo, first, { push: true, pushUrl: url, allowFileUrl: true }), { remote: 'unchanged', published: true });
      assert.deepEqual(publishDistribution(repo, first, { push: false, pushUrl: url }), { remote: 'not-pushed', published: true });
      assert.equal(remoteStatus(repo, url, first).branch, first.commit);

      // The remote branch is behind: the next version pushes branch and tag together.
      const second = buildDistribution(repo, { ...sample('6.0.1'), publishedAt: '2026-12-22T00:00:00Z' });
      assert.deepEqual(publishDistribution(repo, second, { push: true, pushUrl: url, allowFileUrl: true }), { remote: 'pushed', published: true });
      assert.equal(git(remoteDir, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), second.commit);

      // The remote holds the tag on another commit: immutable, so it fails and pushes nothing.
      await withRepo(async other => {
        const clash = buildDistribution(other, sample('6.0.0', { 'dist/empty.js': bytes('other') }));
        assert.throws(() => publishDistribution(other, clash, { push: true, pushUrl: url, allowFileUrl: true }), /tags are immutable/u);
      });
      assert.equal(git(remoteDir, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), second.commit);
      // The push URL is checked even for the local test: file:// needs the test-only switch.
      assert.throws(() => publishDistribution(repo, second, { push: true, pushUrl: url }), /https:\/\//u);
    } finally { await rm(remoteDir, { recursive: true, force: true }); }
  });
});

test('a dry run never updates a --work repository, and a work repository is brought up to the remote before building', async () => {
  const remoteDir = await mkdtemp(join(tmpdir(), 'directory-remote-'));
  const base = await mkdtemp(join(tmpdir(), 'directory-work-'));
  try {
    git(remoteDir, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    // The remote is at 7.0.1; the caller's work repository only knows 7.0.0 (stale).
    const maker = prepareRepo(join(base, 'maker.git'));
    buildDistribution(maker, sample('7.0.0'));
    const newest = buildDistribution(maker, { ...sample('7.0.1'), publishedAt: '2026-12-22T00:00:00Z' });
    git(maker, ['push', '--atomic', url, `${newest.commit}:refs/heads/${BRANCH}`, 'refs/tags/claude-plugin/v7.0.0', 'refs/tags/claude-plugin/v7.0.1']);
    const work = prepareRepo(join(base, 'work.git'));
    buildDistribution(work, sample('7.0.0'));
    const before = git(work, ['for-each-ref', '--format=%(refname) %(objectname)']).toString();

    const scratch = join(base, 'scratch.git');
    const dry = openRepo({ work, dryRun: true, scratchDir: scratch, fetchUrl: url });
    assert.equal(dry, scratch);
    assert.equal(git(dry, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), newest.commit, 'the scratch repository follows the remote');
    buildDistribution(dry, { ...sample('7.0.2'), publishedAt: '2026-12-23T00:00:00Z' });
    assert.equal(git(work, ['for-each-ref', '--format=%(refname) %(objectname)']).toString(), before, 'the work repository kept its refs');

    const live = openRepo({ work, dryRun: false, scratchDir: scratch, fetchUrl: url });
    assert.equal(live, work);
    assert.equal(git(work, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), newest.commit, 'stale refs were replaced by the remote');
    assert.equal(buildDistribution(work, sample('7.0.0')).state, 'unchanged', 'an older release with its tag is not a failure');
  } finally { await rm(remoteDir, { recursive: true, force: true }); await rm(base, { recursive: true, force: true }); }
});

test('the checkout must be the release being prepared, and --write-observations refuses --dry-run', async () => {
  await assert.rejects(prepareDirectories('0.0.1', { release: { publishedAt: '', bytes: async () => { throw new Error('read'); } } }), /not 0\.0\.1\. Run it from a checkout of the release tag v0\.0\.1/u);
  const run = spawnSync(process.execPath, [resolve('scripts/release/directory-artifacts.mjs'), '0.5.1', '--dry-run', '--write-observations'], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /--write-observations cannot be combined with --dry-run/u);
});

test('a build that was never pushed does not survive the next run: the work repository mirrors the remote', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-mirror-'));
  try {
    const remoteDir = join(base, 'remote.git');
    git(base, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    const work = join(base, 'work.git');
    const push = (repo: string, built: { commit: string; tag: string }) => publishDistribution(repo, built, { push: true, pushUrl: url, allowFileUrl: true });
    const remoteTip = () => git(remoteDir, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim();
    const remoteCount = () => git(remoteDir, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim();

    // Run 1: 1.0.0 is built in --work and not pushed.
    const first = buildDistribution(prepareRepo(work, url), sample('1.0.0'));
    assert.deepEqual(publishDistribution(work, first, { push: false, pushUrl: url }), { remote: 'not-pushed', published: false });
    assert.equal(git(work, ['for-each-ref', 'refs/heads', 'refs/tags']).toString().includes(first.commit), true);

    // Run 2: 1.0.1 with push. The unpushed 1.0.0 is gone first, so it is not the parent and never reaches the remote.
    const repo2 = prepareRepo(work, url);
    assert.equal(git(repo2, ['for-each-ref', 'refs/heads', 'refs/tags']).toString().trim(), '', 'local refs mirror the empty remote');
    const second = buildDistribution(repo2, { ...sample('1.0.1'), publishedAt: '2026-12-22T00:00:00Z' });
    assert.equal(second.branchParent, undefined, 'a root commit: nothing unpushed was inherited');
    assert.deepEqual(push(repo2, second), { remote: 'pushed', published: true });
    assert.equal(remoteTip(), second.commit);
    assert.equal(remoteCount(), '1');

    // Run 3: 1.0.0 with push. The remote is at 1.0.1 and has no v1.0.0 tag: refused with an explanation, nothing pushed.
    const repo3 = prepareRepo(work, url);
    assert.throws(() => buildDistribution(repo3, sample('1.0.0')), /Refusing 1\.0\.0: .*already at 1\.0\.1/u);
    assert.equal(remoteTip(), second.commit);
    assert.equal(remoteCount(), '1');
    assert.equal(git(remoteDir, ['for-each-ref', '--format=%(refname)', 'refs/tags']).toString().trim(), 'refs/tags/claude-plugin/v1.0.1', 'the unpushed commit has no tag on the remote either');
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('the root README template is pinned: changing it changes the tree of every published version', () => {
  assert.equal(distributionReadme('1.2.3', 'spectorque-claude-1.2.3.zip', 'a'.repeat(64)), `# SpecTorque Claude plugin distribution

This branch is generated from \`spectorque-claude-1.2.3.zip\` (sha256 \`${'a'.repeat(64)}\`) by scripts/release/directory-artifacts.mjs. Do not edit it.

The plugin folder is \`claude-plugin/\`. Its source is in the \`develop\` branch under \`integrations/claude\`; the build and the directory submission steps are described in [docs/directory-candidates.md](https://github.com/jayanez/spec-torque/blob/develop/docs/directory-candidates.md).

Version: 1.2.3. Tag: \`claude-plugin/v1.2.3\`.
`);
});

test('the version order guard rejects anything that is not major.minor.patch', () => {
  assert.throws(() => newerThan('1.2', '1.0.0'), /Not a major\.minor\.patch version: "1\.2"/u);
  assert.throws(() => newerThan('1.2.3', '1.2.3-rc.1'), /Not a major\.minor\.patch version/u);
  assert.throws(() => decide({ tipTree: 'a', tree: 'b', version: '1.2.4', tipVersion: 'latest' }), /Not a major\.minor\.patch version/u);
});

// ---- prepareDirectories end to end with a fake release ----

const productVersion = (JSON.parse(await readFile('package.json', 'utf8')) as { version: string }).version;

/** A release made of a minimal valid Claude bundle (stand-in runtime files) and the real skills-only ZIP. */
async function fakeRelease() {
  const folder = await mkdtemp(join(tmpdir(), 'directory-fake-bundle-'));
  const files: Record<string, string | Buffer> = {
    '.claude-plugin/plugin.json': await readFile('integrations/claude/.claude-plugin/plugin.json'),
    '.mcp.json': await readFile('integrations/claude/.mcp.json'),
    'hooks/hooks.json': await readFile('integrations/claude/hooks/hooks.json'),
    'hooks/register.js': await readFile('integrations/claude/hooks/register.js'),
    'README.md': await readFile('integrations/claude/README.md'),
    'assets/icon.png': await readFile('docs/assets/brand/icon-256.png'),
    LICENSE: 'license', NOTICE: 'notice', THIRD_PARTY_NOTICES: 'third party',
    'dist/cli.js': '', 'dist/mcp.js': '', 'dist/presentation.js': '', 'web-dist/index.html': '<html></html>',
  };
  for (const name of ['spec-author', 'spec-refine', 'spec-review']) files[`skills/${name}/SKILL.md`] = await readFile(`skills/${name}/SKILL.md`);
  const zipInput: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) zipInput[path] = new Uint8Array(Buffer.from(content));
  const claude = Buffer.from(zipSync(zipInput));
  await rm(folder, { recursive: true, force: true });
  // The same entries as package-codex-skills.mjs, built in memory: nothing is written to artifacts/.
  const manifest = JSON.parse(await readFile('integrations/codex-directory/.codex-plugin/plugin.json', 'utf8'));
  const normalized = async (path: string) => new Uint8Array(Buffer.from((await readFile(path, 'utf8')).replaceAll('\r\n', '\n')));
  const codex = Buffer.from(zipSync({
    '.codex-plugin/plugin.json': new Uint8Array(Buffer.from(JSON.stringify({ ...manifest, version: productVersion }, null, 2) + '\n')),
    '.mcp.json': await normalized('integrations/codex-directory/.mcp.json'),
    LICENSE: await normalized('LICENSE'), NOTICE: await normalized('NOTICE'),
    'assets/icon.png': new Uint8Array(await readFile('docs/assets/brand/icon-256.png')),
    'skills/spec-author/SKILL.md': await normalized('skills/spec-author/SKILL.md'),
    'skills/spec-refine/SKILL.md': await normalized('skills/spec-refine/SKILL.md'),
    'skills/spec-review/SKILL.md': await normalized('skills/spec-review/SKILL.md'),
  }));
  const assets = new Map<string, Buffer>([[`spectorque-claude-${productVersion}.zip`, claude], [`spectorque-codex-skills-${productVersion}.zip`, codex]]);
  const sums = [...assets].map(([name, data]) => `${createHash('sha256').update(data).digest('hex')}  ${name}`).join('\n');
  assets.set('SHA256SUMS', Buffer.from(sums));
  return { publishedAt: '2026-12-16T10:03:12Z', bytes: async (name: string) => { const data = assets.get(name); if (!data) throw new Error(`no asset ${name}`); return data; } };
}

test('prepareDirectories wires push and dry run: a dry run pushes nothing and leaves --work alone, a push reaches the remote once', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-e2e-'));
  try {
    const release = await fakeRelease();
    const remoteDir = join(base, 'remote.git');
    git(base, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    // No `claude` on PATH for the verifiers, whatever the machine has.
    const noClaudeDir = join(base, 'bin');
    await mkdir(noClaudeDir);
    // Every case-variant of PATH is dropped (it is `Path` on Windows), then the empty directory is the only PATH.
    const verifierEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'path')), PATH: noClaudeDir };
    const work = join(base, 'work.git');
    // The fetch URL is deliberately wrong: with a push, the push URL is used for the fetch too.
    const common = { release, noClaude: true, verifierEnv, work, pushUrl: url, fetchUrl: pathToFileURL(join(base, 'missing.git')).href, allowFileUrl: true, date: '2026-12-16' };
    const remoteRefs = () => git(remoteDir, ['for-each-ref', '--format=%(refname)']).toString().trim();

    // Dry run with push requested: nothing is pushed and the work repository is untouched.
    const dryFetch = { ...common, fetchUrl: url };
    const dry = await prepareDirectories(productVersion, { ...dryFetch, push: true, dryRun: true });
    assert.equal(dry.result.claude!.remote, 'not-pushed');
    assert.equal(dry.result.claude!.published, false);
    assert.equal(dry.result.claude!.pushed, false);
    assert.equal(remoteRefs(), '');
    assert.equal(existsSync(work), false, 'a dry run does not even create the --work repository');
    assert.equal(dry.result.observations[0].cells.ref, undefined, 'no Ref for a commit the remote lacks');
    assert.equal(dry.result.codexSkills.ok, true);

    // Without push or dry run: built in --work, still not on the remote.
    const local = await prepareDirectories(productVersion, { ...dryFetch, push: false });
    assert.equal(local.result.claude!.remote, 'not-pushed');
    assert.equal(remoteRefs(), '');
    assert.notEqual(git(work, ['for-each-ref']).toString().trim(), '');

    // Push: the remote gets the branch and the tag, fetched from the push URL (the fetch URL is unusable).
    const pushed = await prepareDirectories(productVersion, { ...common, push: true });
    assert.equal(pushed.result.claude!.remote, 'pushed');
    assert.equal(pushed.result.claude!.published, true);
    assert.equal(pushed.result.claude!.commit, dry.result.claude!.commit, 'the commit is deterministic across runs');
    assert.equal(pushed.result.observations[0].cells.ref?.includes(`claude-plugin/v${productVersion}`), true);
    assert.equal(remoteRefs(), `refs/heads/${BRANCH}\nrefs/tags/claude-plugin/v${productVersion}`);

    // Again: the remote already has it.
    const again = await prepareDirectories(productVersion, { ...common, push: true });
    assert.equal(again.result.claude!.remote, 'unchanged');
    assert.equal(again.result.claude!.state, 'unchanged');
    assert.equal(git(remoteDir, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim(), '1');
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('--only openai prepares the skills ZIP alone: no Claude bundle is read, no ref is built or pushed, only the OpenAI row is written', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-openai-only-'));
  try {
    const release = await fakeRelease();
    const read: string[] = [];
    const watched = { ...release, bytes: async (name: string) => { read.push(name); return release.bytes(name); } };
    const remoteDir = join(base, 'remote.git');
    git(base, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    const work = join(base, 'work.git');
    const only = await prepareDirectories(productVersion, { release: watched, only: 'openai', push: true, pushUrl: url, fetchUrl: url, allowFileUrl: true, work, date: '2026-12-16' });
    assert.equal(only.result.claude, null);
    assert.equal(only.result.codexSkills.ok, true);
    assert.deepEqual(read.sort(), ['SHA256SUMS', `spectorque-codex-skills-${productVersion}.zip`]);
    assert.equal(git(remoteDir, ['for-each-ref']).toString().trim(), '', 'nothing is pushed');
    assert.equal(existsSync(work), false, 'no work repository is created');
    assert.deepEqual(only.result.observations.map(row => row.directory), ['OpenAI plugin directory']);
    assert.match(report(only), /Claude plugin: skipped \(--only openai\)/u);
    assert.match(report(only), /OpenAI skills ZIP: .* passed/u);
    await assert.rejects(prepareDirectories(productVersion, { release, only: 'claude' }), /--only accepts "openai"/u);
    // The OpenAI row is written and the Anthropic row of the same version is left untouched.
    const table = writeObservationRows(TABLE, only.result.observations);
    assert.ok(table.includes(`\`spectorque-codex-skills-${productVersion}.zip\``));
    assert.ok(!table.includes('spectorque-claude-'), 'no Anthropic row is written');
    assert.ok(table.includes('| Anthropic plugin directory | 0.5.1 | — | — | Not observed |'));
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('the command line accepts --only openai and refuses other values', () => {
  const run = spawnSync(process.execPath, [resolve('scripts/release/directory-artifacts.mjs'), '0.0.1', '--only', 'claude'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /--only accepts "openai"|not 0\.0\.1/u);
});

test('--work must be an empty directory or a bare repository', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-work-check-'));
  try {
    const fresh = join(base, 'new');
    assert.equal(prepareRepo(fresh), fresh);
    assert.equal(git(fresh, ['rev-parse', '--is-bare-repository']).toString().trim(), 'true');
    const empty = join(base, 'empty');
    await mkdir(empty);
    prepareRepo(empty);
    assert.equal(git(empty, ['rev-parse', '--is-bare-repository']).toString().trim(), 'true');
    assert.equal(prepareRepo(fresh), fresh, 'an existing bare repository is reused');
    const normal = join(base, 'normal');
    execFileSync('git', ['init', '-q', normal]);
    assert.throws(() => prepareRepo(normal), /not a bare git repository/u);
    const stray = join(base, 'stray');
    await mkdir(stray);
    await writeFile(join(stray, 'notes.txt'), 'x');
    assert.throws(() => prepareRepo(stray), /not a bare git repository/u);
    assert.equal(await readFile(join(stray, 'notes.txt'), 'utf8'), 'x', 'nothing is written into a refused directory');
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('a dry run reads DIRECTORY_PUSH_URL too, so the preview builds on the tip the push would extend', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-preview-'));
  try {
    const release = await fakeRelease();
    const remoteDir = join(base, 'remote.git');
    git(base, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    const noClaudeDir = join(base, 'bin');
    await mkdir(noClaudeDir);
    const verifierEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'path')), PATH: noClaudeDir };
    // A previous release is on the remote; the fetch URL is unusable, so only the push URL can supply the tip.
    const seed = prepareRepo(join(base, 'seed.git'));
    const old = buildDistribution(seed, { ...sample('0.0.1'), publishedAt: '2026-01-01T00:00:00Z' });
    git(seed, ['push', '--atomic', url, `${old.commit}:refs/heads/${BRANCH}`, `refs/tags/${old.tag}`]);
    const preview = await prepareDirectories(productVersion, { release, noClaude: true, verifierEnv, dryRun: true, pushUrl: url, allowFileUrl: true, fetchUrl: pathToFileURL(join(base, 'missing.git')).href, date: '2026-12-16' });
    assert.equal(preview.result.claude!.branchParent, old.commit, 'built on the remote tip');
    assert.equal(git(remoteDir, ['rev-list', '--count', `refs/heads/${BRANCH}`]).toString().trim(), '1', 'a dry run pushed nothing');
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('the remote URL is checked in every mode, so an option or transport string never reaches git', async () => {
  const release = { publishedAt: '', bytes: async () => { throw new Error('read'); } };
  for (const bad of ['--upload-pack=touch-pwned', 'ext::sh -c touch% pwned', 'http://example.com/r.git', 'ssh://example.com/r.git']) {
    await assert.rejects(prepareDirectories(productVersion, { release, dryRun: true, pushUrl: bad }), /must be an https:\/\/ URL/u, `dry run, push URL ${bad}`);
    await assert.rejects(prepareDirectories(productVersion, { release, fetchUrl: bad }), /must be an https:\/\/ URL/u, `local build, fetch URL ${bad}`);
  }
  // The test-only switch still allows a local bare repository; the failure that follows is the missing release asset.
  await assert.rejects(prepareDirectories(productVersion, { release, dryRun: true, pushUrl: pathToFileURL('/tmp/none.git').href, allowFileUrl: true }), /read/u);
});

test('git variables exported by a hook are not used, and a subdirectory of a bare repository is not a work repository', async () => {
  const base = await mkdtemp(join(tmpdir(), 'directory-env-'));
  const saved = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE };
  try {
    const decoy = join(base, 'decoy.git');
    execFileSync('git', ['init', '--bare', '-q', decoy]);
    process.env.GIT_DIR = decoy;
    process.env.GIT_WORK_TREE = base;
    process.env.GIT_INDEX_FILE = join(base, 'index');
    const repo = prepareRepo(join(base, 'real.git'));
    const built = buildDistribution(repo, sample('9.0.0'));
    assert.equal(git(repo, ['rev-parse', `refs/heads/${BRANCH}`]).toString().trim(), built.commit);
    assert.equal(execFileSync('git', ['--git-dir', decoy, 'for-each-ref'], { encoding: 'utf8', env: { ...process.env, GIT_DIR: undefined } }).trim(), '', 'the exported repository received nothing');
    delete process.env.GIT_DIR;
    delete process.env.GIT_WORK_TREE;
    delete process.env.GIT_INDEX_FILE;
    const inside = join(repo, 'refs', 'heads');
    assert.throws(() => prepareRepo(inside), /not a bare git repository/u);
  } finally {
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
    await rm(base, { recursive: true, force: true });
  }
});

test('the idempotence check keys on directory and version through the table columns, not on dates', () => {
  assert.deepEqual(OBSERVATION_COLUMNS.slice(0, 3), ['Directory', 'Version', 'Artifact (file, SHA-256)']);
  const written = writeObservationRows(TABLE, observationRows(result(), '2026-12-16'));
  assert.equal(hasObservation(TABLE, 'OpenAI plugin directory', '0.5.1'), false, 'a placeholder artifact cell is not an observation');
  assert.equal(hasObservation(written, 'OpenAI plugin directory', '0.5.1'), true);
  assert.equal(hasObservation(written, 'OpenAI plugin directory', '0.5.2'), false, 'another version is another row');
  assert.equal(hasObservation(written, 'skills.sh', '0.5.1'), false, 'a row the automation did not fill');
  assert.equal(hasObservation(written.replaceAll('\n', '\r\n'), 'Anthropic plugin directory', '0.5.1'), true, 'CRLF');
  assert.equal(hasObservation('# no table', 'OpenAI plugin directory', '0.5.1'), false);
  // A rerun on another date still counts as present.
  assert.equal(hasObservation(written, 'OpenAI plugin directory', '0.5.1'), hasObservation(writeObservationRows(TABLE, observationRows(result(), '2027-01-01')), 'OpenAI plugin directory', '0.5.1'));
  const patch = ['--- a/docs/x.md', '+++ b/docs/x.md', '+| OpenAI plugin directory | 0.5.1 | `z` | — | d | v | — | — | — | — |', ' | other | 1 |', '+| Anthropic plugin directory | 0.5.1 | `z` |'].join('\n');
  assert.deepEqual(patchRowKeys(patch), [['OpenAI plugin directory', '0.5.1'], ['Anthropic plugin directory', '0.5.1']]);
});

test('the push URL, which carries the token, is removed from the environment of everything but git', async () => {
  assert.deepEqual(withoutPushUrl({ A: '1', DIRECTORY_PUSH_URL: 'https://x-access-token:secret@github.com/o/r.git', B: '2' }), { A: '1', B: '2' });
  const base = await mkdtemp(join(tmpdir(), 'directory-token-'));
  const saved = process.env.DIRECTORY_PUSH_URL;
  try {
    const remoteDir = join(base, 'remote.git');
    git(base, ['init', '--bare', '-q', remoteDir]);
    const url = pathToFileURL(remoteDir).href;
    process.env.DIRECTORY_PUSH_URL = url;
    const verifierEnv = { ...process.env, PATH: join(base, 'none') }; // as a caller might pass it: the URL is stripped from it too
    // The builder still decides against the remote named by the variable: the preview reports it.
    const preview = await prepareDirectories(productVersion, { release: await fakeRelease(), noClaude: true, verifierEnv, dryRun: true, allowFileUrl: true, fetchUrl: pathToFileURL(join(base, 'missing.git')).href, date: '2026-12-16' });
    assert.ok(preview.result.claude);
    assert.equal(process.env.DIRECTORY_PUSH_URL, undefined, 'the process environment, inherited by every child, no longer holds the URL');
    // A child of this process (like the verifiers, which inherit process.env by default) does not receive it.
    const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.env.DIRECTORY_PUSH_URL))'], { encoding: 'utf8' });
    assert.equal(child.stdout, 'undefined');
  } finally {
    if (saved === undefined) delete process.env.DIRECTORY_PUSH_URL; else process.env.DIRECTORY_PUSH_URL = saved;
    await rm(base, { recursive: true, force: true });
  }
});
