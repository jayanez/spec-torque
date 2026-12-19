import { constants } from 'node:fs';
import { open, rename, unlink, type FileHandle } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';

export class SecureLocalFilesUnavailable extends Error {
  constructor() { super('Secure local Lifecycle writes require Linux with procfs.'); }
}

const noFollow = constants.O_NOFOLLOW;
const directoryFlags = constants.O_RDONLY | constants.O_DIRECTORY | noFollow;
const anchored = (directory: FileHandle, name: string) => '/proc/self/fd/' + directory.fd + '/' + name;
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export type LifecycleRootIdentity = { dev: bigint; ino: bigint };

async function openRoot(root: string) {
  if (process.platform !== 'linux' || !noFollow || !constants.O_DIRECTORY) throw new SecureLocalFilesUnavailable();
  let directory = await open('/', directoryFlags);
  try {
    for (const part of resolve(root).split('/').filter(Boolean)) {
      const next = await open(anchored(directory, part), directoryFlags);
      await directory.close();
      directory = next;
    }
    return directory;
  } catch (error) {
    await directory.close();
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const probe = await open('/proc/self/fd', constants.O_RDONLY | constants.O_DIRECTORY).catch(() => undefined);
      if (!probe) throw new SecureLocalFilesUnavailable();
      await probe.close();
    }
    throw error;
  }
}

export async function lifecycleRootIdentity(root: string): Promise<LifecycleRootIdentity> {
  const directory = await openRoot(root);
  try {
    const info = await directory.stat({ bigint: true });
    return { dev: info.dev, ino: info.ino };
  } finally { await directory.close(); }
}

async function readFileAt(directory: FileHandle, name: string, durable = false) {
  const file = await open(anchored(directory, name), constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > 1_000_000) throw new Error('Unsafe local Lifecycle file.');
    const buffer = Buffer.alloc(1_000_001);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > 1_000_000) throw new Error('Local Lifecycle file exceeds the size limit.');
    if (durable) await file.sync();
    return { bytes: buffer.subarray(0, offset), info };
  } finally { await file.close(); }
}

/** Open each directory without following links. Linux procfs paths retain the
 * opened directory identity for subsequent operations, including rename. */
export async function lifecycleFile(root: string, identity: LifecycleRootIdentity, path: string, update?: { hash: string; text: string },
  durable = false): Promise<Buffer> {
  if (process.platform !== 'linux' || !noFollow || !constants.O_DIRECTORY) throw new SecureLocalFilesUnavailable();
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes('\0') ||
      path.split('/').some(part => !part || part === '.' || part === '..') || !/\.md$/i.test(path)) {
    throw new Error('Invalid local Lifecycle path.');
  }
  const parts = path.split('/');
  const name = parts.pop()!;
  let directory = await openRoot(root);
  try {
    const rootInfo = await directory.stat({ bigint: true });
    if (rootInfo.dev !== identity.dev || rootInfo.ino !== identity.ino) throw new Error('Local Lifecycle workspace changed.');
    for (const part of parts) {
      let next: FileHandle;
      try { next = await open(anchored(directory, part), directoryFlags); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT' && directory.fd >= 0) {
          // A missing procfs cannot safely be replaced with ordinary paths.
          try { const probe = await open('/proc/self/fd/' + directory.fd, constants.O_RDONLY | constants.O_DIRECTORY); await probe.close(); }
          catch { throw new SecureLocalFilesUnavailable(); }
        }
        throw error;
      }
      await directory.close();
      directory = next;
    }
    if (!update) {
      const { bytes, info } = await readFileAt(directory, name, durable);
      if (durable) {
        await directory.sync();
        const current = await open(anchored(directory, name), constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
        try {
          const stat = await current.stat();
          if (stat.dev !== info.dev || stat.ino !== info.ino) throw new Error('Source changed: this edit is stale.');
        } finally { await current.close(); }
      }
      return bytes;
    }
    const lockPath = anchored(directory, name + '.spectorque-lock');
    const lock = await open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow, 0o600);
    const tempPath = anchored(directory, name + '.' + randomUUID() + '.tmp');
    let created = false;
    try {
      const { bytes, info } = await readFileAt(directory, name);
      if (info.uid !== process.getuid!()) throw new Error('Local Lifecycle file has a different owner.');
      if (digest(bytes) !== update.hash) throw new Error('Source changed: this edit is stale.');
      const updated = Buffer.from(update.text);
      if (updated.length > 1_000_000) throw new Error('Local Lifecycle file exceeds the size limit.');
      const temp = await open(tempPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow, 0o600);
      created = true;
      try {
        await temp.writeFile(updated);
        await temp.chmod(info.mode & 0o777);
        await temp.sync();
      } finally { await temp.close(); }
      const current = await readFileAt(directory, name);
      if (!current.bytes.equals(bytes) || current.info.dev !== info.dev || current.info.ino !== info.ino) {
        throw new Error('Source changed: this edit is stale.');
      }
      // The lock coordinates SpecTorque writers, not unrelated editors.
      await rename(tempPath, anchored(directory, name));
      created = false;
      await directory.sync();
      return Buffer.alloc(0);
    } finally {
      if (created) await unlink(tempPath).catch(() => {});
      await lock.close();
      await unlink(lockPath).catch(() => {});
    }
  } finally { await directory.close(); }
}
