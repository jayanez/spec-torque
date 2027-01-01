// Retry-After (#470). The clock and the timers are mocked: a wait is the time between two requests on that clock.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sealSyncPlan } from '../src/core/lifecycle-sync-batch.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';
import { azureProcess } from './azure-process.js';

const start = Date.parse('2026-12-30T10:00:00.000Z');
const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab', ids: ['4'], language: 'en' } as const;
const env = { AZURE_DEVOPS_PAT: 'mock' };
const secret = 'fixture-only-test-secret';
const connect = { provider: 'azure-devops', tenant: 'sandbox', auth: 'pat', token: secret, language: 'en' };

function answer(url: URL, revision = 7) {
  if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
  if (url.pathname.endsWith('/_apis/projects')) return Response.json({ value: [{ id: projectId, name: 'Lab' }] });
  if (url.pathname.endsWith('/projects/Lab')) return Response.json({ id: projectId, name: 'Lab' });
  return azureProcess(url) ?? Response.json({ value: [{ id: 4, rev: revision, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab',
    'System.WorkItemType': 'User Story', 'System.Title': 'Booking', 'System.State': 'New', 'System.Description': '',
    [criteria]: '<p>30 minutes</p>', 'System.ChangedBy': { id: actor } } }] });
}
const limited = (retryAfter: string, status = 429) => new Response(null, { status, headers: { 'retry-after': retryAfter } });
const holding = (response: Response, retryAfter: string) => {
  response.headers.set('retry-after', retryAfter);
  return response;
};

type Call = { at: number; method: string; path: string };
/** `script` answers one request, or leaves it to the usual Azure answer. */
function provider(script: (call: number, url: URL, init: RequestInit) => Response | undefined) {
  const calls: Call[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ at: (Date.now() - start) / 1000, method: init.method ?? 'GET', path: url.pathname });
    return script(calls.length, url, init) ?? answer(url);
  };
  return { calls, fetcher };
}

function clock(t: TestContext) { t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start }); }
/** Advances the mocked clock a second at a time until the operation ends. */
async function run<T>(t: TestContext, operation: Promise<T>): Promise<T> {
  let done = false;
  const ended = operation.finally(() => { done = true; });
  ended.catch(() => {});
  for (let second = 0; !done && second < 1000; second++) {
    for (let turn = 0; turn < 5 && !done; turn++) await new Promise(setImmediate);
    if (!done) t.mock.timers.tick(1000);
  }
  return ended;
}
const times = (calls: Call[]) => calls.map(call => call.at);
const read = (fetcher: typeof fetch) => readLifecycleProvider({ ...azure, ids: ['4'] }, env, fetcher);
const tooLong = /asked to wait \d+ seconds/;

test('a read waits the seconds the provider asks for, then repeats the refused request', async t => {
  clock(t);
  for (const status of [429, 503]) {
    const { calls, fetcher } = provider(call => call === 1 ? limited('5', status) : undefined);
    const before = (Date.now() - start) / 1000;
    const snapshot = await run(t, read(fetcher));
    assert.equal(snapshot.items.length, 1);
    assert.equal(calls[1].path, calls[0].path);
    assert.deepEqual(times(calls).slice(0, 3).map(at => at - before), [0, 5, 5]);
  }
});

test('a wait given as a date is honored, and a value that is neither is ignored', async t => {
  clock(t);
  const { calls, fetcher } = provider(call => call === 1 ? limited(new Date(start + 8000).toUTCString()) : undefined);
  await run(t, read(fetcher));
  assert.deepEqual(times(calls).slice(0, 2), [0, 8]);
  for (const value of ['soon', '1.5', '-3']) {
    const ignored = provider(call => call === 1 ? limited(value) : undefined);
    await assert.rejects(run(t, read(ignored.fetcher)), /HTTP 429/);
    assert.equal(ignored.calls.length, 1);
  }
});

test('a wait over 30 seconds stops the operation with its own message, without waiting', async t => {
  clock(t);
  for (const value of ['31', new Date(start + 3_600_000).toUTCString()]) {
    const { calls, fetcher } = provider(() => limited(value));
    await assert.rejects(run(t, read(fetcher)), tooLong);
    assert.deepEqual(times(calls), [0]);
  }
});

test('one operation waits 60 seconds at most, and a request is repeated three times at most', async t => {
  clock(t);
  const slow = provider(() => limited('25'));
  await assert.rejects(run(t, read(slow.fetcher)), tooLong);
  assert.deepEqual(times(slow.calls), [0, 25, 50]);
  const before = (Date.now() - start) / 1000;
  const fast = provider(() => limited('0'));
  await assert.rejects(run(t, read(fast.fetcher)), /HTTP 429/);
  assert.deepEqual(times(fast.calls).map(at => at - before), [0, 0, 0, 0]);
});

test('a 429 or 503 without the header is not repeated', async t => {
  for (const status of [429, 503]) {
    const { calls, fetcher } = provider(() => new Response(null, { status }));
    await assert.rejects(read(fetcher), new RegExp('HTTP ' + status));
    assert.equal(calls.length, 1);
  }
});

test('a success that carries the header delays the next request and is not repeated', async t => {
  clock(t);
  const { calls, fetcher } = provider((call, url) => call === 1 ? holding(answer(url), '7') : undefined);
  const snapshot = await run(t, read(fetcher));
  assert.equal(snapshot.items.length, 1);
  // The project, the items, the levels of the process and the states.
  assert.deepEqual(times(calls), [0, 7, 7, 7]);
});

test('a success asking for more than the bound stops before the next request', async t => {
  clock(t);
  const { calls, fetcher } = provider((call, url) => call === 1 ? holding(answer(url), '600') : undefined);
  await assert.rejects(run(t, read(fetcher)), tooLong);
  assert.equal(calls.length, 1);
});

test('a write answered 429 is sent once, with or without a short wait', async t => {
  clock(t);
  for (const value of ['1', '600']) {
    const { calls, fetcher } = provider((_call, url, init) => init.method !== 'PATCH' ? undefined
      : url.searchParams.has('validateOnly') ? Response.json({ id: 4, fields: { [criteria]: '<p>60 minutes</p>' } }) : limited(value));
    const updates = await run(t, connectLifecycleUpdates({ ...azure, ids: ['4'] }, env, fetcher));
    const field = updates.snapshot.items[0].fields.find(entry => entry.id === criteria);
    assert.ok(field?.coverage === 'observed');
    const operation = { target: { itemId: '4', fieldId: criteria, destination: 'external' as const },
      before: field.evidence, after: { ...field.evidence, original: '<p>60 minutes</p>' } };
    const sent = calls.length;
    await assert.rejects(run(t, updates.apply(operation)), /HTTP 429/);
    assert.equal(calls.slice(sent).filter(call => call.method === 'PATCH').length, 1);
  }
});

test('a GitHub secondary limit answered 403 is a limit, not a lack of permission', async t => {
  clock(t);
  for (const [value, message] of [['5', /limiting requests/], ['600', tooLong]] as const) {
    const { calls, fetcher } = provider(() => limited(value, 403));
    await assert.rejects(run(t, readPersonalGitHubProject('fixture', '7', 'en', { SPECTORQUE_GITHUB_TOKEN: 'mock' }, fetcher)), message);
    assert.equal(calls.length, 1);
  }
  const viewer = () => Response.json({ data: { viewer: { login: 'reader', name: 'Ada', projectsV2: { totalCount: 0, nodes: [] } } } });
  const github = { provider: 'github-projects', token: secret, language: 'en' };
  for (const [refusal, reason] of [[() => limited('5', 403), 'provider-rate-limited'], [() => limited('600', 403), 'provider-wait-too-long'],
    [() => holding(Response.json({ errors: [{ type: 'RATE_LIMITED' }] }), '5'), 'provider-rate-limited'],
    [() => new Response(null, { status: 403 }), 'provider-access-denied']] as const) {
    let refuse = false;
    const sessions = lifecycleSessions(async () => refuse ? refusal() : viewer());
    t.after(sessions.close);
    const connected = await run(t, sessions.operation('connect', github));
    const { connectionId } = connected.value as { connectionId: string };
    refuse = true;
    const result = await run(t, sessions.operation('read', { connectionId, scope: { project: '7' } }));
    assert.equal((result.value as { reason: string }).reason, reason);
  }
});

const scope = { project: 'Lab', area: 'Lab', ids: ['4'] };
const reasonOf = (result: { value: object }) => (result.value as { reason?: string }).reason;
async function session(t: TestContext, script: Parameters<typeof provider>[0]) {
  clock(t);
  let active = false;
  const source = provider((call, url, init) => active ? script(call, url, init) : undefined);
  const sessions = lifecycleSessions(source.fetcher);
  t.after(sessions.close);
  const { connectionId } = (await run(t, sessions.operation('connect', connect))).value as { connectionId: string };
  source.calls.length = 0;
  active = true;
  return { sessions, connectionId, calls: source.calls };
}

test('a Workbench session waits, keeps the delay for its next operation and names a wait over the bound', async t => {
  let value = '20';
  let target = 1;
  const { sessions, connectionId, calls } = await session(t, (call, url) => call === target ? holding(answer(url), value) : undefined);
  assert.equal((await run(t, sessions.operation('read', { connectionId, scope }))).status, 200);
  assert.deepEqual(times(calls), [0, 20, 20, 20]);
  // The answer that ended this discovery asked for a wait: the next operation of the session observes it.
  calls.length = 0;
  value = '600';
  assert.equal((await run(t, sessions.operation('discover', { connectionId, kind: 'areas', project: 'Lab' }))).status, 422);
  const sent = calls.length;
  const held = await run(t, sessions.operation('read', { connectionId, scope }));
  assert.equal(held.status, 429);
  assert.equal(reasonOf(held), 'provider-wait-too-long');
  assert.equal(calls.length, sent);
});

test('a wait never passes the time the operation has left', async t => {
  const { sessions, connectionId, calls } = await session(t, () => limited('30'));
  const result = await run(t, sessions.operation('discover', { connectionId, kind: 'areas', project: 'Lab' }));
  assert.equal(reasonOf(result), 'provider-wait-too-long');
  assert.equal(calls.length, 1);
});

test('a waiting read is cancelled by its caller and by disconnecting', async t => {
  for (const [cancel, reason] of [['caller', 'provider-rate-limited'], ['disconnect', 'session-expired']] as const) {
    await t.test(cancel, async t => {
      const { sessions, connectionId, calls } = await session(t, () => limited('20'));
      const gone = new AbortController();
      const reading = sessions.operation('read', { connectionId, scope }, gone.signal);
      for (let turn = 0; turn < 10; turn++) await new Promise(setImmediate);
      if (cancel === 'caller') gone.abort();
      else await sessions.operation('disconnect', { connectionId });
      // No tick: the wait ends on the cancellation alone.
      assert.equal(reasonOf(await reading), reason);
      assert.equal(calls.length, 1);
    });
  }
});

// An optional request that may not leave stops the read: the capture is never cut without saying it.
const jiraEnv = { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' };
const githubPage = (cards: object, pageInfo: object) => Response.json({ data: { user: { login: 'fixture', projectV2: {
  id: 'PVT_fixture', updatedAt: '2026-12-17T10:00:00Z', items: { totalCount: 2, pageInfo, nodes: [cards] } } } } });
const githubCard = (fieldsPage: object) => ({ id: 'card', type: 'DRAFT_ISSUE', isArchived: false,
  fieldValues: { nodes: [], pageInfo: fieldsPage },
  content: { __typename: 'DraftIssue', id: 'content', title: 'Draft', body: '', updatedAt: '2026-12-17T10:00:00Z' } });
const lastPage = { hasNextPage: false, endCursor: null };
const nextPage = { hasNextPage: true, endCursor: 'next' };

/** `answers` are successful ones, in order. The last asks for too long a wait, and the request after it must not leave. */
async function stopsBeforeNext(operation: (fetcher: typeof fetch) => Promise<unknown>, ...answers: Response[]) {
  holding(answers[answers.length - 1], '600');
  let sent = 0;
  await assert.rejects(operation(async () => answers[sent++] ?? Response.json({})), tooLong);
  assert.equal(sent, answers.length);
}

test('a wait before asking Azure for a field of a type stops the read', async t => {
  clock(t);
  await stopsBeforeNext(read, Response.json({ id: projectId, name: 'Lab' }), Response.json({ value: [{ id: 4, rev: 7,
    fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'Task' } }] }));
});

test('a wait before the history of a Jira issue stops the read', async t => {
  clock(t);
  await stopsBeforeNext(fetcher => readLifecycleProvider({ provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB',
    criteriaField: 'customfield_10042', ids: ['1'], language: 'en' }, jiraEnv, fetcher),
  Response.json({ id: '10' }), Response.json({ id: '1', key: 'LAB-1', fields: { project: { id: '10' },
    issuetype: { name: 'Story', subtask: false }, summary: 'Booking', updated: '2026-12-17T10:00:00.000+0000' } }));
});

const readGitHub = (fetcher: typeof fetch) => readPersonalGitHubProject('fixture', '7', 'en', { SPECTORQUE_GITHUB_TOKEN: 'mock' }, fetcher);

test('a wait before the next field page of a GitHub card stops the read', async t => {
  clock(t);
  await stopsBeforeNext(readGitHub, githubPage(githubCard(nextPage), lastPage));
});

test('a wait before the next page of GitHub cards stops the read', async t => {
  clock(t);
  await stopsBeforeNext(readGitHub, githubPage(githubCard(lastPage), nextPage));
});

// Synchronization. `script` answers only once `active` is set: after connecting.
type Updates = Awaited<ReturnType<typeof connectLifecycleUpdates>>;
type Script = (url: URL, init: RequestInit) => Response | undefined;
async function sync(t: TestContext, script: Script = () => undefined) {
  clock(t);
  let active = false;
  let criteriaValue = '<p>30 minutes</p>';
  let revision = 7;
  const fetcherAnswer: Script = (url, init) => {
    if (init.method === 'PATCH') {
      const { value } = (JSON.parse(String(init.body)) as { value: string }[])[1];
      if (!url.searchParams.has('validateOnly')) { criteriaValue = value; revision++; }
      return Response.json({ id: 4, fields: { [criteria]: value } });
    }
    if (url.pathname.endsWith('/workitemsbatch')) return Response.json({ value: [{ id: 4, rev: revision, fields: {
      'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story', 'System.Title': 'Booking',
      'System.State': 'New', 'System.Description': '', [criteria]: criteriaValue, 'System.ChangedBy': { id: actor } } }] });
    return undefined;
  };
  const source = provider((_call, url, init) => {
    const normal = fetcherAnswer(url, init) ?? answer(url);
    const scripted = active ? script(url, init) : undefined;
    if (!scripted) return normal;
    const asked = scripted.headers.get('retry-after');
    return asked === null ? scripted : holding(normal, asked);
  });
  const updates = await run(t, connectLifecycleUpdates({ ...azure, ids: ['4'] }, env, source.fetcher));
  const field = updates.snapshot.items[0].fields.find(entry => entry.id === criteria);
  assert.ok(field?.coverage === 'observed');
  const operation = { target: { itemId: '4', fieldId: criteria, destination: 'external' as const },
    before: field.evidence, after: { ...field.evidence, original: '<p>60 minutes</p>' } };
  source.calls.length = 0;
  active = true;
  return { updates, operation, calls: source.calls };
}
const asksToWait = (seconds: string) => new Response(null, { headers: { 'retry-after': seconds } });
const patches = (calls: Call[]) => calls.filter(call => call.method === 'PATCH').length;

async function executeOne(t: TestContext, updates: Updates, operation: Parameters<Updates['apply']>[0], report?: (text: string) => void) {
  const journalDirectory = await mkdtemp(join(tmpdir(), 'spectorque-wait-'));
  t.after(() => rm(journalDirectory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ ...operation, id: 'one', dependencies: [] as string[], mode: 'direct' as const }] });
  return executeSyncBatch({ journalDirectory, plan, confirm: async () => true, readCurrentPlan: async () => plan,
    canProceed: async () => true, apply: entry => updates.apply(entry), awaitManualAction: async () => assert.fail('direct'),
    verify: (entry, acknowledged) => updates.verify(entry, acknowledged), report });
}

test('a wait that stops an update before its PATCH is recorded as blocked', async t => {
  const { updates, operation, calls } = await sync(t, url => url.pathname.endsWith('/connectionData') ? asksToWait('600') : undefined);
  const result = await executeOne(t, updates, operation);
  assert.equal(patches(calls), 0);
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['blocked']);
});

test('each capability, update and verification has its own total wait, and keeps the delay of the one before', async t => {
  // Two answers of each operation ask for 25 seconds: 50 of its 60, and 150 in all.
  let left = 0;
  const { updates, operation, calls } = await sync(t, () => left > 0 ? (left--, asksToWait('25')) : undefined);
  const waiting = <T>(next: () => Promise<T>) => { left = 2; return run(t, next()); };
  assert.equal(await waiting(() => updates.capability(operation)), 'direct');
  await waiting(() => updates.apply(operation));
  assert.equal(await waiting(() => updates.verify(operation, true)), true);
  assert.equal(patches(calls), 2);
  assert.equal(calls[calls.length - 1].at - calls[0].at, 150);
});

test('an accepted update whose verification must wait is uncertain, and says to wait and recover', async t => {
  const { updates, operation, calls } = await sync(t, (_url, init) => init.method === 'PATCH' ? asksToWait('600') : undefined);
  const said: string[] = [];
  const result = await executeOne(t, updates, operation, text => said.push(text));
  assert.equal(patches(calls), 1);
  assert.deepEqual(result?.operations.map(entry => entry.outcome), ['uncertain']);
  assert.match(said.join(''), /wait 600 seconds.*--recover/s);
});

test('a wait longer than a day is read as one day', async t => {
  clock(t);
  for (const value of ['9'.repeat(400), 'Fri, 31 Dec 9999 23:59:59 GMT']) {
    const { calls, fetcher } = provider(() => limited(value));
    await assert.rejects(read(fetcher), /asked to wait 86400 seconds/);
    assert.equal(calls.length, 1);
  }
});
