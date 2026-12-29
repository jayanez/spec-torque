import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

/** A copy of the fixtures, and a CLI entry that runs the sources so no build is needed. */
async function lab(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-replay-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtures = join(root, 'lifecycle');
  await cp('fixtures/lifecycle', fixtures, { recursive: true });
  const cli = join(root, 'cli.mjs');
  await writeFile(cli, `import { register } from ${JSON.stringify(import.meta.resolve('tsx/esm/api'))};\n` +
    `register();\nawait import(${JSON.stringify(pathToFileURL(resolve('src/cli.ts')).href)});\n`);
  const replay = (env: NodeJS.ProcessEnv = {}) => promisify(execFile)(process.execPath, [join(fixtures, 'replay.mjs'), cli],
    { env: { ...process.env, ...env } });
  /** Edit one fixture and, unless told otherwise, record its new checksum. */
  const edit = async (name: string, from: string, to: string, resum = true) => {
    const path = join(fixtures, name);
    const before = await readFile(path, 'utf8');
    assert.ok(before.includes(from));
    const after = before.replace(from, to);
    await writeFile(path, after);
    if (!resum) return;
    const hash = (text: string) => createHash('sha256').update(text).digest('hex');
    const sums = await readFile(join(fixtures, 'SHA256SUMS'), 'utf8');
    assert.ok(sums.includes(hash(before)));
    await writeFile(join(fixtures, 'SHA256SUMS'), sums.replace(hash(before), hash(after)));
  };
  return { root, replay, edit };
}

test('the replay reads the Git fixture for every provider, storage mode and language', async t => {
  const { replay } = await lab(t);
  const lines = (await replay()).stdout.trim().split('\n');
  assert.deepEqual(lines, ['azure-devops', 'jira-cloud', 'github-projects'].flatMap(provider => ['en', 'es'].map(language =>
    `${provider} ${language} external-only: inspected; hybrid from Git: external-change, unobserved-predecessor`)));
});

test('the replay fails on a changed Git file, and on changed Git content with a matching checksum', async t => {
  const spec = 'git/en/specs/booking/spec.md';
  const unrecorded = await lab(t);
  await unrecorded.edit(spec, '30 minutes', '45 minutes', false);
  await assert.rejects(unrecorded.replay(), /Checksum mismatch: git\/en\/specs\/booking\/spec\.md/);
  const rule = await lab(t);
  await rule.edit(spec, 'MUST NOT', 'MUST');
  await assert.rejects(rule.replay(), /Git criteria differ from the baseline/);
  const design = await lab(t);
  await design.edit('git/es/specs/booking/plan.md', 'consume facturación', 'consume contabilidad');
  await assert.rejects(design.replay(), /Git design differs from the provider design/);
  const billing = await lab(t);
  await billing.edit(spec, 'MUST reconcile', 'MAY reconcile');
  await assert.rejects(billing.replay(), /Git billing or dependency differs from the reference/);
  const task = await lab(t);
  await task.edit('git/en/specs/booking/tasks.md', 'is excluded', 'is included');
  await assert.rejects(task.replay(), /Git task differs from the reference/);
});

test('the replay ignores a personal Git ignore and attributes file', async t => {
  const { root, replay } = await lab(t);
  const config = join(root, 'xdg');
  await mkdir(join(config, 'git'), { recursive: true });
  await writeFile(join(config, 'git', 'ignore'), '*.md\nspecs/\n');
  await writeFile(join(config, 'git', 'attributes'), '*.md text eol=crlf working-tree-encoding=UTF-16\n');
  assert.equal((await replay({ XDG_CONFIG_HOME: config })).stdout.trim().split('\n').length, 6);
});
