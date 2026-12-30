import { lstat, realpath, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { FileState, SourceProfileV1 } from '../core/lifecycle-profile.js';
import { LifecycleSnapshotError } from '../core/lifecycle.js';
import { within } from './scope.js';

const absent = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');

/** What a path without a file is. `missing` only when the nearest existing part of it is inside the folder: a path that
 *  leaves the folder or ends in a dangling link cannot be checked. */
async function absentState(base: string, target: string): Promise<FileState> {
  let nearest = target;
  while (!await lstat(nearest).then(() => true, error => !absent(error))) nearest = dirname(nearest);
  // The target itself exists only as a dangling link.
  if (nearest === target) return 'unreadable';
  return realpath(nearest).then(real => within(base, real) ? 'missing' : 'unreadable', () => 'unreadable');
}

/** Whether the files that a profile names exist in the chosen folder. No file content is read. */
export async function profileFileStates(root: string, profile: SourceProfileV1) {
  const base = await realpath(root).catch(() => undefined);
  if (base === undefined || !await stat(base).then(entry => entry.isDirectory(), () => false)) {
    throw new LifecycleSnapshotError('root-unreadable');
  }
  const paths = new Set([
    ...profile.bindings.flatMap(entry => entry.localPath ?? []),
    ...(profile.features ?? []).flatMap(feature => feature.plan?.from === 'repository' ? feature.plan.path : []),
  ]);
  const states = new Map<string, FileState>();
  for (const path of paths) {
    const target = resolve(base, path);
    try {
      const real = await realpath(target);
      states.set(path, within(base, real) && (await stat(real)).isFile() ? 'present' : 'unreadable');
    } catch (error) { states.set(path, absent(error) ? await absentState(base, target) : 'unreadable'); }
  }
  return states;
}
