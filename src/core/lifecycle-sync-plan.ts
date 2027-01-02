import { contentHash } from './artifacts.js';
import { sourceIdentifier, unprovenFormat, type SourceSnapshotV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';
import { REPRO_STEPS } from './lifecycle-provider.js';
import { mappingsOf } from './lifecycle-projection.js';
import { sealSyncPlan } from './lifecycle-sync-batch.js';
import { reconcileSnapshots } from './lifecycle-reconciliation.js';

export interface SyncPlanContext {
  accountId: string;
  workspace: string;
}

/** Preview existing field updates against an exact common capture. */
export async function planFieldUpdates(profile: SourceProfileV1, local: SourceSnapshotV1,
  external: SourceSnapshotV1, base: SourceSnapshotV1, context: SyncPlanContext) {
  if (!sourceIdentifier.safeParse(context.accountId).success || !context.workspace.trim()) {
    throw new Error('A synchronization plan requires an account and workspace.');
  }
  const report = reconcileSnapshots(profile, local, external, base);
  const localItems = new Map(local.items.map(item => [item.id, item]));
  const externalItems = new Map(external.items.map(item => [item.id, item]));
  const bindings = new Map(profile.bindings.map(binding => [binding.itemId, binding]));
  const operations = report.items.flatMap(item => item.fields.flatMap(field => {
    if (field.state !== 'local-change' && field.state !== 'external-change') return [];
    const localField = localItems.get(item.id)?.fields.find(entry => entry.id === field.fieldId);
    const externalField = externalItems.get(item.id)?.fields.find(entry => entry.id === field.fieldId);
    if (localField?.coverage !== 'observed' || externalField?.coverage !== 'observed') return [];
    const destination: 'local' | 'external' = field.state === 'local-change' ? 'external' : 'local';
    const localPath = bindings.get(item.id)?.localPath;
    return [{
      id: JSON.stringify([item.id, field.fieldId]),
      kind: 'update-field' as const,
      target: { itemId: item.id, fieldId: field.fieldId, destination,
        ...(destination === 'local' && localPath ? { localPath } : {}) },
      authority: field.authority,
      proposalTo: field.proposalTo,
      mode: 'unknown' as const,
      before: destination === 'external' ? externalField.evidence : localField.evidence,
      after: destination === 'external' ? localField.evidence : externalField.evidence,
      dependencies: [],
    }];
  }));
  const blockers = report.items.flatMap<{ itemId: string; fieldId?: string; reason: string }>(item => {
    if (item.coverage !== 'mapped') return [{ itemId: item.id, reason: item.coverage }];
    return item.fields.flatMap(field => ['unknown', 'forbidden', 'conflict', 'unbound'].includes(field.state)
      ? [{ itemId: item.id, fieldId: field.fieldId, reason: field.state }] : []);
  });
  // A text whose format is not proven is not offered to either side.
  for (const { target: { itemId, fieldId } } of operations) {
    if ([localItems, externalItems].some(items => unprovenFormat(items.get(itemId), fieldId))) {
      blockers.push({ itemId, fieldId, reason: 'unproven-format' });
    }
  }
  const allDependencies = (itemId: string) => [...new Set([
    ...(localItems.get(itemId)?.dependencies ?? []),
    ...(externalItems.get(itemId)?.dependencies ?? []),
  ])].sort();
  const dependencies = (itemId: string) => allDependencies(itemId).filter(id => bindings.has(id));
  for (const operation of operations) {
    if (operation.target.destination === 'local' && !operation.target.localPath) {
      blockers.push({ itemId: operation.target.itemId, fieldId: operation.target.fieldId, reason: 'missing-local-path' });
    }
  }
  const blockedItems = new Set(blockers.map(blocker => blocker.itemId));
  const orderedIds = [...bindings.keys()].sort();
  // A predecessor must be observed at the provider even if it has no mapped fields.
  for (const itemId of orderedIds) {
    if (allDependencies(itemId).some(id => externalItems.get(id)?.coverage !== 'observed')) {
      blockedItems.add(itemId);
      blockers.push({ itemId, reason: 'unobserved-predecessor' });
    }
  }
  const availableItems = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const itemId of orderedIds) {
      if (!blockedItems.has(itemId) && !availableItems.has(itemId) &&
          dependencies(itemId).every(id => availableItems.has(id))) {
        availableItems.add(itemId);
        changed = true;
      }
    }
  }
  for (const itemId of orderedIds) {
    if (!availableItems.has(itemId) && !blockedItems.has(itemId)) {
      blockers.push({ itemId, reason: 'unresolved-predecessor' });
    }
  }
  // Said after the rest is decided: a field that is only read holds back no other field and no item that depends on it.
  for (const itemId of orderedIds) {
    const item = externalItems.get(itemId) ?? localItems.get(itemId);
    if (item && profile.fields.some(({ itemKind, fieldId }) => itemKind === item.kind && fieldId === REPRO_STEPS) &&
        mappingsOf(profile.source.provider, profile, item).some(({ fieldId }) => fieldId === REPRO_STEPS)) {
      blockers.push({ itemId, fieldId: REPRO_STEPS, reason: 'read-only' });
    }
  }
  const eligible = operations.filter(operation => availableItems.has(operation.target.itemId));
  const operationsByItem = new Map<string, string[]>();
  for (const operation of eligible) {
    const ids = operationsByItem.get(operation.target.itemId) ?? [];
    ids.push(operation.id);
    operationsByItem.set(operation.target.itemId, ids);
  }
  const planned = eligible.map(operation => ({
    ...operation,
    dependencies: dependencies(operation.target.itemId).flatMap(id => operationsByItem.get(id) ?? []),
  }));
  const mapping = JSON.stringify({
    mode: profile.mode,
    fields: profile.fields.map(field =>
      JSON.stringify([field.itemKind, field.fieldId, field.role, field.authority])).sort(),
    bindings: profile.bindings.map(binding =>
      JSON.stringify([binding.itemId, binding.localPath, [...(binding.previousKeys ?? [])].sort()])).sort(),
  });
  const plan = {
    schemaVersion: '1.0',
    source: report.source,
    scope: report.scope,
    accountId: context.accountId,
    workspace: context.workspace,
    mappingRevision: await contentHash(mapping),
    revisions: report.revisions,
    blockers,
    operations: planned,
  };
  return sealSyncPlan(plan);
}
