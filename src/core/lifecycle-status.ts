import { byCodePoint } from './artifacts.js';
import { t, type MessageKey } from './i18n.js';
import {
  captureMilestonesOf, dependenciesUnread, linksOf, LifecycleSnapshotError, milestonesOf, parentOf, snapshotJson, stateCategoryOf,
  typeOf, unreadOf, type LifecycleItemV1, type SourceSnapshotV1,
} from './lifecycle.js';
import { requireMatchingSource, type SourceProfileV1 } from './lifecycle-profile.js';
import { dependencyLevels, normalizeState, stateClass } from './planning.js';
import type { Language, PlanningIssue, PlanningNext, PlanningReview } from './types.js';

export const LIFECYCLE_VIEWS = ['status', 'roadmap'] as const;
export type LifecycleView = (typeof LIFECYCLE_VIEWS)[number];
export const isLifecycleView = (value: unknown): value is LifecycleView => (LIFECYCLE_VIEWS as readonly unknown[]).includes(value);

type Link = ReturnType<typeof linksOf>['entries'][number];
type Category = ReturnType<typeof stateCategoryOf>;
type StatusIssue = PlanningIssue | 'parent-cycle';
/** Closed out of the total, with the unknown ones apart. Removed items are outside the total. With `atLeast` the capture
 *  may not hold every item, so the total is a lower bound. */
interface Progress { closed: number; total: number; unknown: number; removed: number; atLeast: boolean }
/** A referenced item that the capture does not hold. */
interface Unseen { from: string; relation: 'depends-on' | 'parent' | 'child' | 'blocks' | 'related' | 'duplicate' | 'milestone'; target: string }

export interface LifecycleStatusItem {
  id: string;
  key?: string;
  kind: LifecycleItemV1['kind'];
  type?: string;
  coverage: LifecycleItemV1['coverage'];
  category: Category;
  /** The state as the provider and the mapped fields declare it. */
  states: { fieldId: string; value: string; revision: string; line: number }[];
  dependencies: string[];
  parent: ReturnType<typeof parentOf>;
  progress?: Progress;
  /** Prerequisites that the capture proves unfinished. */
  blockedBy: string[];
  /** Prerequisites that the capture can prove neither finished nor unfinished. */
  unknownBlockers: string[];
  dependenciesRead: boolean;
  links: ReturnType<typeof linksOf>;
  issues: StatusIssue[];
  review: PlanningReview;
  next: PlanningNext;
}

/** A report on one capture. It reads declarations: a link to code or a test never establishes implementation. */
export interface LifecycleStatusV1 {
  schemaVersion: '1.0';
  view: LifecycleView;
  progress: Progress;
  items: LifecycleStatusItem[];
  unseen: Unseen[];
  /** Dependency levels, in the roadmap view. */
  groups: string[][];
  /** The level of each group in the whole capture, from 1; `--item` keeps only the groups of one item. */
  levels: number[];
  milestones?: {
    coverage: ReturnType<typeof captureMilestonesOf>['coverage'];
    entries: (ReturnType<typeof captureMilestonesOf>['entries'][number] & { items: string[]; progress: Progress })[];
    /** Items whose milestones are not known. */
    unknownItems: number;
  };
}

const unfinished = (category: Category) => category === 'open' || category === 'in-progress';

/** The class of a state in a capture. `Todo`, the first status of a GitHub Project, is open work here; the shared
 *  planning vocabulary does not name it, so that local reports do not change. */
const classOf = (value: string) => normalizeState(value) === 'todo' ? 'active' : stateClass(value);
const classesOf = (states: LifecycleStatusItem['states']) => new Set(states.map(state => classOf(state.value)));

/** The state field of the provider, a GitHub Project status field and the fields that the profile maps as state. */
function declarations(item: LifecycleItemV1, mapped: ReadonlySet<string>): LifecycleStatusItem['states'] {
  return item.fields.flatMap(field => {
    if (field.coverage !== 'observed') return [];
    const fieldId = field.id, { original, revision, firstLine } = field.evidence;
    const cited = (value: string) => [{ fieldId, value, revision: revision.value, line: firstLine }];
    const isMapped = mapped.has(JSON.stringify([item.kind, fieldId]));
    if (fieldId === 'state') return cited(original);
    if (!fieldId.startsWith('project-field:')) return isMapped ? cited(original) : [];
    // A Project field arrives as its name and value, so it is unwrapped before it is compared.
    let stored: unknown;
    try { stored = JSON.parse(original); } catch { return isMapped ? cited(original) : []; }
    const { name, value } = (stored ?? {}) as { name?: unknown; value?: unknown };
    return typeof value === 'string' && (isMapped || typeof name === 'string' && /^(?:status|estado)$/i.test(name.trim()))
      ? cited(value) : [];
  });
}

/** The provider's state category against the other declared states, which use the planning vocabulary. Without a
 *  category, the provider's state field is one more declaration, and the exact `OPEN` and `CLOSED` of GitHub stand for
 *  the category. */
function stateIssues(
  category: Category, states: LifecycleStatusItem['states'], provider: SourceSnapshotV1['source']['provider'],
): StatusIssue[] {
  const unrecorded = category === 'unknown';
  const native = unrecorded && provider === 'github-projects' ? states.find(state => state.fieldId === 'state')?.value : undefined;
  const stated = native === 'CLOSED' ? 'closed' : native === 'OPEN' ? 'open' : category;
  const others = classesOf(unrecorded ? states : states.filter(state => state.fieldId !== 'state'));
  const found: StatusIssue[] = [];
  if (stated === 'closed' && (others.has('active') || others.has('stopped'))) found.push('issue-closed');
  if (unfinished(stated) && others.has('done')) found.push('issue-open');
  if (others.has('done') && (others.has('active') || others.has('stopped'))) found.push('conflict');
  return found;
}

/** The nodes on a cycle of a graph: those of a strongly connected component of more than one node, and those with an
 *  edge to themselves. Tarjan's algorithm without recursion, so that a long chain stays off the call stack. */
function cycleNodes(edges: ReadonlyMap<string, ReadonlySet<string>>): Set<string> {
  const found = new Set<string>(), open: string[] = [], onStack = new Set<string>();
  const index = new Map<string, number>(), low = new Map<string, number>();
  const stack: { id: string; next: string[]; at: number }[] = [];
  const enter = (id: string) => {
    index.set(id, index.size);
    low.set(id, index.get(id)!);
    open.push(id);
    onStack.add(id);
    stack.push({ id, next: [...edges.get(id)!], at: 0 });
  };
  const lower = (id: string, value: number) => low.set(id, Math.min(low.get(id)!, value));
  for (const root of edges.keys()) {
    if (!index.has(root)) enter(root);
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (top.at < top.next.length) {
        const to = top.next[top.at++];
        if (to === top.id) found.add(to);
        if (!index.has(to)) { if (edges.has(to)) enter(to); }
        else if (onStack.has(to)) lower(top.id, index.get(to)!);
        continue;
      }
      stack.pop();
      if (stack.length) lower(stack[stack.length - 1].id, low.get(top.id)!);
      if (low.get(top.id) !== index.get(top.id)) continue;
      const component = open.splice(open.lastIndexOf(top.id));
      for (const id of component) {
        onStack.delete(id);
        if (component.length > 1) found.add(id);
      }
    }
  }
  return found;
}

export function lifecycleStatus(
  snapshot: SourceSnapshotV1, view: LifecycleView, itemId?: string, profile?: SourceProfileV1,
): LifecycleStatusV1 {
  if (profile) requireMatchingSource(snapshot, profile);
  const sorted = [...snapshot.items].sort((a, b) => byCodePoint(a.id, b.id));
  const byId = new Map(sorted.map(item => [item.id, item]));
  if (itemId !== undefined && !byId.has(itemId)) throw new LifecycleSnapshotError('item-unknown');
  const mapped = new Set((profile?.fields ?? []).filter(field => field.role === 'state')
    .map(field => JSON.stringify([field.itemKind, field.fieldId])));

  const unseen: Unseen[] = [];
  const requires = new Map<string, Set<string>>(sorted.map(item => [item.id, new Set<string>()]));
  const parents = new Map<string, Set<string>>(sorted.map(item => [item.id, new Set<string>()]));
  const children = new Map<string, Set<string>>();
  const child = (parent: string, id: string) => {
    children.set(parent, (children.get(parent) ?? new Set()).add(id));
    parents.get(id)?.add(parent);
  };
  for (const item of sorted) {
    const see = (relation: Unseen['relation'], target: string) => {
      if (!byId.has(target)) unseen.push({ from: item.id, relation, target });
    };
    for (const target of item.dependencies) {
      see('depends-on', target);
      requires.get(item.id)!.add(target);
    }
    const parent = parentOf(item);
    if (parent.coverage === 'observed') {
      see('parent', parent.id);
      child(parent.id, item.id);
    }
    for (const link of linksOf(item).entries) {
      if (link.kind !== 'child' && link.kind !== 'blocks' && link.kind !== 'related' && link.kind !== 'duplicate') continue;
      see(link.kind, link.target);
      if (link.kind === 'child') child(item.id, link.target);
      if (link.kind === 'blocks') requires.get(link.target)?.add(item.id);
    }
  }

  const declared = new Map(sorted.map(item => {
    const category = stateCategoryOf(item), states = declarations(item, mapped);
    return [item.id, { category, states, issues: stateIssues(category, states, snapshot.source.provider) }];
  }));
  /** Finished or unfinished as declared; undefined when the capture cannot tell. */
  const asDeclared = (id: string): boolean | undefined => {
    const entry = declared.get(id);
    if (!entry || byId.get(id)!.coverage === 'unknown' || entry.issues.length || entry.category === 'removed') return;
    const classes = classesOf(entry.states);
    if (classes.has('inactive')) return;
    if (entry.category === 'closed') return true;
    // What any declaration calls done or closed is not proven unfinished.
    if (classes.has('done') || classes.has('closed')) return;
    if (unfinished(entry.category)) return false;
    return classes.has('active') || classes.has('stopped') ? false : undefined;
  };
  const requiresCycles = cycleNodes(requires), parentCycles = cycleNodes(parents);
  // As in the planning report, a closed item that is inconsistent is not finished, nor is a closed one that requires it.
  const isClosed = (id: string) => declared.get(id)?.category === 'closed';
  const inconsistent = new Set(sorted.map(item => item.id).filter(id => isClosed(id) &&
    (requiresCycles.has(id) || parentCycles.has(id) ||
      [...requires.get(id)!, ...children.get(id) ?? []].some(other => asDeclared(other) === false))));
  const dependents = new Map<string, string[]>();
  for (const [id, targets] of requires) {
    for (const target of targets) dependents.set(target, [...dependents.get(target) ?? [], id]);
  }
  const spreading = [...inconsistent];
  for (const id of spreading) {
    for (const from of dependents.get(id) ?? []) {
      if (inconsistent.has(from) || !isClosed(from)) continue;
      inconsistent.add(from);
      spreading.push(from);
    }
  }
  const finished = (id: string) => inconsistent.has(id) ? undefined : asDeclared(id);
  const progress = (ids: Iterable<string>, atLeast: boolean): Progress => {
    const count: Progress = { closed: 0, total: 0, unknown: 0, removed: 0, atLeast };
    for (const id of ids) {
      const entry = declared.get(id);
      if (entry?.category === 'removed') { count.removed++; continue; }
      count.total++;
      if (!entry || byId.get(id)!.coverage === 'unknown' || entry.category === 'unknown' || entry.issues.length) count.unknown++;
      else if (entry.category === 'closed') count.closed++;
    }
    return count;
  };

  const partial = snapshot.coverage !== 'complete';
  const items = sorted.map((item): LifecycleStatusItem => {
    const { category, states, issues: stated } = declared.get(item.id)!;
    const prerequisites = [...requires.get(item.id)!].sort(byCodePoint);
    const unmet = prerequisites.filter(id => finished(id) === false);
    const closed = category === 'closed';
    const issues: StatusIssue[] = [...stated];
    if (requiresCycles.has(item.id)) issues.push('requires-cycle');
    if (parentCycles.has(item.id)) issues.push('parent-cycle');
    const below = [...children.get(item.id) ?? []].sort(byCodePoint);
    if (closed && below.some(id => finished(id) === false)) issues.push('open-tasks');
    if (closed && prerequisites.some(id => finished(id) === false || inconsistent.has(id))) issues.push('inconsistent-dependency');
    const blockedBy = closed ? [] : unmet;
    const unknownBlockers = closed ? [] : prerequisites.filter(id => finished(id) === undefined);
    const dependenciesRead = item.coverage !== 'unknown' && !item.fields.some(dependenciesUnread);
    const stopped = states.some(state => classOf(state.value) === 'stopped');
    const inactive = category === 'removed' || states.some(state => classOf(state.value) === 'inactive');
    const review: PlanningReview = stopped || blockedBy.length ? 'blocked'
      : unknownBlockers.length || issues.length || inactive ? 'review'
        : item.coverage === 'observed' && dependenciesRead ? 'prerequisites-recorded' : 'unknown';
    const type = typeOf(item)?.name;
    return {
      id: item.id, ...(item.key !== undefined && { key: item.key }), kind: item.kind, ...(type !== undefined && { type }),
      coverage: item.coverage, category, states, parent: parentOf(item),
      ...(below.length && { progress: progress(below, partial) }),
      dependencies: item.dependencies, blockedBy, unknownBlockers, dependenciesRead, links: linksOf(item), issues, review,
      next: issues.length ? 'reconcile' : review === 'blocked' ? 'resolve-dependency' : 'review-evidence',
    };
  });

  const unread = unreadOf(snapshot);
  const overall = progress(byId.keys(), unread ? unread.some(entry => entry.count === undefined) : partial);
  const notRead = unread?.reduce((sum, entry) => sum + (entry.count ?? entry.itemIds.length), 0) ?? 0;
  overall.total += notRead;
  overall.unknown += notRead;

  const captured = captureMilestonesOf(snapshot);
  const capturedIds = new Set(captured.entries.map(entry => entry.id));
  for (const item of sorted) {
    const placed = milestonesOf(item);
    if (placed.coverage !== 'observed') continue;
    for (const target of placed.ids) {
      if (!capturedIds.has(target)) unseen.push({ from: item.id, relation: 'milestone', target });
    }
  }

  let groups: string[][] = [];
  let milestones: LifecycleStatusV1['milestones'];
  if (view === 'roadmap') {
    const complete = new Set(sorted.filter(item => finished(item.id) === true).map(item => item.id));
    const eligible = items.filter(entry => entry.coverage === 'observed' && entry.dependenciesRead && !entry.issues.length &&
      entry.category !== 'closed' && entry.category !== 'removed' &&
      !entry.states.some(state => ['done', 'closed', 'stopped', 'inactive'].includes(classOf(state.value))))
      .map(entry => ({ u: { id: entry.id }, deps: [...requires.get(entry.id)!].map(target => ({ target })) }));
    groups = dependencyLevels(eligible, complete).map(group => group.sort(byCodePoint));
    const members = new Map<string, string[]>();
    let unknownItems = 0;
    for (const item of sorted) {
      const placed = milestonesOf(item);
      if (placed.coverage !== 'observed') { unknownItems++; continue; }
      for (const id of placed.ids) members.set(id, [...members.get(id) ?? [], item.id]);
    }
    milestones = {
      coverage: captured.coverage,
      entries: captured.entries.filter(entry => !profile?.milestone || entry.object === profile.milestone)
        .map(entry => {
          const held = members.get(entry.id) ?? [];
          return { ...entry, items: held, progress: progress(held, partial) };
        }),
      unknownItems,
    };
  }
  const selected = <T>(entries: T[], id: (entry: T) => string) =>
    itemId === undefined ? entries : entries.filter(entry => id(entry) === itemId);
  const shown = groups.map((group, index) => ({ group, level: index + 1 }))
    .filter(({ group }) => itemId === undefined || group.includes(itemId));
  return {
    schemaVersion: '1.0', view, progress: overall, items: selected(items, entry => entry.id),
    unseen: selected(unseen, entry => entry.from),
    groups: shown.map(entry => entry.group), levels: shown.map(entry => entry.level),
    ...(milestones && { milestones }),
  };
}

const categoryKeys = {
  open: 'lifecycle.view.category.open', 'in-progress': 'lifecycle.view.category.in-progress',
  closed: 'lifecycle.view.category.closed', removed: 'lifecycle.view.category.removed',
  unknown: 'lifecycle.view.category.unknown',
} as const satisfies Record<Category, MessageKey>;
const relationKeys = {
  'depends-on': 'lifecycle.view.relation.depends-on', parent: 'lifecycle.view.relation.parent',
  child: 'lifecycle.view.relation.child', blocks: 'lifecycle.view.relation.blocks',
  related: 'lifecycle.view.relation.related', duplicate: 'lifecycle.view.relation.duplicate',
  milestone: 'lifecycle.view.relation.milestone',
} as const satisfies Record<Unseen['relation'], MessageKey>;

/** The report as plain text. Every provider value is quoted and escaped. */
export function lifecycleStatusText(report: LifecycleStatusV1, language: Language): string {
  const say = (key: MessageKey, params?: Record<string, string | number>) => t(language, key, params);
  const label = (code: string) => t(language, ('planning.label.' + code) as MessageKey);
  const names = (ids: string[]) => ids.map(id => snapshotJson(id)).join(', ');
  const count = ({ closed, total, unknown, removed, atLeast }: Progress) =>
    say(atLeast ? 'lifecycle.view.progressAtLeast' : 'lifecycle.view.progress', { closed, total, unknown }) + (removed ? ' · ' + say('lifecycle.view.removed', { removed }) : '');
  const link = (entry: Link) => `${entry.kind} ${snapshotJson(entry.name)} ${snapshotJson(entry.target)}`;
  const lines = [say('lifecycle.view.header'), count(report.progress)];
  for (const item of report.items) {
    lines.push(`- ${snapshotJson(item.id)}${item.key ? ' · ' + snapshotJson(item.key) : ''} · ${t(language, ('lifecycle.connection.kind.' + item.kind) as MessageKey)} · ${t(language, categoryKeys[item.category])} · ${label(item.review)}`);
    if (item.coverage !== 'observed') {
      lines.push('  ' + say('lifecycle.view.coverage', { coverage: say(item.coverage === 'partial' ? 'lifecycle.partial' : 'lifecycle.unknown') }));
    }
    for (const state of item.states) lines.push(`  ${snapshotJson(state.fieldId)} ${state.line} @ ${snapshotJson(state.revision)} ${snapshotJson(state.value)}`);
    if (item.parent.coverage === 'observed') lines.push('  ' + say('lifecycle.view.partOf', { id: snapshotJson(item.parent.id) }));
    else if (item.parent.coverage !== 'absent') lines.push('  ' + say('lifecycle.view.parentUnknown'));
    if (item.progress) lines.push('  ' + count(item.progress));
    for (const id of item.dependencies) lines.push(t(language, 'lifecycle.dependency', { id: snapshotJson(id) }));
    if (item.blockedBy.length) lines.push('  ' + say('lifecycle.view.blockedBy', { ids: names(item.blockedBy) }));
    if (item.unknownBlockers.length) lines.push('  ' + say('lifecycle.view.unknownBlockers', { ids: names(item.unknownBlockers) }));
    if (!item.dependenciesRead) lines.push('  ' + t(language, 'lifecycle.dependencies-unread'));
    for (const entry of item.links.entries) lines.push('  ' + link(entry));
    if (item.links.coverage !== 'observed') lines.push('  ' + say(item.links.coverage === 'partial' ? 'lifecycle.view.linksPartial' : 'lifecycle.view.linksUnknown'));
    for (const code of item.issues) lines.push('  ! ' + (code === 'parent-cycle' ? say('lifecycle.view.parentCycle') : label(code)));
    if (item.next !== 'review-evidence') lines.push('  → ' + label(item.next));
  }
  for (const { from, relation, target } of report.unseen) {
    lines.push(say('lifecycle.view.unseen', { target: snapshotJson(target), relation: t(language, relationKeys[relation]), from: snapshotJson(from) }));
  }
  if (report.view === 'roadmap') {
    if (report.groups.length) lines.push(t(language, 'planning.ordering'));
    report.groups.forEach((group, index) => lines.push(t(language, 'planning.level', { level: report.levels[index], units: names(group) })));
    const milestones = report.milestones!;
    if (milestones.coverage !== 'observed') {
      lines.push(say(milestones.coverage === 'partial' ? 'lifecycle.view.milestonesPartial' : 'lifecycle.view.milestonesUnknown'));
    }
    for (const entry of milestones.entries) {
      const parts = [say('lifecycle.view.milestone', { name: snapshotJson(entry.name) }), entry.object];
      if (entry.start.coverage === 'observed') parts.push(say('lifecycle.view.start', { date: entry.start.value }));
      if (entry.due.coverage === 'observed') parts.push(say('lifecycle.view.due', { date: entry.due.value }));
      if (entry.state.coverage === 'observed') parts.push(snapshotJson(entry.state.value));
      lines.push([...parts, count(entry.progress)].join(' · '));
      if (entry.items.length) lines.push('  ' + names(entry.items));
    }
    if (milestones.unknownItems) lines.push(say('lifecycle.view.milestoneUnknownItems', { items: milestones.unknownItems }));
  }
  return lines.join('\n');
}
