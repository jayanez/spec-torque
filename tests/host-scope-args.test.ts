import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScopeArgs } from '../src/node/host-scope.js';
import type { WorkspaceIndex } from '../src/node/scope.js';

const index = { features: [{ id: 'specs/001-x', layout: true }] } as unknown as WorkspaceIndex;

test('trailing slashes are trimmed from a scope argument', () => {
  assert.deepEqual(parseScopeArgs('specs/001-x///', index), { kind: 'feature', id: 'specs/001-x' });
  assert.deepEqual(parseScopeArgs('docs/', index), { kind: 'path', path: 'docs' });
  assert.deepEqual(parseScopeArgs('/', index), { kind: 'path', path: '' });
});

test('a long run of slashes inside the argument is handled in linear time', () => {
  const started = Date.now();
  parseScopeArgs('/'.repeat(200_000) + 'x', index);
  assert.ok(Date.now() - started < 1000);
});

test('trimTrailingSlashes matches the regex it replaces and stays linear', async () => {
  const { trimTrailingSlashes } = await import('../src/core/linear-match.js');
  for (const text of ['', '/', '//', 'a', 'a/', 'a//', '//a//', 'a/ /', 'a\\', 'é/', 'a∕']) assert.equal(trimTrailingSlashes(text), text.replace(/\/+$/, ''), JSON.stringify(text));
  const started = Date.now();
  trimTrailingSlashes('/'.repeat(1_000_000) + 'x');
  assert.ok(Date.now() - started < 1000);
});
