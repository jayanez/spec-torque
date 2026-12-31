import { lstat, mkdir, realpath, stat as statPath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { snapshotJson, type SourceSnapshotV1 } from '../core/lifecycle.js';
import type { SourceProfileV1 } from '../core/lifecycle-profile.js';
import { orderSyncOperations, sealSyncPlan } from '../core/lifecycle-sync-batch.js';
import { planFieldUpdates } from '../core/lifecycle-sync-plan.js';
import { connectLifecycleUpdates, type LifecycleReadRequest } from './lifecycle-read.js';
import { resolveArtifactPath } from './workspace.js';
import { localLifecycleUpdates } from './lifecycle-local-update.js';
import { recoverSyncBatch } from './lifecycle-sync-recovery.js';
import { confirmSyncBatch, questioner } from './lifecycle-sync-confirm.js';
import { executeSyncBatch } from './lifecycle-sync-execution.js';

export async function runLifecycleProviderSync(source: LifecycleReadRequest, profile: SourceProfileV1,
  local: SourceSnapshotV1, external: SourceSnapshotV1, common: SourceSnapshotV1,
  accountId: string, selection?: readonly string[], recover = false) {
  // Each read of the source uses the types of the profile, as the capture that was reviewed did.
  const request: LifecycleReadRequest = { ...source, profile };
  // Reading works without it. A write goes to that field, and `--recover` rereads it.
  if (request.provider === 'jira-cloud' && !request.criteriaField) {
    throw new Error('A Jira write needs the acceptance criteria field. Add --criteria-field with its custom field ID.');
  }
  if (!recover && (!process.stdin.isTTY || !process.stderr.isTTY)) {
    throw new Error('Lifecycle sync requires an interactive terminal for approval.');
  }
  const cwd = await statPath('.', { bigint: true });
  const workspace = await realpath(process.cwd());
  const localUpdates = localLifecycleUpdates(workspace, { dev: cwd.dev, ino: cwd.ino });
  const expected = await planFieldUpdates(profile, local, external, common, { workspace, accountId });
  let provider = await connectLifecycleUpdates(request);
  async function currentPlan() {
    if (provider.accountId !== accountId) throw new Error('Authenticated account does not match --plan-for.');
    const current = await planFieldUpdates(profile, local, provider.snapshot, common, { workspace, accountId });
    if (current.digest !== expected.digest) throw new Error('Provider snapshot changed. Capture it again before reviewing.');
    const { operations, digest: _digest, ...body } = current;
    const selected = new Set(orderSyncOperations(operations, selection).map(operation => operation.id));
    const paths = operations.filter(operation => selected.has(operation.id) && operation.target.destination === 'local')
      .map(operation => operation.target.localPath).filter(path => path !== undefined);
    const identities = await Promise.all(paths.map(async path => {
      const file = await lstat(await resolveArtifactPath(workspace, path));
      return String(file.dev) + ':' + String(file.ino);
    }));
    if (new Set(identities).size !== identities.length) {
      throw new Error('Select one local update per file and refresh the capture after each verified change.');
    }
    const checked = [];
    for (const operation of operations) {
      const mode = selected.has(operation.id)
        ? operation.target.destination === 'local' ? await localUpdates.capability(operation) : await provider.capability(operation)
        : operation.mode;
      checked.push({ ...operation, mode });
    }
    return sealSyncPlan({ ...body, operations: checked });
  }

  if (provider.accountId !== accountId) throw new Error('Authenticated account does not match --plan-for.');
  const plan = recover ? await recoveryPlan() : await currentPlan();
  async function recoveryPlan() {
    const { operations, digest: _digest, ...body } = expected;
    const selected = new Set(orderSyncOperations(operations, selection).map(operation => operation.id));
    const checked = operations.map(operation => ({
      ...operation,
      mode: selected.has(operation.id)
        ? operation.target.destination === 'local' || request.provider === 'azure-devops' ? 'direct' as const : 'assisted' as const
        : operation.mode,
    }));
    return sealSyncPlan({ ...body, operations: checked });
  }
  const directory = join(homedir(), '.local', 'state', 'spectorque', 'lifecycle-receipts');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await lstat(directory);
  if (!stat.isDirectory() || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)) {
    throw new Error('The Lifecycle receipt directory must be private.');
  }

  if (recover) {
    if (provider.snapshot.source.provider !== plan.source.provider ||
        provider.snapshot.source.origin !== plan.source.origin ||
        provider.snapshot.source.projectId !== plan.source.projectId || provider.snapshot.scope !== plan.scope) {
      throw new Error('Recovery source does not match the reviewed plan.');
    }
    return recoverSyncBatch(directory, plan, selection, (operation, afterHash, acknowledged) => operation.target.destination === 'local'
      ? localUpdates.verifyHash(operation, afterHash) : provider.verify(operation, acknowledged));
  }

  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const ask = questioner(rl, () => { process.stderr.write('\n'); });
  try {
    return await executeSyncBatch({
      journalDirectory: directory, plan, selection,
      confirm: async (reviewed, batch) => {
        const { operations: _operations, ...context } = reviewed;
        process.stderr.write(snapshotJson({ context, batch }, 2) + '\n');
        return confirmSyncBatch(batch, external.language, text => { process.stderr.write(text); }, ask);
      },
      readCurrentPlan: async () => {
        provider = await connectLifecycleUpdates(request);
        return currentPlan();
      },
      canProceed: async operation => {
        if (operation.target.destination !== 'local') return await provider.capability(operation) === operation.mode;
        const refreshed = await connectLifecycleUpdates(request);
        if (refreshed.accountId !== accountId ||
            refreshed.snapshot.source.provider !== plan.source.provider ||
            refreshed.snapshot.source.origin !== plan.source.origin ||
            refreshed.snapshot.source.projectId !== plan.source.projectId ||
            refreshed.snapshot.scope !== plan.scope) return false;
        const field = refreshed.snapshot.items.find(item => item.id === operation.target.itemId)?.fields
          .find(field => field.id === operation.target.fieldId);
        return field?.coverage === 'observed' && field.evidence.original === operation.after.original &&
          field.evidence.revision.value === operation.after.revision.value &&
          await localUpdates.capability(operation) === operation.mode;
      },
      verificationHash: operation => operation.target.destination === 'local'
        ? localUpdates.verificationHash(operation) : Promise.resolve(undefined),
      report: text => { process.stderr.write(text); },
      apply: operation => operation.target.destination === 'local' ? localUpdates.apply(operation) : provider.apply(operation),
      awaitManualAction: async operation => {
        const key = provider.snapshot.items.find(item => item.id === operation.target.itemId)?.key;
        if (!key || !/^[A-Z][A-Z0-9_]{0,63}-[1-9][0-9]{0,14}$/.test(key)) {
          throw new Error('Could not resolve a trusted Jira issue key.');
        }
        const target = plan.source.origin + '/browse/' + key;
        process.stderr.write('Compare the complete current field and revision with the approved original before saving. Cancel and re-plan on any mismatch.\n');
        process.stderr.write('Apply the approved value in Jira: ' + target + '\n');
        // The batch has started, so there is nothing to cancel. As after Ctrl+C, the issue is read back: the change stays
        // uncertain, and the batch stops, unless the saved edit is verified.
        if (await ask('Press Enter to reread the issue: ') === undefined) throw new Error('Input ended before the manual step was confirmed.');
      },
      verify: (operation, acknowledged) => operation.target.destination === 'local' ? localUpdates.verify(operation) : provider.verify(operation, acknowledged),
    });
  } finally { rl.close(); }
}
