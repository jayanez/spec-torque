import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../src/locales/en.json' with { type: 'json' };
import type { MessageKey } from '../src/core/i18n.js';
import { LIMIT_CODES, LimitError } from '../src/core/limits.js';
import { errorMessage, errorText } from '../src/web/errors.js';
import { explain, LIMIT_HINTS, limitHint, limitText, PROJECTS_HINT } from '../src/web/limit-hints.js';

type Tree = { [key: string]: string | Tree };
const leaves = (tree: Tree, prefix = ''): [string, string][] => Object.entries(tree)
  .flatMap(([key, value]) => typeof value === 'string' ? [[prefix + key, value] as [string, string]] : leaves(value, prefix + key + '.'));

test('every limit is explained in both languages, with its figures filled in', () => {
  for (const hint of [...Object.values(LIMIT_HINTS), PROJECTS_HINT]) {
    const [english, spanish] = [explain('en', hint), explain('es', hint)];
    for (const text of [english.title, english.why, spanish.title, spanish.why]) assert.doesNotMatch(text, /\{\{|undefined/);
    assert.notEqual(english.why, spanish.why);
  }
});

test('a Workbench message that names a limit has an explanation', () => {
  // Texts of the CLI, of a control, or explained where the capture shows them.
  const elsewhere = new Set(['lifecycle.connection.pagination', 'lifecycle.connection.sizeLimited', 'lifecycle.connection.sizeLimitedSelection', 'lifecycle.capture-too-large',
    'lifecycle.connection.memory', 'lifecycle.assess.profileUnreadable', 'lifecycle.assess.planUnreadable', 'lifecycle.assess.limitDocuments', 'lifecycle.assess.limitPlan', 'lifecycle.assess.limitSize', 'lifecycle.assess.limitItemSize', 'ui.builder.failuresPlaceholder', 'ui.builder.timeoutHint', 'lifecycle.notRead.reason.limit']);
  const named = leaves(en).filter(([key, text]) => /^(ui|lifecycle)\./.test(key) && !/^(ui\.limit\.(title|why)|lifecycle\.reading)\./.test(key) &&
    /\blimit|at most|up to|smaller than|exceed|too (many|large)|not everything/i.test(text)).map(([key]) => key.replace(/_(one|other)$/, ''));
  assert.ok(named.length > 15);
  assert.deepEqual([...new Set(named)].filter(key => !elsewhere.has(key) && !limitHint(key as MessageKey)), []);
});

test('a limit met by the engine or the server is named in the language of the viewer', () => {
  for (const code of LIMIT_CODES) {
    const raised = errorMessage(new LimitError(code, 'English text'));
    const answered = errorMessage(Object.assign(new Error('English text'), { reason: code }));
    assert.deepEqual(raised, answered);
    assert.ok('key' in raised && limitHint(raised.key), code);
    assert.doesNotMatch(errorText('es', raised), /\{\{|English/);
  }
});

test('large figures are grouped as each language writes them', () => {
  assert.match(limitText('en', 'ui.source.folderTooManyEntries'), /25,000/);
  assert.match(limitText('es', 'ui.source.folderTooManyEntries'), /25\.000/);
});
