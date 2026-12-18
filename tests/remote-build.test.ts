import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

test('the Worker bundle builds with no node: import, no external module and under the gzip budget', async () => {
  await promisify(execFile)('node', ['scripts/build-remote.mjs']);
  const report = JSON.parse(await readFile('artifacts/remote/build.json', 'utf8'));
  assert.deepEqual(report.nodeImports, []);
  assert.deepEqual(report.external, []);
  assert.ok(report.gzipBytes > 50_000 && report.gzipBytes <= 3 * 1024 * 1024, String(report.gzipBytes));
  assert.doesNotMatch(await readFile('artifacts/remote/worker.js', 'utf8'), /(?:from|import\s*\(?)\s*["'`]node:/u);
});
