import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { sealSyncPlan } from '../src/core/lifecycle-sync-batch.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';

const STORIES = 30;
const every = Array.from({ length: STORIES }, (_, index) => String(index + 1)).join(',');
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const tooLarge = {
  en: 'The selected items exceed the 1 MB limit of a capture. Pass fewer --ids.\n',
  es: 'Los elementos seleccionados superan el límite de 1 MB de una captura. Indica menos --ids.\n',
};

/**
 * Both providers with 30 stories and no network. While FIXTURE_CHANGED is unset, descriptions are short and the criteria say
 * 30 minutes. Then each description has 40,000 characters, and this account has changed the criteria of stories 1 and 2 to 60.
 */
const provider = `
const actor = '${actor}', changed = Boolean(process.env.FIXTURE_CHANGED);
if (process.env.FIXTURE_TERMINAL) for (const stream of [process.stdin, process.stderr]) Object.defineProperty(stream, 'isTTY', { value: true });
const text = changed ? 'x'.repeat(40000) : 'A guest reserves a room.';
const edited = id => changed && id <= 2;
const criteria = id => ['FR-001: The system MUST hold a booking for ' + (edited(id) ? 60 : 30) + ' minutes.', 'The system MUST NOT charge an expired booking.'];
const doc = lines => ({ type: 'doc', version: 1, content: lines.map(line => ({ type: 'paragraph', content: [{ type: 'text', text: line }] })) });
const times = ['2026-12-17T10:00:00.000+0000', '2026-12-17T10:01:00.000+0000'];
globalThis.fetch = async (input, init) => {
  const { hostname, pathname } = new URL(String(input));
  if (init.method === 'PATCH') throw new Error('nothing is written');
  if (hostname === 'dev.azure.com') {
    if (pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
    if (pathname.includes('/_apis/projects/')) return Response.json({ id: '00000000-0000-4000-8000-000000000001', name: 'Lab' });
    if (pathname.endsWith('/processconfiguration')) return Response.json({ taskBacklog: { workItemTypes: [{ name: 'Task' }] }, requirementBacklog: { workItemTypes: [{ name: 'User Story' }] } });
    if (pathname.endsWith('/backlogconfiguration')) return Response.json({ workItemTypeMappedStates: [] });
    return Response.json({ value: JSON.parse(init.body).ids.map(id => ({ id, rev: edited(id) ? 2 : 1, relations: [], fields: { 'System.TeamProject': 'Lab',
      'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story', 'System.Title': 'Story', 'System.State': 'New', 'System.ChangedBy': { id: actor },
      'System.Description': '<p>' + text + '</p>', 'Microsoft.VSTS.Common.AcceptanceCriteria': criteria(id).map(line => '<p>' + line + '</p>').join('') } })) });
  }
  if (hostname !== 'sandbox.atlassian.net') throw new Error('blocked');
  if (pathname.endsWith('/myself')) return Response.json({ accountId: actor });
  if (pathname.endsWith('/project/LAB')) return Response.json({ id: '10' });
  const id = Number(/\\/issue\\/(\\d+)/.exec(pathname)[1]);
  const values = times.slice(0, edited(id) ? 2 : 1).map((created, index) => ({ id: 'edit-' + index, created, author: { accountId: actor }, items: [{ fieldId: 'customfield_10042' }] }));
  if (pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: values.length, isLast: true, values });
  return Response.json({ id: String(id), key: 'LAB-' + id, fields: { project: { id: '10' }, issuetype: { name: 'Story', subtask: false }, summary: 'Story',
    status: { name: 'To Do' }, updated: values.at(-1).created, issuelinks: [], description: doc([text]), customfield_10042: doc(criteria(id)) } });
};`;

const scopes = {
  'azure-devops': { args: ['--tenant', 'sandbox', '--project', 'Lab', '--area', 'Lab'], keys: '1,2', mode: 'direct' },
  'jira-cloud': { args: ['--tenant', 'sandbox', '--project', 'LAB', '--criteria-field', 'customfield_10042'], keys: 'LAB-1,LAB-2', mode: 'assisted' },
} as const;

function cli(home: string, args: string[], fixture: { changed?: boolean; terminal?: boolean } = {}) {
  return spawnSync(process.execPath, ['--import', 'tsx', '--import', 'data:text/javascript,' + encodeURIComponent(provider), 'src/cli.ts', ...args], {
    encoding: 'utf8', timeout: 30_000, maxBuffer: 4_000_000,
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, SPECTORQUE_AZURE_ACCESS_TOKEN: 'synthetic', SPECTORQUE_JIRA_EMAIL: 'operator@example.invalid',
      SPECTORQUE_JIRA_API_TOKEN: 'synthetic', ...(fixture.changed && { FIXTURE_CHANGED: '1' }), ...(fixture.terminal && { FIXTURE_TERMINAL: '1' }) },
  });
}

for (const name of ['azure-devops', 'jira-cloud'] as const) {
  const { args, keys, mode } = scopes[name];
  for (const language of ['en', 'es'] as const) {
    test(`${language} lifecycle-read ${name} --account-id says how to read a selection that does not fit`, () => {
      const run = cli(tmpdir(), ['lifecycle-read', name, ...args, '--ids', every, '--account-id', '--language', language], { changed: true });
      assert.deepEqual([run.status, run.stdout, run.stderr], [1, '', tooLarge[language]]);
    });
  }

  test(`an interrupted ${name} batch is recovered with its original files and only the IDs of its operations`, async t => {
    const home = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-limit-')));
    t.after(() => rm(home, { recursive: true, force: true }));
    const file = (path: string) => join(home, path);
    const read = cli(home, ['lifecycle-read', name, ...args, '--ids', every]);
    assert.equal(read.status, 0, read.stderr);
    await writeFile(file('baseline.json'), read.stdout);
    const raise = cli(home, ['lifecycle-round-trip', 'raise', file('baseline.json'), keys, file('raise')]);
    assert.equal(raise.status, 0, raise.stderr);

    // The batch as `--apply` runs it. The first operation is verified, and the answer to the second reading is lost.
    const baseline = parseSourceSnapshot(read.stdout);
    assert.equal(baseline.items.length, STORIES);
    const { digest: _digest, operations, ...body } = await planFieldUpdates(parseSourceProfile(await readFile(file('raise/profile.json'), 'utf8')),
      parseSourceSnapshot(await readFile(file('raise/desired.json'), 'utf8')), baseline, baseline, { accountId: actor, workspace: await realpath(process.cwd()) });
    const plan = await sealSyncPlan({ ...body, operations: operations.map(operation => ({ ...operation, mode })) });
    const journalDirectory = file('.local/state/spectorque/lifecycle-receipts');
    await mkdir(journalDirectory, { recursive: true, mode: 0o700 });
    let readings = 0;
    const interrupted = await executeSyncBatch({ journalDirectory, plan, selection: undefined, confirm: async () => true, readCurrentPlan: async () => plan,
      canProceed: async () => true, apply: async () => {}, awaitManualAction: async () => {},
      verify: async () => { if (readings++) throw new Error('connection lost'); return true; } });
    assert.deepEqual(interrupted?.operations.map(operation => operation.outcome), ['verified', 'uncertain']);

    const reconcile = (ids: string, action: string) => cli(home, ['lifecycle-reconcile', file('raise/desired.json'), file('baseline.json'), '--profile', file('raise/profile.json'),
      '--base-snapshot', file('baseline.json'), '--plan-for', actor, ...args, '--ids', ids, action], { changed: true, terminal: true });
    const journal = () => readFile(join(journalDirectory, interrupted!.batchDigest + '.jsonl'), 'utf8');
    const before = await journal();
    // The descriptions have grown since the capture, so the original selection no longer fits.
    for (const action of ['--apply', '--recover']) {
      const run = reconcile(every, action);
      assert.deepEqual([run.status, run.stdout, run.stderr], [1, '', tooLarge.en], action);
    }
    assert.equal(await journal(), before);
    // To apply, fewer IDs are not enough: the plan belongs to the capture that was reviewed.
    const other = reconcile('1,2', '--apply');
    assert.equal(other.status, 1);
    assert.match(other.stderr, /Provider snapshot changed\. Capture it again/);

    const outcomes = (run: ReturnType<typeof cli>) => {
      const result = JSON.parse(run.stdout) as { complete: boolean; operations: Array<{ outcome: string }> };
      return [run.status, result.complete, result.operations.map(operation => operation.outcome)];
    };
    // An operation whose ID is left out cannot be confirmed.
    assert.deepEqual(outcomes(reconcile('1', '--recover')), [2, false, ['verified', 'uncertain']]);
    assert.deepEqual(outcomes(reconcile('1,2', '--recover')), [0, true, ['verified', 'verified']]);
  });
}
