import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, mkdir, symlink, link } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { contentHash } from '../src/core/artifacts.js';
import { localLifecycleUpdates } from '../src/node/lifecycle-local-update.js';

test('local lifecycle edits preserve surrounding content and reject stale whole-file revisions', async t => {
  if (process.platform === 'win32' || spawnSync('python3', ['-I', '-c', 'import os; assert hasattr(os, "O_NOFOLLOW")']).status !== 0) {
    t.skip('Secure local writes require POSIX and Python 3.');
    return;
  }
  const workspace = await mkdtemp(join(tmpdir(), 'spectorque-hybrid-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const file = join(workspace, 'spec.md');
  const text = '# Booking\nFR-001: Hold for 30 minutes.\nThe system MUST NOT charge an expired booking.\n';
  await writeFile(file, text);
  const original = 'FR-001: Hold for 30 minutes.';
  const before = { format: 'text' as const, original, firstLine: 2,
    revision: { kind: 'sha256' as const, value: await contentHash(text) } };
  const operation = { target: { itemId: '4', fieldId: 'criteria', destination: 'local', localPath: 'spec.md' },
    before, after: { ...before, original: original.replace('30', '60') } };
  const adapter = localLifecycleUpdates(workspace);
  assert.equal(await adapter.capability(operation), 'direct');
  await adapter.apply(operation);
  assert.equal(await adapter.verify(operation), true);
  assert.equal(await readFile(file, 'utf8'), text.replace('30', '60'));
  assert.equal(await adapter.capability(operation), 'blocked');
  await assert.rejects(adapter.apply(operation), /stale/);
  await assert.rejects(adapter.capability({ ...operation, target: { ...operation.target, localPath: '../escaped.md' } }));
  const invalid = Buffer.concat([Buffer.from(text), Buffer.from([255])]);
  await writeFile(file, invalid);
  const invalidOperation = { ...operation, before: { ...before,
    revision: { kind: 'sha256' as const, value: await contentHash(invalid.toString('utf8')) } } };
  await assert.rejects(adapter.capability(invalidOperation));
  assert.deepEqual(await readFile(file), invalid);
});

test('a fresh local adapter verifies the recorded whole-file result after restart', async t => {
  if (process.platform === 'win32' || spawnSync('python3', ['-I', '-c', 'import os; assert hasattr(os, "O_NOFOLLOW")']).status !== 0) {
    t.skip('Secure local writes require POSIX and Python 3.');
    return;
  }
  const workspace = await mkdtemp(join(tmpdir(), 'spectorque-hybrid-restart-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const file = join(workspace, 'spec.md');
  const text = 'FR-001: Hold for 30 minutes.' + String.fromCharCode(10) + 'Preserve this line.';
  await writeFile(file, text);
  const original = 'FR-001: Hold for 30 minutes.';
  const before = { format: 'text' as const, original, firstLine: 1,
    revision: { kind: 'sha256' as const, value: await contentHash(text) } };
  const operation = { target: { itemId: '4', fieldId: 'criteria', destination: 'local', localPath: 'spec.md' },
    before, after: { ...before, original: original.replace('30', '60') } };
  const adapter = localLifecycleUpdates(workspace);
  assert.equal(await adapter.capability(operation), 'direct');
  const hash = await adapter.verificationHash(operation);
  assert.equal(await localLifecycleUpdates(workspace).verifyHash(operation, await contentHash(text)), false);
  await adapter.apply(operation);
  const restarted = localLifecycleUpdates(workspace);
  assert.equal(await restarted.verifyHash(operation, hash), true);
  assert.equal(await restarted.verifyHash(operation, undefined), false);
  await writeFile(file, text.replace('30', '60') + 'Unexpected change.');
  assert.equal(await restarted.verifyHash(operation, hash), false);
  assert.equal(await restarted.verifyHash(operation, await contentHash(await readFile(file, 'utf8'))), false);
});

test('local lifecycle access rejects symlinked ancestors and hardlinked documents', async t => {
  if (process.platform === 'win32' || spawnSync('python3', ['-I', '-c', 'import os; assert hasattr(os, "O_NOFOLLOW")']).status !== 0) {
    t.skip('Secure local writes require POSIX and Python 3.');
    return;
  }
  const root = await mkdtemp(join(tmpdir(), 'spectorque-containment-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workspace = join(root, 'workspace'), outside = join(root, 'outside');
  await mkdir(workspace); await mkdir(outside);
  const text = 'FR-001: Hold for 30 minutes.';
  await writeFile(join(outside, 'spec.md'), text);
  await symlink(outside, join(workspace, 'linked'));
  await link(join(outside, 'spec.md'), join(workspace, 'hard.md'));
  const before = { format: 'text' as const, original: text, firstLine: 1,
    revision: { kind: 'sha256' as const, value: await contentHash(text) } };
  const adapter = localLifecycleUpdates(workspace);
  for (const localPath of ['linked/spec.md', 'hard.md']) {
    await assert.rejects(adapter.capability({ target: { itemId: '4', fieldId: 'criteria',
      destination: 'local', localPath }, before, after: { ...before, original: text.replace('30', '60') } }));
  }
  assert.equal(await readFile(join(outside, 'spec.md'), 'utf8'), text);
});
