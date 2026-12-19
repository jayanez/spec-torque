import { canonicalSyncData, sealSyncPlan, selectSyncBatch, type OperationDependencies } from '../core/lifecycle-sync-batch.js';

interface ApprovableOperation extends OperationDependencies {
  mode: 'direct' | 'assisted' | 'blocked' | 'unknown';
}

type ReviewedPlan<T extends ApprovableOperation> = {
  digest: string;
  operations: readonly T[];
};

function freezeApprovalData<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeApprovalData(child);
    Object.freeze(value);
  }
  return value;
}

async function checkedBatch<P extends ReviewedPlan<ApprovableOperation>>(
  plan: P, selection?: readonly string[],
) {
  const snapshot = freezeApprovalData(canonicalSyncData(plan));
  const { digest, ...body } = snapshot;
  const normalized = await sealSyncPlan(body);
  if (normalized.digest !== digest) {
    throw new Error('Synchronization plan content does not match its digest.');
  }
  const reviewedPlan = freezeApprovalData(normalized) as P;
  const batch = await selectSyncBatch<P['operations'][number]>(reviewedPlan, selection);
  return { reviewedPlan, batch: freezeApprovalData(batch) };
}

/** Issue a single-use handoff after interactive review in a trusted process. */
export async function reviewSyncApproval<P extends ReviewedPlan<ApprovableOperation>>(
  plan: P,
  selection: readonly string[] | undefined,
  confirm: (plan: P, batch: Awaited<ReturnType<typeof selectSyncBatch<P['operations'][number]>>>) => Promise<boolean>,
) {
  const ids = selection && [...selection];
  const { reviewedPlan, batch: reviewed } = await checkedBatch<P>(plan, ids);
  if (!reviewed.operations.length || reviewed.operations.some(op => op.mode !== 'direct' && op.mode !== 'assisted')) {
    throw new Error('Every selected operation requires a verified execution mode.');
  }
  const digest = reviewed.digest;
  if (!await confirm(reviewedPlan, reviewed)) return undefined;

  let used = false;
  return async (readCurrent: () => Promise<P>) => {
    if (used) throw new Error('Synchronization approval has already been consumed.');
    used = true;
    const { batch: current } = await checkedBatch<P>(await readCurrent(), ids);
    if (current.digest !== digest) throw new Error('Synchronization approval is stale. Review the current batch.');
    return current;
  };
}
