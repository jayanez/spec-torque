import { absenceProvesRemoval, type SourceSnapshotV1 } from './lifecycle.js';
import { requireMatchingSource, type FileStates, type SourceProfileV1 } from './lifecycle-profile.js';

/** Check the features and plans that a person chose against one capture. The members of a feature without chosen items
 *  are not inferred here. */
export function checkFeatures(profile: SourceProfileV1, snapshot: SourceSnapshotV1, files?: FileStates) {
  requireMatchingSource(snapshot, profile);
  const features = profile.features ?? [];
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const memberships = new Map<string, number>();
  for (const feature of features) {
    for (const id of new Set([feature.id, ...feature.items ?? []])) memberships.set(id, (memberships.get(id) ?? 0) + 1);
  }
  const stateOf = (itemId: string): 'matched' | 'missing' | 'unknown' => {
    const current = items.get(itemId);
    if (!current) return absenceProvesRemoval(snapshot) ? 'missing' : 'unknown';
    return current.coverage === 'unknown' ? 'unknown' : 'matched';
  };
  // Being in more than one feature is a mark of its own: it does not say whether the capture has the item.
  const member = (itemId: string) => ({
    state: stateOf(itemId), ...((memberships.get(itemId) ?? 0) > 1 && { shared: true as const }),
  });
  return features.map(feature => ({
    id: feature.id,
    ...member(feature.id),
    ...(feature.items && { items: feature.items.map(itemId => ({ itemId, ...member(itemId) })) }),
    ...(feature.plan && {
      plan: feature.plan.from === 'item'
        ? { ...feature.plan, state: stateOf(feature.plan.itemId) }
        : { ...feature.plan, file: files?.get(feature.plan.path) ?? 'unchecked' as const },
    }),
  }));
}
