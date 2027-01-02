// What a capture is assessed with until a person chooses (#488): which fields are read and what forms each feature. It is
// built in memory from the capture alone and never stored.
import { byCodePoint } from './artifacts.js';
import type { FeatureChoice } from './lifecycle-assessment.js';
import type { MessageKey, Params } from './i18n.js';
import { ineligibleCard, linksOf, parentOf, snapshotJson, undisclosedCard, unreadOf, type SourceSnapshotV1 } from './lifecycle.js';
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

/**
 * The features of a capture, in its order: each one is the nearest specification above its items, and an item with none
 * above is its own. What was not read stays in: a parent that the capture names and does not hold is the feature of its
 * children, a child that only its parent names is a member, one whose parent the capture records goes where its parent is,
 * and an item whose place is not known goes in `unplaced` of every feature whose children are not all known, in one list
 * that they share. A pull request or an archived card is in none.
 */
export function defaultFeatures(snapshot: SourceSnapshotV1): FeatureChoice[] {
  const { provider } = snapshot.source;
  const undisclosed = new Set(snapshot.items.filter(item => undisclosedCard(provider, item)).map(item => item.id));
  const ineligible = new Set(snapshot.items.filter(item => ineligibleCard(provider, item)).map(item => item.id));
  const read = new Map(snapshot.items.filter(item => !undisclosed.has(item.id) && !ineligible.has(item.id)).map(item => [item.id, item]));

  const above = new Map<string, string>();
  for (const item of snapshot.items) for (const link of linksOf(item).entries) if (link.kind === 'child') above.set(link.target, item.id);
  for (const item of snapshot.items) {
    const parent = parentOf(item);
    if (parent.coverage === 'observed') above.set(item.id, parent.id);
  }
  const named = [...above.keys()];
  // What was not read has a place too where the provider said it. One of another scope only joins what is below it.
  const alone = new Set<string>();
  for (const entry of unreadOf(snapshot) ?? []) for (const parent of entry.parents ?? []) for (const id of parent.itemIds) {
    if (parent.coverage === 'observed') above.set(id, parent.id); else if (!above.has(id)) alone.add(id);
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
  for (const id of new Set([...named.filter(target => !read.has(target) && !ineligible.has(target)), ...missed])) {
    if (alone.has(id)) continue;
    const top = featureOf(id), feature = above.has(id) ? features.get(top) : undefined;
    if (feature) feature.add(id); else if (!above.has(id) || endsUnknown(top)) unplaced.push(id);
  }
  const childrenKnown = (id: string) => { const item = read.get(id); return item !== undefined && linksOf(item).coverage === 'observed'; };
  return [...features].map(([id, members]) => {
    const mayHoldMore = unplaced.length > 0 && ![...members].every(childrenKnown);
    members.delete(id);
    const item = read.get(id);
    // A 1.0 capture that is not complete already says that it did not record what it left out.
    const parentUnknown = snapshot.schemaVersion === '1.1' && item !== undefined && item.kind !== 'specification' && !above.has(id) &&
      parentOf(item).coverage !== 'absent';
    return { id, ...members.size && { items: [...members] }, ...mayHoldMore && { unplaced }, ...parentUnknown && { parentUnknown } };
  });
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

/**
 * The fields to read and the features to assess. The features that the profile chooses come before the default ones. A
 * feature whose items nobody chose is the default one as a whole: its `unplaced` list and an unknown parent stay, as
 * without them an incomplete result would look complete. A plan is asked for one feature, so it needs `feature`.
 */
export function assessmentChoices(snapshot: SourceSnapshotV1, { profile, feature, planItem, planFile }: AssessmentRequest = {}):
  { profile: SourceProfileV1; features: FeatureChoice[] } {
  if (profile) requireMatchingSource(snapshot, profile);
  const keys = new Map([...(unreadOf(snapshot) ?? []).flatMap(entry => entry.keys ?? []).map(({ id, key }) => [id, key] as const),
    ...snapshot.items.flatMap(item => item.key === undefined ? [] : [[item.id, item.key] as const])]);
  const known = new Set([...snapshot.items.map(item => item.id), ...(unreadOf(snapshot) ?? []).flatMap(entry => entry.itemIds)]);
  /** The ID that a name stands for: itself, or the only candidate with that key. */
  const idOf = (name: string, candidates: readonly string[]) => {
    if (candidates.includes(name)) return name;
    const [id, ...more] = candidates.filter(candidate => keys.get(candidate) === name);
    return more.length ? undefined : id;
  };

  const defaults = new Map(defaultFeatures(snapshot).map(choice => [choice.id, choice]));
  const chosen = new Map((profile?.features ?? []).map(({ id, items, plan }): [string, FeatureChoice] => {
    if (items) return [id, { id, items, ...plan && { plan } }];
    const whole = defaults.get(id);
    // One that the capture holds and that heads no default feature has members that nobody said.
    if (!whole && snapshot.items.some(item => item.id === id))
      throw new LifecycleChoiceError('lifecycle.assess.noMembers', { feature: snapshotJson(keys.get(id) ?? id) });
    return [id, { ...whole ?? { id }, ...plan && { plan } }];
  }));
  const selected = chosen.size ? chosen : defaults;

  let features = [...selected.values()];
  if (feature !== undefined) {
    const all = new Map([...defaults, ...chosen]);
    const id = idOf(feature, [...selected.keys()]) ?? idOf(feature, [...all.keys()]);
    if (id === undefined) throw new LifecycleChoiceError('lifecycle.assess.unknownFeature',
      { feature: snapshotJson(feature), list: [...selected.keys()].map(other => snapshotJson(keys.get(other) ?? other)).join(', ') });
    let choice = all.get(id)!;
    if (planFile) choice = { ...choice, plan: { from: 'repository', ...planFile } };
    if (planItem !== undefined) {
      const itemId = idOf(planItem, [...known]);
      if (itemId === undefined) throw new LifecycleChoiceError('lifecycle.assess.unknownPlanItem', { item: snapshotJson(planItem) });
      choice = { ...choice, plan: { from: 'item', itemId } };
    }
    features = [choice];
  }
  return { profile: profile ?? defaultProfile(snapshot), features };
}
