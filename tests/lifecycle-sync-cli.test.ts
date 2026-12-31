import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const account = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const booking = {
  en: { html: '<p>FR-001: The system MUST hold a booking for 30 minutes.</p><p>The system MUST NOT charge an expired booking.</p>',
    lost: ' NOT', prohibition: 'The system MUST NOT charge', obligation: 'The system MUST charge', accept: 'accept', cancelled: /Batch cancelled\. Nothing was written\./ },
  es: { html: '<p>RF-001: El sistema DEBE mantener una reserva durante 30 minutos.</p><p>El sistema NO DEBE cobrar una reserva caducada.</p>',
    lost: ' NO', prohibition: 'El sistema NO DEBE cobrar', obligation: 'El sistema DEBE cobrar', accept: 'aceptar', cancelled: /Lote cancelado\. No se ha escrito nada\./ },
} as const;

async function lab(t: TestContext, ids: string, language: keyof typeof booking = 'en') {
  const { html, lost } = booking[language];
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-sync-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const state = join(directory, 'state.json');
  await writeFile(state, JSON.stringify({ html, revision: 7, writes: 0 }));
  /** Runs the CLI and gives the next answer whenever a question is waiting. */
  const cli = (args: string[], answer?: (shown: string, asked: number) => string | undefined) => new Promise<{ code: number | null; out: string; err: string }>((done, fail) => {
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), '--import', pathToFileURL(resolve('tests/fixtures/lifecycle-sync-lab.mjs')).href,
      resolve('src/cli.ts'), ...args, '--tenant', 'sandbox', '--project', 'Lab', '--area', 'Lab', '--ids', ids].slice(0, answer || args[0] === 'lifecycle-read' ? undefined : -8),
    { cwd: directory, timeout: 60_000, env: { ...process.env, HOME: directory, USERPROFILE: directory, LAB_STATE: state,
      AZURE_DEVOPS_PAT: 'mock', SPECTORQUE_AZURE_ACCESS_TOKEN: '', NODE_TEST_CONTEXT: '' } });
    let [out, err, asked, seen] = ['', '', 0, 0];
    child.on('error', fail);
    child.stdout.on('data', chunk => { out += String(chunk); });
    child.stderr.on('data', chunk => {
      err += String(chunk);
      if (!answer || !/(?:whole batch|todo el lote|its digest): /.test(err.slice(seen))) return;
      seen = err.length;
      const reply = answer(err, asked++);
      // No reply closes standard input, as Ctrl+D does.
      if (reply === undefined) child.stdin.end();
      else child.stdin.write(reply + '\n');
    });
    child.on('close', code => done({ code, out, err }));
  });
  const read = async (file: string) => {
    const result = await cli(['lifecycle-read', 'azure-devops', '--language', language]);
    assert.equal(result.code, 0, result.err);
    await writeFile(join(directory, file), result.out);
    return result;
  };
  const capture = await read('base.json');
  const base = JSON.parse(capture.out);
  const items = base.items.map((item: { fields: { id: string; evidence?: { original: string } }[] }) => ({ ...item, fields: item.fields.filter(field => field.id === criteria)
    .map(field => ({ ...field, evidence: { ...field.evidence, original: html.replace('30', '60').replace(lost, '') } })) }));
  await writeFile(join(directory, 'desired.json'), JSON.stringify({ ...base, mode: 'hybrid', items }));
  await writeFile(join(directory, 'profile.json'), JSON.stringify({ schemaVersion: '1.0', mode: 'hybrid', source: base.source, scope: base.scope,
    fields: [{ itemKind: 'requirement', fieldId: criteria, role: 'criteria' }], bindings: base.items.map((item: { id: string }) => ({ itemId: item.id })) }));
  const reconcile = ['lifecycle-reconcile', 'desired.json', 'base.json', '--profile', 'profile.json', '--base-snapshot', 'base.json', '--plan-for', account];
  const stored = async () => JSON.parse(await readFile(state, 'utf8')) as { html: string; writes: number };
  return { cli, reconcile, read, directory, stored, writes: async () => (await stored()).writes };
}
const lastDigest = (shown: string) => [...shown.matchAll(/"digest": "([0-9a-f]{64})"/g)].at(-1)![1];

for (const language of ['en', 'es'] as const) {
  test(language + ': --apply writes only after every acknowledgement and the digest', async t => {
    const { cli, reconcile, writes } = await lab(t, '4', language);
    const { prohibition, obligation, accept, cancelled } = booking[language];
    // What approved a batch in 0.6.0.
    const digestOnly = await cli([...reconcile, '--apply'], lastDigest);
    assert.deepEqual(JSON.parse(digestOnly.out), { outcome: 'declined' });
    assert.match(digestOnly.err, cancelled);
    assert.equal(await writes(), 0);
    const accepted = await cli([...reconcile, '--apply'], (shown, asked) => asked < 2 ? `${accept} ${asked + 1}` : lastDigest(shown));
    assert.equal((JSON.parse(accepted.out) as { complete: boolean }).complete, true, accepted.err);
    // The lost prohibition is one of the two changes that were asked about.
    assert.match(accepted.err, new RegExp(`- "[^"\\n]*${prohibition}[^\\n]*\\n\\s+\\+ "[^"\\n]*${obligation}`));
    assert.equal(await writes(), 1);
  });
}

test('closed standard input writes nothing, at any question', async t => {
  const { cli, reconcile, writes, directory } = await lab(t, '4');
  for (const questions of [0, 1, 2]) {
    const closed = await cli([...reconcile, '--apply'], (_shown, asked) => asked < questions ? `accept ${asked + 1}` : undefined);
    // It was asked that far, and no batch is reported. The exit code is 0 today, so it is not asserted.
    assert.equal(closed.err.match(/(?:whole batch|its digest): /g)?.length, questions + 1, closed.err);
    assert.equal(closed.out, '');
    assert.equal(await writes(), 0);
    assert.deepEqual(await readdir(join(directory, '.local', 'state', 'spectorque', 'lifecycle-receipts')), []);
  }
});

for (const language of ['en', 'es'] as const) {
  test(language + ': the simulated round trip raises and restores the exact text with one acknowledgement each', async t => {
    const { cli, read, directory, stored } = await lab(t, '4', language);
    const { html, accept } = booking[language];
    const apply = async (phase: 'raise' | 'restore', from: string) => {
      const prepared = await cli(['lifecycle-round-trip', phase, 'base.json', '4', phase, ...(phase === 'restore' ? [from] : [])]);
      assert.equal(prepared.code, 0, prepared.err);
      const answers: string[] = [];
      const applied = await cli(['lifecycle-reconcile', `${phase}/desired.json`, from, '--profile', `${phase}/profile.json`,
        '--base-snapshot', from, '--plan-for', account, '--apply'], (shown, asked) => {
        const answer = asked ? lastDigest(shown) : `${accept} 1`;
        answers.push(answer);
        return answer;
      });
      assert.equal((JSON.parse(applied.out) as { complete: boolean }).complete, true, applied.err);
      // One acknowledgement and then the digest.
      assert.equal(answers.length, 2);
    };
    const criterion = async (file: string) => (JSON.parse(await readFile(join(directory, file), 'utf8')) as
      { items: { fields: { id: string; evidence: { original: string } }[] }[] }).items[0].fields.find(field => field.id === criteria)!.evidence.original;
    await apply('raise', 'base.json');
    await read('observed.json');
    assert.equal(await criterion('observed.json'), html.replace('30', '60'));
    await apply('restore', 'observed.json');
    await read('restored.json');
    assert.equal(await criterion('restored.json'), await criterion('base.json'));
    assert.deepEqual([(await stored()).html, (await stored()).writes], [html, 2]);
  });
}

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
