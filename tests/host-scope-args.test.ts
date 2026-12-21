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

test('the Spec dir line reader matches the regex it replaces and stays linear', async () => {
  const { specDirLine } = await import('../src/core/planning.js');
  const reference = (line: string) => line.match(/^(?:[-*]\s+)?Spec dir:\s*(.*)$/i);
  const parts = ['', '- ', '* ', 'Spec dir:', 'spec DIR:', ' ', 'a', '/', '\r', '\n', ' ', ' ', ' x '];
  const lines = [''];
  for (let round = 0; round < 4; round++) for (const line of [...lines]) for (const part of parts) lines.push(line + part);
  for (const line of new Set(lines)) assert.deepEqual(specDirLine(line)?.slice(1), reference(line)?.slice(1), JSON.stringify(line));
  const started = Date.now();
  specDirLine('Spec dir: ' + 'a\r'.repeat(500_000));
  assert.ok(Date.now() - started < 1000);
});
