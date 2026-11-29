import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../src/core/i18n.js';
import { WorkbenchUnavailableError } from '../src/web/api.js';
import { errorMessage, errorText, InterfaceError } from '../src/web/errors.js';

test('an interface error is kept as its key and rendered in the language of each render', () => {
  const message = errorMessage(new InterfaceError('ui.source.notMarkdown'));
  assert.deepEqual(message, { key: 'ui.source.notMarkdown', params: undefined });
  assert.equal(errorText('en', message), t('en', 'ui.source.notMarkdown'));
  assert.equal(errorText('es', message), t('es', 'ui.source.notMarkdown'));
  assert.notEqual(errorText('es', message), errorText('en', message));
});

test('interface error parameters reach the catalog, and the message stays English for logs', () => {
  const error = new InterfaceError('ui.common.findings', { count: 2 });
  assert.equal(error.message, t('en', 'ui.common.findings', { count: 2 }));
  assert.equal(errorText('es', errorMessage(error)), t('es', 'ui.common.findings', { count: 2 }));
});

test('an unreachable workbench is an interface error', () => {
  assert.equal(errorText('es', errorMessage(new WorkbenchUnavailableError())), t('es', 'ui.connection.unreachable'));
});

test('server and engine text stays verbatim in every language', () => {
  const message = errorMessage(new Error('Source changed: this edit is stale.'));
  assert.deepEqual(message, { verbatim: 'Source changed: this edit is stale.' });
  assert.equal(errorText('es', message), 'Source changed: this edit is stale.');
});

test('an error without usable text names a generic failure instead of a blank banner', context => {
  const logged = context.mock.method(console, 'error', () => {});
  const values = [new Error(), new Error('  '), undefined, { code: 1 }, ''];
  for (const value of values) {
    assert.deepEqual(errorMessage(value), { key: 'ui.common.operationFailed' }, String(value));
  }
  // The cause is kept for debugging.
  assert.deepEqual(logged.mock.calls.map(call => call.arguments[0]), values);
  assert.deepEqual(errorMessage('plain text'), { verbatim: 'plain text' });
});
