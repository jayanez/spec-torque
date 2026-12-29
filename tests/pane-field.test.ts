import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fieldText } from '../scripts/pane-field.mjs';

// Panes as Claude Code 2.1.311 draws them, with the side-pane border already removed.
const pane = (...field: string[]) => ['Current line 5: FR-001: The system MUST be fast.', '', ...field, '', '', '[ Refresh analysis ]  [ Open common workbench ]'].join('\n');

test('the replacement field is read without its label, submit hint or wrapping', () => {
  assert.equal(fieldText(pane(
    'Proposed replacement for line 5: FR-001: The system MUST respond ⏎ Review change',
    '                                 within [NEEDS CLARIFICATION:',
    '                                 maximum response time?].',
  )), 'FR-001: The system MUST respond within [NEEDS CLARIFICATION: maximum response time?].');
});

test('an empty field reads as empty, although the current line above still shows the text', () => {
  assert.equal(fieldText(pane('Proposed replacement for line 5:   ⏎ Review change')), '');
});

test('a proposal under the field is not part of it', () => {
  assert.equal(fieldText(pane('Proposed replacement for line 12: New text  ⏎ Review change', 'Before: Old text')), 'New text');
});

test('a field without focus has no readable value', () => {
  assert.equal(fieldText(pane('Proposed replacement for line 5: FR-001: The system MUST be fast.')), undefined);
});
