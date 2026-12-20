import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileField, reconcileSnapshots, type FieldObservation } from '../src/core/lifecycle-reconciliation.js';

import { readFileSync } from 'node:fs';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';

const value = (text: string): FieldObservation => ({ state: 'observed', value: text });

test('reconciliation distinguishes agreement, conflicts, and field authority', () => {
  const base = value('5');
  assert.equal(reconcileField(undefined, value('3'), value('2'), 'external').state, 'unbound');
  assert.equal(reconcileField(base, value('3'), value('2'), 'external').state, 'conflict');
  assert.equal(reconcileField(base, value('3'), value('3'), 'external').state, 'equal-change');
  assert.equal(reconcileField(base, base, base, 'external').state, 'unchanged');
  assert.deepEqual(reconcileField(base, value('3'), base, 'external'),
    { state: 'local-change', authority: 'external', proposalTo: 'external' });
  assert.deepEqual(reconcileField(base, base, value('2'), 'local'),
    { state: 'external-change', authority: 'local', proposalTo: 'local' });
  assert.equal(reconcileField(base, { state: 'unknown' }, base, 'external').state, 'unknown');
  assert.equal(reconcileField(base, { state: 'retired' }, base, 'external').state, 'retired');
});


test('snapshot reconciliation uses stable IDs and never infers retirement from omissions', () => {
  const fixture = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
  const profile = { ...parseSourceProfile(fixture('jira-profile.json')), mode: 'hybrid' as const };
  const base = { ...parseSourceSnapshot(fixture('jira-cloud-base.json')), mode: 'hybrid' as const };
  const external = parseSourceSnapshot(fixture('jira-cloud-en.json'));
  const report = reconcileSnapshots(profile, base, external, base);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, language: base.language === 'en' ? 'es' : 'en' }, base), /language and provenance/);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, origin: base.origin === 'synthetic' ? 'export' : 'synthetic' }, base), /language and provenance/);
  const ambiguous = { ...profile, bindings: ['10042', '10093'].map(itemId => ({ itemId, localPath: 'specs/booking.md' })) };
  assert.throws(() => reconcileSnapshots(ambiguous, base, external, base), /unique local path bindings/);
  const booking = report.items.find(item => item.id === '10042');
  assert.equal(booking?.key, external.items.find(item => item.id === '10042')?.key);
  assert.equal(booking?.fields.find(field => field.fieldId === 'customfield_10032')?.state, 'external-change');
  const reversed = { ...profile, bindings: [...profile.bindings].reverse(), fields: [...profile.fields].reverse() };
  assert.deepEqual(reconcileSnapshots(reversed, base, external, base), report);
  const omitted = { ...external, coverage: 'partial' as const, items: external.items.filter(item => item.id !== '10042') };
  assert.equal(reconcileSnapshots(profile, base, omitted, base).items[0].fields
    .find(field => field.fieldId === 'customfield_10032')?.state, 'unknown');
  assert.equal(reconcileSnapshots(profile, base, omitted, base, { itemId: '10042', fieldId: 'customfield_10032' })
    .items[0].fields.find(field => field.fieldId === 'customfield_10032')?.state, 'retired');
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, scope: 'different' }, base), /profile-scope-mismatch/);
});


test('field update plans retain the exact values, scope, and account and have deterministic digests', async () => {
  const fixture = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
  const profile = { ...parseSourceProfile(fixture('jira-profile.json')), mode: 'hybrid' as const };
  const common = parseSourceSnapshot(fixture('jira-cloud-base.json'));
  const local = { ...parseSourceSnapshot(fixture('jira-cloud-en.json')), mode: 'hybrid' as const };
  const context = { accountId: 'lab-operator', workspace: '/lab' };
  const blocked = await planFieldUpdates(profile, local, common, common, context);
  assert.ok(blocked.blockers.some(blocker => blocker.itemId === '10093' && blocker.reason === 'unknown'));
  assert.ok(blocked.blockers.some(blocker => blocker.itemId === '10042' && blocker.reason === 'unobserved-predecessor'));
  assert.equal(blocked.operations.some(op => op.target.itemId === '10042'), false);
  profile.bindings = profile.bindings.filter(binding => binding.itemId === '10042');
  const unmapped = await planFieldUpdates(profile, local, common, common, context);
  assert.ok(unmapped.blockers.some(blocker => blocker.reason === 'unobserved-predecessor'));
  for (const snapshot of [common, local]) {
    const child = snapshot.items.find(item => item.id === '10042')!;
    child.dependencies = child.dependencies.filter(id => id !== '10093');
  }
  const plan = await planFieldUpdates(profile, local, common, common, context);
  const op = plan.operations.find(entry => entry.target.fieldId === 'customfield_10032');
  assert.equal(op?.target.itemId, '10042');
  assert.equal(op?.target.destination, 'external');
  assert.equal(op?.proposalTo, 'external');
  assert.equal(op?.mode, 'unknown');
  assert.match(op?.before.original ?? '', /30 minutes/);
  assert.match(op?.after.original ?? '', /60 minutes/);
  const reordered = { ...profile, fields: [...profile.fields].reverse(), bindings: [...profile.bindings].reverse() };
  assert.deepEqual(await planFieldUpdates(reordered, local, common, common, context), plan);
  for (const changed of [{ ...context, accountId: 'other-operator' }, { ...context, workspace: '/another-lab' }]) {
    assert.notEqual((await planFieldUpdates(profile, local, common, common, changed)).digest, plan.digest);
  }
  assert.equal((await planFieldUpdates(profile, local, local, common, context)).operations.length, 0);
  const withParent = (snapshot: typeof common) => {
    const child = snapshot.items.find(item => item.id === '10042')!;
    return { ...snapshot, items: [
      { ...child, dependencies: ['parent'] },
      { ...child, id: 'parent', dependencies: [] },
    ] };
  };
  const full = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withParent(local), withParent(common), withParent(common), context);
  const updatedChild = full.operations.find(operation => operation.target.itemId === '10042');
  const parentOps = full.operations.filter(operation => operation.target.itemId === 'parent');
  assert.ok(parentOps.length && updatedChild);
  assert.deepEqual(updatedChild.dependencies, parentOps.map(operation => operation.id));
  const missingParent = withParent(common);
  missingParent.items = missingParent.items.filter(item => item.id !== 'parent');
  const withUnmappedParent = (snapshot: typeof common) => {
    const capture = withParent(snapshot);
    const parent = capture.items.find(item => item.id === 'parent')!;
    parent.kind = 'decision';
    return capture;
  };
  const absentPlan = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withUnmappedParent(local), missingParent, withUnmappedParent(common), context);
  assert.equal(absentPlan.operations.length, 0);
  assert.ok(absentPlan.blockers.some(blocker => blocker.itemId === '10042' && blocker.reason === 'unobserved-predecessor'));
  const noLocalTarget = await planFieldUpdates(profile, { ...common, mode: 'hybrid' }, local, common, context);
  assert.ok(noLocalTarget.blockers.some(blocker => blocker.reason === 'missing-local-path'));
  assert.equal(noLocalTarget.operations.some(operation => operation.target.destination === 'local'), false);
  const cyclic = withParent(common);
  cyclic.items.find(item => item.id === 'parent')!.dependencies = ['10042'];
  const cyclePlan = await planFieldUpdates({ ...profile, bindings: [...profile.bindings, { itemId: 'parent' }] },
    withParent(local), cyclic, cyclic, context);
  assert.deepEqual(cyclePlan.operations, []);
  assert.deepEqual(cyclePlan.blockers.map(blocker => blocker.reason), ['unresolved-predecessor', 'unresolved-predecessor']);
});
