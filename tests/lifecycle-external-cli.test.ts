import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import type { SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { jiraApiBase } from '../src/node/lifecycle-jira.js';

// The installed commands against a fake provider: it answers by origin and path, and records every destination. Without
// routes it is the offline case: every way out of the process fails and leaves a trace on standard error.
const fake = `
import { appendFileSync } from 'node:fs';
import net from 'node:net';
import dns from 'node:dns';
const routes = JSON.parse(process.env.FAKE_ROUTES ?? 'null');
const refuse = () => { process.stderr.write('NETWORK USED\\n'); throw new Error('network blocked'); };
globalThis.fetch = async (input, init) => {
  if (!routes) return refuse();
  const url = new URL(String(input));
  appendFileSync(process.env.FAKE_CALLS, JSON.stringify({ url: url.origin + url.pathname,
    authorization: new Headers(init?.headers).get('authorization'), body: init?.body ? String(init.body) : null }) + '\\n');
  const route = routes[url.origin + url.pathname];
  if (route === undefined) return new Response(null, { status: 404 });
  return new Response(JSON.stringify(route.body ?? null), { status: route.status ?? 200 });
};
net.Socket.prototype.connect = refuse;
dns.lookup = refuse;`;
const preload = 'data:text/javascript,' + encodeURIComponent(fake);
const cli = resolve('src/cli.ts');
let folder: string;
let runs = 0;
before(async () => { folder = await mkdtemp(join(tmpdir(), 'spectorque-external-')); });
after(() => rm(folder, { recursive: true, force: true }));

const secret = 'fixture-only-test-secret-0123456789';
const guid = 'c9743f14-119f-4f66-95a7-18812c303e18';
const email = 'reader@example.invalid';
const env = { SPECTORQUE_AZURE_ACCESS_TOKEN: secret, SPECTORQUE_JIRA_EMAIL: email, SPECTORQUE_JIRA_API_TOKEN: secret, SPECTORQUE_GITHUB_TOKEN: secret };
const forms = [secret, secret.slice(0, 24), Buffer.from(email + ':' + secret).toString('base64'), Buffer.from(':' + secret).toString('base64')];

type Routes = Record<string, { status?: number; body?: unknown }>;
interface Call { url: string; authorization: string | null; body: string | null }

/** Runs the command and checks that no output holds the credential. `routes` absent: the network is blocked. */
async function run(args: string[], routes?: Routes, credentials: Record<string, string> = env) {
  const calls = join(folder, `calls-${++runs}`);
  await writeFile(calls, '');
  const done = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), '--import', preload, cli, ...args], {
    cwd: folder, encoding: 'utf8', timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
    env: { PATH: process.env.PATH, HOME: join(folder, 'home'), FAKE_CALLS: calls, ...credentials,
      ...(routes ? { FAKE_ROUTES: JSON.stringify(routes) } : {}) } });
  for (const form of forms) assert.equal((done.stdout + done.stderr).includes(form), false, 'credential in the output');
  assert.doesNotMatch(done.stderr, /NETWORK USED/);
  const recorded = await readFile(calls, 'utf8');
  return { status: done.status, stdout: done.stdout, stderr: done.stderr,
    calls: recorded.split('\n').filter(Boolean).map(line => JSON.parse(line) as Call) };
}

const azure = 'https://dev.azure.com/sandbox';
const site = 'https://sandbox.atlassian.net';
const gateway = 'https://api.atlassian.com/ex/jira/' + guid;
const areas = azure + '/Lab/_apis/wit/classificationnodes/areas';
const wiql = azure + '/Lab/_apis/wit/wiql';
const batch = azure + '/Lab/_apis/wit/workitemsbatch';
// A read asks by the ID of the project.
const readBatch = azure + '/' + 'c9743f14-119f-4f66-95a7-18812c303e18' + '/_apis/wit/workitemsbatch';
const azureRoutes: Routes = {
  [azure + '/_apis/projects/Lab']: { body: { id: guid, name: 'Lab' } },
  [areas]: { body: { name: 'Lab', children: [{ name: 'Web' }] } },
  [wiql]: { body: { workItems: [{ id: 4 }, { id: 5 }] } },
  [batch]: { body: { value: [
    { id: 4, fields: { 'System.Title': 'Booking', 'System.WorkItemType': 'User Story', 'System.State': 'New' } },
    { id: 5, fields: { 'System.Title': 'Flood', 'System.WorkItemType': 'Risk', 'System.State': 'New' } }] } },
  [azure + '/Lab/_apis/work/processconfiguration']: { body: { taskBacklog: { workItemTypes: [{ name: 'Task' }] }, requirementBacklog: { workItemTypes: [{ name: 'User Story' }] } } },
};
const jiraRoutes = (base: string): Routes => ({
  [base + '/rest/api/3/project/LAB']: { body: { id: '10000' } },
  [base + '/rest/api/3/field']: { body: [{ id: 'customfield_10001', name: 'Acceptance', custom: true, schema: { custom: 'x:textarea' } }] },
  [base + '/rest/api/3/search/jql']: { body: { issues: [{ key: 'LAB-1', fields: { summary: 'Booking', issuetype: { name: 'Story', hierarchyLevel: 0, subtask: false }, status: { name: 'To Do' } } }] } },
});
const scopedRoutes: Routes = { [site + '/_edge/tenant_info']: { body: { cloudId: guid.toUpperCase() } }, ...jiraRoutes(gateway) };
const azureScope = ['--tenant', 'sandbox', '--project', 'Lab'];
const jiraScope = ['--tenant', 'sandbox', '--project', 'LAB'];

test('lists of each provider, as data and in both languages', async () => {
  const listed = await run(['lifecycle-list', 'azure-devops', 'areas', ...azureScope, '--json'], azureRoutes);
  assert.equal(listed.status, 0, listed.stderr);
  const record = JSON.parse(listed.stdout);
  assert.deepEqual([record.kind, record.origin, record.project, record.complete, record.containsPrivateText], ['areas', 'https://sandbox.visualstudio.com', 'Lab', true, true]);
  assert.deepEqual(record.entries.map((entry: { id: string }) => entry.id), ['Lab', 'Lab\\Web']);
  const types = await run(['lifecycle-list', 'azure-devops', 'types', ...azureScope, '--area', 'Lab'], azureRoutes);
  assert.match(types.stdout, /^Item types of azure-devops[^]*- "User Story" · 1 item · read\n- "Risk" · 1 item · not read[^]*The list is complete\.\n$/);
  const items = await run(['lifecycle-list', 'azure-devops', 'items', ...azureScope, '--area', 'Lab', '--language', 'es'], azureRoutes);
  assert.match(items.stdout, /^Elementos de azure-devops[^]*- "5" · "Flood"[^\n]*no se lee[^]*Tipos que no se leen:\n- "Risk" · 1 elemento[^]*La lista está completa\.\n$/);
  const fields = await run(['lifecycle-list', 'jira-cloud', 'fields', '--tenant', 'sandbox'], jiraRoutes(site));
  assert.match(fields.stdout, /^Fields that can hold[^]*customfield_10001/);
  assert.match((await run(['lifecycle-list', 'jira-cloud', 'items', ...jiraScope, '--language', 'es'], jiraRoutes(site))).stdout, /^Elementos de jira-cloud[^]*LAB-1/);
});

test('a list that is cut says that it is incomplete, and counts as lower bounds', async () => {
  const cut = { ...jiraRoutes(site), [site + '/rest/api/3/search/jql']: { body: { isLast: false, issues: [{ key: 'LAB-1', fields: { issuetype: { name: 'Story', hierarchyLevel: 0, subtask: false } } }] } } };
  for (const [language, said, count] of [['en', 'The list is incomplete', 'at least 1 item'], ['es', 'La lista está incompleta', 'al menos 1 elemento']] as const) {
    const done = await run(['lifecycle-list', 'jira-cloud', 'types', ...jiraScope, '--language', language], cut);
    assert.match(done.stdout, new RegExp(count + '[^]*' + said));
  }
  assert.equal(JSON.parse((await run(['lifecycle-list', 'jira-cloud', 'items', ...jiraScope, '--json'], cut)).stdout).complete, false);
});

test('an unknown or invalid scope is an error and never asks for a wider one', async () => {
  const unknownProject = await run(['lifecycle-list', 'azure-devops', 'items', '--tenant', 'sandbox', '--project', 'Nope', '--area', 'Nope'], azureRoutes);
  assert.deepEqual([unknownProject.status, unknownProject.stdout], [1, '']);
  assert.match(unknownProject.stderr, /Unknown project[^]*"Nope"/);
  assert.deepEqual(unknownProject.calls.map(call => call.url), [azure + '/_apis/projects/Nope']);
  const otherArea = await run(['lifecycle-list', 'azure-devops', 'items', ...azureScope, '--area', 'Other', '--language', 'es'], azureRoutes);
  assert.match(otherArea.stderr, /"Other" no está en el proyecto "Lab"/);
  assert.deepEqual(otherArea.calls.map(call => call.url), [azure + '/_apis/projects/Lab']);
  const missingArea = await run(['lifecycle-list', 'azure-devops', 'items', ...azureScope, '--area', 'Lab\\Nope'], { ...azureRoutes, [wiql]: { status: 400 } });
  assert.equal(missingArea.status, 1);
  assert.match(missingArea.stderr, /did not accept this scope \(HTTP 400\)/);
  assert.equal(missingArea.calls.filter(call => call.url === wiql).length, 1);
  assert.match(missingArea.calls.at(-1)!.body!, /\[System\.AreaPath\] = 'Lab\\\\\\\\Nope'|AreaPath/);
  const jira = await run(['lifecycle-list', 'jira-cloud', 'items', '--tenant', 'sandbox', '--project', 'NOPE'], jiraRoutes(site));
  assert.deepEqual([jira.status, jira.calls.map(call => call.url)], [1, [site + '/rest/api/3/project/NOPE']]);
  // Refused before any request.
  for (const [args, message] of [
    [['azure-devops', 'items', ...azureScope], /needs --area/],
    [['azure-devops', 'areas', '--tenant', 'sandbox'], /needs --project/],
    [['azure-devops', 'areas', ...azureScope, '--area', 'Lab'], /takes no --area/],
    [['azure-devops', 'fields', ...azureScope], /no list of fields/],
    [['jira-cloud', 'areas', ...jiraScope], /no list of areas/],
    [['jira-cloud', 'items', '--tenant', 'sandbox', '--project', 'lab" OR project != "x'], /--project is not a valid value/],
    [['jira-cloud', 'fields', ...jiraScope], /takes no --project/],
    [['github-projects', 'items', '--tenant', 'x'], /GitHub Projects has no list/],
    [['azure-devops', 'everything', ...azureScope], /Use lifecycle-list/],
    [['azure-devops', 'areas', ...azureScope, '--ids', '1'], /Use lifecycle-list|--ids/],
  ] as [string[], RegExp][]) {
    const done = await run(['lifecycle-list', ...args], azureRoutes);
    assert.deepEqual([done.status, done.stdout, done.calls], [1, '', []], args.join(' '));
    assert.match(done.stderr, message, args.join(' '));
  }
  assert.match((await run(['lifecycle-list', 'github-projects', 'areas', '--language', 'es'], {})).stderr, /GitHub Projects no tiene lista/);
});

test('an expired or missing credential is said, and nothing is listed', async () => {
  // The status is the one that was answered: a sign-in page or a redirect is not reported as a 401.
  for (const status of [401, 203, 302]) {
    const done = await run(['lifecycle-list', 'azure-devops', 'areas', ...azureScope], { [azure + '/_apis/projects/Lab']: { status, body: '<sign-in>' } });
    assert.deepEqual([done.status, done.stdout], [1, '']);
    assert.match(done.stderr, new RegExp(`did not accept the credential \\(HTTP ${status}\\)`));
    const read = await run(['lifecycle-read', 'azure-devops', ...azureScope, '--area', 'Lab', '--ids', '5'],
      { [azure + '/_apis/projects/Lab']: { status, body: { id: guid, name: 'Lab' } } });
    assert.deepEqual([read.status, read.stdout], [1, '']);
    assert.match(read.stderr, new RegExp(`did not accept the credential \\(HTTP ${status}\\)`));
    // The process of the project refused in this way is a refused list of levels, as with a 401.
    const types = await run(['lifecycle-list', 'azure-devops', 'types', ...azureScope, '--area', 'Lab', '--json'],
      { ...azureRoutes, [azure + '/Lab/_apis/work/processconfiguration']: { status, body: '<sign-in>' } });
    assert.equal(JSON.parse(types.stdout).refused, true, types.stderr);
  }
  const es = await run(['lifecycle-list', 'jira-cloud', 'fields', '--tenant', 'sandbox', '--language', 'es'], { [site + '/rest/api/3/field']: { status: 401 } });
  assert.match(es.stderr, /no aceptó la credencial \(HTTP 401\)/);
  const read = await run(['lifecycle-read', 'jira-cloud', ...jiraScope, '--ids', '1', '--language', 'es'], { [site + '/rest/api/3/project/LAB']: { status: 401 } });
  assert.match(read.stderr, /no aceptó la credencial/);
  const github = await run(['lifecycle-read', 'github-projects', '--tenant', 'fixture', '--project', '7'], { 'https://api.github.com/graphql': { status: 401 } });
  assert.match(github.stderr, /did not accept the credential \(HTTP 401\)/);
  const missing = await run(['lifecycle-list', 'jira-cloud', 'fields', '--tenant', 'sandbox', '--scoped-token'], scopedRoutes, {});
  assert.deepEqual([missing.status, missing.calls], [1, []]);
});

test('an answer that reflects the credential is not printed', async () => {
  const done = await run(['lifecycle-list', 'azure-devops', 'areas', ...azureScope], { ...azureRoutes, [areas]: { body: { name: secret } } });
  assert.deepEqual([done.status, done.stdout], [1, '']);
  assert.match(done.stderr, /held your credential/);
});

test('a token with scopes goes only to the gateway of the site, and one without only to the site', async () => {
  const basic = 'Basic ' + Buffer.from(email + ':' + secret).toString('base64');
  for (const args of [['lifecycle-list', 'jira-cloud', 'items', ...jiraScope], ['lifecycle-read', 'jira-cloud', ...jiraScope, '--ids', '1']]) {
    const routes = args[0] === 'lifecycle-read' ? { ...scopedRoutes, [gateway + '/rest/api/3/issue/bulkfetch']: { body: { issues: [] } } } : scopedRoutes;
    const scoped = await run([...args, '--scoped-token'], routes);
    assert.ok(scoped.calls.length > 1, scoped.stderr);
    assert.deepEqual([scoped.calls[0].url, scoped.calls[0].authorization], [site + '/_edge/tenant_info', null]);
    assert.ok(scoped.calls.slice(1).every(call => call.url.startsWith(gateway + '/') && call.authorization === basic), JSON.stringify(scoped.calls));
    const classic = await run(args, jiraRoutes(site));
    assert.ok(classic.calls.length && classic.calls.every(call => call.url.startsWith(site + '/rest/')), JSON.stringify(classic.calls));
  }
  for (const args of [['lifecycle-reconcile', 'a.json', '--apply', '--scoped-token'], ['lifecycle-reconcile', 'dir', '--recover', '--scoped-token'],
    ['lifecycle-read', 'jira-cloud', ...jiraScope, '--ids', '1', '--account-id', '--scoped-token']]) {
    const done = await run(args, scopedRoutes);
    assert.deepEqual([done.status, done.calls], [1, []]);
    assert.match(done.stderr, /only reads/);
  }
  assert.match((await run(['lifecycle-read', 'azure-devops', ...azureScope, '--ids', '1', '--area', 'Lab', '--scoped-token'], azureRoutes)).stderr, /Jira Cloud API token/);
});

const item = (id: string, kind: 'specification' | 'task', parent: string | undefined, children: string[], body: string) => ({
  id, key: 'LAB-' + id.slice(2), kind, coverage: 'observed' as const,
  fields: [['title', 'Item ' + id], ['body', body]].map(([name, original]) => ({ id: name, coverage: 'observed' as const,
    evidence: { format: 'markdown' as const, original, firstLine: 1, revision: { kind: 'provider' as const, value: '7' } } })),
  dependencies: [], type: { name: 'Any' }, parent: parent ? { coverage: 'observed' as const, id: parent } : { coverage: 'absent' as const },
  links: { coverage: 'partial' as const, entries: children.map(target => ({ kind: 'child' as const, name: 'child', target })) },
  stateCategory: 'open' as const, milestones: { coverage: 'unknown' as const },
});
const lab = (items = [item('901', 'specification', undefined, ['903'], '# Booking\n\n## Requirements\n\n- FR-001: The system MUST store a booking within 2 seconds.\n- [NEEDS CLARIFICATION: which store]'),
  item('903', 'task', '901', [], '- [ ] T001 Add the store (FR-001)')]): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source: { provider: 'jira-cloud', origin: 'https://x.atlassian.net', projectId: 'p' }, mode: 'external-only', language: 'en',
  capturedAt: '2026-01-01T10:00:00Z', revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: 'complete',
  items, unread: [], milestones: { coverage: 'unknown', entries: [] },
});
const save = async (name: string, content: unknown) => {
  const path = join(folder, name);
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
};

test('a feature without a total fails --min and --require-complete, and is named with what it lacks', async () => {
  const capture = await save('noplan.json', lab());
  for (const flags of [['--min', '0'], ['--require-complete']]) {
    const done = await run(['lifecycle-assess', capture, ...flags]);
    assert.equal(done.status, 2, done.stderr);
    assert.match(done.stderr, /Feature [^\n]*LAB-1[^\n]* fails --(min 0|require-complete): it has no total[^\n]*Missing: [^\n]*plan/i);
    assert.match(done.stdout, /Score: incomplete/);
    assert.equal(JSON.parse((await run(['lifecycle-assess', capture, ...flags, '--json'])).stdout).features.length, 1);
  }
  const es = await run(['lifecycle-assess', capture, '--require-complete', '--language', 'es']);
  assert.match(es.stderr, /no tiene total[^\n]*Falta: /);
  assert.equal((await run(['lifecycle-assess', capture])).status, 0);
});

test('--min and --fail-on-open act as in analyze, and any failing feature fails the command', async () => {
  const plan = await save('plan.md', '# Plan\n\n## Approach\n\nStore each booking in one table (FR-001).');
  const capture = await save('whole.json', lab());
  const base = ['lifecycle-assess', capture, '--feature', '901', '--plan-file', plan];
  const score: number = JSON.parse((await run([...base, '--json'])).stdout).features[0].assessment.summary.score;
  assert.equal(typeof score, 'number', (await run(base)).stdout);
  // The score may have decimals; the minimum is an integer.
  const met = Math.floor(score);
  assert.equal((await run([...base, '--min', String(met), '--require-complete'])).status, 0);
  const below = await run([...base, '--min', String(met + 1)]);
  assert.equal(below.status, 2);
  assert.match(below.stderr, new RegExp(`fails --min ${met + 1}: its score is ${score}/30`));
  const open = await run([...base, '--fail-on-open']);
  assert.equal(open.status, 2);
  assert.match(open.stderr, /fails --fail-on-open: 1 open decision \(/);
  const two = await save('two.json', lab([item('901', 'specification', undefined, ['903'], '# A\n\n- FR-001: The system MUST store a booking.'),
    item('903', 'task', '901', [], '- [ ] T001 Add the store (FR-001)'), item('905', 'specification', undefined, [], '# B\n\n[NEEDS CLARIFICATION: scope]')]));
  const any = await run(['lifecycle-assess', two, '--fail-on-open']);
  assert.equal(any.status, 2);
  assert.match(any.stderr, /LAB-5[^\n]*--fail-on-open/);
  assert.doesNotMatch(any.stderr, /LAB-1[^\n]*--fail-on-open/);
  const empty = await save('empty.json', lab([]));
  assert.equal((await run(['lifecycle-assess', empty, '--require-complete'])).status, 2);
  assert.equal((await run(['lifecycle-assess', empty])).status, 0);
  const written = await run(['lifecycle-assess', capture, '--require-complete', '--output', 'report.md']);
  assert.equal(written.status, 2);
  assert.match(await readFile(join(folder, 'report.md'), 'utf8'), /LAB-1/);
});

test('setup and assess of each provider work offline in both languages, and setup writes nothing', async () => {
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) for (const language of ['en', 'es']) {
    const capture = resolve('fixtures/lifecycle', `${provider}-${language}-1.1.json`);
    const before = [await readdir(folder), (await stat(capture)).mtimeMs];
    const setup = await run(['lifecycle-setup', capture, '--language', language]);
    assert.equal(setup.status, 0, setup.stderr);
    const profile = JSON.parse(setup.stdout);
    assert.deepEqual([profile.source.provider, profile.mode], [provider, 'external-only']);
    assert.match(setup.stderr, language === 'es' ? /No se escribió nada/ : /Nothing was written/);
    // The run itself leaves only the record of calls of this test.
    assert.equal((await readdir(folder)).filter(name => !name.startsWith('calls-')).length, (before[0] as string[]).filter(name => !name.startsWith('calls-')).length);
    const assessed = await run(['lifecycle-assess', capture, '--profile', await save(`p-${provider}-${language}.json`, setup.stdout), '--language', language]);
    assert.equal(assessed.status, 0, assessed.stderr);
    assert.match(assessed.stdout, language === 'es' ? /Fuente: [^\n]*cobertura de la captura: [^\n]*Antigüedad de la captura: \d+ día/ : /Source: [^\n]*coverage of the capture: [^\n]*Age of the capture: \d+ days?/);
    assert.match((await run(['lifecycle-snapshot', capture, '--language', language])).stdout, language === 'es' ? /Antigüedad de la captura: \d+ día/ : /Age of the capture: \d+ days?/);
  }
});

test('a missing type mapping is named with its count by setup, and by read', async () => {
  const capture = await save('risk.json', { ...lab(), coverage: 'partial', unread: [{ reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['902', '904'], count: 2 }] });
  const setup = await run(['lifecycle-setup', capture]);
  assert.match(setup.stderr, /2 items[^\n]*"Risk"[^]*add it to `types`/);
  assert.match((await run(['lifecycle-setup', capture, '--language', 'es'])).stderr, /2 elementos[^\n]*"Risk"[^]*añádelo a `types`/);
  const read = await run(['lifecycle-read', 'azure-devops', ...azureScope, '--area', 'Lab', '--ids', '5'], {
    ...azureRoutes, [azure + '/c9743f14-119f-4f66-95a7-18812c303e18/_apis/work/backlogconfiguration']: { body: { workItemTypeMappedStates: [] } },
    [azure + '/c9743f14-119f-4f66-95a7-18812c303e18/_apis/work/processconfiguration']: azureRoutes[azure + '/Lab/_apis/work/processconfiguration'],
    [readBatch]: { body: { value: [{ id: 5, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'Risk', 'System.Title': 'Flood', 'System.State': 'New' }, relations: [] }] } } });
  assert.equal(read.status, 0, read.stderr);
  assert.match(read.stderr, /Not read by this capture:\nNot read: type not mapped · 1 item · type "Risk"|Not read by this capture:\n[^\n]*"Risk"/);
  assert.equal(JSON.parse(read.stdout).items.length, 0);
});

test('a missing or broken capture is an error', async () => {
  for (const command of ['lifecycle-setup', 'lifecycle-assess']) {
    const done = await run([command, join(folder, 'missing.json')]);
    assert.deepEqual([done.status, done.stdout], [1, '']);
  }
  assert.equal((await run(['lifecycle-setup'])).status, 1);
});

/** The routes of a read of one work item of Azure, of a type that the read takes or not. */
const azureRead = (type: string, title: string): Routes => ({
  ...azureRoutes, [azure + '/' + guid + '/_apis/work/backlogconfiguration']: { body: { workItemTypeMappedStates: [] } },
  [azure + '/' + guid + '/_apis/work/processconfiguration']: azureRoutes[azure + '/Lab/_apis/work/processconfiguration'],
  [readBatch]: { body: { value: [{ id: 5, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': type, 'System.Title': title, 'System.State': 'New' }, relations: [] }] } },
});
const readArgs = ['lifecycle-read', 'azure-devops', ...azureScope, '--area', 'Lab', '--ids', '5'];

test('--feature gates only that feature, and without it a feature that cannot be assessed is an error', async () => {
  const capture = await save('broken.json', lab());
  const plan = await save('broken-plan.md', '# Plan\n\n## Approach\n\nStore each booking in one table (FR-001).');
  const setup = await run(['lifecycle-setup', capture]);
  const profile = await save('broken-profile.json', { ...JSON.parse(setup.stdout), features: [{ id: '901', items: ['903'] }, { id: '903' }] });
  for (const language of ['en', 'es']) {
    const one = await run(['lifecycle-assess', capture, '--profile', profile, '--feature', '901', '--plan-file', plan, '--min', '0', '--require-complete', '--language', language]);
    assert.equal(one.status, 0, one.stderr);
    assert.equal(one.stderr, '');
    const all = await run(['lifecycle-assess', capture, '--profile', profile, '--require-complete', '--language', language]);
    assert.deepEqual([all.status, all.stdout], [1, '']);
    assert.match(all.stderr, /"LAB-3"/);
  }
});

test('a token with scopes asks nothing for a request that the read refuses', async () => {
  for (const [args] of [
    [['--tenant', 'evil.example/x#', '--project', 'LAB', '--ids', '1']],
    [['--tenant', 'sandbox', '--project', 'LAB', '--ids', 'zzz']],
    [['--tenant', 'sandbox', '--project', '..', '--ids', '1']],
  ]) {
    const done = await run(['lifecycle-read', 'jira-cloud', ...args, '--scoped-token'], scopedRoutes);
    assert.deepEqual([done.status, done.stdout, done.calls], [1, '', []], args.join(' '));
    assert.match(done.stderr, /Invalid Lifecycle tenant, project or item IDs/);
  }
  // The address of the site is built only from a site name, whoever asks.
  const asked: unknown[] = [];
  const fetcher: typeof fetch = async url => { asked.push(url); return Response.json({ cloudId: guid }); };
  await assert.rejects(jiraApiBase('evil.example/x#', true, fetcher), /Invalid Lifecycle tenant/);
  await assert.rejects(jiraApiBase('evil.example/x#', false, fetcher), /Invalid Lifecycle tenant/);
  assert.deepEqual(asked, []);
});

test('a site that does not give its cloud ID is one localized error', async () => {
  for (const answer of [{ status: 404 }, { body: {} }, { body: { cloudId: '../../evil' } }, { body: 'text' }]) {
    for (const [language, said] of [['en', /The Jira site "sandbox" did not give its cloud ID/], ['es', /El sitio de Jira "sandbox" no dio su ID de nube/]] as const) {
      for (const args of [['lifecycle-read', 'jira-cloud', ...jiraScope, '--ids', '1'], ['lifecycle-list', 'jira-cloud', 'items', ...jiraScope]]) {
        const done = await run([...args, '--scoped-token', '--language', language], { [site + '/_edge/tenant_info']: answer });
        assert.deepEqual([done.status, done.stdout, done.calls.length], [1, '', 1]);
        assert.match(done.stderr, said);
        assert.equal(done.stderr.trim().split('\n').filter(line => !/criteri/.test(line)).length, 1, done.stderr);
      }
    }
  }
});

test('an unknown area names what was typed, and no text of the provider', async () => {
  const name = 'Lab \u202e\u009b31m ' + secret;
  const done = await run(['lifecycle-list', 'azure-devops', 'items', ...azureScope, '--area', 'Other'],
    { ...azureRoutes, [azure + '/_apis/projects/Lab']: { body: { id: guid, name } } });
  assert.equal(done.status, 1);
  assert.match(done.stderr, /The area "Other" is not in the project "Lab"/);
  assert.doesNotMatch(done.stderr, /[\u202e\u009b]/);
});

test('a read or a setup that holds the credential prints nothing', async () => {
  const done = await run(readArgs, azureRead('User Story', 'Token ' + secret));
  assert.deepEqual([done.status, done.stdout], [1, '']);
  assert.match(done.stderr, /held your credential/);
  const risk = await save('reflected.json', { ...lab(), coverage: 'partial', unread: [{ reason: 'type-not-mapped', type: { name: 'Risk ' + secret }, itemIds: ['902'], count: 1 }] });
  const setup = await run(['lifecycle-setup', risk]);
  assert.deepEqual([setup.status, setup.stdout], [1, '']);
  assert.match(setup.stderr, /held your credential/);
});

test('only the credentials of the selected provider are looked for', async () => {
  const others = { ...env, SPECTORQUE_GITHUB_TOKEN: 'Booking title', SPECTORQUE_JIRA_API_TOKEN: 'Booking title' };
  const done = await run(readArgs, azureRead('User Story', 'Booking title'), others);
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /Booking title/);
});

test('setup names a field that was not read, and what an old or partial capture does not say', async () => {
  const capture = lab();
  capture.items[0].fields.push({ id: 'customfield_10001', coverage: 'unknown' } as never);
  Object.assign(capture.items[0], { coverage: 'partial' });
  const missed = await run(['lifecycle-setup', await save('unread-field.json', { ...capture, coverage: 'partial' })]);
  assert.match(missed.stderr, /"customfield_10001"[^\n]*1/);
  assert.match(missed.stderr, /This capture is partial and does not say what was left out/);
  const path = resolve('fixtures/lifecycle/jira-cloud-en.json');
  const setup = await run(['lifecycle-setup', path]);
  assert.equal(setup.status, 0, setup.stderr);
  assert.match(setup.stderr, /capture is 1\.0/);
  assert.match((await run(['lifecycle-setup', path, '--language', 'es'])).stderr, /captura es 1\.0/);
});

test('a provider option on another command names the commands that take it', async () => {
  const done = await run(['lifecycle-setup', 'capture.json', '--tenant', 'sandbox']);
  assert.match(done.stderr, /require lifecycle-read, lifecycle-list or lifecycle-reconcile with --apply or --recover/);
});
