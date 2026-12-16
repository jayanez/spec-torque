import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import {
  BLOCK_BYTES, BRANCH, HELD_BYTES, MAX_ENTRIES, buildDistribution, checkAnthropicLayout, checkAssetDigests, committedFiles, compareTrees,
  OBSERVATION_COLUMNS, decide, extractCommitted, git, observationRows, prepareDirectories, prepareRepo, tagFor, writeObservationRows, type Result,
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
  assert.deepEqual(checkAnthropicLayout(entries()), { blocking: [], held: [], files: 4 });
  const clean = checkAnthropicLayout(entries({ 'dist/cli.js': bytes('x', HELD_BYTES + 1), 'dist/small.js': bytes('x', HELD_BYTES), 'assets/big.png': bytes('x', HELD_BYTES * 4), 'assets/font.woff2': bytes('x', HELD_BYTES * 2) }));
  assert.deepEqual(clean.blocking, []);
  assert.equal(clean.held.length, 1, 'only the non-media file over 256 KiB is held; exactly 256 KiB and images or fonts are not');
  assert.match(clean.held[0], /^dist\/cli\.js: 256\.0 KiB/u);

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
  assert.equal(checkAnthropicLayout(entries({ 'dist/big.js': bytes('x', BLOCK_BYTES - 1) })).held.length, 1);

  const many = Object.fromEntries(Array.from({ length: 513 }, (_, i) => [`files/${i}.txt`, bytes('x')]));
  assert.deepEqual(checkAnthropicLayout(many).held, ['more than 512 files (513)']);
  assert.equal(checkAnthropicLayout(Object.fromEntries(Array.from({ length: 512 }, (_, i) => [`files/${i}.txt`, bytes('x')]))).held.length, 0);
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
  assert.equal(decide({ tag: 'claude-plugin/v1', tagTree: 't1', tipTree: 't2', tree: 't1' }), 'unchanged', 'a later release moved the tip; the old tag still matches');
  assert.throws(() => decide({ tag: 'claude-plugin/v1', tagTree: 't1', tipTree: 't1', tree: 't2' }), /different claude-plugin\/ tree.*immutable/u);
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
    assert.throws(() => buildDistribution(repo, sample('1.2.3', { 'dist/empty.js': bytes('changed') })), /different claude-plugin\/ tree/u);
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

const result = (state: Result['claude']['state'] = 'created'): Result => ({
  version: '0.5.1',
  claude: { asset: 'spectorque-claude-0.5.1.zip', sha256: 'a'.repeat(64), commit: 'b'.repeat(40), tag: tagFor('0.5.1'), branchParent: null, state, held: [], files: 19, tree: 'c'.repeat(40), clientValidated: true, pushed: false },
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
  assert.match(observationRows({ ...result(), claude: { ...result().claude, clientValidated: false } }, '2026-12-16')[0].cells.verified, /without `claude plugin validate`/u);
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
  const header = section.split('\n').find(line => line.startsWith('|'))!;
  assert.deepEqual(header.replace(/^\||\|$/gu, '').split('|').map(cell => cell.trim()), OBSERVATION_COLUMNS);
  for (const directory of ['Anthropic plugin directory', 'OpenAI plugin directory', 'OpenCode ecosystem', 'Awesome OpenCode', 'opencode.cafe', 'mcp.so', 'skills.sh']) {
    assert.ok(section.includes(`| ${directory} | 0.5.1 |`), directory);
  }
  const written = writeObservationRows(markdown, observationRows(result(), '2026-12-16'));
  assert.equal(written.split('\n').length, markdown.split('\n').length, 'the 0.5.1 rows are updated in place');
  assert.match(written, /\| Anthropic plugin directory \| 0\.5\.1 \| `spectorque-claude-0\.5\.1\.zip`/u);
});
