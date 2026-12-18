import { contentHash } from './artifacts.js';

export interface OperationDependencies {
  id: string;
  dependencies: readonly string[];
}

/** Validate and order operations before selecting a dependency-closed batch. */
export function orderSyncOperations<T extends OperationDependencies>(
  operations: readonly T[], selection?: readonly string[],
): T[] {
  const byId = new Map(operations.map(operation => [operation.id, operation]));
  if (byId.size !== operations.length) throw new Error('Duplicate synchronization operation ID.');
  const selected = selection && new Set(selection);
  if (selected && (selected.size !== selection.length || selected.size === 0 ||
      [...selected].some(id => !byId.has(id)))) {
    throw new Error('Select unique operation IDs from this plan.');
  }

  const ordered: T[] = [];
  const completed = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string) {
    if (completed.has(id)) return;
    if (visiting.has(id)) throw new Error('Synchronization operations contain a dependency cycle.');
    const operation = byId.get(id);
    if (!operation) throw new Error('Synchronization plan contains an unknown predecessor.');
    visiting.add(id);
    for (const predecessor of [...operation.dependencies].sort()) visit(predecessor);
    visiting.delete(id);
    completed.add(id);
    ordered.push(operation);
  }
  for (const id of [...byId.keys()].sort()) visit(id);
  if (!selected) return ordered;
  const batch = ordered.filter(operation => selected.has(operation.id));
  if (batch.some(operation => operation.dependencies.some(id => !selected.has(id)))) {
    throw new Error('Selection omits a mandatory synchronization predecessor.');
  }
  return batch;
}

/** The digest covers the exact reviewed content and operation order. */
export async function sealSyncPlan<O extends OperationDependencies, T extends object>(body: T & { operations: readonly O[] }) {
  const operations = orderSyncOperations(body.operations);
  const plan = { ...body, operations };
  return { ...plan, digest: await contentHash(JSON.stringify(plan)) };
}

export async function selectSyncBatch<T extends OperationDependencies>(
  plan: { digest: string; operations: readonly T[] }, selection?: readonly string[],
) {
  const operations = orderSyncOperations(plan.operations, selection);
  const batch = { planDigest: plan.digest, operations };
  return { ...batch, digest: await contentHash(JSON.stringify(batch)) };
}
