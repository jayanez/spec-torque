import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot } from '../core/lifecycle.js';

/** Read an explicitly selected local file with a hard byte limit on the open handle. */
export async function readLifecycleFile(path: string) {
  let text: string;
  try {
    if (!(await lstat(path)).isFile()) throw new LifecycleSnapshotError('snapshot-unreadable');
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const stat = await file.stat();
      if (!stat.isFile()) throw new LifecycleSnapshotError('snapshot-unreadable');
      if (stat.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const buffer = Buffer.alloc(LIFECYCLE_SNAPSHOT_LIMIT + 1);
      let bytesRead = 0;
      while (bytesRead < buffer.length) {
        const chunk = await file.read({ buffer, offset: bytesRead, length: buffer.length - bytesRead });
        if (chunk.bytesRead === 0) break;
        bytesRead += chunk.bytesRead;
      }
      if (bytesRead > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const after = await file.stat();
      if (bytesRead !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) {
        throw new LifecycleSnapshotError('snapshot-unreadable');
      }
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead)); }
      catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
    } finally { await file.close(); }
  } catch (error) {
    if (error instanceof LifecycleSnapshotError) throw error;
    throw new LifecycleSnapshotError('snapshot-unreadable');
  }
  return text;
}

export async function readSourceSnapshot(path: string) {
  return parseSourceSnapshot(await readLifecycleFile(path));
}
