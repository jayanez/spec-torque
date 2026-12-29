import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { sealSyncPlan, selectSyncBatch, type OperationDependencies } from '../core/lifecycle-sync-batch.js';
import { syncJournalDirectory, type SyncReceiptEntry } from './lifecycle-sync-execution.js';

const headerSchema = z.strictObject({ schemaVersion: z.literal('1.0'), batchDigest: z.string().regex(/^[a-f0-9]{64}$/) });
const entrySchema = z.strictObject({
  acknowledged: z.literal(true).optional(),
  afterHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  index: z.number().int().min(0),
  outcome: z.enum(['pending', 'awaiting-manual', 'unverified', 'verified', 'uncertain', 'blocked']),
});

/** Reconcile an interrupted batch by observation only. The caller supplies the original reviewed plan. */
export async function recoverSyncBatch<T extends OperationDependencies>(
  directory: string,
  plan: { digest: string; operations: readonly T[] },
  selection: readonly string[] | undefined,
  verify: (operation: T, afterHash: string | undefined, acknowledged: boolean) => Promise<boolean>,
) {
  const { digest, ...body } = plan;
  if ((await sealSyncPlan(body)).digest !== digest) throw new Error('Recovery plan digest is invalid.');
  const batch = await selectSyncBatch(plan, selection);
  const path = join(directory, batch.digest + '.jsonl');
  const lock = await open(path + '.recovery', 'wx', 0o600);
  try {
    const file = await open(path, constants.O_RDWR | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > 1_000_000 ||
          (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) {
        throw new Error('Recovery journal is unsafe or exceeds its size limit.');
      }
      const text = await file.readFile('utf8');
      const boundary = text.lastIndexOf('\n') + 1;
      if (!boundary) throw new Error('Recovery journal has an incomplete record.');
      const prefix = text.slice(0, boundary);
      const [header, ...lines] = prefix.trimEnd().split('\n').map(line => JSON.parse(line) as unknown);
      const parsed = headerSchema.parse(header);
      if (parsed.batchDigest !== batch.digest) throw new Error('Recovery batch does not match the journal.');
      const entries = lines.map(line => entrySchema.parse(line));
      const latest = new Map<number, typeof entries[number]['outcome']>();
      const acknowledgements = new Set<number>();
      const hashes = new Map<number, string>();
      let previousIndex = -1;
      for (const entry of entries) {
        const prior = latest.get(entry.index);
        const validTransition = prior === undefined
          ? ['pending', 'awaiting-manual', 'blocked'].includes(entry.outcome)
          : prior === 'pending' || prior === 'awaiting-manual'
            ? ['verified', 'unverified', 'uncertain', 'blocked'].includes(entry.outcome)
            : prior === 'blocked' ? false : ['verified', 'uncertain'].includes(entry.outcome);
        if (entry.index >= batch.operations.length || entry.index < previousIndex ||
            entry.index > previousIndex + 1 ||
            !validTransition ||
            (entry.index > previousIndex && previousIndex >= 0 && latest.get(previousIndex) !== 'verified')) {
          throw new Error('Recovery journal has an invalid operation sequence.');
        }
        if (entry.acknowledged) {
          if (prior !== 'pending' || entry.outcome === 'blocked') throw new Error('Invalid acknowledgement sequence.');
          acknowledgements.add(entry.index);
        }
        if (entry.afterHash) {
          if (hashes.has(entry.index) && hashes.get(entry.index) !== entry.afterHash) {
            throw new Error('Recovery journal changed the expected local file hash.');
          }
          hashes.set(entry.index, entry.afterHash);
        }
        latest.set(entry.index, entry.outcome);
        previousIndex = entry.index;
      }
      if (prefix !== text) {
        const sidecar = await open(path + '.' + randomUUID() + '.torn', 'wx', 0o600);
        try {
          await sidecar.writeFile(text.slice(boundary));
          await sidecar.sync();
        } finally { await sidecar.close(); }
        await syncJournalDirectory(directory);
        await file.truncate(Buffer.byteLength(prefix));
        await file.sync();
      }
      const receipts: SyncReceiptEntry[] = [];
      for (const [index, operation] of batch.operations.entries()) {
        const recorded = latest.get(index);
        // Unstarted and denied operations require a fresh reviewed plan before execution.
        if (recorded === undefined || recorded === 'blocked') break;
        let matched = false;
        try { matched = await verify(operation, hashes.get(index), acknowledgements.has(index)); } catch { /* Keep unavailable observations uncertain. */ }
        const outcome = matched ? 'verified' as const : 'uncertain' as const;
        receipts.push({ operationId: operation.id, outcome });
        if (index === previousIndex) {
          const record = JSON.stringify({ index, outcome }) + '\n';
          await file.write(record, (await file.stat()).size, 'utf8');
          await file.sync();
        }
        if (!matched) break;
      }
      return { batchDigest: batch.digest, operations: receipts, complete:
        receipts.length === batch.operations.length && receipts.every(entry => entry.outcome === 'verified') };
    } finally { await file.close(); }
  } finally {
    await lock.close();
    await unlink(path + '.recovery');
  }
}
