// Qualification scratch repositories (scripts/scratch-git.mjs): independent review of 0.4.0, findings #8 and #4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitScratchRepository, scratchGit } from '../scripts/scratch-git.mjs';

const exec = promisify(execFile);
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, env: cleanEnv() });

/** Sets environment variables for one test and restores them afterwards. */
function withEnv(t: test.TestContext, values: Record<string, string>) {
  const saved = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  Object.assign(process.env, values);
  t.after(() => { for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
}

test('an inherited GIT_DIR, GIT_WORK_TREE and GIT_INDEX_FILE never redirect the scratch commit to the operator repository (#8)', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-scratch-git-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const operator = join(temp, 'operator'), scratch = join(temp, 'scratch');
  await mkdir(operator); await mkdir(scratch);
  await git(operator, 'init', '-q');
  await writeFile(join(operator, 'work.md'), 'operator work in progress\n');
  await git(operator, 'add', 'work.md');
  await git(operator, 'commit', '-qm', 'operator');
  await writeFile(join(operator, 'unstaged.md'), 'not for a qualification commit\n');
  await writeFile(join(scratch, 'spec.md'), '# Spec\n');
  withEnv(t, { GIT_DIR: join(operator, '.git'), GIT_WORK_TREE: operator, GIT_INDEX_FILE: join(operator, '.git', 'index') });

  await commitScratchRepository(scratch);

  assert.equal((await git(operator, 'rev-list', '--count', 'HEAD')).stdout.trim(), '1', 'no commit in the operator repository');
  assert.equal((await git(operator, 'status', '--porcelain')).stdout, '?? unstaged.md\n', 'nothing staged in the operator repository');
  assert.equal((await git(scratch, 'ls-tree', '--name-only', 'HEAD')).stdout, 'spec.md\n');
  assert.equal((await scratchGit(scratch, ['status', '--porcelain'])).stdout, '', 'the snapshot status reads the scratch repository');
});

test('a scratch commit keeps every copied file and its bytes, whatever the operator configuration says (#4)', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-scratch-git-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const home = join(temp, 'home'), scratch = join(temp, 'scratch');
  await mkdir(home); await mkdir(scratch);
  await writeFile(join(home, 'ignore'), 'plan.md\n');
  await writeFile(join(home, 'attributes'), '* text=auto\n');
  await writeFile(join(home, '.gitconfig'), `[core]\n\tautocrlf = true\n\texcludesFile = ${join(home, 'ignore').replaceAll('\\', '/')}\n\tattributesFile = ${join(home, 'attributes').replaceAll('\\', '/')}\n`);
  withEnv(t, { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config') });
  await writeFile(join(scratch, 'spec.md'), '# Spec\r\n\r\n- FR-001: The system MUST log.\r\n');
  await writeFile(join(scratch, 'plan.md'), '# Plan\r\n');
  await commitScratchRepository(scratch);
  assert.equal((await scratchGit(scratch, ['ls-tree', '--name-only', 'HEAD'])).stdout, 'plan.md\nspec.md\n');
  const blob = (await scratchGit(scratch, ['cat-file', 'blob', 'HEAD:spec.md'])).stdout;
  assert.equal(blob, '# Spec\r\n\r\n- FR-001: The system MUST log.\r\n');
});

test('operator hooks do not run in a scratch repository (#8)', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-scratch-git-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const home = join(temp, 'home'), hooks = join(temp, 'hooks'), scratch = join(temp, 'scratch');
  await mkdir(home); await mkdir(hooks); await mkdir(scratch);
  await writeFile(join(hooks, 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  await writeFile(join(home, '.gitconfig'), `[core]\n\thooksPath = ${hooks.replaceAll('\\', '/')}\n`);
  withEnv(t, { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config') });
  await writeFile(join(scratch, 'spec.md'), '# Spec\n');
  await commitScratchRepository(scratch);
  assert.equal((await scratchGit(scratch, ['rev-list', '--count', 'HEAD'])).stdout.trim(), '1');
});
