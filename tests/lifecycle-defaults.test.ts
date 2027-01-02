import assert from 'node:assert/strict';
import test from 'node:test';
import { assessLifecycle } from '../src/core/lifecycle-assessment.js';
import { defaultFeatures, defaultProfile } from '../src/core/lifecycle-defaults.js';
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
