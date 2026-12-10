/**
 * H187 (#187) branch review: callers and edge cases of the companion discovery and the "holds no analyzed document" reason
 * that the frozen twins (tests/precision-h187.test.ts) do not reach.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { classifyPath, isSpecCandidate, scopePath } from '../src/core/artifacts.js';
import { analyze } from '../src/core/analyze.js';
import { indexWorkspace, ScopeError } from '../src/node/scope.js';
import { readChanges, readScope } from '../src/node/workspace.js';
import { defaultScope, scopeRequest } from '../src/node/host-scope.js';

const exec = promisify(execFile);
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
const FEATURE = 'specs/001-x';

async function workTree(files: Record<string, string>, run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h187-review-'));
  try {
    for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
    await git(root, 'init', '-q'); await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'i');
    await run(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}
const FILES = {
  'AGENTS.md': '# Agents\n',
  [`${FEATURE}/spec.md`]: '# F\n\nFR-001: The system MUST record event 1.\n',
  [`${FEATURE}/contracts/record.md`]: '# Record\n\nThe record MUST state the cost basis.\n',
  'src/index.ts': 'export {};\n',
  '.specify/templates/spec-template.md': '# Spec template\n',
};

test('H187 review: a host opened in a folder with no document keeps reading the instruction files above it', () => workTree(FILES, async root => {
  const index = await indexWorkspace(root, 'src');
  const scope = defaultScope(index);
  assert.deepEqual(scope, { kind: 'path', path: 'src' });
  assert.deepEqual((await readScope(index, scopeRequest(scope!))).artifacts.map(a => a.path), ['AGENTS.md']);
  // The same folder named explicitly from the root says so.
  await assert.rejects(readScope(await indexWorkspace(root), { paths: ['src'] }), { message: 'src holds no analyzed document. Discovery lists no Markdown file there (ignored, excluded or not Markdown).' });
}));

test('H187 review: requested paths are read in index form', () => workTree(FILES, async root => {
  const index = await indexWorkspace(root);
  for (const path of ['./specs', `./${FEATURE}/`, 'specs//001-x', 'specs\\001-x', `${FEATURE}/spec.md/`, '.', '']) {
    assert.ok((await readScope(index, { paths: [path] })).artifacts.some(a => a.path === `${FEATURE}/spec.md`), path);
  }
  assert.equal(scopePath('./a//b/./c/'), 'a/b/c');
  for (const path of ['SPECS/001-x', 'specs/001-x/contracts/missing.md', '.specify/templates/missing']) {
    await assert.rejects(readScope(index, { paths: [path] }), (error: Error) => error instanceof (path.startsWith('.specify') ? Error : ScopeError) && error.message.includes(path), path);
  }
  // A missing path under a template folder keeps the template reason (H92a), which is checked first.
  await assert.rejects(readScope(index, { paths: ['.specify/templates/missing'] }), /template folder/);
}));

test('H187 review: a change report path that holds documents only at the base is no error', () => workTree(FILES, async root => {
  await git(root, 'rm', '-rq', `${FEATURE}/contracts`); await git(root, 'commit', '-qm', 'drop contracts');
  const report = await readChanges(await indexWorkspace(root), { base: 'HEAD~1', paths: [`${FEATURE}/contracts`] });
  assert.ok(report.scope);
}));

test('H187 review: the CLI reports a path with no analyzed document as an error', () => workTree(FILES, async root => {
  await assert.rejects(exec(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'analyze', root, '--path', 'src', '--json']),
    (error: { code: number; stderr: string }) => error.code !== 0 && error.stderr.includes('src holds no analyzed document.'));
}));

test('H187 review: classification edges', () => {
  assert.equal(classifyPath(`${FEATURE}/Contracts/Record.md`).role, 'plan');
  assert.equal(classifyPath(`${FEATURE}/Research.md`).role, 'context');
  assert.equal(isSpecCandidate(`${FEATURE}/contracts/api.yaml`, true), false);
  assert.equal(isSpecCandidate(`${FEATURE}/research/notes.md`, true), false);
  // H176 (#176): a folder without a number is not a Spec Kit feature, so its contract is no companion: it is a generic specification.
  assert.deepEqual([classifyPath('specs/x/contracts/record.md').framework, classifyPath('specs/x/contracts/record.md').role], ['generic', 'spec'], 'a feature folder without a number is not a Spec Kit feature');
});

test('H187 review: a bound stated only in a contract is never E1.2 evidence', () => workTree({
  ...FILES, [`${FEATURE}/contracts/record.md`]: '# Record\n\nThe record MUST be written within 2 seconds.\n',
}, async root => {
  const a = await analyze(await readScope(await indexWorkspace(root), { feature: FEATURE }));
  assert.ok(a.artifacts.some(x => x.path === `${FEATURE}/contracts/record.md`));
  assert.equal(a.practices.find(p => p.id === 'E1.2')!.evidence.some(e => e.path.includes('contracts/')), false);
}));

test('H187 review: a host analyzing its working folder implicitly keeps that folder\'s reading', () => workTree(FILES, async root => {
  const cli = (args: string[]) => exec(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), ...args], { cwd: join(root, 'src') });
  // The Claude hook runs `analyze --json` from the session folder for its focus scope.
  assert.deepEqual(JSON.parse((await cli(['analyze', '--json'])).stdout).artifacts.map((a: { path: string }) => a.path), ['AGENTS.md']);
  // Named explicitly with a root, the same folder says so.
  await assert.rejects(cli(['analyze', root, '--path', 'src', '--json']), (error: { stderr: string }) => error.stderr.includes('src holds no analyzed document.'));
  // A focus written with a trailing slash is the same folder.
  const index = await indexWorkspace(root, 'src/');
  assert.deepEqual((await readScope(index, { paths: ['src'] })).artifacts.map(a => a.path), ['AGENTS.md']);
}));

test('H187 review: a remembered host folder that no longer holds a document falls back to the default scope', () => workTree(FILES, async root => {
  const index = await indexWorkspace(root);
  assert.deepEqual(defaultScope(index, { kind: 'path', path: 'docs/drafts' }), { kind: 'all' });
  assert.deepEqual(defaultScope(index, { kind: 'path', path: `./${FEATURE}/` }), { kind: 'path', path: `./${FEATURE}/` });
}));

test('H187 review: research lines are not change-report checks, like checklist lines', () => workTree({
  ...FILES,
  [`${FEATURE}/research.md`]: '# Research\n\nDecision for FR-001: keep the event log.\n',
  [`${FEATURE}/contracts/record.md`]: '# Record\n\nThe record follows FR-001.\n',
}, async root => {
  await writeFile(join(root, `${FEATURE}/spec.md`), '# F\n\nFR-001: The system MUST record event 2.\n');
  const report = await readChanges(await indexWorkspace(root), { base: 'HEAD', feature: FEATURE });
  const checked = report.checks.map(c => c.path);
  assert.ok(checked.includes(`${FEATURE}/contracts/record.md`), JSON.stringify(report.checks));
  assert.ok(!checked.includes(`${FEATURE}/research.md`));
}));
