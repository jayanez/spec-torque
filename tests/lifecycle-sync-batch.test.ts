import test from 'node:test';
import assert from 'node:assert/strict';
import { orderSyncOperations, sealSyncPlan, selectSyncBatch } from '../src/core/lifecycle-sync-batch.js';

test('batch preview orders parents before children and binds exactly the selected operations', async () => {
  const child = { id: 'a-child', dependencies: ['z-parent'], mode: 'assisted' };
  const parent = { id: 'z-parent', dependencies: [], mode: 'direct' };
  const plan = await sealSyncPlan({ accountId: 'operator', operations: [child, parent] });
  assert.deepEqual(plan.operations, [parent, child]);
  assert.deepEqual(await sealSyncPlan({ accountId: 'operator', operations: [parent, child] }), plan);
  await assert.rejects(selectSyncBatch(plan, [child.id]), /mandatory/);
  const full = await selectSyncBatch(plan, [child.id, parent.id]);
  assert.deepEqual(full.operations, [parent, child]);
  assert.deepEqual(full, await selectSyncBatch(plan, [parent.id, child.id]));
  assert.notEqual(full.digest, (await selectSyncBatch(plan, [parent.id])).digest);
});

test('batch preview rejects cycles, unknown predecessors, and duplicate identities', () => {
  const a = { id: 'a', dependencies: ['b'] };
  const b = { id: 'b', dependencies: ['a'] };
  assert.throws(() => orderSyncOperations([a, b]), /cycle/);
  assert.throws(() => orderSyncOperations([a]), /unknown predecessor/);
  assert.throws(() => orderSyncOperations([a, a]), /Duplicate/);
});

test('approval binds the reviewed target, identity, value and execution mode and is single-use', async () => {
  const { reviewSyncApproval } = await import('../src/node/lifecycle-sync-approval.js');
  const op = { id: 'item', dependencies: [], mode: 'assisted' as 'assisted' | 'direct', after: '60', target: 'booking', revision: '7' };
  const body = { accountId: 'owner', workspace: '/lab', projectId: 'lab', operations: [op] };
  const plan = await sealSyncPlan(body);
  let prompts = 0;
  const approve = async () => reviewSyncApproval(plan, undefined, async (visible, batch) => {
    assert.equal(visible.accountId, 'owner');
    assert.equal(batch.operations[0].after, '60');
    prompts++;
    return true;
  });
  const consume = await approve();
  assert.ok(consume);
  assert.equal((await consume(async () => plan)).operations.length, 1);
  await assert.rejects(consume(async () => plan), /already been consumed/);
  for (const change of [{ accountId: 'other' }, { workspace: '/other' }, { projectId: 'other' },
    { operations: [{ ...op, after: '61' }] }, { operations: [{ ...op, target: 'billing' }] },
    { operations: [{ ...op, mode: 'direct' as const }] }, { operations: [{ ...op, revision: '8' }] }]) {
    const next = await approve();
    assert.ok(next);
    await assert.rejects(next(() => sealSyncPlan({ ...body, ...change })), /stale/);
  }
  const forged = { ...plan, operations: [{ ...op, target: 'billing' }] };
  await assert.rejects(reviewSyncApproval(forged, undefined, async () => true), /digest/);
  const unknown = await sealSyncPlan({ ...body, operations: [{ ...op, mode: 'unknown' as const }] });
  await assert.rejects(reviewSyncApproval(unknown, undefined, async () => true), /verified execution mode/);
  assert.equal(await reviewSyncApproval(plan, undefined, async () => false), undefined);
  assert.equal(prompts, 8);
});
