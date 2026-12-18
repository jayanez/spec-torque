import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sealSyncPlan, selectSyncBatch } from '../src/core/lifecycle-sync-batch.js';
import { recoverSyncBatch } from '../src/node/lifecycle-sync-recovery.js';

test('recovery independently reads a pending effect and never executes unstarted successors', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [
    { id: 'a', dependencies: [] }, { id: 'b', dependencies: ['a'] },
  ] });
  const batch = await selectSyncBatch(plan);
  const path = join(directory, batch.digest + '.jsonl');
  await writeFile(path, JSON.stringify({ schemaVersion: '1.0', batchDigest: batch.digest }) + '\n' +
    JSON.stringify({ index: 0, outcome: 'pending' }) + '\n', { mode: 0o600 });
  const read: string[] = [];
  const result = await recoverSyncBatch(directory, plan, undefined, async op => { read.push(op.id); return true; });
  assert.deepEqual(read, ['a']);
  assert.deepEqual(result.operations, [{ operationId: 'a', outcome: 'verified' }]);
  assert.match(await readFile(path, 'utf8'), /verified/);
  assert.equal((await recoverSyncBatch(directory, plan, undefined, async () => false))
    .operations[0].outcome, 'uncertain');
});

test('recovery refuses a truncated journal before reading any provider', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', dependencies: [] }] });
  const batch = await selectSyncBatch(plan);
  await writeFile(join(directory, batch.digest + '.jsonl'), '{"schemaVersion":', { mode: 0o600 });
  await assert.rejects(recoverSyncBatch(directory, plan, undefined, async () => {
    assert.fail('A corrupt journal must be rejected before provider access.');
  }), /incomplete record/);
});
