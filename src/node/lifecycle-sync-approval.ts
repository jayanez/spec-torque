import { sealSyncPlan, selectSyncBatch, type OperationDependencies } from '../core/lifecycle-sync-batch.js';

interface ApprovableOperation extends OperationDependencies {
  mode: 'direct' | 'assisted' | 'blocked' | 'unknown';
}

type ReviewedPlan<T extends ApprovableOperation> = {
  digest: string;
  operations: readonly T[];
};

async function checkedBatch<P extends ReviewedPlan<ApprovableOperation>>(
  plan: P, selection?: readonly string[],
) {
  const { digest, ...body } = plan;
  if ((await sealSyncPlan(body)).digest !== digest) {
    throw new Error('Synchronization plan content does not match its digest.');
  }
  return selectSyncBatch<P['operations'][number]>(plan, selection);
}

/** Issue a single-use handoff after interactive review in a trusted process. */
export async function reviewSyncApproval<P extends ReviewedPlan<ApprovableOperation>>(
  plan: P,
  selection: readonly string[] | undefined,
  confirm: (plan: P, batch: Awaited<ReturnType<typeof selectSyncBatch<P['operations'][number]>>>) => Promise<boolean>,
) {
  const ids = selection && [...selection];
  const reviewed = await checkedBatch<P>(plan, ids);
  if (!reviewed.operations.length || reviewed.operations.some(op => op.mode === 'blocked' || op.mode === 'unknown')) {
    throw new Error('Every selected operation requires a verified execution mode.');
  }
  const digest = reviewed.digest;
  if (!await confirm(plan, reviewed)) return undefined;

  let used = false;
  return async (readCurrent: () => Promise<P>) => {
    if (used) throw new Error('Synchronization approval has already been consumed.');
    used = true;
    const current = await checkedBatch<P>(await readCurrent(), ids);
    if (current.digest !== digest) throw new Error('Synchronization approval is stale. Review the current batch.');
    return current;
  };
}
