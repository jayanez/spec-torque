import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const account = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const html = '<p>The system MUST hold a booking for 30 minutes.</p><p>The system MUST NOT charge an expired booking.</p>';

async function lab(t: TestContext, ids: string) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-sync-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const state = join(directory, 'state.json');
  await writeFile(state, JSON.stringify({ html, revision: 7, writes: 0 }));
  /** Runs the CLI and gives the next answer whenever a question is waiting. */
  const cli = (args: string[], answer?: (shown: string, asked: number) => string) => new Promise<{ code: number | null; out: string; err: string }>((done, fail) => {
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), '--import', pathToFileURL(resolve('tests/fixtures/lifecycle-sync-lab.mjs')).href,
      resolve('src/cli.ts'), ...args, '--tenant', 'sandbox', '--project', 'Lab', '--area', 'Lab', '--ids', ids].slice(0, answer || args[0] === 'lifecycle-read' ? undefined : -8),
    { cwd: directory, timeout: 60_000, env: { ...process.env, HOME: directory, USERPROFILE: directory, LAB_STATE: state,
      AZURE_DEVOPS_PAT: 'mock', SPECTORQUE_AZURE_ACCESS_TOKEN: '', NODE_TEST_CONTEXT: '' } });
    let [out, err, asked, seen] = ['', '', 0, 0];
    child.on('error', fail);
    child.stdout.on('data', chunk => { out += String(chunk); });
    child.stderr.on('data', chunk => {
      err += String(chunk);
      if (!answer || !/(?:whole batch|its digest): /.test(err.slice(seen))) return;
      seen = err.length;
      child.stdin.write(answer(err, asked++) + '\n');
    });
    child.on('close', code => done({ code, out, err }));
  });
  const capture = await cli(['lifecycle-read', 'azure-devops']);
  assert.equal(capture.code, 0, capture.err);
  const base = JSON.parse(capture.out);
  const items = base.items.map((item: { fields: { id: string; evidence?: { original: string } }[] }) => ({ ...item, fields: item.fields.filter(field => field.id === criteria)
    .map(field => ({ ...field, evidence: { ...field.evidence, original: html.replace('30', '60').replace(' NOT', '') } })) }));
  await writeFile(join(directory, 'base.json'), capture.out);
  await writeFile(join(directory, 'desired.json'), JSON.stringify({ ...base, mode: 'hybrid', items }));
  await writeFile(join(directory, 'profile.json'), JSON.stringify({ schemaVersion: '1.0', mode: 'hybrid', source: base.source, scope: base.scope,
    fields: [{ itemKind: 'requirement', fieldId: criteria, role: 'criteria' }], bindings: base.items.map((item: { id: string }) => ({ itemId: item.id })) }));
  const reconcile = ['lifecycle-reconcile', 'desired.json', 'base.json', '--profile', 'profile.json', '--base-snapshot', 'base.json', '--plan-for', account];
  return { cli, reconcile, writes: async () => (JSON.parse(await readFile(state, 'utf8')) as { writes: number }).writes };
}
const lastDigest = (shown: string) => [...shown.matchAll(/"digest": "([0-9a-f]{64})"/g)].at(-1)![1];

test('--apply writes only after every acknowledgement and the digest', async t => {
  const { cli, reconcile, writes } = await lab(t, '4');
  // What approved a batch in 0.6.0.
  const digestOnly = await cli([...reconcile, '--apply'], lastDigest);
  assert.deepEqual(JSON.parse(digestOnly.out), { outcome: 'declined' });
  assert.match(digestOnly.err, /Batch cancelled\. Nothing was written\./);
  assert.equal(await writes(), 0);
  const accepted = await cli([...reconcile, '--apply'], (shown, asked) => asked < 2 ? `accept ${asked + 1}` : lastDigest(shown));
  assert.equal((JSON.parse(accepted.out) as { complete: boolean }).complete, true, accepted.err);
  assert.equal(await writes(), 1);
});

test('the preview lists what --apply will ask about on stderr and leaves the plan alone on stdout', async t => {
  const { cli, reconcile, writes } = await lab(t, '4,5');
  const all = await cli(reconcile);
  assert.deepEqual(all.err.match(/^\d+\. "\d"/gm), ['1. "4"', '2. "4"', '3. "5"', '4. "5"']);
  const plan = JSON.parse(all.out) as { digest: string; operations: { id: string }[] };
  assert.deepEqual(Object.keys(plan), ['schemaVersion', 'source', 'scope', 'accountId', 'workspace', 'mappingRevision', 'revisions', 'blockers', 'operations', 'digest']);
  const selected = ['--select-operation', plan.operations[1].id];
  const some = await cli([...reconcile, ...selected]);
  const listed = some.err.slice(some.err.indexOf('This batch'));
  assert.deepEqual(listed.match(/^\d+\. "\d"/gm), ['1. "5"', '2. "5"']);
  const batch = JSON.parse(some.out) as { plan: unknown; batch: { operations: unknown[] } };
  assert.deepEqual([batch.plan, batch.batch.operations.length], [plan, 1]);
  // The same text, with a question after each entry.
  const asked = await cli([...reconcile, ...selected, '--apply'], (_shown, index) => index ? 'no' : 'accept 1');
  for (const entry of listed.trim().split('\n\n').slice(1)) assert.ok(asked.err.includes(entry), entry);
  assert.equal(await writes(), 0);
});
