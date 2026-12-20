import type { LifecycleItemV1, SourceSnapshotV1 } from './lifecycle.js';
import { fieldAuthority, requireMatchingSource, type SourceProfileV1 } from './lifecycle-profile.js';

/** A missing observation never proves that a provider or local field was deleted. */
export type FieldObservation =
  | { state: 'observed'; value: string }
  | { state: 'retired' }
  | { state: 'unknown' };

export type ReconciliationState =
  | 'unbound' | 'unknown' | 'unchanged' | 'equal-change'
  | 'local-change' | 'external-change' | 'conflict' | 'retired';

export interface FieldReconciliation {
  state: ReconciliationState;
  authority: 'local' | 'external';
  proposalTo?: 'local' | 'external';
}

/** Compare exact field values. Binding and confirmation of retirement belong to the caller. */
export function reconcileField(
  base: FieldObservation | undefined,
  local: FieldObservation,
  external: FieldObservation,
  authority: 'local' | 'external',
): FieldReconciliation {
  if (base?.state === 'unknown' || local.state === 'unknown' || external.state === 'unknown') {
    return { state: 'unknown', authority };
  }
  if (local.state === 'retired' || external.state === 'retired') {
    return { state: 'retired', authority };
  }
  if (!base) return { state: 'unbound', authority };
  if (base.state === 'retired') return { state: 'conflict', authority };
  const localChanged = local.value !== base.value;
  const externalChanged = external.value !== base.value;
  if (!localChanged && !externalChanged) return { state: 'unchanged', authority };
  if (local.value === external.value) return { state: 'equal-change', authority };
  if (localChanged && externalChanged) return { state: 'conflict', authority };
  if (localChanged) {
    return { state: 'local-change', authority, ...(authority === 'external' ? { proposalTo: 'external' as const } : {}) };
  }
  return { state: 'external-change', authority, ...(authority === 'local' ? { proposalTo: 'local' as const } : {}) };
}


function observe(field: LifecycleItemV1['fields'][number] | undefined): FieldObservation {
  if (field?.coverage !== 'observed') return { state: 'unknown' };
  return { state: 'observed', value: JSON.stringify([field.evidence.format, field.evidence.original]) };
}

/** Reconcile only explicit profile bindings and preserve uncertainty for missing observations. */
export function reconcileSnapshots(profile: SourceProfileV1, local: SourceSnapshotV1,
  external: SourceSnapshotV1, base?: SourceSnapshotV1, retired?: { itemId: string; fieldId: string }) {
  if (profile.mode !== 'hybrid') throw new Error('Reconciliation requires a hybrid Lifecycle profile.');
  requireMatchingSource(local, profile);
  requireMatchingSource(external, { ...profile, mode: external.mode });
  if (base) requireMatchingSource(base, { ...profile, mode: base.mode });
  if ([external, ...(base ? [base] : [])].some(capture =>
    capture.language !== local.language || capture.origin !== local.origin)) {
    throw new Error('Reconciliation requires matching capture language and provenance.');
  }
  const localItems = new Map(local.items.map(item => [item.id, item]));
  const externalItems = new Map(external.items.map(item => [item.id, item]));
  const baseItems = new Map(base?.items.map(item => [item.id, item]));
  const itemIds = new Set(profile.bindings.map(binding => binding.itemId));
  if (itemIds.size !== profile.bindings.length) throw new Error('Reconciliation requires unique item bindings.');
  const localPaths = profile.bindings.flatMap(binding => binding.localPath === undefined ? [] : [binding.localPath]);
  if (new Set(localPaths).size !== localPaths.length) throw new Error('Reconciliation requires unique local path bindings.');
  let retirementMatched = false;
  const items = [...itemIds].sort().map(id => {
    const currentLocal = localItems.get(id);
    const currentExternal = externalItems.get(id);
    const common = baseItems.get(id);
    const kinds = new Set([currentLocal?.kind, currentExternal?.kind, common?.kind].filter(Boolean));
    const kind = kinds.size === 1 ? kinds.values().next().value : undefined;
    const mappings = profile.fields.filter(field => field.itemKind === kind)
      .sort((a, b) => a.fieldId < b.fieldId ? -1 : a.fieldId === b.fieldId ? 0 : 1);
    const fields = mappings.map(mapping => {
      const fieldId = mapping.fieldId;
      const localField = currentLocal?.fields.find(field => field.id === fieldId);
      const externalField = currentExternal?.fields.find(field => field.id === fieldId);
      const baseField = common?.fields.find(field => field.id === fieldId);
      const confirmed = retired?.itemId === id && retired.fieldId === fieldId;
      const authority = fieldAuthority(mapping, profile.mode);
      if (confirmed) {
        if (!baseField || baseField.coverage !== 'observed' || externalField?.coverage === 'observed') {
          throw new Error('Retirement requires a previously observed field and no current external value.');
        }
        retirementMatched = true;
        return { fieldId, state: 'retired', authority } as const;
      }
      const formats = new Set([localField, externalField, baseField].flatMap(field =>
        field?.coverage === 'observed' ? [field.evidence.format] : []));
      const result = formats.size > 1 ? { state: 'unknown' as const, authority }
        : reconcileField(base ? observe(baseField) : undefined, observe(localField), observe(externalField), authority);
      return { fieldId, ...result };
    });
    return { id, key: currentExternal?.key, coverage: kinds.size === 1 ? 'mapped' : 'unknown', fields };
  });
  if (retired && !retirementMatched) throw new Error('Retirement must target a mapped field.');
  return { schemaVersion: '1.0', source: profile.source, scope: profile.scope,
    revisions: { local: local.revision, external: external.revision, base: base?.revision }, items };
}
