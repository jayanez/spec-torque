import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Git for qualification scratch repositories. The operator's git environment never reaches them: every `GIT_*`
 * variable is dropped (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_CONFIG_*`… could point the commands at
 * another repository or add configuration), the operator's global and system configuration is not read (an
 * `excludesFile` would drop fixtures from the commit, an `attributesFile` would convert their line endings), hooks are disabled, line endings are stored as copied (a Windows checkout
 * with `core.autocrlf` keeps both sides byte-identical), and no background maintenance runs after a commit (its lock
 * files would race with the no-writes snapshot).
 */
export function scratchGitEnv(root, environment = process.env) {
  const env = Object.fromEntries(Object.entries(environment).filter(([name]) => !/^GIT_/i.test(name)));
  return { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1',
    // A file that does not exist reads as empty on every platform; Git for Windows cannot open `os.devNull` (`\\.\nul`).
    GIT_CONFIG_GLOBAL: join(root, '.git', 'no-global-config') };
}
const OPTIONS = ['-c', 'user.name=qualification', '-c', 'user.email=qualification@example.invalid', '-c', 'commit.gpgsign=false',
  '-c', 'maintenance.auto=false', '-c', 'gc.auto=0', '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.fsmonitor=false'];

/** Runs git in a scratch repository with the isolated environment; hooks point at a folder that does not exist. */
export const scratchGit = (cwd, args) =>
  run('git', [...OPTIONS, '-c', `core.hooksPath=${join(cwd, '.git', 'no-hooks')}`, ...args], { cwd, env: scratchGitEnv(cwd), windowsHide: true });

// Mirrors `within` in src/node/scope.ts (scripts do not import src/node).
const inside = (root, path) => { const rel = relative(root, path); return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };

/** Creates a repository at `root` and fails unless git resolves its directory and work tree inside `root`. */
export async function initScratchRepository(root) {
  await scratchGit(root, ['init', '-q']);
  const [gitDir = '', toplevel = ''] = (await scratchGit(root, ['rev-parse', '--absolute-git-dir', '--show-toplevel'])).stdout.split(/\r?\n/);
  const canonical = await realpath(root);
  if (!inside(canonical, await realpath(gitDir)) || await realpath(toplevel) !== canonical) {
    throw new Error('Scratch git resolved a repository outside the scratch workspace; refusing to commit.');
  }
}

/** A scratch repository at `root` holding its current files in one commit. */
export async function commitScratchRepository(root, message = 'qualification baseline') {
  await initScratchRepository(root);
  await scratchGit(root, ['add', '-A']);
  await scratchGit(root, ['commit', '-qm', message]);
}
