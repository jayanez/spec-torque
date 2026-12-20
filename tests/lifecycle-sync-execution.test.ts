import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sealSyncPlan } from '../src/core/lifecycle-sync-batch.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';

async function scenario(t: TestContext) {
  const journalDirectory = await mkdtemp(join(tmpdir(), 'spectorque-sync-'));
  t.after(() => rm(journalDirectory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [
    { id: 'private-a', dependencies: [], mode: 'direct' as const },
    { id: 'private-b', dependencies: ['private-a'], mode: 'assisted' as const },
  ] });
  return { journalDirectory, plan, confirm: async () => true, readCurrentPlan: async () => plan,
    canProceed: async () => true, apply: async () => {}, awaitManualAction: async () => {},
    verify: async () => true };
}

test('reconciles a lost response by reading the target, then verifies an assisted successor', async t => {
  const execution = await scenario(t);
  const calls: string[] = [];
  const result = await executeSyncBatch({
    ...execution,
    apply: async () => {
      const [name] = (await readdir(execution.journalDirectory)).filter(name => name.endsWith('.jsonl'));
      const path = join(execution.journalDirectory, name);
      assert.match(await readFile(path, 'utf8'), /pending/);
      if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600);
      calls.push('sent');
      throw new Error('dropped response');
    },
    awaitManualAction: async () => { calls.push('manual'); },
    verify: async op => { calls.push('read ' + op.id); return true; },
  });
  assert.deepEqual(calls, ['sent', 'read private-a', 'manual', 'read private-b']);
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['verified', 'verified']);
  const [name] = (await readdir(execution.journalDirectory)).filter(name => name.endsWith('.jsonl'));
  assert.doesNotMatch(await readFile(join(execution.journalDirectory, name), 'utf8'), /private-|dropped response/);
  await assert.rejects(executeSyncBatch(execution), /EEXIST/);
});

test('stops after an unresolved effect and preserves its journal for recovery', async t => {
  const execution = await scenario(t);
  const result = await executeSyncBatch({
    ...execution,
    apply: async () => { throw new Error('no reply'); },
    awaitManualAction: async () => { assert.fail('successor must not start'); },
    verify: async () => false,
  });
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['uncertain']);
  const [name] = (await readdir(execution.journalDirectory)).filter(name => name.endsWith('.jsonl'));
  assert.match(await readFile(join(execution.journalDirectory, name), 'utf8'), /uncertain/);
});

test('a declined or stale approval performs no effect and creates no journal', async t => {
  const execution = await scenario(t);
  let writes = 0;
  const apply = async () => { writes++; };
  assert.equal(await executeSyncBatch({ ...execution, apply, confirm: async () => false }), undefined);
  const changed = await sealSyncPlan({ account: 'different', operations: execution.plan.operations });
  await assert.rejects(executeSyncBatch({ ...execution, apply, readCurrentPlan: async () => changed }), /stale/);
  assert.equal(writes, 0);
  assert.deepEqual(await readdir(execution.journalDirectory), []);
});

test('rechecks each operation immediately before its effect and pauses on a permission change', async t => {
  const execution = await scenario(t);
  const sent: string[] = [];
  const result = await executeSyncBatch({
    ...execution,
    canProceed: async op => op.id === 'private-a',
    apply: async op => { sent.push(op.id); },
    awaitManualAction: async () => { sent.push('manual'); },
  });
  assert.deepEqual(sent, ['private-a']);
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['verified', 'blocked']);
});

test('recovery cannot race an executor with a pending effect', async t => {
  const { recoverSyncBatch } = await import('../src/node/lifecycle-sync-recovery.js');
  const execution = await scenario(t);
  let observations = 0;
  await executeSyncBatch({
    ...execution,
    apply: async () => {
      await assert.rejects(recoverSyncBatch(execution.journalDirectory, execution.plan, undefined, async () => {
        observations++;
        return true;
      }), /EEXIST/);
    },
  });
  assert.equal(observations, 0);
  const recovered = await recoverSyncBatch(execution.journalDirectory, execution.plan, undefined, async () => true);
  assert.deepEqual(recovered.operations.map(entry => entry.outcome), ['verified', 'verified']);
});

test('the expected whole-file hash is durable before writing and available to recovery', async t => {
  const { recoverSyncBatch } = await import('../src/node/lifecycle-sync-recovery.js');
  const execution = await scenario(t);
  const hash = 'a'.repeat(64);
  await executeSyncBatch({
    ...execution,
    verificationHash: async () => hash,
    apply: async () => {
      const file = (await readdir(execution.journalDirectory)).find(name => name.endsWith('.jsonl'))!;
      assert.match(await readFile(join(execution.journalDirectory, file), 'utf8'), new RegExp(hash));
    },
  });
  const result = await recoverSyncBatch(execution.journalDirectory, execution.plan, undefined, async (_operation, afterHash) => {
    assert.equal(afterHash, hash);
    return true;
  });
  assert.equal(result.complete, true);
});

test('persists intent before checking permission and blocks without sending if it changed', async t => {
  const execution = await scenario(t);
  let writes = 0;
  let observedPending = false;
  const result = await executeSyncBatch({
    ...execution,
    canProceed: async () => {
      const [name] = (await readdir(execution.journalDirectory)).filter(name => name.endsWith('.jsonl'));
      observedPending = /pending/.test(await readFile(join(execution.journalDirectory, name), 'utf8'));
      return false;
    },
    apply: async () => { writes++; },
  });
  assert.equal(writes, 0);
  assert.equal(observedPending, true);
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['blocked']);
  const [name] = (await readdir(execution.journalDirectory)).filter(name => name.endsWith('.jsonl'));
  assert.match(await readFile(join(execution.journalDirectory, name), 'utf8'), /blocked/);
});

test('recovery distinguishes acknowledged writes from matching edits after a lost response', async t => {
  const { recoverSyncBatch } = await import('../src/node/lifecycle-sync-recovery.js');
  for (const received of [false, true]) {
    const execution = await scenario(t);
    const result = await executeSyncBatch({
      ...execution,
      apply: async () => { if (!received) throw new Error('no reply'); },
      verify: async () => false,
    });
    assert.equal(result?.complete, false);
    for (let attempt = 0; attempt < 2; attempt++) {
      const recovered = await recoverSyncBatch(execution.journalDirectory, execution.plan, undefined,
        async (_operation, _hash, acknowledged) => acknowledged);
      assert.equal(recovered.operations[0].outcome, received ? 'verified' : 'uncertain');
    }
  }
});
