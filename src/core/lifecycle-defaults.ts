// What a capture is assessed with until a person chooses (#488): which fields are read and what forms each feature. It is
// built in memory from the capture alone and never stored.
import { byCodePoint } from './artifacts.js';
import type { FeatureChoice } from './lifecycle-assessment.js';
import type { MessageKey, Params } from './i18n.js';
import { ineligibleCard, linksOf, parentOf, snapshotJson, undisclosedCard, unreadOf, visibleControls, type LifecycleItemV1, type SourceSnapshotV1 } from './lifecycle.js';
import { requireMatchingSource, type SourceProfileV1 } from './lifecycle-profile.js';
import { DESCRIPTION } from './lifecycle-provider.js';

/** The acceptance criteria of a provider: the field of Azure Boards, or the one that a person named in Jira. A GitHub issue
 *  has only its body. */
const isCriteria = (provider: SourceSnapshotV1['source']['provider'], fieldId: string) =>
  provider === 'azure-devops' ? fieldId === 'Microsoft.VSTS.Common.AcceptanceCriteria'
    : provider === 'jira-cloud' && /^customfield_\d+$/.test(fieldId);

/**
 * A profile that reads the description of every kind and the criteria that the capture holds. The description is mapped
 * also when the capture lacks it, so that one that was never recorded is unread and not absent. The readers ask for no
 * criteria of a task, so those are mapped for tasks only if one holds them. The title is not mapped: it is shown, and
 * the analyzer does not receive it.
 */
export function defaultProfile(snapshot: SourceSnapshotV1): SourceProfileV1 {
  const criteriaOf = (items: SourceSnapshotV1['items']) => [...new Set(items.flatMap(item => item.fields.map(field => field.id)))]
    .filter(id => isCriteria(snapshot.source.provider, id)).sort(byCodePoint);
  const criteria = criteriaOf(snapshot.items);
  const kinds = ['specification', 'requirement', 'decision'] as const;
  return {
    schemaVersion: '1.1', mode: snapshot.mode, source: snapshot.source, scope: snapshot.scope,
    fields: [
      ...[...kinds, 'task' as const].map(itemKind => ({ itemKind, fieldId: DESCRIPTION, role: 'requirement' as const })),
      ...kinds.flatMap(itemKind => criteria.map(fieldId => ({ itemKind, fieldId, role: 'criteria' as const }))),
      ...criteriaOf(snapshot.items.filter(item => item.kind === 'task')).map(fieldId => ({ itemKind: 'task' as const, fieldId, role: 'criteria' as const })),
    ],
    bindings: [],
  };
}

/** What the capture says about the place of each item: where what was not read goes, and what has no place. */
function captureTree(snapshot: SourceSnapshotV1) {
  const { provider } = snapshot.source;
  const undisclosed = new Set(snapshot.items.filter(item => undisclosedCard(provider, item)).map(item => item.id));
  const ineligible = new Set(snapshot.items.filter(item => ineligibleCard(provider, item)).map(item => item.id));
  const read = new Map(snapshot.items.filter(item => !undisclosed.has(item.id) && !ineligible.has(item.id)).map(item => [item.id, item]));

  const above = new Map<string, string>(), recorded = new Map<string, string>(), namers = new Map<string, Set<string>>();
  for (const item of snapshot.items) for (const link of linksOf(item).entries) if (link.kind === 'child') {
    // A card that can be in no feature does not hide another item that names the same child, whatever their order.
    if (!above.has(link.target) || !ineligible.has(item.id)) above.set(link.target, item.id);
    const known = namers.get(link.target);
    if (known) known.add(item.id); else namers.set(link.target, new Set([item.id]));
  }
  for (const item of snapshot.items) {
    const parent = parentOf(item);
    if (parent.coverage === 'observed') { above.set(item.id, parent.id); recorded.set(item.id, parent.id); }
  }
  const named = [...above.keys()];
  // What was not read has a place too where the provider said it. One of another scope only joins what is below it.
  const alone = new Set<string>();
  for (const entry of unreadOf(snapshot) ?? []) for (const parent of entry.parents ?? []) for (const id of parent.itemIds) {
    if (parent.coverage === 'observed') { above.set(id, parent.id); recorded.set(id, parent.id); }
    else if (!above.has(id)) alone.add(id);
  }
  /** The parents of what was not read: the recorded one, or else every item that names it as its child. */
  const parentsOf = (id: string): readonly string[] => {
    const parent = recorded.get(id);
    return parent !== undefined ? [parent] : [...namers.get(id) ?? []];
  };
  /** What was not read, and each card that can be in no feature, by what is directly above it. */
  const below = new Map<string, string[]>();
  for (const id of above.keys()) if (!read.has(id)) for (const parent of parentsOf(id)) {
    const known = below.get(parent);
    if (known) known.push(id); else below.set(parent, [id]);
  }

  // Kept for every item on the way up, so that a long chain is walked once. Undefined: nothing above can be a feature.
  const tops = new Map<string, string | undefined>();
  const featureOf = (id: string) => {
    const path: string[] = [], seen = new Map<string, number>();
    let top: string | undefined;
    for (let at: string | undefined = id; at !== undefined; at = above.get(at)) {
      if (tops.has(at)) { top = tops.get(at); break; }
      const start = seen.get(at);
      if (start !== undefined) { top = path.slice(start).filter(member => !ineligible.has(member)).sort(byCodePoint)[0]; break; }
      seen.set(at, path.length);
      path.push(at);
      if (read.get(at)?.kind === 'specification') { top = at; break; }
    }
    for (const member of path.reverse()) tops.set(member, top ??= ineligible.has(member) ? undefined : member);
    return top ?? id;
  };
  const features = new Map<string, Set<string>>();
  for (const id of read.keys()) {
    const feature = featureOf(id);
    const members = features.get(feature);
    if (members) members.add(id); else features.set(feature, new Set([feature, id]));
  }

  const unplaced: string[] = [];
  const left = unreadOf(snapshot) ?? [];
  const missed = new Set([...undisclosed, ...left.filter(entry => entry.reason !== 'outside-scope').flatMap(entry => entry.itemIds)]);
  // One of another scope is in no feature, and what is under it may be: nobody knows what is above it either.
  const notRead = new Set([...missed, ...left.flatMap(entry => entry.itemIds)]);
  /** The item that a chain ends at was left out as well, and nobody knows what is above it. */
  const endsUnknown = (top: string) => {
    const parent = above.get(top);
    return notRead.has(top) && (parent === undefined ? !alone.has(top) : !ineligible.has(parent));
  };
  const targets = new Set([...named.filter(target => !read.has(target) && !ineligible.has(target)), ...missed].filter(id => !alone.has(id)));
  for (const id of targets) {
    const parents = parentsOf(id);
    // With several parents, each chain can end elsewhere.
    const tops = parents.length > 1 ? parents.map(featureOf) : [featureOf(id)];
    let lost = !above.has(id);
    for (const top of tops) {
      const feature = above.has(id) ? features.get(top) : undefined;
      if (feature) feature.add(id); else lost ||= endsUnknown(top);
    }
    if (lost) unplaced.push(id);
  }
  /** Adds what was not read and hangs from these members. An item that was read stops it, as leaving it out was a
   *  decision. A card or an item of another scope that is no member does not: nobody decided anything about it. */
  const addBelow = (members: Set<string>) => {
    const walked = new Set(members);
    // A set visits what is added while it is walked, and nothing twice.
    for (const at of walked) for (const child of below.get(at) ?? []) {
      walked.add(child);
      if (targets.has(child)) members.add(child);
    }
  };
  // A child that several items name is a gap of each of their features.
  for (const members of features.values()) addBelow(members);
  const childrenKnown = (id: string) => { const item = read.get(id); return item !== undefined && linksOf(item).coverage === 'observed'; };
  /** A feature with these members, and what is not known about it. */
  const choice = (id: string, members: Set<string>): FeatureChoice => {
    const mayHoldMore = unplaced.length > 0 && ![...members].every(childrenKnown);
    members.delete(id);
    const item = read.get(id);
    // A 1.0 capture that is not complete already says that it did not record what it left out.
    const parentUnknown = snapshot.schemaVersion === '1.1' && item !== undefined && item.kind !== 'specification' && !above.has(id) &&
      parentOf(item).coverage !== 'absent';
    return { id, ...members.size && { items: [...members] }, ...mayHoldMore && { unplaced }, ...parentUnknown && { parentUnknown } };
  };
  /** A feature whose items a person wrote. What the capture names under them and does not hold stays in, and so does what
   *  it names above them: the person could not see it. An item that was read and left out was their decision. So is what an
   *  item without a known place may add: it is said and leaves the total, as Jira never sends all the links of an issue
   *  and there would be no way out. An unknown parent is asked only of a feature that nobody chose. */
  const written = (id: string, items: readonly string[]) => {
    const members = new Set([id, ...items]), up = new Set(members);
    addBelow(members);
    for (const at of up) for (const parent of read.has(at) ? [above.get(at)] : parentsOf(at)) {
      if (parent === undefined || read.has(parent)) continue;
      up.add(parent);
      if (!ineligible.has(parent)) members.add(parent);
    }
    const { parentUnknown: _, unplaced: possible, ...chosenByHand } = choice(id, members);
    return { ...chosenByHand, ...possible && { possible } };
  };
  return { read, features, choice, written };
}

/**
 * The features of a capture, in its order: each one is the nearest specification above its items, and an item with none
 * above is its own. What was not read stays in: a parent that the capture names and does not hold is the feature of its
 * children, a child that only its parent names is a member, one whose parent the capture records goes where its parent is,
 * and an item whose place is not known goes in `unplaced` of every feature whose children are not all known, in one list
 * that they share. A pull request or an archived card is in none.
 */
export function defaultFeatures(snapshot: SourceSnapshotV1): FeatureChoice[] {
  const tree = captureTree(snapshot);
  return [...tree.features].map(([id, members]) => tree.choice(id, new Set(members)));
}

/** What people call a captured item. */
export function displayOf(item: LifecycleItemV1): ItemName {
  const title = item.fields.find(field => field.id === 'title');
  return { itemId: item.id, ...item.key !== undefined && { key: item.key }, ...title?.coverage === 'observed' && { title: title.evidence.original } };
}
export interface ItemName { itemId: string; key?: string; title?: string }

/** An item by its readable key and its title, and by its ID when it has neither. `withId` adds the ID, for a person who
 *  has to give it. `plain` writes a key and `quoted` any other provider text. */
export function itemLabel({ itemId, key, title }: ItemName, withId = key === undefined,
  plain = (text: string) => visibleControls(text).replace(/\s+/g, ' '), quoted: (text: string) => string = snapshotJson): string {
  if (key === undefined && title === undefined) return quoted(itemId);
  const words = [...key === undefined ? [] : [plain(key)], ...title === undefined ? [] : [quoted(title)]].join(' ');
  return withId ? `${words} (ID ${quoted(itemId)})` : words;
}

/** What a person asks to assess, in any surface. `feature` and `planItem` name an item by its ID or by its key. A plan
 *  file is read by the host, which gives its content. */
export interface AssessmentRequest {
  profile?: SourceProfileV1;
  feature?: string;
  planItem?: string;
  planFile?: { path: string; content: string };
}

/** A request that names nothing of the capture. The message is localized by the surface. */
export class LifecycleChoiceError extends Error {
  constructor(readonly messageKey: MessageKey, readonly params: Params) { super(messageKey); }
}

/** What a profile that chooses features leaves out: the items that were read and are in none of them, and the features
 *  that it writes and that cannot be assessed. Every surface says both. */
export interface LeftOut { outside: string[]; broken: string[] }

/**
 * The fields to read and the features to assess. The features that the profile chooses come before the default ones. A
 * feature whose items nobody chose is the default one as a whole, and one whose items a person wrote keeps its certain
 * gaps: without them an incomplete result would look complete. A plan is asked for one feature, so it needs `feature`.
 */
export function assessmentChoices(snapshot: SourceSnapshotV1, { profile, feature, planItem, planFile }: AssessmentRequest = {}):
  { profile: SourceProfileV1; features: FeatureChoice[] } & LeftOut {
  if (profile) requireMatchingSource(snapshot, profile);
  const keys = new Map([...(unreadOf(snapshot) ?? []).flatMap(entry => entry.keys ?? []).map(({ id, key }) => [id, key] as const),
    ...snapshot.items.flatMap(item => item.key === undefined ? [] : [[item.id, item.key] as const])]);
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const label = (id: string, withId?: boolean) =>
    itemLabel(items.has(id) ? displayOf(items.get(id)!) : { itemId: id, ...keys.has(id) && { key: keys.get(id) } }, withId);
  const known = [...items.keys(), ...(unreadOf(snapshot) ?? []).flatMap(entry => entry.itemIds)];
  /** The ID that a name stands for: itself, or else the only candidate with that key. */
  const idOf = (name: string, candidates: readonly string[]) => {
    if (candidates.includes(name)) return name;
    const matches = [...new Set(candidates.filter(candidate => keys.get(candidate) === name))];
    if (matches.length > 1) throw new LifecycleChoiceError('lifecycle.assess.ambiguous',
      { name: snapshotJson(name), list: matches.map(id => label(id, true)).join(', ') });
    return matches[0];
  };
  const noMembers = (id: string) => new LifecycleChoiceError('lifecycle.assess.noMembers', { feature: snapshotJson(keys.get(id) ?? id) });

  const tree = captureTree(snapshot);
  const defaults = new Map(defaultFeatures(snapshot).map(choice => [choice.id, choice]));
  const chosen = new Map<string, FeatureChoice>(), broken: string[] = [];
  for (const { id, items: written, plan } of profile?.features ?? []) {
    const whole = defaults.get(id);
    // One that the capture holds and that heads no default feature has members that nobody said.
    if (!written && !whole && items.has(id)) { broken.push(id); continue; }
    chosen.set(id, { ...written ? tree.written(id, written) : whole ?? { id }, ...plan && { plan } });
  }
  if (feature === undefined && broken.length) throw noMembers(broken[0]);
  const selected = chosen.size ? chosen : defaults;

  let features = [...selected.values()];
  if (feature !== undefined) {
    const all = new Map([...defaults, ...chosen]);
    const id = idOf(feature, [...all.keys(), ...broken]);
    if (id !== undefined && broken.includes(id)) throw noMembers(id);
    if (id === undefined) throw new LifecycleChoiceError('lifecycle.assess.unknownFeature',
      { feature: snapshotJson(feature), list: [...selected.keys()].map(other => label(other)).join(', ') });
    let choice = all.get(id)!;
    if (planFile) choice = { ...choice, plan: { from: 'repository', ...planFile } };
    if (planItem !== undefined) {
      const itemId = idOf(planItem, known);
      if (itemId === undefined) throw new LifecycleChoiceError('lifecycle.assess.unknownPlanItem', { item: snapshotJson(planItem) });
      choice = { ...choice, plan: { from: 'item', itemId } };
    }
    features = [choice];
  }

  let outside: string[] = [];
  if (profile?.features?.length) {
    const placed = new Set([...chosen.values(), ...features].flatMap(({ id, items: members, plan }) =>
      [...chosen.has(id) ? [id, ...members ?? []] : [], ...plan?.from === 'item' ? [plan.itemId] : []]));
    outside = [...tree.read.keys()].filter(id => !placed.has(id));
  }
  return { profile: profile ?? defaultProfile(snapshot), features, outside, broken };
}
