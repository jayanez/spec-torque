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
  specDirLine('Spec dir:' + ' '.repeat(500_000) + 'x\r'); // the old regex took quadratic time on this shape
  assert.ok(Date.now() - started < 1000);
});

test('the roadmap heading reader matches its regex on generated input and stays linear', async () => {
  const { roadmapHeading } = await import('../src/core/planning.js');
  const reference = (line: string) => line.match(/^###\s+([\w.-]+)\s+[—–-]\s+(.+?)\s+\[(?:status|estado):\s*([^\]]+)\]$/i);
  const parts = ['### ', '###', ' ', '  ', '\t', '\r', '\n', ' ', ' ', 'R1', 'a', '-', '—', '–', '[', ']', 'status', 'Estado', 'STATUS', ':', 'x', ' [status: ', '[estado:', '.'];
  let seed = 7;
  const random = () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const next = (n: number) => Math.floor(random() * n);
  const pieces = (count: number) => Array.from({ length: next(count) }, () => parts[next(parts.length)]).join('');
  const cases = new Set<string>(['### R1 — Title [status: done]', '### R1 —   [status: x]', '### R1 —    [status: x]', '### R1 —\r  [status: x]', '### R1 — a [status: ] [status: x]']);
  for (let i = 0; i < 300_000; i++) {
    const head = next(4) ? '### R1 ' + '—–-'[next(3)] + [' ', '  ', '\t', ' \r '][next(4)] : '';
    cases.add(head + pieces(5) + (next(3) ? [' [status:', '[estado:', ' [Status:  '][next(3)] + pieces(4) + ']' : pieces(3)));
  }
  let matched = 0;
  for (const line of cases) {
    const want = reference(line);
    if (want) matched++;
    assert.deepEqual(roadmapHeading(line)?.slice(1) ?? null, want ? [want[1], want[2], want[3]] : null, JSON.stringify(line));
  }
  assert.ok(matched > 1000, 'the generator must reach matching headings, got ' + matched);
  for (const long of ['### R1 — ' + ' '.repeat(100_000) + 'x', '### R1 — x' + ' '.repeat(100_000) + '[status: ' + ' '.repeat(100_000), '### R1 —' + ' '.repeat(100_000) + '[status: x]']) {
    const started = Date.now();
    roadmapHeading(long);
    assert.ok(Date.now() - started < 1000);
  }
});
