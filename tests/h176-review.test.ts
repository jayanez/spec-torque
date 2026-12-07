/**
 * H176 (#176) branch review: edge cases of generic specification folders that the frozen twins
 * (tests/precision-h176.test.ts) do not reach.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { classifyArtifact, classifyPath, isSpecCandidate } from '../src/core/artifacts.js';
import { indexWorkspace, ScopeError } from '../src/node/scope.js';
import { readChanges, readScope } from '../src/node/workspace.js';
import { importGitHub } from '../src/node/github.js';

const exec = promisify(execFile);
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
async function workTree(files: Record<string, string>, run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h176-review-'));
  try {
    for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
    await git(root, 'init', '-q'); await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'i');
    await run(root);
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}
const tsx = import.meta.resolve('tsx');
const cli = (cwd: string, ...args: string[]) => exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), ...args], { cwd });
const config = (specs: unknown) => ({ '.spectorque.json': JSON.stringify({ specs }), 'README.md': '# R\n' });

test('a Spec Kitty banner in a generic specification folder changes the label, not the role or feature', () => {
  const path = 'docs/specs/platform/notes.md';
  assert.equal(isSpecCandidate(path), true);
  const indexed = classifyPath(path);
  const read = classifyArtifact(path, '# Notes\n\nWritten with Spec Kitty.\n');
  assert.equal(read.framework, 'spec-kitty');
  assert.deepEqual([read.role, read.featureId], [indexed.role, indexed.featureId]);
  assert.deepEqual([indexed.role, indexed.featureId], ['spec', 'docs/specs/platform']);
});

test('a declared folder wins over a specs segment above it, and the longest declared folder wins', () => {
  const options = { specFolders: ['specs/area', 'specs/area/deep'] };
  assert.equal(classifyPath('specs/area/billing/limits.md', '', options).featureId, 'specs/area/billing');
  assert.equal(classifyPath('specs/area/deep/search/paging.md', '', options).featureId, 'specs/area/deep/search');
  assert.equal(classifyPath('specs/area/billing/limits.md').featureId, 'specs/area');
});

test('a declared folder inside a known layout does not change that layout', () => {
  const options = { specFolders: ['.kiro/specs', 'specs/001-x'] };
  assert.deepEqual(classifyPath('.kiro/specs/login/notes.md', '', options), classifyPath('.kiro/specs/login/notes.md'));
  assert.deepEqual(classifyPath('specs/001-x/notes.md', '', options), classifyPath('specs/001-x/notes.md'));
});

test('invalid specs declarations are configuration errors that name the entry', async () => {
  const cases: [unknown, RegExp][] = [
    [null, /specs: expected an object/], [1, /specs: expected an object/], [{ folders: null }, /specs\.folders: expected at most 50/],
    [{ folders: 'docs' }, /specs\.folders: expected at most 50/], [{ folders: Array.from({ length: 51 }, (_, i) => `d${i}`) }, /specs\.folders: expected at most 50/],
    [{ folders: [3] }, /specs\.folders\.0: expected a non-empty string/], [{ folders: [''] }, /specs\.folders\.0: expected a non-empty string/],
    [{ folders: ['ok', 'a\\b'] }, /specs\.folders\.1: use a relative folder/], [{ folders: ['C:x'] }, /specs\.folders\.0: use a relative folder/],
    [{ folders: ['a/../b'] }, /specs\.folders\.0: use a relative folder/], [{ folders: ['docs/*'] }, /specs\.folders\.0: use a relative folder/],
  ];
  for (const [specs, message] of cases) await workTree(config(specs), async root => {
    await assert.rejects(indexWorkspace(root), (e: unknown) => e instanceof ScopeError && e.reason === 'config' && message.test(e.message), JSON.stringify(specs));
  });
});

test('declared folders are normalized like requested paths', () => workTree({ ...config({ folders: ['./docs/req/'] }), 'docs/req/pagos/cobro.md': '# Cobro\n' }, async root => {
  assert.deepEqual((await indexWorkspace(root)).features.map(f => f.id), ['docs/req/pagos']);
}));

test('the change report reads a declared folder on both sides and never checks instruction lines', () => workTree({
  ...config({ folders: ['docs/req'] }),
  'docs/req/pagos/cobro.md': '# Cobro\n\nFR-001: El sistema DEBE registrar el cobro.\n',
  'docs/req/pagos/CLAUDE.md': '# Agent\n\nFollow FR-001.\n',
}, async root => {
  await writeFile(join(root, 'docs/req/pagos/cobro.md'), '# Cobro\n\nFR-001: El sistema DEBE registrar el cobro en 2 segundos.\n');
  await writeFile(join(root, 'docs/req/pagos/CLAUDE.md'), '# Agent\n\nFollow FR-001.\nThe agent MUST commit quickly and MUST NOT commit quickly.\n');
  const report = await readChanges(await indexWorkspace(root), { base: 'HEAD', feature: 'docs/req/pagos' });
  assert.deepEqual(report.definitions.map(d => [d.id, d.kind]), [['FR-001', 'modified']]);
  const onInstructions = (path: string) => path === 'docs/req/pagos/CLAUDE.md';
  assert.ok(!report.checks.some(c => onInstructions(c.path)), JSON.stringify(report.checks));
  assert.ok(![...report.findings.added, ...report.findings.removed].some(f => f.evidence.some(e => onInstructions(e.path))));
}));

test('a requested path that links outside the work tree reads as missing', () => workTree({ 'specs/a/spec.md': '# A\n' }, async root => {
  const outside = await mkdtemp(join(tmpdir(), 'spectorque-h176-outside-'));
  try {
    await writeFile(join(outside, 'spec.md'), '# Outside\n');
    await symlink(outside, join(root, 'docs-link'));
    await assert.rejects(readScope(await indexWorkspace(root), { paths: ['docs-link'] }), { message: 'docs-link holds no analyzed document. It does not exist.' });
  } finally { await rm(outside, { recursive: true, force: true }); }
}));

test('a GitHub folder URL with nothing to analyze says why, without the work-tree configuration', async () => {
  const tree = ['docs/notes/a.md', 'docs/data/x.txt', 'specs/b/spec.md'].map((path, i) => ({ path, type: 'blob', size: 10, sha: `sha${i}` }));
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const body = url.endsWith('/demo/repo') ? { default_branch: 'main', private: false }
      : url.includes('/commits/') ? { sha: 'c0ffee' }
      : url.includes('/git/trees/') ? { tree, truncated: false }
      : { encoding: 'base64', content: Buffer.from('# Spec\n').toString('base64') };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const reason = (folder: string, message: RegExp) => assert.rejects(importGitHub(`https://github.com/demo/repo/tree/main/${folder}`),
      (e: unknown) => e instanceof ScopeError && e.reason === 'path' && message.test(e.message));
    await reason('docs/notes', /^docs\/notes holds no analyzed document\. Its Markdown files are not specification candidates: .*GitHub mode reads no \.spectorque\.json\.$/);
    await reason('docs/data', /^docs\/data holds no analyzed document\. Discovery lists no Markdown file there/);
    await reason('docs/none', /^docs\/none holds no analyzed document\. It does not exist\.$/);
  } finally { globalThis.fetch = original; }
});

test('a folder named like specs is not a specs segment', () => {
  assert.equal(classifyPath('myspecs/x/specs/feat/a.md').featureId, 'myspecs/x/specs/feat');
  assert.equal(classifyPath('myspecs/x/specs/other/b.md').featureId, 'myspecs/x/specs/other');
});

test('a CLI folder target bounds --path, --feature and --changed', () => workTree({
  'AGENTS.md': '# Agents\n',
  'docs/specs/platform/spec.md': '# Platform\n\nFR-001: The platform MUST log in 2 seconds.\n',
  'other/specs/x/spec.md': '# X\n\nFR-001: X MUST log in 2 seconds.\n',
}, async root => {
  const paths = async (...args: string[]) => JSON.parse((await cli(root, 'discover', ...args, '--json')).stdout).artifacts.map((a: { path: string }) => a.path);
  assert.deepEqual(await paths('docs', '--path', 'specs/platform'), ['AGENTS.md', 'docs/specs/platform/spec.md']);
  assert.deepEqual(await paths('docs', '--feature', 'docs/specs/platform'), ['AGENTS.md', 'docs/specs/platform/spec.md']);
  assert.deepEqual(await paths('docs', '--feature', 'specs/platform'), ['AGENTS.md', 'docs/specs/platform/spec.md']);
  await assert.rejects(cli(root, 'discover', 'docs', '--feature', 'other/specs/x', '--json'), (e: { stderr: string }) => /Unknown feature: docs\/other\/specs\/x/.test(e.stderr));
  await assert.rejects(cli(root, 'discover', 'docs', '--path', '../other', '--json'), (e: { stderr: string }) => /Paths must be relative/.test(e.stderr));
  await git(root, 'checkout', '-qb', 'work');
  await writeFile(join(root, 'other/specs/x/spec.md'), '# X\n\nFR-001: X MUST log in 3 seconds.\n');
  await git(root, 'commit', '-qam', 'x');
  await assert.rejects(cli(root, 'discover', 'docs', '--changed', '--base', 'main', '--json'), (e: { stderr: string }) => /No feature changed in docs/.test(e.stderr));
  assert.deepEqual(await paths('other', '--changed', '--base', 'main'), ['AGENTS.md', 'other/specs/x/spec.md']);
  const report = JSON.parse((await cli(root, 'changes', 'docs', '--base', 'main', '--json')).stdout);
  assert.deepEqual(report.definitions, []);
  await assert.rejects(cli(root, 'features', 'typo', '--json'), (e: { stderr: string }) => /typo does not exist/.test(e.stderr));
}));
