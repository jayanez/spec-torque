import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sealSyncPlan, selectSyncBatch } from '../src/core/lifecycle-sync-batch.js';
import { recoverSyncBatch } from '../src/node/lifecycle-sync-recovery.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';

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
  assert.equal(result.complete, false);
});

test('a journal with no started operations is incomplete', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', dependencies: [] }] });
  const batch = await selectSyncBatch(plan);
  await writeFile(join(directory, batch.digest + '.jsonl'),
    JSON.stringify({ schemaVersion: '1.0', batchDigest: batch.digest }) + '\n', { mode: 0o600 });
  const result = await recoverSyncBatch(directory, plan, undefined, async () => {
    assert.fail('No operation has started.');
  });
  assert.equal(result.complete, false);
  assert.deepEqual(result.operations, []);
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

test('recovery salvages a durable pending prefix and reports an incomplete batch', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-torn-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [
    { id: 'a', dependencies: [] }, { id: 'b', dependencies: ['a'] },
  ] });
  const batch = await selectSyncBatch(plan);
  const path = join(directory, batch.digest + '.jsonl');
  const torn = '{"index":0,"outcome":"verif';
  await writeFile(path, JSON.stringify({ schemaVersion: '1.0', batchDigest: batch.digest }) + '\n' +
    JSON.stringify({ index: 0, outcome: 'pending' }) + '\n' + torn, { mode: 0o600 });
  const read: string[] = [];
  const result = await recoverSyncBatch(directory, plan, undefined, async op => { read.push(op.id); return true; });
  assert.deepEqual(read, ['a']);
  assert.equal(result.complete, false);
  const [backup] = (await readdir(directory)).filter(name => name.endsWith('.torn'));
  assert.equal(await readFile(join(directory, backup), 'utf8'), torn);
  assert.ok((await readFile(path, 'utf8')).endsWith('"verified"}\n'));
  await writeFile(path, '{', { flag: 'a' });
  assert.equal((await recoverSyncBatch(directory, plan, undefined, async () => true)).complete, false);
  assert.equal((await readdir(directory)).filter(name => name.endsWith('.torn')).length, 2);
});

test('a journal with no started operations is an incomplete recovery', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-empty-receipt-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', dependencies: [] }] });
  const batch = await selectSyncBatch(plan);
  await writeFile(join(directory, batch.digest + '.jsonl'),
    JSON.stringify({ schemaVersion: '1.0', batchDigest: batch.digest }) + String.fromCharCode(10), { mode: 0o600 });
  const result = await recoverSyncBatch(directory, plan, undefined, async () => {
    assert.fail('An unstarted operation must not be checked as completed.');
  });
  assert.equal(result.complete, false);
  assert.deepEqual(result.operations, []);
});

test('recovery cannot read or append while the executor holds the journal', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', dependencies: [], mode: 'direct' as const }] });
  let started!: () => void, release!: () => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const execution = executeSyncBatch({
    journalDirectory: directory, plan, confirm: async () => true, readCurrentPlan: async () => plan,
    canProceed: async () => true, apply: async () => { started(); await gate; },
    awaitManualAction: async () => {}, verify: async () => true,
  });
  try {
    await entered;
    await assert.rejects(recoverSyncBatch(directory, plan, undefined, async () => {
      assert.fail('Recovery must not observe an active execution.');
    }), /EEXIST/);
  } finally { release(); await execution; }
});

test('recovery rejects a transition after a blocked operation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', dependencies: [] }] });
  const batch = await selectSyncBatch(plan);
  const lines = [
    { schemaVersion: '1.0', batchDigest: batch.digest },
    { index: 0, outcome: 'pending' }, { index: 0, outcome: 'blocked' }, { index: 0, outcome: 'verified' },
  ];
  await writeFile(join(directory, batch.digest + '.jsonl'), lines.map(line => JSON.stringify(line)).join('\n') + '\n', { mode: 0o600 });
  await assert.rejects(recoverSyncBatch(directory, plan, undefined, async () => {
    assert.fail('An invalid transition must not reach the provider.');
  }), /invalid operation sequence/);
});
