import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { reviewSyncApproval } from './lifecycle-sync-approval.js';
import { LifecycleWaitError } from '../core/lifecycle-provider.js';
import type { selectSyncBatch, OperationDependencies } from '../core/lifecycle-sync-batch.js';

interface ExecutableOperation extends OperationDependencies {
  mode: 'direct' | 'assisted' | 'blocked' | 'unknown';
}

type ExecutablePlan = {
  digest: string;
  operations: readonly ExecutableOperation[];
};

export type SyncOutcome = 'pending' | 'awaiting-manual' | 'unverified' | 'verified' | 'uncertain' | 'blocked';

export interface SyncReceiptEntry {
  operationId: string;
  outcome: SyncOutcome;
}

/** Persist the new journal name where directory fsync is supported. Windows does not
 * expose directory fsync through Node; there the journal protects process crashes. */
export async function syncJournalDirectory(directory: string) {
  if (process.platform === 'win32') return;
  const handle = await open(directory, 'r');
  try { await handle.sync(); } finally { await handle.close(); }
}

interface SyncExecution<P extends ExecutablePlan> {
  journalDirectory: string;
  plan: P;
  selection?: readonly string[];
  confirm: (plan: P, batch: Awaited<ReturnType<typeof selectSyncBatch<P['operations'][number]>>>) => Promise<boolean>;
  readCurrentPlan: () => Promise<P>;
  /** Check identity, permission, and revision immediately before each effect. */
  canProceed: (operation: P['operations'][number]) => Promise<boolean>;
  verificationHash?: (operation: P['operations'][number]) => Promise<string | undefined>;
  apply: (operation: P['operations'][number]) => Promise<void>;
  awaitManualAction: (operation: P['operations'][number]) => Promise<void>;
  /** Read the original target independently and confirm the exact intended postcondition. */
  verify: (operation: P['operations'][number], acknowledged: boolean) => Promise<boolean>;
  /** Tells the operator what a receipt cannot: why a sent update is still unresolved. */
  report?: (text: string) => void;
}

/** Execute a reviewed batch once. Any unresolved receipt stops the batch. */
export async function executeSyncBatch<P extends ExecutablePlan>(execution: SyncExecution<P>) {
  const consume = await reviewSyncApproval(execution.plan, execution.selection, execution.confirm);
  if (!consume) return undefined;
  const batch = await consume(execution.readCurrentPlan);
  const receipts: SyncReceiptEntry[] = [];
  const journal = join(execution.journalDirectory, batch.digest + '.jsonl');
  // Recovery takes the same lock. A crash leaves it in place for operator inspection.
  const lock = await open(journal + '.recovery', 'wx', 0o600);
  try {
    const file = await open(journal, 'wx', 0o600);
    try {
      await file.writeFile(JSON.stringify({ schemaVersion: '1.0', batchDigest: batch.digest }) + '\n');
      await file.sync();
      await syncJournalDirectory(execution.journalDirectory);
      for (const [index, operation] of batch.operations.entries()) {
        // Use the sequence number in persisted evidence. Operation IDs may contain private identifiers.
        const record = async (outcome: SyncOutcome, afterHash?: string, acknowledged = false) => {
          if (afterHash !== undefined && !/^[a-f0-9]{64}$/.test(afterHash)) throw new Error('Invalid local verification hash.');
          await file.writeFile(JSON.stringify({ index, outcome, ...(acknowledged ? { acknowledged } : {}), ...(afterHash ? { afterHash } : {}) }) + '\n');
          await file.sync();
        };
        const manual = operation.mode === 'assisted';
        await record(manual ? 'awaiting-manual' : 'pending', await execution.verificationHash?.(operation));
        let ready: boolean;
        try { ready = await execution.canProceed(operation); }
        catch { ready = false; }
        const block = async () => {
          await record('blocked');
          receipts.push({ operationId: operation.id, outcome: 'blocked' });
        };
        if (!ready) {
          await block();
          break;
        }
        let acknowledged = false;
        try {
          await (manual ? execution.awaitManualAction(operation) : execution.apply(operation));
          acknowledged = true;
        } catch (error) {
          // A write is never refused for its wait once sent: this one did not leave.
          if (error instanceof LifecycleWaitError) {
            await block();
            break;
          }
          // The effect could have happened. Read the original target before doing anything else.
        }
        let outcome: SyncOutcome;
        try {
          outcome = await execution.verify(operation, acknowledged) ? 'verified' : acknowledged ? 'unverified' : 'uncertain';
        } catch (error) {
          outcome = 'uncertain';
          if (acknowledged && !manual && error instanceof LifecycleWaitError) {
            execution.report?.('The update was sent, but the provider asks to wait ' + error.seconds +
              ' seconds before it can be verified, so its result is uncertain. Do not apply it again: ' +
              'wait that long, then run the same command with --recover.\n');
          }
        }
        await record(outcome, undefined, acknowledged && !manual);
        receipts.push({ operationId: operation.id, outcome });
        if (outcome !== 'verified') break;
      }
    } finally { await file.close(); }
  } finally {
    await lock.close();
    await unlink(journal + '.recovery');
  }
  return { batchDigest: batch.digest, operations: receipts, complete:
    receipts.length === batch.operations.length && receipts.every(entry => entry.outcome === 'verified') };
}
