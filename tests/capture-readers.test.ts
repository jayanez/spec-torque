// What the capture view says of the repro steps of Azure bugs, of dropped Project fields and of the hierarchy (#471, #488).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { blankText, isBlank, itemReading, missingFields, summarize, treeOrder, type Field, type Item } from '../src/web/capture-model.js';

const seen = (id: string): Field => ({ id, coverage: 'observed', evidence: { format: 'html', original: '<p>Text</p>', firstLine: 1, revision: { kind: 'provider', value: '1' } } });
const empty = (id: string): Field => ({ id, coverage: 'absent' });
const lost = (id: string): Field => ({ id, coverage: 'unknown' });
const repro = 'Microsoft.VSTS.TCM.ReproSteps';
const item = (id: string, fields: Field[], extra: Partial<Item> = {}): Item => ({ id, key: id, kind: 'requirement',
  coverage: fields.some(field => field.coverage === 'unknown') ? 'partial' : 'observed', fields, dependencies: [], parent: { coverage: 'absent' }, ...extra });
const childOf = (id: string) => ({ parent: { coverage: 'observed' as const, id } });

test('a bug with its text only in the repro steps is not empty', () => {
  assert.equal(isBlank(item('1', [empty('body'), seen(repro)])), false);
  assert.equal(isBlank(item('2', [seen('body'), empty(repro)])), false);
  assert.equal(isBlank(item('3', [empty('body'), empty(repro)])), true);
  assert.equal(blankText([item('3', [empty('body'), empty(repro)])]), 'body');
  // A text that did not arrive is missing, and not a reason to call the item empty.
  assert.equal(isBlank(item('4', [empty('body'), lost(repro)])), false);
});

test('Project fields that did not arrive leave the text of an item read', () => {
  const card = item('a', [seen('title'), seen('body'), lost('project-fields')]);
  assert.deepEqual(missingFields(card), []);
  assert.notEqual(itemReading(card), 'content');
  assert.notEqual(itemReading(card), 'extra');
  const summary = summarize({ coverage: 'partial', items: [card, item('b', [seen('body'), lost('project-fields')])] });
  assert.deepEqual([summary.status, summary.filters.content, summary.extra, summary.projectFields], ['content', 0, 0, true]);
  // With one item that has them all, each item says its own.
  assert.equal(summarize({ coverage: 'partial', items: [card, item('b', [seen('body')])] }).projectFields, false);
});

test('the list follows the hierarchy, keeps its order among siblings, and says where a parent is not read', () => {
  const items = [item('1', [], childOf('3')), item('2', []), item('3', []), item('4', [], childOf('99')),
    item('5', [], { parent: { coverage: 'unknown' } }), item('6', [], childOf('1'))];
  const rows = treeOrder(items, undefined);
  assert.deepEqual(rows.map(row => [row.item.id, row.depth, row.parentUnread]),
    [['2', 0, false], ['3', 0, false], ['1', 1, false], ['6', 2, false], ['4', 0, true], ['5', 0, true]]);
});

test('what was not read is placed under its parent when the capture records it, and works without it', () => {
  const items = [item('1', []), item('2', [], childOf('1'))];
  const unread = [{ reason: 'type-not-mapped' as const, type: { name: 'Risk' }, count: 3, itemIds: ['7', '8', '9'],
    parents: [{ coverage: 'observed' as const, id: '1', itemIds: ['7', '8'] }, { coverage: 'absent' as const, itemIds: ['9'] }] }];
  assert.deepEqual(treeOrder(items, unread).map(row => row.notRead), [[{ type: { name: 'Risk' }, count: 2 }], []]);
  assert.deepEqual(treeOrder(items, [{ reason: 'type-not-mapped', type: { name: 'Risk' }, count: 3, itemIds: ['7'] }]).map(row => row.notRead), [[], []]);
});

test('two unread items never share a key, as the readers record them', () => {
  const capture = (key: string) => JSON.stringify({ schemaVersion: '1.1', milestones: { coverage: 'unknown', entries: [] }, origin: 'synthetic', mode: 'external-only',
    language: 'en', scope: '10000', source: { provider: 'jira-cloud', origin: 'https://lab.atlassian.net', projectId: '10000' }, capturedAt: '2026-12-31T10:00:00Z',
    revision: { kind: 'sha256', value: 'ab12'.repeat(16) }, coverage: 'partial', items: [],
    unread: [{ reason: 'type-not-mapped', itemIds: ['901'], keys: [{ id: '901', key: 'LAB-901' }] }, { reason: 'outside-scope', itemIds: ['902'], keys: [{ id: '902', key }] }] });
  assert.doesNotThrow(() => parseSourceSnapshot(capture('LAB-902')));
  assert.throws(() => parseSourceSnapshot(capture('LAB-901')));
});
