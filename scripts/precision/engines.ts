import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const repository = fileURLToPath(new URL('../..', import.meta.url));
export const git = (...args: string[]) => execFileSync('git', args, { cwd: repository, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const commit = (ref: string) => git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`);

export async function loadEngine(root: string) {
  const load = (path: string) => import(pathToFileURL(join(root, path)).href);
  const [rules, artifacts, workspace] = await Promise.all([
    load('src/core/analyze.ts') as Promise<typeof import('../../src/core/analyze.js')>,
    load('src/core/artifacts.ts') as Promise<typeof import('../../src/core/artifacts.js')>,
    load('src/node/workspace.ts') as Promise<typeof import('../../src/node/workspace.js')>,
  ]);
  return { ...rules, ...artifacts, ...workspace };
}
export type Engine = Awaited<ReturnType<typeof loadEngine>>;

/**
 * Extract the committed engine sources of one revision and import them. `liftDocumentLimit` removes the
 * 500-document analysis guard in this copy only (measurement of large scopes; the 1 MB guard stays).
 */
export async function archiveEngine(revision: string, directory: string, liftDocumentLimit = false): Promise<Engine> {
  await mkdir(directory);
  // Extract from a file, not stdin: bsdtar (macOS) stops reading at the end-of-archive marker,
  // so piping git archive's trailing padding into it can fail with EPIPE.
  const snapshot = join(directory, '.snapshot.tar');
  // From 98b (#98) the engine renders its English messages from src/locales; earlier revisions have no such folder.
  const locales = spawnSync('git', ['cat-file', '-e', `${revision}:src/locales`], { cwd: repository }).status === 0 ? ['src/locales'] : [];
  execFileSync('git', ['archive', '-o', snapshot, revision, 'package.json', 'src/core', 'src/node', ...locales], { cwd: repository });
  execFileSync('tar', ['-xf', snapshot, '-C', directory]);
  await rm(snapshot);
  if (liftDocumentLimit) {
    const file = join(directory, 'src/core/analyze.ts');
    const guard = 'if (set.artifacts.length > 500 || ';
    const source = await readFile(file, 'utf8');
    if (source.split(guard).length !== 2) throw new Error('The 500-document guard was not found exactly once.');
    await writeFile(file, source.replace(guard, 'if ('));
  }
  return loadEngine(directory);
}
