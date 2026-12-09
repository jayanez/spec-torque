import test from 'node:test';
import assert from 'node:assert/strict';
import { blockUnits, censusOf } from '../scripts/precision/block-units.js';

// H52d (#52): the block-unit census behind the pre-registration (docs/precision-h52d.md). Measurement only; the engine is not read.
const units = (lines: string[]) => blockUnits(lines.join('\n') + '\n');

test('a list item with wrapped continuation lines is one unit; nested items inherit the parent ID', () => {
  const found = units([
    '- FR-001: The system saves',
    '  records.',
    '  - keeps a history',
    '    - of every change',
    '- No schema change.',
  ]);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.end, u.depth, u.ownId ?? null, u.id ?? null, u.idSource]), [
    ['item', 1, 2, 0, 'FR-001', 'FR-001', 'own'],
    ['item', 3, 3, 1, null, 'FR-001', 'parent'],
    ['item', 4, 4, 2, null, 'FR-001', 'parent'],
    ['item', 5, 5, 0, null, null, 'none'],
  ]);
});

test('a heading ID is inherited by the units below it until the next heading', () => {
  const found = units(['### REQ-001 — Keep a draft', '', '- The export states its status.', '', '## Notes', '', '- Other.']);
  assert.deepEqual(found.map(u => [u.id ?? null, u.idSource]), [['REQ-001', 'heading'], [null, 'none']]);
});

test('fences, quotes, headings and separator rows are no units; table rows and paragraphs are', () => {
  const found = units(['```', '- FR-001: inside a fence', '```', '> - quoted', '| a | b |', '|---|---|', '| RF-01 | El sistema guarda |', '', 'EL SISTEMA guardará datos.', 'y más.']);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.end]), [['table-row', 5, 5], ['table-row', 7, 7], ['paragraph', 9, 10]]);
});

test('a parent without an ID passes on none; a sibling after a nested run is not nested', () => {
  const found = units(['- parent', '  - child', '- RF-2: El sistema guarda.', '  - hijo']);
  assert.deepEqual(found.map(u => [u.depth, u.id ?? null]), [[0, null], [1, null], [0, 'RF-2'], [1, 'RF-2']]);
});

test('the census counts kinds, nesting, ID sources, modals and modal-less units with no earlier admission', () => {
  const c = censusOf([{ path: 'spec.md', content: [
    '- FR-001: The system MUST save.', '  - keeps history', '- No schema change.', '- RF-9: El sistema guarda.', '| RF-1 | El sistema guarda |', '',
  ].join('\n') }]);
  assert.deepEqual(c, {
    units: 5, byKind: { item: 4, paragraph: 0, 'table-row': 1 }, nested: 1,
    byIdSource: { own: 2, parent: 1, heading: 0, none: 2 }, withModal: 1, spanishId: 1,
    // a table cell is never a defining position (H3a), so the row has no own ID. Not admitted by the engine rule (no modal, no FR/NFR/REQ ID): the units a block rule could add
    modalLessUnadmitted: 4,
  });
});

test('an unindented line led by a defining ID starts its own unit, as in the engine; a one-dash cell row is a row', () => {
  const found = units(['- parent', 'RF-2: El sistema guarda.', '| - | x |']);
  assert.deepEqual(found.map(u => [u.kind, u.start, u.ownId ?? null]), [['item', 1, null], ['paragraph', 2, 'RF-2'], ['table-row', 3, null]]);
});

test('the census reads full-scope documents only', () => {
  const body = '- FR-001: The system MUST save.\n';
  assert.equal(censusOf([{ path: 'specs/001-a/spec.md', content: body }, { path: 'specs/001-a/checklists/requirements.md', content: body }]).units, 1);
});
