import { byCodePoint } from './artifacts.js';
import { LifecycleSnapshotError, linksOf, type LifecycleItemV1, type SourceSnapshotV1, formatUnproven } from './lifecycle.js';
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
/** A recorded relation other than "depends on" through which a change may reach an item. */
type Evidence = Dependency['evidence'] & { through?: 'parent' | 'child' | 'blocks' };
type Link = ReturnType<typeof linksOf>['entries'][number];
type Parent = string | null | undefined;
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
  affected: { itemId: string; via: string; origin: string; evidence: Evidence }[];
  /** Only between items that record them, so a comparison with a 1.0 capture has neither. `null` is no parent. */
  parentChanges?: { itemId: string; before: string | null; after: string | null }[];
  linkChanges?: { itemId: string; added: Link[]; removed: Link[] }[];
}

/** The parent of an item that says whether it has one. */
function knownParent(item: LifecycleItemV1): Parent {
  if (item.parent?.coverage === 'observed') return item.parent.id;
  return item.parent?.coverage === 'absent' ? null : undefined;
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
  const parentChanges: NonNullable<LifecycleImpactV1['parentChanges']> = [];
  const linkChanges: NonNullable<LifecycleImpactV1['linkChanges']> = [];
  for (const id of ids) {
    const before = oldItems.get(id), after = items.get(id);
    if (!before || !after || before.coverage === 'unknown' || after.coverage === 'unknown' || after.kind !== before.kind) {
      itemsUnavailable.push(id);
      continue;
    }
    // The mark of an unproven format says how a text was read: it is not a field of the item.
    const compared = (item: typeof before) => new Map(item.fields.filter(field => !formatUnproven(field, item)).map(field => [field.id, field]));
    const beforeFields = compared(before), afterFields = compared(after);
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
    const [wasUnder, isUnder] = [knownParent(before), knownParent(after)];
    if (wasUnder !== undefined && isUnder !== undefined && wasUnder !== isUnder) {
      parentChanges.push({ itemId: id, before: wasUnder, after: isUnder });
      changed.add(id);
    }
    if (before.links?.coverage === 'observed' && after.links?.coverage === 'observed') {
      const key = (link: Link) => JSON.stringify([link.kind, link.name, link.target]);
      const [was, is] = [new Set(before.links.entries.map(key)), new Set(after.links.entries.map(key))];
      const added = after.links.entries.filter(link => !was.has(key(link)));
      const removed = before.links.entries.filter(link => !is.has(key(link)));
      // A new link to code or a test changes no requirement, so it is listed and does not spread.
      if (added.length || removed.length) linkChanges.push({ itemId: id, added, removed });
    }
  }

  const links: Dependency[] = [];
  const reverse = new Map<string, { from: string; evidence: Evidence }[]>();
  const reaches = (cause: string, from: string, evidence: Evidence) => {
    if ((items.get(cause)?.coverage ?? 'unknown') === 'unknown' || (items.get(from)?.coverage ?? 'unknown') === 'unknown') return;
    const inbound = reverse.get(cause) ?? [];
    inbound.push({ from, evidence });
    reverse.set(cause, inbound);
  };
  for (const item of [...items.values()].sort((a, b) => byCodePoint(a.id, b.id))) {
    for (const [index, to] of item.dependencies.entries()) {
      const target = items.get(to);
      const edge: Dependency = {
        from: item.id, to, kind: 'depends-on',
        coverage: target && target.coverage !== 'unknown' && item.coverage !== 'unknown' ? 'observed' : 'unknown',
        evidence: { itemId: item.id, index, revision: current.revision },
      };
      links.push(edge);
      if (edge.coverage === 'observed') reaches(to, item.id, edge.evidence);
    }
  }
  // After the dependencies, which are the stronger reason for an item that both reach.
  for (const item of [...items.values()].sort((a, b) => byCodePoint(a.id, b.id))) {
    const evidence = (through: Evidence['through'], index: number): Evidence =>
      ({ itemId: item.id, index, revision: current.revision, through });
    const parent = knownParent(item);
    if (parent) reaches(parent, item.id, evidence('parent', 0));
    for (const [index, link] of (item.links?.entries ?? []).entries()) {
      if (link.kind === 'child') reaches(item.id, link.target, evidence('child', index));
      if (link.kind === 'blocks') reaches(item.id, link.target, evidence('blocks', index));
    }
  }

  const affected: LifecycleImpactV1['affected'] = [];
  const visited = new Set(changed);
  const queue = [...changed].map(id => ({ id, origin: id }));
  // A blocking link that is added or removed changes the prerequisites of the item that it blocks.
  for (const { itemId, added, removed } of linkChanges) {
    for (const [links, snapshot, side] of [[added, current, items], [removed, base, oldItems]] as const) {
      for (const link of links) {
        const target = items.get(link.target);
        if (link.kind !== 'blocks' || !target || target.coverage === 'unknown' || visited.has(target.id)) continue;
        visited.add(target.id);
        const index = side.get(itemId)!.links!.entries.indexOf(link);
        affected.push({ itemId: target.id, via: itemId, origin: itemId,
          evidence: { itemId, index, revision: snapshot.revision, through: 'blocks' } });
        queue.push({ id: target.id, origin: itemId });
      }
    }
  }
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
    ...(parentChanges.length && { parentChanges }),
    ...(linkChanges.length && { linkChanges }),
  };
}
