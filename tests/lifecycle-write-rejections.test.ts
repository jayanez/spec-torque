// Writes that Azure DevOps and Jira must refuse, or never confirm, each against a mocked provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { connectLifecycleUpdates } from '../src/node/lifecycle-read.js';
import { azureProcess } from './azure-process.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const azureField = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const jiraField = 'customfield_10042';
const azureRequest = { provider: 'azure-devops' as const, tenant: 'sandbox', project: 'Lab', area: 'Lab', ids: ['4'], language: 'en' as const };
const azureEnv = { AZURE_DEVOPS_PAT: 'mock' };

function azureProvider() {
  const state = { account: actor, revision: 7, criteria: '<p>30 minutes</p>', patchedId: 4, requests: 0, patches: 0 };
  const fetcher: typeof fetch = async (input, init) => {
    state.requests++;
    const url = new URL(String(input));
    if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: state.account } });
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    const process = azureProcess(input);
    if (process) return process;
    if (url.pathname.includes('/workitemtypes/')) return new Response(null, { status: 404 });
    if (init?.method === 'PATCH') {
      state.patches++;
      const { value } = (JSON.parse(String(init.body)) as { value: string }[])[1];
      if (url.searchParams.get('validateOnly') !== 'true') { state.criteria = value; state.revision++; }
      return Response.json({ id: state.patchedId, fields: { [azureField]: value } });
    }
    if (!(JSON.parse(String(init?.body)) as { ids: number[] }).ids.includes(4)) return Response.json({ value: [] });
    return Response.json({ value: [{ id: 4, rev: state.revision, fields: {
      'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story', 'System.Title': 'Booking',
      'System.State': 'New', 'System.ChangedBy': { id: actor }, [azureField]: state.criteria } }] });
  };
  return { state, fetcher };
}

async function azureConnection() {
  const { state, fetcher } = azureProvider();
  const provider = await connectLifecycleUpdates(azureRequest, azureEnv, fetcher);
  const field = provider.snapshot.items[0].fields.find(entry => entry.id === azureField);
  assert.ok(field?.coverage === 'observed');
  const operation = { target: { itemId: '4', fieldId: azureField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: '<p>60 minutes</p>' } };
  return { state, provider, operation };
}

test('an Azure work item ID over 2147483647 opens no write connection', async () => {
  const { state, fetcher } = azureProvider();
  await assert.rejects(connectLifecycleUpdates({ ...azureRequest, ids: ['2147483648'] }, azureEnv, fetcher), /Invalid Lifecycle tenant, project or item IDs/);
  assert.equal(state.requests, 0);
  await connectLifecycleUpdates({ ...azureRequest, ids: ['2147483647'] }, azureEnv, fetcher);
});

for (const anonymous of ['00000000-0000-0000-0000-000000000000', 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA']) {
  test(`Azure writes nothing as the anonymous account ${anonymous}`, async () => {
    const { state, fetcher } = azureProvider();
    state.account = anonymous;
    await assert.rejects(connectLifecycleUpdates(azureRequest, azureEnv, fetcher), /Could not establish the authenticated Lifecycle account/);
    const connected = await azureConnection();
    connected.state.account = anonymous;
    await assert.rejects(connected.provider.apply(connected.operation), /Could not establish the authenticated Lifecycle account/);
    assert.equal(connected.state.patches, 0);
  });
}

test('Azure sends no patch when the revision moved and the text did not', async () => {
  const { state, provider, operation } = await azureConnection();
  state.revision++;
  await assert.rejects(provider.apply(operation), /Lifecycle source changed before update/);
  assert.equal(state.patches, 0);
});

test('an Azure patch answer for another work item is refused', async () => {
  const { state, provider, operation } = await azureConnection();
  state.patchedId = 999;
  await assert.rejects(provider.capability(operation), /expected work item identity/);
  await assert.rejects(provider.apply(operation), /expected work item identity/);
});

test('a write that is not supported is never verified', async () => {
  const { provider, operation } = await azureConnection();
  await provider.apply(operation);
  assert.equal(await provider.verify(operation, true), true);
  assert.equal(await provider.verify({ ...operation, target: { ...operation.target, destination: 'local' } }, true), false);
});

async function jiraConnection() {
  const adf = (text: string) => ({ version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const entry = (id: string, created: string, accountId: string) => ({ id, created, author: { accountId }, items: [{ fieldId: jiraField }] });
  const state = { text: '30 minutes', updated: '2026-12-17T10:00:00.000+0000', operations: ['set'],
    history: [entry('h1', '2026-12-17T09:00:00.000+0000', 'other')] };
  const fetcher: typeof fetch = async input => {
    const { pathname } = new URL(String(input));
    if (pathname.endsWith('/myself')) return Response.json({ accountId: 'operator' });
    if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (pathname.endsWith('/editmeta')) return Response.json({ fields: { [jiraField]: { operations: state.operations } } });
    if (pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: state.history.length, isLast: true, values: state.history });
    return Response.json({ id: '1', key: 'LAB-1', fields: { project: { id: '10' }, issuetype: { name: 'Story', subtask: false },
      summary: 'Booking', status: { name: 'To Do' }, updated: state.updated, issuelinks: [], [jiraField]: adf(state.text) } });
  };
  const provider = await connectLifecycleUpdates({ provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', criteriaField: jiraField,
    ids: ['1'], language: 'en' }, { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' }, fetcher);
  const field = provider.snapshot.items[0].fields.find(entry => entry.id === jiraField);
  assert.ok(field?.coverage === 'observed');
  const operation = { target: { itemId: '1', fieldId: jiraField, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: JSON.stringify(adf('60 minutes')) } };
  /** A person saves the approved text in Jira, and each of `accounts` leaves one history entry with that time. */
  const save = (...accounts: string[]) => {
    state.text = '60 minutes';
    state.updated = '2026-12-17T10:01:00.000+0000';
    accounts.forEach((account, index) => state.history.push(entry('h' + (index + 2), state.updated, account)));
  };
  return { state, provider, operation, save };
}

test('a Jira change is verified only when the history holds exactly one new entry', async () => {
  const single = await jiraConnection();
  single.save('operator');
  assert.equal(await single.provider.verify(single.operation), true);
  const double = await jiraConnection();
  double.save('operator', 'other');
  assert.equal(await double.provider.verify(double.operation), false);
});

test('a Jira field that editmeta does not let anyone set is blocked', async () => {
  const { state, provider, operation } = await jiraConnection();
  assert.equal(await provider.capability(operation), 'assisted');
  state.operations = ['add', 'remove'];
  assert.equal(await provider.capability(operation), 'blocked');
});
