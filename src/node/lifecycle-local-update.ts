import { contentHash } from '../core/artifacts.js';
import type { SourceEvidenceV1 } from '../core/lifecycle.js';
import { lifecycleFile, lifecycleRootIdentity, SecureLocalFilesUnavailable, type LifecycleRootIdentity } from './lifecycle-safe-file.js';

interface LocalUpdate {
  target: { itemId: string; fieldId: string; destination: string; localPath?: string };
  before: SourceEvidenceV1;
  after: SourceEvidenceV1;
}

/** Bind the reviewed excerpt to its whole-file hash before a local effect. */
export function localLifecycleUpdates(workspace: string, rootIdentity?: LifecycleRootIdentity) {
  let identity: Promise<LifecycleRootIdentity> | undefined = rootIdentity ? Promise.resolve(rootIdentity)
    : process.platform === 'linux' ? lifecycleRootIdentity(workspace) : undefined;
  if (identity) void identity.catch(() => {});
  const root = () => identity ??= lifecycleRootIdentity(workspace);
  const readText = async (path: string, durable = false) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    .decode(await lifecycleFile(workspace, await root(), path, undefined, durable));
  const expected = new Map<string, { beforeHash: string; after: string }>();
  const key = (operation: LocalUpdate) => JSON.stringify([operation.target.itemId, operation.target.fieldId]);

  return {
    async capability(operation: LocalUpdate): Promise<'direct' | 'blocked' | 'unknown'> {
      const { localPath, destination } = operation.target;
      if (destination !== 'local' || !localPath || operation.before.revision.kind !== 'sha256' ||
          operation.before.format !== operation.after.format || process.platform !== 'linux') return 'unknown';
      let text: string;
      try { text = await readText(localPath); }
      catch (error) {
        if (error instanceof SecureLocalFilesUnavailable) return 'unknown';
        throw error;
      }
      if (await contentHash(text) !== operation.before.revision.value) return 'blocked';
      const starts = [0];
      for (const match of text.matchAll(/\r\n|\n|\r/g)) starts.push(match.index! + match[0].length);
      const offset = starts[operation.before.firstLine - 1];
      if (offset === undefined || text.slice(offset, offset + operation.before.original.length) !== operation.before.original) {
        return 'blocked';
      }
      const after = text.slice(0, offset) + operation.after.original + text.slice(offset + operation.before.original.length);
      expected.set(key(operation), { beforeHash: operation.before.revision.value, after });
      return 'direct';
    },
    async verificationHash(operation: LocalUpdate) {
      const value = expected.get(key(operation));
      if (!value) throw new Error('Local field update has not been checked.');
      return contentHash(value.after);
    },
    async verifyHash(operation: LocalUpdate, hash: string | undefined) {
      if (!hash || !/^[a-f0-9]{64}$/.test(hash) || !operation.target.localPath) return false;
      if (operation.before.revision.kind !== 'sha256') return false;
      const text = await readText(operation.target.localPath, true);
      if (await contentHash(text) !== hash) return false;
      const starts = [0];
      for (const match of text.matchAll(/\r\n|\n|\r/g)) starts.push(match.index! + match[0].length);
      const offset = starts[operation.before.firstLine - 1];
      if (offset === undefined || text.slice(offset, offset + operation.after.original.length) !== operation.after.original) {
        return false;
      }
      const reconstructed = text.slice(0, offset) + operation.before.original + text.slice(offset + operation.after.original.length);
      return await contentHash(reconstructed) === operation.before.revision.value;
    },
    async apply(operation: LocalUpdate) {
      const value = expected.get(key(operation));
      if (!value || !operation.target.localPath) throw new Error('Local field update has not been checked.');
      await lifecycleFile(workspace, await root(), operation.target.localPath, { hash: value.beforeHash, text: value.after });
    },
    async verify(operation: LocalUpdate) {
      const value = expected.get(key(operation));
      return Boolean(value && operation.target.localPath &&
        await readText(operation.target.localPath, true) === value.after);
    },
  };
}
