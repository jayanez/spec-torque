import { byCodePoint } from './artifacts.js';
import { LifecycleSnapshotError, type LifecycleItemV1, type SourceSnapshotV1 } from './lifecycle.js';
import { LifecycleProfileError, requireMatchingSource } from './lifecycle-profile.js';

type Field = LifecycleItemV1['fields'][number];
type Revision = SourceSnapshotV1['revision'];
interface Dependency {
  from: string;
  to: string;
  kind: 'depends-on';
  coverage: 'observed' | 'unknown';
  evidence: { itemId: string; index: number; revision: Revision };
}
interface FieldComparison {
  itemId: string;
  fieldId: string;
  state: 'changed' | 'revision-changed' | 'presence-changed' | 'unknown';
  before?: Field;
  after?: Field;
}

/** Potential impact of changes between two explicitly selected observations of the same scope. */
export interface LifecycleImpactV1 {
  schemaVersion: '1.0';
  baseline: Revision;
  fields: FieldComparison[];
  dependencyChanges: { itemId: string; before: string[]; after: string[] }[];
  itemsUnavailable: string[];
  links: Dependency[];
  affected: { itemId: string; via: string; origin: string; evidence: Dependency['evidence'] }[];
}

function comparison(before?: Field, after?: Field): FieldComparison['state'] | undefined {
  if (before?.coverage === 'observed' && after?.coverage === 'observed') {
    const a = before.evidence, b = after.evidence;
    if (a.format !== b.format || a.original !== b.original) return 'changed';
    if (a.revision.kind !== b.revision.kind || a.revision.value !== b.revision.value) return 'revision-changed';
    return;
  }
  // A field that its type does not have holds nothing, as an empty one does.
  const coverageOf = (field?: Field) => field?.coverage === 'not-applicable' ? 'absent' : field?.coverage;
  const [was, is] = [coverageOf(before), coverageOf(after)];
  if (was === 'absent' && is === 'absent') return;
  if ((was === 'observed' && is === 'absent') || (was === 'absent' && is === 'observed')) return 'presence-changed';
  return 'unknown';
}

export function lifecycleImpact(current: SourceSnapshotV1, base: SourceSnapshotV1, focus?: string): LifecycleImpactV1 {
  requireMatchingSource(current, base);
  if (current.origin !== base.origin || current.language !== base.language) {
    throw new LifecycleProfileError('profile-scope-mismatch');
  }
  const oldItems = new Map(base.items.map(item => [item.id, item]));
  const items = new Map(current.items.map(item => [item.id, item]));
  if (focus !== undefined && !items.has(focus)) throw new LifecycleSnapshotError('item-unknown');
  const ids = [...new Set([...items.keys(), ...oldItems.keys()])].filter(id => focus === undefined || id === focus).sort(byCodePoint);
  const fields: FieldComparison[] = [], itemsUnavailable: string[] = [];
  const dependencyChanges: LifecycleImpactV1['dependencyChanges'] = [];
  const changed = new Set<string>();
  for (const id of ids) {
    const before = oldItems.get(id), after = items.get(id);
    if (!before || !after || before.coverage === 'unknown' || after.coverage === 'unknown' || after.kind !== before.kind) {
      itemsUnavailable.push(id);
      continue;
    }
    const beforeFields = new Map(before.fields.map(field => [field.id, field]));
    const afterFields = new Map(after.fields.map(field => [field.id, field]));
    for (const fieldId of [...new Set([...beforeFields.keys(), ...afterFields.keys()])].sort(byCodePoint)) {
      const previous = beforeFields.get(fieldId), next = afterFields.get(fieldId);
      const state = comparison(previous, next);
      if (!state) continue;
      fields.push({ itemId: id, fieldId, state, ...(focus !== undefined && { before: previous, after: next }) });
      if (state !== 'unknown') changed.add(id);
    }
    const beforeDeps = [...before.dependencies].sort(byCodePoint);
    const afterDeps = [...after.dependencies].sort(byCodePoint);
    if (before.coverage === 'observed' && after.coverage === 'observed' &&
        JSON.stringify(beforeDeps) !== JSON.stringify(afterDeps)) {
      dependencyChanges.push({ itemId: id, before: beforeDeps, after: afterDeps });
      changed.add(id);
    }
  }

  const links: Dependency[] = [];
  const reverse = new Map<string, Dependency[]>();
  for (const item of [...items.values()].sort((a, b) => byCodePoint(a.id, b.id))) {
    for (const [index, to] of item.dependencies.entries()) {
      const target = items.get(to);
      const edge: Dependency = {
        from: item.id, to, kind: 'depends-on',
        coverage: target && target.coverage !== 'unknown' && item.coverage !== 'unknown' ? 'observed' : 'unknown',
        evidence: { itemId: item.id, index, revision: current.revision },
      };
      links.push(edge);
      if (edge.coverage === 'observed') {
        const inbound = reverse.get(to) ?? [];
        inbound.push(edge);
        reverse.set(to, inbound);
      }
    }
  }

  const affected: LifecycleImpactV1['affected'] = [];
  const visited = new Set(changed);
  const queue = [...changed].map(id => ({ id, origin: id }));
  for (const { id, origin } of queue) {
    for (const edge of reverse.get(id) ?? []) {
      if (visited.has(edge.from)) continue;
      visited.add(edge.from);
      affected.push({ itemId: edge.from, via: id, origin, evidence: edge.evidence });
      queue.push({ id: edge.from, origin });
    }
  }
  return {
    schemaVersion: '1.0', baseline: base.revision, fields, dependencyChanges, itemsUnavailable,
    links: links.filter(edge => focus === undefined || visited.has(edge.from) || edge.from === focus || edge.to === focus),
    affected,
  };
}
