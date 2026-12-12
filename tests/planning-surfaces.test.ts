import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { statusReportSchema } from '../src/node/schemas.js';
import { startServer } from '../src/node/server.js';
import { readPlanning } from '../src/node/planning.js';

const exec = promisify(execFile);
const cli = (cwd: string, ...args: string[]) =>
  exec(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), ...args], { cwd });
/** The exit code and stderr of a failing run. */
const failure = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (e) {
    return { code: (e as { code: number }).code, stderr: String((e as { stderr: string }).stderr) };
  }
  throw new Error('expected the command to fail');
};

async function project(files: Record<string, string>, git = false) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-cli-planning-'));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  if (git) {
    const run = (...args: string[]) => execFileSync('git', args, { cwd: root });
    run('init', '-q');
    run('add', '.');
    run('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base');
  }
  return root;
}

test('CLI planning reports print JSON that meets the contract, or text in English and Spanish', async (t) => {
  const root = await project({ 'a/spec.md': 'Status: planned', 'b/spec.md': 'Depends on: a' });
  t.after(() => rm(root, { recursive: true, force: true }));
  const json = statusReportSchema.parse(JSON.parse((await cli(root, 'status', root, '--json')).stdout));
  assert.deepEqual(
    json.units.map((u) => u.id + ':' + u.review),
    ['a:unknown', 'b:blocked'],
  );
  assert.match((await cli(root, 'roadmap', root)).stdout, /^Document status · /);
  assert.match((await cli(root, 'roadmap', root, '--language', 'es')).stdout, /^Estado documental · [^]*depende de → a/m);
});

test('CLI planning exits 2 when no report can be produced, and 1 for a misused option', async (t) => {
  const root = await project({ 'a/spec.md': '# A' });
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await failure(cli(root, 'impact', root)), { code: 2, stderr: 'impact requires --base <revision>.\n' });
  const missing = await failure(cli(root, 'status', root, '--issues'));
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /Expected a local issues\.json/);
  const misused = await failure(cli(root, 'analyze', root, '--issues'));
  assert.equal(misused.code, 1);
  assert.match(misused.stderr, /--issues is only available for planning reports/);
});

test('CLI planning without a folder reads the git work tree focused on the current folder, and impact accepts --changed', async (t) => {
  const root = await project({ 'a/spec.md': 'FR-001: The system MUST wait 1 second.', 'b/spec.md': 'Depends on: a', 'c/spec.md': '# C' }, true);
  t.after(() => rm(root, { recursive: true, force: true }));
  const focused = JSON.parse((await cli(join(root, 'b'), 'status', '--json')).stdout);
  assert.deepEqual(
    focused.units.map((u: { id: string }) => u.id),
    ['b'],
  );
  await writeFile(join(root, 'a/spec.md'), 'FR-001: The system MUST wait 2 seconds.');
  const impact = statusReportSchema.parse(JSON.parse((await cli(root, 'impact', '--changed', '--base', 'HEAD', '--json')).stdout));
  assert.deepEqual(
    impact.units.map((u) => u.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    impact.affected.map((a) => a.id + (a.via ? '<' + a.via : '')),
    ['a', 'b<a'],
  );
});

test('the workbench server returns the same report as readPlanning and the same scope rules', async (t) => {
  const root = await project({ 'a/spec.md': 'FR-001: The system MUST wait 1 second.', 'b/spec.md': 'Depends on: a' }, true);
  const { server, url, token } = await startServer(root, 0);
  t.after(async () => {
    server.close();
    await rm(root, { recursive: true, force: true });
  });
  const get = async (query: string) => {
    const response = await fetch(`${url}/api/planning?${query}`, { headers: { 'X-SpecTorque-Token': token } });
    return { status: response.status, body: (await response.json()) as { error?: string } };
  };
  const status = await get('view=status');
  assert.equal(status.status, 200);
  assert.deepEqual(statusReportSchema.parse(status.body), statusReportSchema.parse(JSON.parse(JSON.stringify(await readPlanning(root, 'status')))));
  assert.deepEqual(await get('view=everything'), { status: 400, body: { error: 'Unknown view.' } });
  assert.equal((await get('view=status&feature=a&changed=1')).status, 400);
  // Impact over the changed scope starts from the changes since the base and finds dependants, as the CLI and MCP do.
  await writeFile(join(root, 'a/spec.md'), 'FR-001: The system MUST wait 2 seconds.');
  const impact = await get('view=impact&changed=1');
  assert.equal(impact.status, 200, JSON.stringify(impact.body));
  assert.deepEqual(
    statusReportSchema.parse(impact.body).units.map((u) => u.id),
    ['a', 'b'],
  );
  const response = await fetch(`${url}/api/planning?view=status`);
  assert.equal(response.status, 403, 'a request without the session token is refused');
});
