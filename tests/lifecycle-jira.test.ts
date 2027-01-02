// Jira Cloud reading without a criteria field, and the list of issues beyond its first page. Fixtures only.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { assessLifecycle } from '../src/core/lifecycle-assessment.js';
import { parseSourceSnapshot, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { runLifecycleProviderSync } from '../src/node/lifecycle-provider-sync.js';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { jiraFields, jiraItems } from '../src/node/lifecycle-jira.js';
import { itemReading, relationGaps, summarize } from '../src/web/capture-model.js';
import { transport } from '../src/node/lifecycle-transport.js';
import { lifecycleStatus } from '../src/core/lifecycle-status.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { lifecycleSessions } from '../src/node/lifecycle-session.js';

const env = { SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid', SPECTORQUE_JIRA_API_TOKEN: 'mock' };
const site = 'https://sandbox.atlassian.net';
const jira = { provider: 'jira-cloud', tenant: 'sandbox', project: 'LAB', language: 'en' } as const;
const updated = '2026-12-17T10:00:00.000+0000';
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content: object[]) => ({ type: 'doc', version: 1, content });
const description = doc(paragraph('FR-001: The system MUST hold a booking for 30 minutes.'),
  { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'if (a < b && c) {\n  hold("30 min");\n}' }] });

interface Options { type?: { name: string; subtask: boolean }; fields?: Record<string, unknown>; status?: number }

/** A project with one story. `seen` keeps the path and query of every request. */
function lab({ type = { name: 'Story', subtask: false }, fields = {}, status = 200 }: Options = {}) {
  const seen: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input));
    seen.push(url.pathname.replace('/rest/api/3', '') + url.search);
    if (url.pathname.endsWith('/myself')) return Response.json({ accountId: 'a1' });
    if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    if (url.pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: 0, isLast: true, values: [] });
    if (status !== 200) return new Response(null, { status });
    return Response.json({ id: '1', key: 'LAB-1', fields: { project: { id: '10' }, issuetype: type, summary: 'Booking',
      status: { name: 'To Do', statusCategory: { key: 'new' } }, updated, issuelinks: [], description, ...fields } });
  };
  return { seen, fetcher };
}
const read = (fetcher: typeof fetch, criteriaField?: string) =>
  readLifecycleProvider({ ...jira, ids: ['LAB-1'], ...(criteriaField ? { criteriaField } : {}) }, env, fetcher);

test('a project without a criteria field is read, and nothing about criteria is asked for or recorded', async () => {
  const { seen, fetcher } = lab({ fields: { customfield_10042: doc(paragraph('Ignored')) } });
  const capture = await read(fetcher);
  assert.equal(capture.coverage, 'complete');
  assert.deepEqual(capture.items[0].fields.map(field => [field.id, field.coverage]),
    [['title', 'observed'], ['state', 'observed'], ['body', 'observed']]);
  assert.equal(capture.items[0].coverage, 'observed');
  // No history either: it only proves a change of the criteria field.
  assert.deepEqual(seen, ['/project/LAB',
    '/issue/LAB-1?fields=project,summary,status,issuetype,updated,parent,issuelinks,description&failFast=true']);
});

// Links never make an item partial: what explains it is that its dependencies were not read, which the capture records.
for (const [name, issuelinks, links] of [
  ['a link without either issue', [{ type: { name: 'Relates' } }], 'partial'],
  ['links that cannot be read', 'unreadable', 'unknown'],
] as const) {
  test('a Jira issue with ' + name + ' is partial because its dependencies were not read, and the Workbench says so', async () => {
    const capture = await read(lab({ fields: { issuelinks } }).fetcher);
    const [item] = capture.items;
    assert.equal(item.coverage, 'partial');
    assert.deepEqual(relationGaps(item), [{ relation: 'dependencies', coverage: 'unknown' }, { relation: 'links', coverage: links }]);
    // The cause is named, so the item is not counted among those whose cause nobody knows.
    assert.equal(itemReading(item), 'relations');
    assert.equal(summarize(capture).extra, 0);
  });
}

test('a Jira issue as it is usually read misses only other links, and nothing else is counted', async () => {
  const capture = await read(lab().fetcher);
  const [item] = capture.items;
  assert.deepEqual([item.coverage, itemReading(item)], ['observed', 'read']);
  const summary = summarize({ ...capture, items: [item, { ...item, id: '2' }] });
  assert.deepEqual([summary.extra, summary.relations], [0, [{ relation: 'links', coverage: 'partial' }]]);
  // What the Workbench says of the read changes; the coverage of the capture does not.
  assert.deepEqual([capture.coverage, summary.status, summarize(capture).status], ['complete', 'content', 'content']);
});

test('the description of a capture keeps the ADF with its code, as Jira sent it', async () => {
  const capture = await read(lab().fetcher);
  const body = capture.items[0].fields.find(field => field.id === 'body')!;
  assert.ok(body.coverage === 'observed');
  assert.equal(body.evidence.original, JSON.stringify(description));
});

test('a capture without criteria gives no unread reason because of them', async () => {
  const capture = await read(lab().fetcher);
  const profile: SourceProfileV1 = { schemaVersion: '1.1', mode: 'external-only', source: capture.source, scope: capture.scope,
    fields: [{ itemKind: 'requirement', fieldId: 'body', role: 'requirement' }], bindings: [] };
  const [result] = await assessLifecycle(capture, profile, [{ id: '1' }]);
  assert.deepEqual(result.unread, []);
});

test('an issue that the account cannot see is not received, and never empty', async () => {
  const capture = await read(lab({ status: 404 }).fetcher);
  assert.deepEqual(capture.items, []);
  assert.deepEqual(capture.unread?.map(row => [row.reason, row.itemIds]), [['not-received', ['LAB-1']]]);
});

test('a criteria field that Jira leaves out is unknown, never not-applicable or empty', async () => {
  const capture = await read(lab().fetcher, 'customfield_10042');
  assert.equal(capture.items[0].fields.find(field => field.id === 'customfield_10042')?.coverage, 'unknown');
  assert.equal(capture.coverage, 'partial');
  const none = await read(lab({ fields: { customfield_10042: null } }).fetcher, 'customfield_10042');
  assert.equal(none.items[0].fields.find(field => field.id === 'customfield_10042')?.coverage, 'absent');
});

test('two fields named Acceptance Criteria stay apart by their ID', async () => {
  const textarea = { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' };
  const list = await jiraFields(async () => [
    { id: 'customfield_10042', name: 'Acceptance Criteria', schema: textarea },
    { id: 'customfield_10099', name: 'Acceptance Criteria', schema: textarea },
  ], site);
  assert.deepEqual(list.options.map(option => [option.id, option.detail]),
    [['customfield_10042', 'customfield_10042'], ['customfield_10099', 'customfield_10099']]);
  const fields = { customfield_10042: doc(paragraph('First')), customfield_10099: doc(paragraph('Second')) };
  const capture = await read(lab({ fields }).fetcher, 'customfield_10099');
  const custom = capture.items[0].fields.filter(field => field.id.startsWith('customfield_'));
  assert.deepEqual(custom.map(field => field.id), ['customfield_10099']);
  assert.ok(custom[0].coverage === 'observed');
  assert.match(custom[0].evidence.original, /Second/);
});

test('a write is refused without the criteria field, with the reason', async () => {
  const capture = await read(lab().fetcher);
  const none = capture as SourceSnapshotV1;
  await assert.rejects(runLifecycleProviderSync({ ...jira, ids: ['1'] }, {} as SourceProfileV1, none, none, none, 'a1'),
    /--criteria-field/);
  // Reading the account is not a write, and no connection without the field can change anything.
  const provider = await connectLifecycleUpdates({ ...jira, ids: ['LAB-1'] }, env, lab().fetcher);
  assert.equal(provider.accountId, 'a1');
  const operation = { target: { itemId: '1', fieldId: 'body', destination: 'external' as const },
    before: { format: 'adf-json' as const, original: '{}', firstLine: 1, revision: { kind: 'provider' as const, value: updated } },
    after: { format: 'adf-json' as const, original: '{}', firstLine: 1, revision: { kind: 'provider' as const, value: updated } } };
  assert.equal(await provider.capability(operation), 'unknown');
});

test('lifecycle-read reads Jira without --criteria-field, and refuses an empty one', () => {
  const fixture = `globalThis.fetch = async input => { const { pathname } = new URL(String(input));
    if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
    return Response.json({ id: '1', key: 'LAB-1', fields: { project: { id: '10' }, issuetype: { name: 'Task', subtask: false },
      summary: 'Booking', status: { name: 'To Do' }, updated: '${updated}', issuelinks: [], description: null } }); };`;
  const run = (...extra: string[]) => spawnSync(process.execPath, ['--import', 'tsx', '--import',
    'data:text/javascript,' + encodeURIComponent(fixture), 'src/cli.ts', 'lifecycle-read', 'jira-cloud',
    '--tenant', 'sandbox', '--project', 'LAB', '--ids', 'LAB-1', ...extra],
  { encoding: 'utf8', timeout: 30_000, env: { PATH: process.env.PATH, ...env } });
  const without = run();
  assert.equal(without.status, 0, without.stderr);
  assert.equal(parseSourceSnapshot(without.stdout).coverage, 'complete');
  assert.equal(without.stderr, 'No criteria field was chosen: only the description of each issue is read.\n');
  const spanish = run('--language', 'es');
  assert.equal(spanish.stderr, 'No se ha elegido un campo de criterios: solo se lee la descripción de cada incidencia.\n');
  assert.equal(run('--criteria-field', 'customfield_10042').stderr, '');
  const area = run('--area', 'Lab');
  assert.equal(area.status, 1);
  assert.match(area.stderr, /Jira takes no --area/);
  const empty = run('--criteria-field', '');
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /Select a Jira custom field ID/);
});

test('the local session reads Jira with a scope that has no criteria field', async (t: TestContext) => {
  const { seen, fetcher } = lab();
  const sessions = lifecycleSessions(async (input, init) => {
    const { pathname } = new URL(String(input));
    if (pathname.endsWith('/project/search')) return Response.json({ isLast: true, values: [] });
    return fetcher(input, init);
  });
  t.after(sessions.close);
  const connected = await sessions.operation('connect', { provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic',
    email: 'reader@example.invalid', token: 'fixture-only-test-secret', language: 'en' });
  const { connectionId } = connected.value as { connectionId: string };
  const answer = await sessions.operation('read', { connectionId, scope: { project: 'LAB', ids: ['LAB-1'] } });
  assert.equal(answer.status, 200, JSON.stringify(answer.value));
  assert.ok(!seen.some(path => path.includes('customfield')));
  const empty = await sessions.operation('read', { connectionId, scope: { project: 'LAB', criteriaField: '', ids: ['LAB-1'] } });
  assert.equal(empty.status, 400);
});

/** Answers the list of issues with these pages in turn, and keeps the body of each request. */
function pages(...answers: { keys: string[]; next?: string | null; isLast?: boolean }[]) {
  const bodies: Record<string, unknown>[] = [];
  const get = async (_url: string, body?: object) => {
    bodies.push(body as Record<string, unknown>);
    const page = answers[Math.min(bodies.length - 1, answers.length - 1)];
    return { issues: page.keys.map(key => ({ key, fields: { issuetype: { name: 'Story', subtask: false } } })), ...(page.next === undefined ? {} : { nextPageToken: page.next }),
      ...(page.isLast === undefined ? {} : { isLast: page.isLast }) };
  };
  return { bodies, get, list: () => jiraItems(get, site, 'LAB') };
}
const keys = (from: number, count: number) => Array.from({ length: count }, (_, n) => 'LAB-' + (from + n));

test('the list of issues follows the next page token', async () => {
  const { bodies, list } = pages({ keys: keys(1, 2), next: 'second' }, { keys: keys(3, 1) });
  const result = await list();
  assert.deepEqual(result.options.map(option => option.id), ['LAB-1', 'LAB-2', 'LAB-3']);
  assert.equal(result.limited, false);
  assert.deepEqual(bodies.map(body => body.nextPageToken), [undefined, 'second']);
  assert.equal(bodies[1].jql, bodies[0].jql);
});

test('the list of issues stops at 200 options and says that there are more', async () => {
  const full = pages({ keys: keys(1, 150), next: 'b' }, { keys: keys(151, 150), next: 'c' });
  const result = await full.list();
  assert.equal(result.options.length, 200);
  assert.equal(result.limited, true);
  assert.equal(full.bodies.length, 2);
  // Exactly 200 with nothing after them is the whole list.
  const whole = await pages({ keys: keys(1, 100), next: 'b' }, { keys: keys(101, 100) }).list();
  assert.deepEqual([whole.options.length, whole.limited], [200, false]);
});

for (const [name, answers, requests, options] of [
  ['a repeated token', [{ keys: keys(1, 1), next: 'a' }, { keys: keys(2, 1), next: 'b' }, { keys: keys(3, 1), next: 'a' }], 3, 3],
  ['an empty token', [{ keys: keys(1, 1), next: '' }], 1, 1],
  ['an empty page with a token', [{ keys: keys(1, 1), next: 'a' }, { keys: [], next: 'b' }], 2, 1],
  ['a page that repeats issues', [{ keys: keys(1, 2), next: 'a' }, { keys: keys(1, 2), next: 'b' }], 2, 2],
  ['a last page that Jira says is not the last', [{ keys: keys(1, 1), isLast: false }], 1, 1],
] as const) {
  test(`the list of issues stops on ${name} and is incomplete`, async () => {
    const run = pages(...answers.map(answer => ({ ...answer, keys: [...answer.keys] })));
    const result = await run.list();
    assert.equal(run.bodies.length, requests);
    assert.equal(result.options.length, options);
    assert.equal(result.limited, true);
  });
}

test('issues of a type that is not read do not take the places of those that can be chosen', async () => {
  const typed = (name: string, from: number, count: number) => keys(from, count)
    .map(key => ({ key, fields: { issuetype: { name, subtask: false } } }));
  const answers = [{ issues: typed('Risk', 1, 200), nextPageToken: 'a' }, { issues: typed('Story', 201, 200), nextPageToken: 'b' }];
  let requests = 0;
  const found = await jiraItems(async () => answers[requests++], site, 'LAB');
  assert.deepEqual([requests, found.options.filter(option => !option.disabled).length, found.options.length], [2, 200, 400]);
  assert.deepEqual([found.limited, found.uncounted], [true, true]);
  // Every issue was seen, and every type that is not read is in the list, so its count is true.
  const ended = [{ issues: typed('Risk', 1, 150), nextPageToken: 'a' }, { issues: typed('Story', 151, 200), isLast: true }];
  let asked = 0;
  const whole = await jiraItems(async () => ended[asked++], site, 'LAB');
  assert.deepEqual([whole.options.filter(option => !option.disabled).length, whole.limited, whole.uncounted], [200, false, undefined]);
});

for (const [type, uncounted] of [['Story', undefined], ['Risk', true]] as const) {
  test(`a whole list with more than 200 issues of type ${type} is cut, and says so`, async () => {
    const page = (from: number, count: number) => keys(from, count).map(key => ({ key, fields: { issuetype: { name: type, subtask: false } } }));
    // A page of types that are not read does not end the list; one of 200 that are read does, so the last is short.
    const answers = [{ issues: page(1, 150), nextPageToken: 'a' }, { issues: page(151, 51), isLast: true }];
    let asked = 0;
    const found = await jiraItems(async () => answers[asked++], site, 'LAB');
    assert.deepEqual([found.options.length, found.limited, found.uncounted], [200, true, uncounted]);
  });
}

test('one list of issues never asks for more than 10 pages', async () => {
  const run = pages(...Array.from({ length: 30 }, (_, n) => ({ keys: keys(n + 1, 1), next: 't' + n })));
  const result = await run.list();
  assert.equal(run.bodies.length, 10);
  assert.deepEqual([result.options.length, result.limited], [10, true]);
});

test('lifecycle-read refuses a criteria field for Azure DevOps', () => {
  const run = spawnSync(process.execPath, ['--import', 'tsx', '--import',
    'data:text/javascript,' + encodeURIComponent("globalThis.fetch = async () => { throw new Error('no request'); };"),
    'src/cli.ts', 'lifecycle-read', 'azure-devops', '--tenant', 'sandbox', '--project', 'Lab', '--ids', '4',
    '--area', 'Lab', '--criteria-field', 'customfield_10042'], { encoding: 'utf8', timeout: 30_000, env: { PATH: process.env.PATH } });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /takes no --criteria-field/);
});

test('a page with a null token is the last one', async () => {
  for (const answers of [[{ keys: keys(1, 2), next: null, isLast: true }], [{ keys: keys(1, 1), next: 'a' }, { keys: keys(2, 1), next: null }]]) {
    const run = pages(...answers);
    const result = await run.list();
    assert.deepEqual([result.options.length, result.limited, run.bodies.length], [2, false, answers.length]);
  }
});

test('the page that Jira says is the last ends the list, whatever token it carries', async () => {
  const run = pages({ keys: keys(1, 1), next: 'a', isLast: true }, { keys: keys(2, 1) });
  const result = await run.list();
  assert.deepEqual([result.options.length, result.limited, run.bodies.length], [1, false, 1]);
});

/** The list of issues through the real transport: the first page has a token, and `second` answers the next request. */
function failing(second: () => Response) {
  let requests = 0;
  return jiraItems(transport('Basic mock', async () => ++requests === 1
    ? Response.json({ issues: [{ key: 'LAB-1', fields: {} }], nextPageToken: 'a' }) : second()), site, 'LAB');
}

test('a server or network failure after the first page keeps what was read, as an incomplete list', async () => {
  for (const second of [() => new Response(null, { status: 500 }), () => new Response(null, { status: 503 }),
    () => { throw new TypeError('fetch failed'); }]) {
    const result = await failing(second);
    assert.deepEqual([result.options.map(option => option.id), result.limited], [['LAB-1'], true]);
  }
});

test('a refusal or a limit after the first page fails the whole list, and so does a failed first page', async () => {
  for (const status of [401, 403, 429]) {
    await assert.rejects(failing(() => new Response(null, { status })), { message: 'Lifecycle provider returned HTTP ' + status + '.' });
  }
  await assert.rejects(jiraItems(transport('Basic mock', async () => new Response(null, { status: 500 })), site, 'LAB'), /HTTP 500/);
  // An answer that is not a list is not a failure of the server.
  await assert.rejects(failing(() => Response.json({ errorMessages: [] })));
});

test('a sign-in page after the first page refuses the list, as it does on the first one', async (t: TestContext) => {
  let searches = 0;
  const sessions = lifecycleSessions(async input => {
    const { pathname } = new URL(String(input));
    if (pathname.endsWith('/myself')) return Response.json({ accountId: 'a1' });
    if (pathname.endsWith('/project/search')) return Response.json({ isLast: true, values: [] });
    return ++searches === 1 ? Response.json({ issues: [{ key: 'LAB-1', fields: {} }], nextPageToken: 'a' })
      : new Response(null, { status: 302, headers: { Location: 'https://example.invalid/' } });
  });
  t.after(sessions.close);
  const connected = await sessions.operation('connect', { provider: 'jira-cloud', tenant: 'sandbox', auth: 'classic',
    email: 'reader@example.invalid', token: 'fixture-only-test-secret', language: 'en' });
  const { connectionId } = connected.value as { connectionId: string };
  const answer = await sessions.operation('discover', { connectionId, kind: 'items', project: 'LAB' });
  assert.deepEqual([answer.status, (answer.value as { reason?: string }).reason], [403, 'provider-access-denied']);
});

test('the list of issues puts nothing but a project key in its query', async () => {
  const run = pages({ keys: [] });
  await assert.rejects(jiraItems(run.get, site, 'LAB" OR project != "LAB'), /Select a Jira project key/);
  assert.equal(run.bodies.length, 0);
});

for (const [name, issuelinks] of [['a link that names no issue', [{ type: { name: 'Blocks' } }]], ['links that cannot be read', 'odd'], ['no links in the answer', undefined]] as const) {
  test(`${name}: the dependencies are recorded as unknown, and a plan neither gains nor loses a block`, async () => {
    const at = (text: string) => read(lab({ fields: { issuelinks, customfield_10042: doc(paragraph(text)) } }).fetcher, 'customfield_10042');
    const [base, changed] = [await at('30 minutes'), await at('45 minutes')];
    const mark = { id: 'dependencies', coverage: 'unknown' };
    assert.deepEqual(base.items[0].fields.filter(field => field.id === 'dependencies'), [mark]);
    assert.deepEqual([base.items[0].coverage, base.coverage, base.items[0].dependencies], ['partial', 'partial', []]);
    const status = lifecycleStatus(base, 'status').items[0];
    assert.equal(status.dependenciesRead, false);
    const without = (capture: SourceSnapshotV1): SourceSnapshotV1 =>
      ({ ...capture, items: capture.items.map(entry => ({ ...entry, fields: entry.fields.filter(field => field.id !== 'dependencies') })) });
    const other = (capture: SourceSnapshotV1, dependencies: string[]): SourceSnapshotV1 =>
      ({ ...capture, items: [...capture.items, { ...capture.items[0], id: '2', key: 'LAB-2', dependencies }] });
    const profile = { schemaVersion: '1.1', mode: 'hybrid', source: base.source, scope: base.scope, bindings: [{ itemId: '1' }, { itemId: '2' }],
      fields: [{ itemKind: 'requirement', fieldId: 'customfield_10042', role: 'criteria' }] } as SourceProfileV1;
    const plan = async (change: (capture: SourceSnapshotV1) => SourceSnapshotV1) => {
      const { operations, blockers } = await planFieldUpdates(profile, { ...change(changed), mode: 'hybrid' }, change(base), change(base), { accountId: 'a', workspace: '/lab' });
      return { operations, blockers };
    };
    // The second issue follows the first, whose dependencies nobody knows: it stays blocked, and the first is as it was.
    const marked = await plan(capture => other(capture, ['1']));
    assert.deepEqual(marked, await plan(capture => without(other(capture, ['1']))));
    assert.deepEqual(marked.operations.map(operation => operation.target.itemId), ['1']);
    assert.deepEqual(marked.blockers, [{ itemId: '2', reason: 'unobserved-predecessor' }]);
  });
}

test('an issue whose links were read has no mark of its dependencies', async () => {
  const capture = await read(lab({ fields: { issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { id: '2' } }] } }).fetcher);
  assert.deepEqual([capture.items[0].dependencies, capture.items[0].fields.some(field => field.id === 'dependencies')], [['2'], false]);
});
