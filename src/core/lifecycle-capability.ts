/** A provider observation is planning evidence, never approval or write authority. */
export const lifecycleActions = ['create', 'clarify', 'relate', 'update', 'transition', 'close', 'reopen', 'consolidate'] as const;
export type LifecycleAction = typeof lifecycleActions[number];
export type CapabilityMode = 'direct' | 'assisted' | 'blocked' | 'unknown';
export interface CapabilityObservation {
  action: LifecycleAction;
  accountId: string;
  projectId: string;
  scope: string;
  revision: string;
  permissionDiscovery: 'complete' | 'unknown';
  requiredFieldDiscovery: 'complete' | 'unknown';
  sideEffectDiscovery: 'complete' | 'unknown';
  permissions: readonly { id: string; action: LifecycleAction; state: 'granted' | 'denied' | 'unknown' }[];
  requiredFields: readonly { id: string; state: 'present' | 'missing' | 'unknown' }[];
  preservation: 'lossless' | 'lossy' | 'unknown';
  workflow?: { revision: string; currentRevision: string; transitionId: string };
  directGuard: 'observed' | 'unsupported' | 'unknown';
  assistedUI: 'observed' | 'unsupported' | 'unknown';
  verification: 'observed' | 'unsupported' | 'unknown';
  sideEffects: readonly string[];
}

/** Deliberately separate execution capability from pending/verified execution outcomes. */
export function assessLifecycleCapability(observation: CapabilityObservation): {
  mode: CapabilityMode; reason: string;
} {
  const result = (mode: CapabilityMode, reason: string) => ({ mode, reason });
  if (!lifecycleActions.includes(observation.action)) return result('unknown', 'action-not-supported');
  if (observation.permissions.some(permission => permission.state === 'denied')) return result('blocked', 'permission-denied');
  if (observation.requiredFields.some(field => field.state === 'missing')) return result('blocked', 'required-field-missing');
  if (observation.preservation === 'lossy') return result('blocked', 'content-loss');
  if (observation.workflow && observation.workflow.revision !== observation.workflow.currentRevision) return result('blocked', 'workflow-changed');
  if (observation.permissionDiscovery !== 'complete' || observation.requiredFieldDiscovery !== 'complete' ||
      observation.sideEffectDiscovery !== 'complete' || observation.permissions.some(permission => permission.action !== observation.action)) {
    return result('unknown', 'incomplete-action-discovery');
  }
  if (![observation.accountId, observation.projectId, observation.scope, observation.revision].every(value => value.trim()) ||
      observation.permissions.length === 0 || observation.permissions.some(permission => permission.state !== 'granted') ||
      observation.requiredFields.some(field => field.state !== 'present') || observation.preservation !== 'lossless') {
    return result('unknown', 'incomplete-observation');
  }
  if (['transition', 'close', 'reopen'].includes(observation.action) &&
      (!observation.workflow?.revision.trim() || !observation.workflow.transitionId.trim())) return result('unknown', 'transition-not-observed');
  if (observation.verification !== 'observed') return result('unknown', 'verification-not-observed');
  if (observation.directGuard === 'observed') return result('direct', 'protected-operation');
  if (observation.directGuard !== 'unsupported') return result('unknown', 'guard-not-observed');
  if (observation.assistedUI === 'observed') return result('assisted', 'independent-readback-required');
  return result(observation.assistedUI === 'unknown' ? 'unknown' : 'blocked', 'no-demonstrated-route');
}
