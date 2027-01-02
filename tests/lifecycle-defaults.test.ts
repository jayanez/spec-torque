import assert from 'node:assert/strict';
import test from 'node:test';
import { assessLifecycle } from '../src/core/lifecycle-assessment.js';
import { assessmentChoices, defaultFeatures, defaultProfile } from '../src/core/lifecycle-defaults.js';
import type { LifecycleItemV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';

type Kind = LifecycleItemV1['kind'];
type Field = LifecycleItemV1['fields'][number];
type Parent = NonNullable<LifecycleItemV1['parent']>;
type Provider = SourceSnapshotV1['source']['provider'];
type Unread = NonNullable<SourceSnapshotV1['unread']>[number];

const origins = { 'azure-devops': 'https://dev.azure.com', 'jira-cloud': 'https://x.atlassian.net', 'github-projects': 'https://github.com' };
const text = (id: string, original: string): Field =>
  ({ id, coverage: 'observed', evidence: { format: 'markdown', original, firstLine: 1, revision: { kind: 'provider', value: '1' } } });
/** `children`: what its links list. Without it they were not read in full. */
const item = (id: string, kind: Kind, parent?: string | Parent, children?: string[], ...fields: Field[]): LifecycleItemV1 => ({
  id, kind, coverage: 'observed', fields: fields.length ? fields : [text('body', 'Book rooms.')], dependencies: [], type: { name: 'Any' },
  parent: typeof parent === 'string' ? { coverage: 'observed', id: parent } : parent ?? { coverage: 'absent' },
  links: { coverage: children ? 'observed' : 'partial', entries: (children ?? []).map(target => ({ kind: 'child', name: 'child', target })) },
  stateCategory: 'open', milestones: { coverage: 'unknown' },
});
const capture = (items: LifecycleItemV1[], unread: Unread[] = [], provider: Provider = 'azure-devops'): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source: { provider, origin: origins[provider], projectId: 'p' }, mode: 'external-only', language: 'en',
  capturedAt: '2026-12-31T10:00:00Z', revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: 'partial', items, unread,
  milestones: { coverage: 'unknown', entries: [] },
});
const missed = (reason: Unread['reason'], ...itemIds: string[]): Unread => ({ reason, itemIds, count: itemIds.length });
const closed: string[] = [];

test('a feature is the nearest specification above the items, and what has none above is its own', () => {
  const snapshot = capture([
    item('epic', 'specification', undefined, ['f1', 'f2']), item('f1', 'specification', 'epic', ['s1']), item('f2', 'specification', 'epic', ['s2']),
    item('s1', 'requirement', 'f1', ['t1']), item('t1', 'task', 's1', closed), item('s2', 'requirement', 'f2', closed),
    item('lone', 'requirement', undefined, ['t2']), item('t2', 'task', 'lone', closed),
  ]);
  assert.deepEqual(defaultFeatures(snapshot), [
    { id: 'epic' }, { id: 'f1', items: ['s1', 't1'] }, { id: 'f2', items: ['s2'] }, { id: 'lone', items: ['t2'] },
  ]);
  assert.deepEqual(defaultFeatures(capture([])), []);
});

test('children that were not read are members of their feature, also when only the parent names them', () => {
  const snapshot = capture([item('epic', 'specification', undefined, ['s1', 'gone', 'far']), item('s1', 'requirement', 'epic', closed)],
    [missed('not-received', 'gone'), missed('outside-scope', 'far')]);
  assert.deepEqual(defaultFeatures(snapshot), [{ id: 'epic', items: ['s1', 'gone', 'far'] }]);
});

test('a parent that the capture names and does not hold keeps its children together, and is not read', async () => {
  const snapshot = capture([item('s1', 'requirement', 'epic', closed), item('s2', 'requirement', 'epic', closed), item('t1', 'task', 's2', closed)]);
  const features = defaultFeatures(snapshot);
  assert.deepEqual(features, [{ id: 'epic', items: ['s1', 's2', 't1'] }]);
  const [result] = await assessLifecycle(snapshot, defaultProfile(snapshot), features);
  assert.deepEqual(result.unread.map(entry => [entry.reason, entry.itemIds]), [['not-received', ['epic']]]);
  // The person can leave the parent out.
  const [chosen] = await assessLifecycle(snapshot, defaultProfile(snapshot), [{ id: 's2', items: ['t1'] }]);
  assert.deepEqual(chosen.unread, []);
});

test('an item that was not read, whose place nobody knows, may belong to each feature whose children are not all known', () => {
  const left = [missed('type-not-mapped', 'risk'), missed('outside-scope', 'far')];
  // The links of the first feature were read in full, so it does not have the item; those of the second were not.
  const items = [item('a', 'specification', undefined, ['s']), item('s', 'requirement', 'a', closed), item('b', 'specification')];
  assert.deepEqual(defaultFeatures(capture(items, left)), [{ id: 'a', items: ['s'] }, { id: 'b', unplaced: ['risk'] }]);
});

test('a parent that is not known makes the result say so, unless a person chose the items', async () => {
  for (const coverage of ['unknown', 'forbidden'] as const) {
    const snapshot = capture([item('s', 'requirement', { coverage }, closed), item('a', 'specification', { coverage }, closed)]);
    const features = defaultFeatures(snapshot);
    // A specification is its own feature whatever is above it.
    assert.deepEqual(features, [{ id: 's', parentUnknown: true }, { id: 'a' }]);
    const [story, epic] = await assessLifecycle(snapshot, defaultProfile(snapshot), features);
    assert.deepEqual(story.unread, [{ roles: ['spec', 'tasks', 'context'], reason: 'parent-unknown', itemIds: ['s'] }]);
    assert.equal(story.assessment.summary.missing, 0);
    assert.deepEqual(epic.unread, []);
    const [chosen] = await assessLifecycle(snapshot, defaultProfile(snapshot), [{ id: 's' }]);
    assert.deepEqual(chosen.unread, []);
    assert.notEqual(chosen.assessment.id, story.assessment.id);
  }
});

test('a cycle of parents gives one feature, whatever the order of the items', () => {
  const ring = [item('b', 'requirement', 'a', closed), item('a', 'requirement', 'c', closed), item('c', 'task', 'b', closed), item('d', 'task', 'c', closed)];
  for (const items of [ring, [...ring].reverse()]) {
    const features = defaultFeatures(capture(items));
    assert.equal(features.length, 1);
    assert.deepEqual([features[0].id, [...features[0].items!].sort()], ['a', ['b', 'c', 'd']]);
  }
});

const github = (id: string, kind: Kind, parent: string | Parent | undefined, children: string[] | undefined, ...fields: Field[]) =>
  item(id, kind, parent, children, text('project-item-type', 'ISSUE'), ...fields);

test('pull requests and archived cards are in no default feature, and do not cut the tree', () => {
  const pull = item('pr', 'task', undefined, closed, text('project-item-type', 'PULL_REQUEST'));
  const archived = github('old', 'requirement', 'epic', ['t'], text('project-archived', 'true'), text('body', 'Old.'));
  const snapshot = capture([github('epic', 'specification', undefined, ['old'], text('body', 'x')), archived,
    github('t', 'task', 'old', closed, text('body', 'x')), pull], [], 'github-projects');
  assert.deepEqual(defaultFeatures(snapshot), [{ id: 'epic', items: ['t'] }]);
  // An archived epic is no feature, so the story below it is its own.
  const top = { ...archived, kind: 'specification' as const, parent: { coverage: 'absent' as const } };
  assert.deepEqual(defaultFeatures(capture([top, github('s', 'requirement', 'old', closed, text('body', 'x'))], [], 'github-projects')), [{ id: 's' }]);
});

test('a card without access may belong to a feature where its place is not known, and is never a feature', () => {
  const card: LifecycleItemV1 = { ...item('card', 'task', { coverage: 'forbidden' }), coverage: 'unknown',
    fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }] };
  const whole = github('a', 'specification', undefined, closed, text('body', 'x'));
  const open = github('b', 'specification', undefined, undefined, text('body', 'x'));
  assert.deepEqual(defaultFeatures(capture([whole, open, card], [], 'github-projects')), [{ id: 'a' }, { id: 'b', unplaced: ['card'] }]);
});

test('a 1.0 capture has the parents that GitHub recorded, and says that it did not record what it left out', async () => {
  const old = (id: string, kind: Kind, ...fields: Field[]): LifecycleItemV1 => ({ id, kind, coverage: 'observed', fields, dependencies: [] });
  const items = [old('epic', 'specification', text('body', 'Book rooms.')), old('s', 'requirement', text('body', 'Book rooms.'), text('parent-project-item', 'epic'))];
  const { unread: _, milestones: __, ...rest } = capture(items, [], 'github-projects');
  const snapshot: SourceSnapshotV1 = { ...rest, schemaVersion: '1.0' };
  assert.deepEqual(defaultFeatures(snapshot), [{ id: 'epic', items: ['s'] }]);
  const [result] = await assessLifecycle(snapshot, defaultProfile(snapshot), defaultFeatures(snapshot));
  assert.deepEqual(result.unread.map(entry => entry.reason), ['not-recorded']);
  // Without that field each item is its own feature.
  const azure = { ...snapshot, source: capture([]).source, items: [old('1', 'requirement', text('body', 'x')), old('2', 'task', text('body', 'x'))] };
  assert.deepEqual(defaultFeatures(azure), [{ id: '1' }, { id: '2' }]);
});

test('the default profile reads the description of every kind and the criteria that the capture holds', () => {
  const roles = (snapshot: SourceSnapshotV1) => defaultProfile(snapshot).fields.map(field => `${field.itemKind} ${field.fieldId} ${field.role}`);
  const kinds = ['specification', 'requirement', 'decision', 'task'];
  const described = kinds.map(kind => `${kind} body requirement`);
  const criteria = (id: string) => kinds.slice(0, 3).map(kind => `${kind} ${id} criteria`);
  const azure = 'Microsoft.VSTS.Common.AcceptanceCriteria';
  const withCriteria = (id: string, provider: Provider, kind: Kind = 'requirement') =>
    capture([item('1', kind, undefined, closed, text('title', 'T'), text('body', 'x'), text(id, 'y')), item('2', 'task')], [], provider);
  assert.deepEqual(roles(withCriteria(azure, 'azure-devops')), [...described, ...criteria(azure)]);
  assert.deepEqual(roles(withCriteria('customfield_10032', 'jira-cloud')), [...described, ...criteria('customfield_10032')]);
  // Jira without a criteria field, and GitHub, whose issues have only a body.
  assert.deepEqual(roles(capture([item('1', 'requirement')], [], 'jira-cloud')), described);
  assert.deepEqual(roles(withCriteria('project-field:1', 'github-projects')), described);
  // A task that holds criteria has them read too.
  assert.deepEqual(roles(withCriteria(azure, 'azure-devops', 'task')), [...described, ...criteria(azure), `task ${azure} criteria`]);
  const snapshot = withCriteria(azure, 'azure-devops');
  assert.deepEqual(parseSourceProfile(JSON.stringify(defaultProfile(snapshot))), defaultProfile(snapshot));
});

test('a description that an old capture never recorded is unread, not absent', async () => {
  const azure = 'Microsoft.VSTS.Common.AcceptanceCriteria';
  const snapshot = capture([item('1', 'requirement', undefined, closed, text(azure, 'The system MUST store it.'))]);
  const [result] = await assessLifecycle(snapshot, defaultProfile(snapshot), defaultFeatures(snapshot));
  assert.deepEqual(result.unread, [{ roles: ['spec'], reason: 'unknown', itemIds: ['1'], fieldId: 'body' }]);
});

test('only a child link places an item, and what the item says of its parent prevails over it', () => {
  const related = item('a', 'specification', undefined, closed);
  related.links!.entries.push({ kind: 'related', name: 'relates to', target: 's' }, { kind: 'blocks', name: 'blocks', target: 's' });
  assert.deepEqual(defaultFeatures(capture([related, item('s', 'requirement', undefined, closed)])), [{ id: 'a' }, { id: 's' }]);
  const items = [item('a', 'specification', undefined, ['s']), item('b', 'specification', undefined, closed), item('s', 'requirement', 'b', closed)];
  for (const order of [items, [...items].reverse()])
    assert.deepEqual(defaultFeatures(capture(order)).find(feature => feature.items), { id: 'b', items: ['s'] });
});

test('the items without a place are held once, whatever the number of features', () => {
  const left = Array.from({ length: 5_000 }, (_, index) => `u${index}`);
  const features = defaultFeatures(capture(['a', 'b', 'c'].map(id => item(id, 'requirement')), [missed('type-not-mapped', ...left)]));
  assert.equal(features[0].unplaced!.length, 5_000);
  assert.ok(features.every(feature => feature.unplaced === features[0].unplaced && !feature.items));
});

const placed = (reason: Unread['reason'], parents: NonNullable<Unread['parents']>): Unread =>
  ({ ...missed(reason, ...parents.flatMap(parent => parent.itemIds)), parents });

test('an item that was not read, whose parent is known, makes incomplete only the feature it belongs to', async () => {
  const items = [item('a', 'specification'), item('s', 'requirement', 'a'), item('b', 'specification'), item('c', 'requirement')];
  const under = (id: string) => capture(items, [placed('type-not-mapped', [{ coverage: 'observed', id, itemIds: ['spike'] }])]);
  // Under a story of the first feature, and under its specification.
  for (const id of ['s', 'a']) {
    const snapshot = under(id);
    assert.deepEqual(defaultFeatures(snapshot), [{ id: 'a', items: ['s', 'spike'] }, { id: 'b' }, { id: 'c' }], id);
    const results = await assessLifecycle(snapshot, defaultProfile(snapshot), defaultFeatures(snapshot));
    assert.deepEqual(results.map(result => result.unread.filter(row => row.itemIds.includes('spike')).map(row => row.roles.length > 0)), [[true], [false], [false]]);
  }
  // Without the parent nobody knows, as before.
  const unknown = defaultFeatures(capture(items, [missed('type-not-mapped', 'spike')]));
  assert.deepEqual(unknown.map(feature => feature.unplaced), [['spike'], ['spike'], ['spike']]);
  // One that has no parent belongs to none of them, unless an item names it as its child.
  const alone = placed('type-not-mapped', [{ coverage: 'absent', itemIds: ['spike'] }]);
  assert.ok(defaultFeatures(capture(items, [alone])).every(feature => !feature.unplaced && !feature.items?.includes('spike')));
  const named = defaultFeatures(capture([item('a', 'specification', undefined, ['spike']), item('b', 'specification')], [alone]));
  assert.deepEqual(named, [{ id: 'a', items: ['spike'] }, { id: 'b' }]);
});

test('a chain of items that were not read is followed, and one that ends at an unknown place has no place', () => {
  const items = [item('a', 'specification'), item('t', 'task', 'spike'), item('b', 'specification')];
  const under = (id: string): Unread => placed('type-not-mapped', [{ coverage: 'observed', id, itemIds: ['spike'] }]);
  // The task is read, and its parent is not: both are of the feature above. An item of another scope joins them too.
  assert.deepEqual(defaultFeatures(capture(items, [under('a')])), [{ id: 'a', items: ['t', 'spike'] }, { id: 'b' }]);
  const far = placed('outside-scope', [{ coverage: 'observed', id: 'a', itemIds: ['far'] }]);
  assert.deepEqual(defaultFeatures(capture(items, [under('far'), far]))[0], { id: 'a', items: ['t', 'spike'] });
  const lone = [item('a', 'specification'), item('b', 'specification')];
  assert.deepEqual(defaultFeatures(capture(lone, [under('gone'), missed('not-received', 'gone')])).map(feature => [...feature.unplaced!].sort()),
    [['gone', 'spike'], ['gone', 'spike']]);
  // A parent that the capture does not mention is another feature.
  assert.deepEqual(defaultFeatures(capture(lone, [under('elsewhere')])), [{ id: 'a' }, { id: 'b' }]);
});

test('a chain of 60,000 items that were not read is walked once', () => {
  const ids = Array.from({ length: 60_000 }, (_, index) => 'n' + index);
  const parents = ids.map((id, index) => ({ coverage: 'observed' as const, id: index ? ids[index - 1] : 'a', itemIds: [id] }));
  const started = performance.now();
  const [feature] = defaultFeatures(capture([item('a', 'specification')], [placed('type-not-mapped', parents)]));
  assert.equal(feature.items!.length, 60_000);
  assert.ok(performance.now() - started < 5_000);
});

test('an unread item under one of another scope, whose own parent nobody knows, may belong to a feature', () => {
  const items = [item('b', 'specification'), item('c', 'specification', undefined, closed)];
  const under = placed('type-not-mapped', [{ coverage: 'observed', id: 'o', itemIds: ['x'] }]);
  assert.deepEqual(defaultFeatures(capture(items, [under, missed('outside-scope', 'o')])), [{ id: 'b', unplaced: ['x'] }, { id: 'c' }]);
  // With a known end the place of both is known.
  assert.deepEqual(defaultFeatures(capture(items, [under, placed('outside-scope', [{ coverage: 'absent', itemIds: ['o'] }])])), [{ id: 'b' }, { id: 'c' }]);
});

const LINES = '# Booking\n\n## Requirements\n\n- FR-001: The system MUST store a booking within 2 seconds.';
const archivedCard = (id: string, parent: string | Parent | undefined, children: string[] | undefined): LifecycleItemV1 =>
  github(id, 'requirement', parent, children, text('project-archived', 'true'), text('body', 'Old.'));
const pullRequest = (id: string, parent: string | undefined, children: string[] | undefined): LifecycleItemV1 =>
  github(id, 'task', parent, children, text('project-item-type', 'PULL_REQUEST'));
const story = (id: string, parent?: string | Parent, children?: string[]) => github(id, 'requirement', parent, children, text('body', LINES));
const epic = (id: string, children?: string[]) => github(id, 'specification', undefined, children, text('body', LINES));
/** The items of the first feature that a profile writes with these items. */
const chosenBy = (snapshot: SourceSnapshotV1, id: string, items: string[]) => assessmentChoices(snapshot,
  { profile: { ...defaultProfile(snapshot), features: [{ id, items }] } }).features[0];
const holds = (snapshot: SourceSnapshotV1, id: string, items: string[]) => [...chosenBy(snapshot, id, items).items ?? []].sort();

test('a written feature has what hangs from an archived card, a pull request or an item outside the scope', () => {
  for (const between of [archivedCard('old', '1', ['77']), pullRequest('old', '1', ['77'])]) {
    const snapshot = capture([epic('1', ['old', 's']), story('s', '1', closed), between], [], 'github-projects');
    assert.deepEqual(holds(snapshot, '1', ['s']), ['77', 's']);
  }
  const far = [placed('outside-scope', [{ coverage: 'observed', id: '1', itemIds: ['50'] }]), placed('not-received', [{ coverage: 'observed', id: '50', itemIds: ['51'] }])];
  const snapshot = capture([epic('1', ['s']), story('s', '1', closed)], far, 'github-projects');
  assert.deepEqual(defaultFeatures(snapshot), [{ id: '1', items: ['s', '51'] }]);
  assert.deepEqual(holds(snapshot, '1', ['s']), ['51', 's']);
});

test('a written feature follows several levels up and down, and cycles', () => {
  // Down: card, unread item, pull request, unread item. A read item that the person left out stops it.
  const items = [epic('1', ['a', 's', 'r']), story('s', '1', closed), archivedCard('a', '1', ['u1']), pullRequest('p', undefined, ['u2', 'a']),
    story('r', '1', ['kept-out'])];
  const unread = [placed('not-received', [{ coverage: 'observed', id: 'a', itemIds: ['u1'] },
    { coverage: 'observed', id: 'u2', itemIds: ['u3'] }])];
  items.push(pullRequest('p2', 'u1', ['u2']));
  assert.deepEqual(holds(capture(items, unread, 'github-projects'), '1', ['s']), ['s', 'u1', 'u2', 'u3']);
  // Up: two unread items, a card and another unread item.
  const above = [story('s', 'm1', closed), archivedCard('old', 'm3', closed)];
  const chain = [placed('not-received', [{ coverage: 'observed', id: 'm2', itemIds: ['m1'] }, { coverage: 'observed', id: 'old', itemIds: ['m2'] },
    { coverage: 'observed', id: 'm4', itemIds: ['m3'] }])];
  assert.deepEqual(holds(capture(above, chain, 'github-projects'), 'f', ['s']), ['m1', 'm2', 'm3', 'm4', 's']);
  // Cycles, in both directions.
  const ring = [placed('not-received', [{ coverage: 'observed', id: 'x', itemIds: ['y'] }, { coverage: 'observed', id: 'y', itemIds: ['x'] }])];
  assert.deepEqual(holds(capture([story('s', 'x', closed)], ring, 'github-projects'), 'f', ['s']), ['s', 'x', 'y']);
  assert.deepEqual(holds(capture([epic('1', ['x'])], ring.slice(0), 'github-projects'), '1', []), []);
  const down = [placed('not-received', [{ coverage: 'observed', id: '1', itemIds: ['x'] }, { coverage: 'observed', id: 'x', itemIds: ['y'] },
    { coverage: 'observed', id: 'y', itemIds: ['z'] }])];
  assert.deepEqual(holds(capture([epic('1'), archivedCard('old', 'z', ['x'])], down, 'github-projects'), '1', []), ['x', 'y', 'z']);
});

test('a child that was not read and that members of several features name is a gap of each of them', async () => {
  const items = [item('1', 'specification', undefined, ['s1']), item('s1', 'requirement', '1', ['77']),
    item('2', 'specification', undefined, ['77'])];
  for (const order of [items, [...items].reverse()]) {
    const snapshot = capture(order);
    const features = defaultFeatures(snapshot);
    assert.deepEqual(Object.fromEntries(features.map(feature => [feature.id, [...feature.items ?? []].sort()])), { 1: ['77', 's1'], 2: ['77'] });
    for (const result of await assessLifecycle(snapshot, defaultProfile(snapshot), features))
      assert.ok(result.unread.some(entry => entry.roles.length && entry.itemIds.includes('77')), result.itemId);
    assert.deepEqual(holds(snapshot, '1', ['s1']), ['77', 's1']);
    assert.deepEqual(holds(snapshot, '2', []), ['77']);
  }
  // A recorded parent prevails over what names it.
  const recorded = capture(items, [placed('not-received', [{ coverage: 'observed', id: '2', itemIds: ['77'] }])]);
  assert.deepEqual(defaultFeatures(recorded).find(feature => feature.id === '2'), { id: '2', items: ['77'] });
  assert.deepEqual(defaultFeatures(recorded).find(feature => feature.id === '1'), { id: '1', items: ['s1'] });
  // One chain of it ends at an unknown place: it may also belong elsewhere, whatever the order.
  const lost = [item('a', 'specification', undefined, ['77']), item('90', 'requirement', { coverage: 'unknown' }, ['77'])];
  const open = [{ ...lost[0] }, item('b', 'specification')];
  for (const order of [[...open, lost[1]], [lost[1], ...open]]) {
    const snapshot = capture(order.filter(entry => entry.id !== '90'), [placed('not-received', [{ coverage: 'absent', itemIds: ['x'] }]), missed('not-received', '90')]);
    snapshot.items.push(item('n', 'task', '90', closed));
    assert.ok(defaultFeatures(snapshot).find(feature => feature.id === 'b')!.unplaced!.includes('90'));
  }
});

test('a card that can be in no feature hides neither another parent nor what hangs from it', () => {
  const hidden: LifecycleItemV1 = { ...github('h', 'task', { coverage: 'forbidden' }, ['s']), coverage: 'unknown',
    fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }] };
  for (const card of [pullRequest('p', undefined, ['s']), archivedCard('p', undefined, ['s'])]) for (const order of [[hidden, card], [card, hidden]]) {
    const snapshot = capture([story('s', { coverage: 'unknown' }, closed), ...order], [], 'github-projects');
    assert.deepEqual(defaultFeatures(snapshot), [{ id: 'h', items: ['s'], unplaced: ['h'] }]);
    assert.deepEqual(holds(snapshot, 'f', ['s']), ['h', 's']);
  }
  // Two features name the card, and only the card names what was not read.
  const shared = capture([epic('1', ['old']), epic('2', ['old']), archivedCard('old', undefined, ['77'])], [], 'github-projects');
  assert.deepEqual(defaultFeatures(shared), [{ id: '1', items: ['77'] }, { id: '2', items: ['77'] }]);
});

/** A fixed generator, so that a failure is repeated. */
const random = (seed: number) => () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;

test('a person who writes the items that were read keeps every certain gap of the default feature', async () => {
  let compared = 0, gaps = 0;
  for (let seed = 1; seed <= 1_500; seed++) {
    const next = random(seed), pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
    const ids = Array.from({ length: 3 + Math.floor(next() * 10) }, (_, index) => 'i' + index);
    const shape = new Map(ids.map(id => [id, pick(['epic', 'story', 'story', 'archived', 'pr', 'unread', 'unread', 'far', 'gone'])]));
    const kids = new Map(ids.map(id => [id, ids.filter(() => next() < 0.15)]));
    const items: LifecycleItemV1[] = [], unread: Unread[] = [];
    for (const id of ids) {
      const what = shape.get(id)!, children = next() < 0.5 ? kids.get(id)! : undefined, links = children ?? (next() < 0.5 ? kids.get(id)! : undefined);
      const parent = next() < 0.6 ? pick(ids) : undefined;
      const known = parent ?? (next() < 0.5 ? { coverage: 'unknown' as const } : undefined);
      if (what === 'epic') items.push(github(id, 'specification', known, links, text('body', LINES)));
      else if (what === 'story') items.push(story(id, known, links));
      else if (what === 'archived') items.push(archivedCard(id, known, links));
      else if (what === 'pr') items.push(pullRequest(id, parent, links));
      else if (what !== 'gone') unread.push({ ...missed(what === 'far' ? 'outside-scope' : 'not-received', id),
        ...parent ? { parents: [{ coverage: 'observed', id: parent, itemIds: [id] }] } : next() < 0.3 ? { parents: [{ coverage: 'absent', itemIds: [id] }] } : {} });
    }
    const snapshot = capture(items, unread, 'github-projects'), profile = defaultProfile(snapshot);
    const readIds = new Set(items.filter(entry => ['epic', 'story'].includes(shape.get(entry.id)!)).map(entry => entry.id));
    for (const whole of defaultFeatures(snapshot)) {
      const written = chosenBy(snapshot, whole.id, (whole.items ?? []).filter(id => readIds.has(id)));
      const context = `seed ${seed}, feature ${whole.id}: ${JSON.stringify({ items, unread })}`;
      const [before, after] = await assessLifecycle(snapshot, profile, [whole, written]);
      const certain = (result: typeof before) => result.unread.filter(entry => entry.roles.length && !entry.unplaced && entry.reason !== 'parent-unknown')
        .flatMap(entry => entry.itemIds);
      const blocks = new Set(certain(after));
      for (const id of certain(before)) { assert.ok(blocks.has(id), `${id} lost; ${context}`); gaps++; }
      for (const id of before.unread.filter(entry => entry.unplaced && entry.roles.length).flatMap(entry => entry.itemIds))
        assert.ok(after.unread.some(entry => entry.itemIds.includes(id)), `unplaced ${id} is not said; ${context}`);
      compared++;
    }
  }
  assert.ok(compared > 1_000 && gaps > 300, `${compared} ${gaps}`);
});
