import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { bindingMismatch, hostWorkspaces, SANDBOX_STATE_CAPABILITY } from '../integrations/codex/binding-guard.js';

const execFileAsync = promisify(execFile);
const sandbox = (cwd: string) => ({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: pathToFileURL(cwd).href, permissionProfile: { type: 'managed' } } });
const turn = (...workspaces: string[]) => ({ 'x-codex-turn-metadata': { workspaces: Object.fromEntries(workspaces.map(path => [path, {}])) } });

async function fixture() {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-binding-')));
  const git = (cwd: string, ...args: string[]) => execFileAsync('git', ['-c', 'protocol.file.allow=always', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
  const main = join(base, 'main');
  const sibling = join(base, 'sibling');
  const nested = join(main, 'nested-worktree');
  const plain = join(base, 'plain');
  await mkdir(join(main, 'specs', '001-a'), { recursive: true });
  await mkdir(plain);
  await writeFile(join(main, 'specs', '001-a', 'spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n');
  await git(main, 'init', '-q');
  await git(main, 'add', '-A');
  await git(main, 'commit', '-qm', 'base');
  await git(main, 'worktree', 'add', '-q', '--detach', sibling);
  await git(main, 'worktree', 'add', '-q', '--detach', nested);
  // A sibling worktree with a feature the bound checkout lacks, so what a viewer reads says which tree it is.
  await mkdir(join(sibling, 'specs', '002-b'), { recursive: true });
  await writeFile(join(sibling, 'specs', '002-b', 'spec.md'), '# Other\n\n- FR-001: The system MUST be slow.\n');
  // A submodule of the bound checkout, and a repository of its own inside a plain folder.
  const library = join(base, 'library');
  await mkdir(library);
  await writeFile(join(library, 'README.md'), 'library\n');
  await git(library, 'init', '-q');
  await git(library, 'add', '-A');
  await git(library, 'commit', '-qm', 'base');
  await git(main, 'submodule', 'add', '-q', library, 'vendor');
  return { base, main, sibling, nested, plain, submodule: join(main, 'vendor'), remove: () => rm(base, { recursive: true, force: true }) };
}

test('the host working directories come from the sandbox state and the turn metadata, and nothing else', () => {
  assert.deepEqual(hostWorkspaces(undefined), []);
  assert.deepEqual(hostWorkspaces({ unrelated: { sandboxCwd: '/x' } }), []);
  const dir = resolve('/tmp/spectorque-host');
  assert.deepEqual(hostWorkspaces(sandbox(dir)), [dir]);
  assert.deepEqual(hostWorkspaces({ ...sandbox(dir), ...turn(dir, resolve('/tmp/other')) }), [dir, resolve('/tmp/other')]);
  // A URI for another host, a relative path or a value that is not a string cannot name a local directory.
  assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: 'file://elsewhere/home/user/project' } }), []);
  // A network share or device path is never resolved: that would contact a host chosen by the metadata.
  for (const share of ['file:////server/share/x', '\\\\server\\share\\x', '//server/share/x', '\\\\?\\C:\\x', 'file://server/share/x']) {
    assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: share } }), [], share);
  }
  assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: pathToFileURL(dir).href.replace('file://', 'file://localhost') } }), [dir]);
  assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: 'x'.repeat(4097) } }), []);
  assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: 'relative/path' } }), []);
  assert.deepEqual(hostWorkspaces({ [SANDBOX_STATE_CAPABILITY]: { sandboxCwd: 7 } }), []);
  assert.deepEqual(hostWorkspaces({ 'x-codex-turn-metadata': { workspaces: ['/a'] } }), []);
  assert.deepEqual(hostWorkspaces({ 'x-codex-turn-metadata': { workspaces: { relative: {} } } }), []);
  // Bounded: an oversized report is cut at 16 directories, and invalid keys do not hide a valid one nearby.
  assert.equal(hostWorkspaces(turn(...Array.from({ length: 200 }, (_, i) => resolve('/tmp/spectorque-many-' + i)))).length, 16);
  assert.deepEqual(hostWorkspaces({ 'x-codex-turn-metadata': { workspaces: Object.fromEntries([...Array.from({ length: 16 }, (_, i) => ['relative-' + i, {}]), [dir, {}]]) } }), [dir]);
});

test('a binding is a mismatch only when the host places the chat in another work tree', async () => {
  const f = await fixture();
  try {
    // Unknown is not a mismatch: no host report, a host that names nothing we can resolve.
    assert.equal(await bindingMismatch(f.main, undefined), false);
    assert.equal(await bindingMismatch(f.main, {}), false);
    assert.equal(await bindingMismatch(f.main, sandbox(join(f.base, 'does-not-exist'))), false);
    // The same work tree: its root, a subfolder, or a symbolic link to it.
    assert.equal(await bindingMismatch(f.main, sandbox(f.main)), false);
    assert.equal(await bindingMismatch(f.main, sandbox(join(f.main, 'specs', '001-a'))), false);
    const alias = join(f.base, 'alias');
    await symlink(f.main, alias);
    assert.equal(await bindingMismatch(f.main, sandbox(alias)), false);
    assert.equal(await bindingMismatch(f.main, turn(alias)), false);
    // Another work tree: a sibling worktree, and a linked worktree that lives inside the bound folder.
    assert.equal(await bindingMismatch(f.main, sandbox(f.sibling)), true);
    assert.equal(await bindingMismatch(f.main, sandbox(join(f.sibling, 'specs'))), true);
    assert.equal(await bindingMismatch(f.main, sandbox(f.nested)), true);
    assert.equal(await bindingMismatch(f.main, turn(f.nested)), true);
    // The binding that matches the chat is quiet, and one matching report is enough when reports disagree.
    assert.equal(await bindingMismatch(f.sibling, sandbox(f.sibling)), false);
    assert.equal(await bindingMismatch(f.main, { ...sandbox(f.main), ...turn(f.sibling) }), false);
    // A submodule is part of the checkout that contains it, from either side.
    assert.equal(await bindingMismatch(f.main, sandbox(f.submodule)), false);
    assert.equal(await bindingMismatch(f.submodule, sandbox(f.main)), false);
    assert.equal(await bindingMismatch(f.sibling, sandbox(f.submodule)), true);
    // The folder that holds the worktrees is not a work tree: unknown, so quiet; another repository is another tree.
    assert.equal(await bindingMismatch(f.sibling, sandbox(f.base)), false);
    // Outside git, a folder is the same tree when one contains the other.
    assert.equal(await bindingMismatch(f.plain, sandbox(f.plain)), false);
    assert.equal(await bindingMismatch(f.plain, sandbox(join(f.base, 'plain'))), false);
    assert.equal(await bindingMismatch(f.plain, sandbox(f.main)), true);
    assert.equal(await bindingMismatch(f.main, sandbox(f.plain)), true);
  } finally { await f.remove(); }
});

// The Codex MCP server over stdio, with request metadata on the tool call as a Codex host sends it.
async function codexServer(root: string) {
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('integrations/codex/server.ts')], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
  const replies = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message.result); });
  let id = 0;
  const request = (method: string, params: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const initialized = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  return {
    initialized,
    call: (name: string, args: unknown, meta?: unknown) => request('tools/call', { name, arguments: args, ...(meta ? { _meta: meta } : {}) }),
    close: () => child.kill(),
    stderr: () => stderr,
  };
}

test('the Codex server asks the host for the chat working directory and warns when the binding is for another work tree', async () => {
  const f = await fixture();
  const server = await codexServer(f.main);
  try {
    assert.ok(server.initialized.capabilities.experimental?.[SANDBOX_STATE_CAPABILITY], JSON.stringify(server.initialized.capabilities));
    const quiet = await server.call('open_spectorque', {}, sandbox(f.main));
    assert.equal(quiet.isError, undefined);
    assert.deepEqual(quiet.content.map((item: { text: string }) => item.text), ['SpecTorque viewer opened.']);
    assert.equal(quiet._meta?.bindingMismatch, undefined);
    // No host metadata (another host, an older Codex, a direct call): the same quiet result.
    assert.deepEqual((await server.call('open_spectorque', {})).content.map((item: { text: string }) => item.text), ['SpecTorque viewer opened.']);

    const warned = await server.call('open_spectorque', {}, { ...sandbox(f.sibling), ...turn(f.sibling) });
    // The viewer still opens: the binding is not changed from host metadata, only reported.
    assert.equal(warned.isError, undefined);
    assert.equal(warned._meta?.bindingMismatch, true);
    const text = warned.content.map((item: { text: string }) => item.text).join('\n');
    assert.match(text, /SpecTorque viewer opened\./);
    assert.match(text, /\$spec-setup/);
    for (const path of [f.base, f.main, f.sibling]) assert.ok(!text.includes(path), text);
    // A nested linked worktree is another work tree even though its folder lies inside the bound one.
    assert.equal((await server.call('open_spectorque', {}, sandbox(f.nested)))._meta?.bindingMismatch, true);
    // The warning does not change what is read: the sibling has a feature the bound checkout lacks, and the viewer shows the bound one's.
    const view = (await server.call('assess_worktree', { feature: null, initial: true }, sandbox(f.sibling)))._meta.assessmentView;
    assert.deepEqual(view.features, ['specs/001-a']);
    // Reports that disagree: one matching report is enough, in either order.
    assert.equal((await server.call('open_spectorque', {}, { ...sandbox(f.sibling), ...turn(f.main) }))._meta?.bindingMismatch, undefined);
  } finally { server.close(); await f.remove(); }
});

test('a linked worktree is not mistaken for a submodule when the repository lives under a folder named modules', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-modules-')));
  const git = (cwd: string, ...args: string[]) => execFileAsync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
  try {
    const main = join(base, 'modules', 'app');
    await mkdir(main, { recursive: true });
    await writeFile(join(main, 'a.md'), 'a\n');
    await git(main, 'init', '-q');
    await git(main, 'add', '-A');
    await git(main, 'commit', '-qm', 'base');
    const nested = join(main, 'wt');
    await git(main, 'worktree', 'add', '-q', '--detach', nested);
    assert.equal(await bindingMismatch(main, sandbox(nested)), true);
  } finally { await rm(base, { recursive: true, force: true }); }
});
