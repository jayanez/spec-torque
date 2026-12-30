import { lstat, realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FileState, SourceProfileV1 } from '../core/lifecycle-profile.js';
import { LifecycleSnapshotError } from '../core/lifecycle.js';
import { within } from './scope.js';

const absent = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');

/** Whether the files that a profile names exist in the chosen folder. No file content is read. */
export async function profileFileStates(root: string, profile: SourceProfileV1) {
  let base: string;
  try {
    base = await realpath(root);
    if (!(await stat(base)).isDirectory()) throw new LifecycleSnapshotError('root-unreadable');
  } catch { throw new LifecycleSnapshotError('root-unreadable'); }
  const paths = new Set([
    ...profile.bindings.flatMap(entry => entry.localPath ?? []),
    ...(profile.features ?? []).flatMap(feature => feature.plan?.from === 'repository' ? feature.plan.path : []),
  ]);
  const states = new Map<string, FileState>();
  for (const path of paths) {
    try {
      const target = resolve(base, path);
      await lstat(target);
      const real = await realpath(target);
      states.set(path, within(base, real) && (await stat(real)).isFile() ? 'present' : 'unreadable');
    } catch (error) { states.set(path, absent(error) ? 'missing' : 'unreadable'); }
  }
  return states;
}
