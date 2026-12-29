import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const invoke = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
  encoding: 'utf8',
  env: { ...process.env, AZURE_DEVOPS_PAT: '', SPECTORQUE_AZURE_ACCESS_TOKEN: '',
    SPECTORQUE_JIRA_EMAIL: '', SPECTORQUE_JIRA_API_TOKEN: '' },
  timeout: 15_000,
});

test('recovery is explicit and cannot be combined with apply', () => {
  const unrelated = invoke('analyze', '--recover');
  assert.equal(unrelated.status, 1);
  assert.match(unrelated.stderr, /Reconciliation options/);
  const local = resolve('fixtures/lifecycle/jira-cloud-en.json');
  const base = resolve('fixtures/lifecycle/jira-cloud-base.json');
  const profile = resolve('fixtures/lifecycle/jira-profile.json');
  const conflicting = invoke('lifecycle-reconcile', local, base, '--profile', profile,
    '--base-snapshot', base, '--plan-for', 'lab-operator', '--apply', '--recover');
  assert.equal(conflicting.status, 1);
  assert.match(conflicting.stderr, /Choose either/);
});
