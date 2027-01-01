import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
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

/** The connection of each provider: the arguments of the CLI and the field that holds the criteria. */
const providers = {
  'azure-devops': { args: ['--project', 'Lab', '--area', 'Lab'], field: criteria },
  'jira-cloud': { args: ['--project', 'LAB', '--criteria-field', 'customfield_10042'], field: 'customfield_10042' },
} as const;
const questionsShown = /(?:whole batch|todo el lote|its digest|reread the issue): /g;

async function lab(t: TestContext, ids: string, language: keyof typeof booking = 'en', provider: keyof typeof providers = 'azure-devops') {
  const { html, lost } = booking[language];
  const { field } = providers[provider];
  const adf = JSON.stringify({ type: 'doc', version: 1, content: [...html.matchAll(/<p>(.*?)<\/p>/g)]
    .map(([, text]) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) });
  const stored_ = provider === 'jira-cloud' ? adf : html;
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-sync-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const state = join(directory, 'state.json');
  await writeFile(state, JSON.stringify({ html: stored_, revision: 7, writes: 0 }));
  /** Runs the CLI and gives the next answer whenever a question is waiting. */
  const cli = (args: string[], answer?: (shown: string, asked: number) => string | undefined, closed = false) => new Promise<{ code: number | null; out: string; err: string }>((done, fail) => {
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), '--import', pathToFileURL(resolve('tests/fixtures/lifecycle-sync-lab.mjs')).href,
      resolve('src/cli.ts'), ...args,
      ...(answer || args[0] === 'lifecycle-read' ? ['--tenant', 'sandbox', ...providers[provider].args, '--ids', ids] : [])],
    { cwd: directory, timeout: 60_000, env: { ...process.env, HOME: directory, USERPROFILE: directory, LAB_STATE: state,
      AZURE_DEVOPS_PAT: 'mock', SPECTORQUE_AZURE_ACCESS_TOKEN: '', SPECTORQUE_JIRA_EMAIL: 'mock@example.com',
      SPECTORQUE_JIRA_API_TOKEN: 'mock', NODE_TEST_CONTEXT: '' } });
    if (closed) child.stdin.end();
    let [out, err, asked, seen] = ['', '', 0, 0];
    child.on('error', fail);
    child.stdout.on('data', chunk => { out += String(chunk); });
    child.stderr.on('data', chunk => {
      err += String(chunk);
      if (!answer || !err.slice(seen).match(questionsShown)) return;
      seen = err.length;
      const reply = answer(err, asked++);
      // No reply closes standard input, as Ctrl+D does.
      if (reply === undefined) child.stdin.end();
      // After Ctrl+C or Ctrl+D nothing else is typed. The pipe is closed because, unlike a terminal, it keeps the process alive.
      else if (reply === '\u0003' || reply === '\u0004') child.stdin.end(reply);
      else child.stdin.write(reply + '\n');
    });
    child.on('close', code => done({ code, out, err }));
  });
  const read = async (file: string) => {
    const result = await cli(['lifecycle-read', provider, '--language', language]);
    assert.equal(result.code, 0, result.err);
    await writeFile(join(directory, file), result.out);
    return result;
  };
  const capture = await read('base.json');
  const base = JSON.parse(capture.out);
  const items = base.items.map((item: { fields: { id: string; evidence?: { original: string } }[] }) => ({ ...item, fields: item.fields.filter(entry => entry.id === field)
    .map(entry => ({ ...entry, evidence: { ...entry.evidence, original: stored_.replace('30 min', '60 min').replace(lost, '') } })) }));
  await writeFile(join(directory, 'desired.json'), JSON.stringify({ ...base, mode: 'hybrid', items }));
  await writeFile(join(directory, 'profile.json'), JSON.stringify({ schemaVersion: '1.0', mode: 'hybrid', source: base.source, scope: base.scope,
    fields: [{ itemKind: 'requirement', fieldId: field, role: 'criteria' }], bindings: base.items.map((item: { id: string }) => ({ itemId: item.id })) }));
  const reconcile = ['lifecycle-reconcile', 'desired.json', 'base.json', '--profile', 'profile.json', '--base-snapshot', 'base.json', '--plan-for', account];
  const stored = async () => JSON.parse(await readFile(state, 'utf8')) as { html: string; writes: number };
  /** The person saves the desired criteria in Jira while the command waits. */
  const save = () => {
    const desired = JSON.parse(readFileSync(join(directory, 'desired.json'), 'utf8'));
    writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), saved: desired.items[0].fields[0].evidence.original }));
  };
  return { cli, reconcile, read, save, directory, stored, writes: async () => (await stored()).writes };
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

test('--apply rereads a type that only the profile maps, and refuses it without the mapping', async t => {
  const { cli, reconcile, directory, stored, writes } = await lab(t, '4');
  const [state, profilePath, desiredPath] = ['state.json', 'profile.json', 'desired.json'].map(name => join(directory, name));
  await writeFile(state, JSON.stringify({ ...await stored(), type: 'Riesgo' }));
  const plain = await readFile(profilePath, 'utf8');
  const mapped = JSON.stringify({ ...JSON.parse(plain), schemaVersion: '1.1', types: [{ type: { name: 'Riesgo' }, kind: 'requirement' }] });
  await writeFile(profilePath, mapped);
  const capture = await cli(['lifecycle-read', 'azure-devops', '--profile', 'profile.json']);
  assert.equal(capture.code, 0, capture.err);
  await writeFile(join(directory, 'base.json'), capture.out);
  const base = JSON.parse(capture.out);
  const [{ fields }] = JSON.parse(await readFile(desiredPath, 'utf8')).items;
  await writeFile(desiredPath, JSON.stringify({ ...base, mode: 'hybrid', items: [{ ...base.items[0], fields }] }));
  const answer = (shown: string, asked: number) => asked < 2 ? `accept ${asked + 1}` : lastDigest(shown);
  await writeFile(profilePath, plain);
  const refused = await cli([...reconcile, '--apply'], answer);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /Provider snapshot changed/);
  assert.equal(await writes(), 0);
  await writeFile(profilePath, mapped);
  const applied = await cli([...reconcile, '--apply'], answer);
  assert.equal(applied.code, 0, applied.err);
  assert.equal((JSON.parse(applied.out) as { complete: boolean }).complete, true);
  assert.equal(await writes(), 1);
});

const receipts = (directory: string) => readdir(join(directory, '.local', 'state', 'spectorque', 'lifecycle-receipts'));

for (const language of ['en', 'es'] as const) {
  test(language + ': closed standard input cancels at every question like any other answer', async t => {
    const { cli, reconcile, writes, directory } = await lab(t, '4', language);
    const { accept, cancelled } = booking[language];
    const run = async (questions: number, last: string | undefined, closed = false) => {
      const result = await cli([...reconcile, '--apply'], (_shown, asked) => asked < questions ? `${accept} ${asked + 1}` : last, closed);
      assert.equal(result.code, 2, result.err);
      assert.match(result.err, cancelled);
      assert.deepEqual(JSON.parse(result.out), { outcome: 'declined' });
      assert.equal(await writes(), 0);
      assert.deepEqual(await receipts(directory), []);
      return result;
    };
    // Closed before the first question, then each of the three (two changes and the digest) gets no more input, a typed
    // refusal or Ctrl+D.
    await run(0, undefined, true);
    for (const questions of [0, 1, 2]) {
      for (const last of [undefined, 'no', '\u0004']) {
        const { err } = await run(questions, last);
        assert.equal(err.match(questionsShown)?.length, questions + 1, err);
      }
    }
  });
}

test('Ctrl+C at a question still aborts the command', async t => {
  const { cli, reconcile, writes, directory } = await lab(t, '4');
  for (const questions of [0, 2]) {
    const result = await cli([...reconcile, '--apply'], (_shown, asked) => asked < questions ? `accept ${asked + 1}` : '\u0003');
    assert.deepEqual([result.code, result.out], [1, ''], result.err);
    assert.match(result.err, /Aborted with Ctrl\+C/);
    assert.doesNotMatch(result.err, /Batch cancelled/);
    assert.equal(await writes(), 0);
    assert.deepEqual(await receipts(directory), []);
  }
});

// The batch has started by then, so its receipt stays and the field is read back, as after Ctrl+C.
test('closed standard input at the manual Jira step is an interruption, not a success', async t => {
  for (const last of [undefined, '\u0004', '\u0003']) {
    const { cli, reconcile, directory } = await lab(t, '4', 'en', 'jira-cloud');
    const result = await cli([...reconcile, '--apply'], (shown, asked) => asked < 2 ? `accept ${asked + 1}` : asked === 2 ? lastDigest(shown) : last);
    assert.match(result.err, /Press Enter to reread the issue: /);
    assert.equal(result.code, 2, result.err);
    const report = JSON.parse(result.out) as { complete: boolean; operations: { outcome: string }[] };
    assert.deepEqual([report.complete, report.operations.map(entry => entry.outcome)], [false, ['uncertain']]);
    // One receipt and no leftover recovery lock.
    assert.match((await receipts(directory)).join(), /^[0-9a-f]{64}\.jsonl$/);
  }
});

test('input that ends at the manual Jira step still verifies an edit that was saved', async t => {
  const { cli, reconcile, save } = await lab(t, '4', 'en', 'jira-cloud');
  const result = await cli([...reconcile, '--apply'], (shown, asked) => {
    if (asked < 2) return `accept ${asked + 1}`;
    if (asked === 2) return lastDigest(shown);
    save();
    return undefined;
  });
  assert.equal(result.code, 0, result.err);
  const report = JSON.parse(result.out) as { complete: boolean; operations: { outcome: string }[] };
  assert.deepEqual([report.complete, report.operations.map(entry => entry.outcome)], [true, ['verified']]);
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

test('--apply and --recover of a Jira plan are refused without --criteria-field, and say so', async t => {
  const { cli, reconcile, writes } = await lab(t, '4', 'en', 'jira-cloud');
  for (const mode of ['--apply', '--recover']) {
    const refused = await cli([...reconcile, mode, '--tenant', 'sandbox', '--project', 'LAB', '--ids', '4']);
    assert.equal(refused.code, 1, refused.err);
    assert.match(refused.err, /A Jira write needs the acceptance criteria field\. Add --criteria-field/);
  }
  assert.equal(await writes(), 0);
});

test('--apply needs exactly one scope, --area for an Azure plan', async t => {
  const { cli, reconcile, writes } = await lab(t, '4');
  const connection = ['--apply', '--tenant', 'sandbox', '--project', 'Lab', '--ids', '4'];
  for (const scope of [[], ['--area', 'Lab', '--criteria-field', 'customfield_10042']]) {
    const refused = await cli([...reconcile, ...connection, ...scope]);
    assert.equal(refused.code, 1, refused.err);
    assert.match(refused.err, /Applying a Lifecycle plan requires/);
  }
  assert.equal(await writes(), 0);
});
