import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { sealSyncPlan } from '../src/core/lifecycle-sync-batch.js';
import { connectLifecycleUpdates } from '../src/node/lifecycle-read.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';
import { recoverSyncBatch } from '../src/node/lifecycle-sync-recovery.js';

const field = 'customfield_10042';
const reference = JSON.parse(await readFile('fixtures/lifecycle/reference.json', 'utf8'));
type Case = { id: string; execution?: string; expected: string;
  observation: { approvedMinutes: number; readbackMinutes: number; otherEditWhileOpen?: boolean } };
const cases = (reference.cases as Case[]).filter(entry => entry.execution === 'assisted');

/** One assisted Jira edit against a mocked provider; the manual step applies the case's observation. */
async function manualStep(t: TestContext, language: 'en' | 'es', { observation }: Case) {
  const journalDirectory = await mkdtemp(join(tmpdir(), 'spectorque-manual-'));
  t.after(() => rm(journalDirectory, { recursive: true, force: true }));
  const sample = reference.language[language];
  const criteria = (minutes: number) => sample.base.replace('30', String(minutes));
  const adf = (text: string) => ({ version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  let text = criteria(30);
  let updated = '2026-12-17T10:00:00.000+0000';
  const history = [{ id: 'baseline', created: updated, author: { accountId: 'other' }, items: [{ fieldId: field }] }];
  const save = (minutes: number, accountId: string) => {
    updated = `2026-12-17T10:0${history.length}:00.000+0000`;
    history.push({ id: 'edit-' + history.length, created: updated, author: { accountId }, items: [{ fieldId: field }] });
    text = criteria(minutes);
  };
  const fetcher: typeof fetch = async (input, options) => {
    assert.equal(options?.method, 'GET');
    const { pathname } = new URL(String(input));
    if (pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: history.length, isLast: true, values: history });
    if (pathname.endsWith('/myself')) return Response.json({ accountId: 'operator' });
    if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (pathname.endsWith('/editmeta')) return Response.json({ fields: { [field]: { operations: ['set'] } } });
    return Response.json({ id: '123', key: 'LAB-2', fields: { project: { id: '10' }, issuetype: { subtask: false, name: 'Story' },
      summary: sample.title, status: { name: 'To Do' }, updated, issuelinks: [], [field]: adf(text) } });
  };
  const provider = await connectLifecycleUpdates({ provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: field,
    ids: ['123'], language }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  const observed = provider.snapshot.items[0].fields.find(entry => entry.id === field)!;
  assert.ok(observed.coverage === 'observed');
  const update = { target: { itemId: '123', fieldId: field, destination: 'external' as const }, before: observed.evidence,
    after: { ...observed.evidence, original: JSON.stringify({ content: adf(criteria(observation.approvedMinutes)).content,
      type: 'doc', version: 1 }, null, 2) } };
  const plan = await sealSyncPlan({ operations: [
    { ...update, id: 'manual', dependencies: [] as string[], mode: 'assisted' as const },
    { ...update, id: 'successor', dependencies: ['manual'], mode: 'assisted' as const },
  ] });
  let manualActions = 0;
  const result = await executeSyncBatch({
    journalDirectory, plan, selection: ['manual', 'successor'],
    confirm: async () => true, readCurrentPlan: async () => plan,
    canProceed: async operation => operation.id !== 'manual' || await provider.capability(operation) === 'assisted',
    apply: async () => assert.fail('an assisted step never writes'),
    awaitManualAction: async operation => {
      if (operation.id !== 'manual' || manualActions++) return;
      if (observation.otherEditWhileOpen) save(45, 'other');
      // The operator's click succeeds. It changes the field only when the value that lands differs.
      if (observation.readbackMinutes !== 30) save(observation.readbackMinutes, 'operator');
    },
    verify: (operation, acknowledged) => provider.verify(operation, acknowledged),
  });
  assert.equal(manualActions, 1);
  const recovered = await recoverSyncBatch(journalDirectory, plan, ['manual', 'successor'],
    (operation, _hash, acknowledged) => provider.verify(operation, acknowledged));
  return { result, recovered };
}

test('the reference lists the assisted outcomes, including an edit while the manual step is open', () => {
  assert.deepEqual(cases.map(entry => entry.id), ['matching-edit', 'wrong-field', 'edit-during-manual-step', 'wrong-value']);
});

for (const language of ['en', 'es'] as const) {
  for (const entry of cases) {
    test(`${language} assisted ${entry.id} is ${entry.expected === 'verified' ? 'verified' : 'never verified'}`, async t => {
      const { result, recovered } = await manualStep(t, language, entry);
      if (entry.expected === 'verified') {
        assert.deepEqual(result?.operations.map(op => op.outcome).slice(0, 1), ['verified']);
        return;
      }
      // Never verified: the batch stops, the successor does not start and recovery reaches no other answer.
      assert.deepEqual(result?.operations, [{ operationId: 'manual', outcome: 'unverified' }]);
      assert.equal(result.complete, false);
      assert.deepEqual(recovered.operations, [{ operationId: 'manual', outcome: 'uncertain' }]);
      assert.equal(recovered.complete, false);
    });
  }
}
