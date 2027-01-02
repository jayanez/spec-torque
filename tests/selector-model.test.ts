// What the selector of the Workbench shows of types and hierarchy (#471). Every option is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allParentsUnread, captureTypeRows, childrenToAdd, forest, mergeMappings, readable, typeRows, withKind } from '../src/web/selector-model.js';

const option = (id: string, type: string, extra: object = {}) => ({ id, name: id, type: { name: type }, ...extra });
const options = [option('1', 'Epic'), option('2', 'User Story', { parent: '1' }), option('3', 'Risk', { parent: '1', disabled: true }),
  option('4', 'Task', { parent: '2' }), option('5', 'Task', { parent: '3' }), option('6', 'Task', { parent: '99' }), option('7', 'Task', { parent: null })];
const risk = [{ type: { name: 'Risk' }, kind: 'decision' as const }];

test('an option with no kind is read only with a mapping', () => {
  assert.deepEqual(options.filter(entry => !readable(entry, [])).map(entry => entry.id), ['3']);
  assert.equal(options.every(entry => readable(entry, risk)), true);
});

test('the types not read are counted from the list, unless the provider counted them, and a mapped one stays', () => {
  assert.deepEqual(typeRows({ options }, []), [{ type: { name: 'Risk' }, count: 1 }]);
  assert.deepEqual(typeRows({ options, unread: [{ type: 'Risk', count: 7 }] }, []), [{ type: { name: 'Risk' }, count: 7 }]);
  assert.deepEqual(typeRows({ options }, risk), [{ type: { name: 'Risk' }, count: 1, kind: 'decision' }]);
  // A mapping made in the capture view, of a type that the list does not hold, can still be taken back.
  assert.deepEqual(typeRows({ options: [] }, risk), [{ type: { name: 'Risk' }, kind: 'decision' }]);
});

test('two types with one name are told apart by their ID', () => {
  const listing = { options: [{ id: 'A', name: 'A', type: { name: 'Risk', id: '1' }, disabled: true },
    { id: 'B', name: 'B', type: { name: 'Risk', id: '2' }, disabled: true }] };
  const one = withKind([], { name: 'Risk', id: '1' }, 'task');
  assert.deepEqual(typeRows(listing, one).map(row => [row.type!.id, row.kind]), [['1', 'task'], ['2', undefined]]);
  assert.deepEqual(withKind(withKind(one, { name: 'Risk', id: '2' }, 'decision'), { name: 'Risk', id: '1' }, undefined),
    [{ type: { name: 'Risk', id: '2' }, kind: 'decision' }]);
});

test('the list is a tree by parent, and a parent that is not in it is not read', () => {
  const shape = (nodes: ReturnType<typeof forest>): unknown[] => nodes.map(node =>
    [node.option.id, ...(node.parentUnread ? ['?'] : []), ...(node.children.length ? [shape(node.children)] : [])]);
  const shown = options.filter(entry => readable(entry, []));
  // 3 is not read, so its child is on its own; 99 is not in the list; 7 may have a parent that was not received.
  assert.deepEqual(shape(forest(shown, shown)), [['1', [['2', [['4']]]]], ['5', '?'], ['6', '?'], ['7', '?']]);
  // A filter that leaves a parent out does not make it unread.
  assert.deepEqual(shape(forest(shown.filter(entry => entry.id === '4'), shown)), [['4']]);
  // A loop of parents, which no provider should send, still shows every item once.
  const loop = [option('a', 'Task', { parent: 'b' }), option('b', 'Task', { parent: 'a' })];
  assert.deepEqual(shape(forest(loop, loop)), [['b', [['a']]]]);
});

test('every level under the chosen items is added once, and no item without a kind', () => {
  assert.deepEqual(childrenToAdd(options, ['1']), ['2', '4', '5']);
  // The item below one that is not read is still under the epic.
  assert.deepEqual(childrenToAdd(options, ['1', '2']), ['4', '5']);
  assert.deepEqual(childrenToAdd(options, ['1', '2', '4', '5']), []);
  assert.deepEqual(childrenToAdd(options, ['1'], risk), ['2', '3', '4', '5']);
  assert.deepEqual(childrenToAdd(options, ['2', '4']), []);
  // A loop of parents ends, and does not add what is chosen.
  const loop = [option('a', 'Task', { parent: 'c' }), option('b', 'Task', { parent: 'a' }), option('c', 'Task', { parent: 'b' })];
  assert.deepEqual(childrenToAdd(loop, ['a']), ['b', 'c']);
});

test('a type keeps its place when it is given a kind or read with one', () => {
  const unread = [{ type: { name: 'Test Case' }, count: 12 }, { type: { name: 'Issue' }, count: 1 }];
  const names = (rows: ReturnType<typeof typeRows>) => rows.map(row => row.type!.name);
  assert.deepEqual(names(typeRows({ options: [], unread }, [])), ['Issue', 'Test Case']);
  assert.deepEqual(names(typeRows({ options: [], unread: unread.slice(0, 1) }, [{ type: { name: 'Issue' }, kind: 'task' }])), ['Issue', 'Test Case']);
});

test('in a capture, a type that was read with a kind is counted from its items, and is not one that was not read', () => {
  const items = [{ id: '1', type: { name: 'Issue' } }, { id: '2', type: { name: 'Issue' } }, { id: '3', type: { name: 'Task' } }];
  const unread = [{ type: { name: 'Risk' }, count: 2 }];
  const issue = [{ type: { name: 'Issue' }, kind: 'requirement' as const }];
  // Where a kind can be chosen, the mapped type keeps its row.
  assert.deepEqual(captureTypeRows(items, unread, issue, true), [{ type: { name: 'Issue' }, count: 2, kind: 'requirement' }, { type: { name: 'Risk' }, count: 2 }]);
  // Mapped and not read yet.
  assert.deepEqual(captureTypeRows(items, unread, [{ type: { name: 'Risk' }, kind: 'task' }], true), [{ type: { name: 'Risk' }, count: 2, kind: 'task' }]);
  // Without controls, only what was not read.
  assert.deepEqual(captureTypeRows(items, unread, issue, false), [{ type: { name: 'Risk' }, count: 2 }]);
  assert.deepEqual(captureTypeRows(items, [], issue, false), []);
});

test('a count that the provider cannot give is not shown', () => {
  assert.deepEqual(typeRows({ options, uncounted: true }, []), [{ type: { name: 'Risk' } }]);
});

test('a type that was read with a mapping keeps its row after the mapping is taken back', () => {
  const items = [{ id: '3', type: { name: 'Risk' } }];
  assert.deepEqual(captureTypeRows(items, [], [], true, risk), [{ type: { name: 'Risk' }, count: 1 }]);
});

test('a mapping that was not read yet outlives a read, and one that was taken back does not', () => {
  const spike = { type: { name: 'Spike' }, kind: 'task' as const };
  assert.deepEqual(mergeMappings(risk, risk, [...risk, spike]), [...risk, spike]);
  // Taken back in the capture view.
  assert.deepEqual(mergeMappings(risk, [], [...risk, spike]), [spike]);
  // Given another kind in the selector, and not read yet.
  assert.deepEqual(mergeMappings(risk, risk, [{ type: { name: 'Risk' }, kind: 'task' }]), [{ type: { name: 'Risk' }, kind: 'task' }]);
});

test('one item alone keeps the mark of its parent', () => {
  assert.equal(allParentsUnread([{ id: '1', parent: '9' }]), false);
  assert.equal(allParentsUnread([{ id: '1', parent: '9' }, { id: '2', parent: null }]), true);
});
