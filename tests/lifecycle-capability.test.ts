import test from 'node:test';
import assert from 'node:assert/strict';
import { assessLifecycleCapability, lifecycleActions, type CapabilityObservation } from '../src/core/lifecycle-capability.js';
const observed: CapabilityObservation = {
  action: 'update', accountId: 'operator', projectId: 'lab', scope: 'booking', revision: '7',
  permissionDiscovery: 'complete', requiredFieldDiscovery: 'complete', sideEffectDiscovery: 'complete',
  permissions: [{ id: 'edit', action: 'update', state: 'granted' }], requiredFields: [], preservation: 'lossless',
  workflow: { revision: 'workflow-1', currentRevision: 'workflow-1', transitionId: '31' },
  directGuard: 'observed', assistedUI: 'observed', verification: 'observed', sideEffects: ['notification'],
};
test('all lifecycle actions require observed protection and readback independently of outcomes', () => {
  for (const action of lifecycleActions) assert.equal(assessLifecycleCapability({ ...observed, action, permissions: [{ id: 'action', action, state: 'granted' }] }).mode, 'direct');
  assert.equal(assessLifecycleCapability({ ...observed, directGuard: 'unsupported' }).mode, 'assisted');
  assert.equal(assessLifecycleCapability({ ...observed, directGuard: 'unknown' }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, verification: 'unknown' }).mode, 'unknown');
});
test('assisted mode cannot bypass denied permission, loss or changed workflow', () => {
  for (const directGuard of ['observed', 'unsupported'] as const) {
    assert.equal(assessLifecycleCapability({ ...observed, directGuard, permissions: [{ id: 'edit', action: 'update', state: 'denied' }] }).mode, 'blocked');
    assert.equal(assessLifecycleCapability({ ...observed, directGuard, preservation: 'lossy' }).mode, 'blocked');
    assert.equal(assessLifecycleCapability({ ...observed, directGuard, workflow: { ...observed.workflow!, currentRevision: 'changed' } }).mode, 'blocked');
  }
});
test('arbitrary status labels do not establish an observed workflow transition', () => {
  assert.equal(assessLifecycleCapability({ ...observed, action: 'reopen', workflow: undefined }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, action: 'close', workflow: { revision: 'w', currentRevision: 'w', transitionId: '' } }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, permissions: [] }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, requiredFields: [{ id: 'reason', state: 'missing' }] }).mode, 'blocked');
});

test('incomplete discovery and unrelated permissions do not establish an action capability', () => {
  for (const key of ['permissionDiscovery', 'requiredFieldDiscovery', 'sideEffectDiscovery'] as const) {
    assert.equal(assessLifecycleCapability({ ...observed, [key]: 'unknown' }).mode, 'unknown');
  }
  assert.equal(assessLifecycleCapability({ ...observed, action: 'create' }).mode, 'unknown');
});

test('malformed runtime evidence cannot grant a capability', () => {
  assert.equal(assessLifecycleCapability({ ...observed, action: 'invalid' as CapabilityObservation['action'] }).mode, 'unknown');
  const malformed = { ...observed, permissions: [{ id: 'edit', action: 'update' }], preservation: undefined };
  assert.equal(assessLifecycleCapability(malformed as unknown as CapabilityObservation).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, directGuard: 'invalid' as CapabilityObservation['directGuard'] }).mode, 'unknown');
});

test('complete discovery requires actual inventories and nonblank evidence identifiers', () => {
  assert.equal(assessLifecycleCapability({ ...observed, sideEffects: undefined } as unknown as CapabilityObservation).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, sideEffects: [''] }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, permissions: [{ id: '', action: 'update', state: 'granted' }] }).mode, 'unknown');
  assert.equal(assessLifecycleCapability({ ...observed, requiredFields: [{ id: '', state: 'present' }] }).mode, 'unknown');
});
