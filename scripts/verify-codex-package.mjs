import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const manifest = JSON.parse(await readFile(new URL('../integrations/codex/plugin.json', import.meta.url), 'utf8'));
const archive = resolve(process.argv[2] ?? 'artifacts/spectorque-codex-' + manifest.version + '.zip');
const bytes = await readFile(archive);
const digest = createHash('sha256').update(bytes).digest('hex');
assert.equal((await readFile(archive + '.sha256', 'utf8')).split(' ')[0], digest);
const entries = unzipSync(bytes);
const packagedManifest = JSON.parse(Buffer.from(entries['plugin.json']));
assert.equal(packagedManifest.version, manifest.version);
assert.equal(packagedManifest.extensions['com.openai'].onboardingSkill, './skills/spec-setup/SKILL.md');
assert.ok(!entries['mcp.json'] && !entries['.mcp.json'], 'Only the project config should register the MCP server.');
for (const path of ['setup-workspace.mjs', 'workspace-config.mjs', 'runtime/server.mjs', 'runtime/viewer.html', 'runtime/workbench.mjs', 'web-dist/index.html',
  'skills/spec-author/SKILL.md', 'skills/spec-refine/SKILL.md', 'skills/spec-review/SKILL.md',
  'skills/spec-view/SKILL.md', 'skills/spec-view/agents/openai.yaml',
  'skills/spec-workbench/SKILL.md', 'skills/spec-workbench/agents/openai.yaml',
  'skills/spec-setup/SKILL.md', 'skills/spec-setup/agents/openai.yaml',
  'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES']) assert.ok(entries[path]?.length > 0, path);

const scratch = await realpath(await mkdtemp(join(tmpdir(), 'spectorque codex package ')));
const install = join(scratch, process.platform === 'win32' ? 'installed plugin' : 'installed plugin \u007f');
const worktree = join(scratch, "trusted project's worktree");
const env = { ...process.env };
delete env.OPENAI_API_KEY;
delete env.CODEX_API_KEY;
delete env.NODE_PATH;
try {
  for (const [path, content] of Object.entries(entries)) {
    assert.ok(!path.startsWith('/') && !/[:\\]/.test(path) && !path.split('/').includes('..'));
    const file = join(install, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, { flag: 'wx' });
  }
  await mkdir(join(worktree, 'specs', 'demo'), { recursive: true });
  const specPath = join(worktree, 'specs', 'demo', 'spec.md');
  const spec = '# Demo\nFR-001: The system MUST be fast.\n';
  await writeFile(specPath, spec);
  const root = await realpath(worktree);
  const runtime = join(install, 'runtime');
  const beforeSetup = await readdir(worktree, { recursive: true });
  const setup = execFileSync(process.execPath, [join(install, 'setup-workspace.mjs'), worktree], { cwd: scratch, env, encoding: 'utf8' });
  const serverArgs = /^args = (.+)$/mu.exec(setup)?.[1];
  assert.doesNotMatch(serverArgs, /\u007f/u);
  assert.deepEqual(JSON.parse(serverArgs), [join(runtime, 'server.mjs')]);
  assert.ok(setup.includes('SPECTORQUE_ROOT = ' + JSON.stringify(root)));
  assert.match(setup, /add --feature <feature-id>/);
  assert.deepEqual((await readdir(worktree, { recursive: true })).sort(), beforeSetup.sort(), 'Setup must not create files or directories.');
  assert.equal(await readFile(specPath, 'utf8'), spec);
  const environmentDir = join(worktree, '.codex', 'environments');
  const environmentPath = join(environmentDir, 'environment.toml');
  const existingEnvironment = 'version = 1\nname = "Existing environment"\n\n[setup]\nscript = "npm ci"\n';
  const configPath = join(worktree, '.codex', 'config.toml');
  const existingConfig = '# Existing project configuration\n';
  await mkdir(environmentDir, { recursive: true });
  await writeFile(environmentPath, existingEnvironment);
  await writeFile(configPath, existingConfig);
  const beforeScopedSetup = await readdir(worktree, { recursive: true });
  const scoped = execFileSync(process.execPath, [join(install, 'setup-workspace.mjs'), worktree, 'specs/demo'], { cwd: scratch, env, encoding: 'utf8' });
  assert.match(scoped, /'--feature' 'specs\/demo'|--feature specs\/demo|'--feature' "specs\/demo"/);
  assert.deepEqual((await readdir(worktree, { recursive: true })).sort(), beforeScopedSetup.sort());
  assert.equal(await readFile(environmentPath, 'utf8'), existingEnvironment, 'Setup must not edit an existing environment.');
  assert.equal(await readFile(configPath, 'utf8'), existingConfig, 'Setup must not edit the project MCP configuration.');
  assert.equal(await readFile(specPath, 'utf8'), spec);
  let actionCommand;
  if (process.platform === 'win32') {
    for (const output of [setup, scoped]) {
      assert.match(output, /environment action is unavailable on Windows/);
      assert.doesNotMatch(output, /\[\[actions\]\]/);
    }
  } else {
    assert.match(setup, /Create \.codex\/environments\/environment\.toml/);
    assert.match(setup, /\nversion = 1\nname = "SpecTorque workbench"\n\n\[setup\]\nscript = ""\n/);
    assert.match(scoped, /Merge this block into the worktree’s \.codex\/environments\/environment\.toml/);
    assert.doesNotMatch(scoped, /\[setup\]|^version = /mu);
    actionCommand = readActionCommand(setup);
    assert.match(readActionCommand(scoped), / '--feature' 'specs\/demo'$/);
  }
  const stamp = JSON.stringify({ digest, version: manifest.version, node: process.version, platform: process.platform + '/' + process.arch });
  console.log(stamp);
  await checkProjectSetup();
  await checkMcp();
  await checkWorkbench(actionCommand);
  console.log('Relocated package, print-only setup, scoped MCP resource, evidence and workbench HTTP passed.');
} finally {
  await rm(scratch, { recursive: true, force: true });
}

async function checkProjectSetup() {
  const target = join(scratch, 'setup target');
  const configDir = join(target, '.codex');
  const path = join(configDir, 'config.toml');
  const runAt = (root, mode, ...args) => spawnSync(process.execPath, [join(install, 'setup-workspace.mjs'), mode, root, ...args],
    { cwd: scratch, env, encoding: 'utf8' });
  const run = (mode, ...args) => runAt(target, mode, ...args);
  const check = (status, root = target) => {
    const result = runAt(root, '--check');
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('Project configuration: ' + status + '\n'), result.stdout);
    return /^Config revision: (\S+)$/mu.exec(result.stdout)?.[1];
  };
  const write = revision => run('--write', '--expect', revision);
  await mkdir(target);
  const newRevision = check('missing');
  assert.match(newRevision, /^[a-f0-9]{64}$/u);
  assert.deepEqual(await readdir(target), [], 'Check must not create the protected directory.');
  const otherTarget = join(scratch, 'different setup target');
  await mkdir(otherTarget);
  const crossRoot = runAt(otherTarget, '--write', '--expect', newRevision);
  assert.notEqual(crossRoot.status, 0);
  assert.match(crossRoot.stderr, /configuration changed/u);
  assert.deepEqual(await readdir(otherTarget), [], 'A revision from another worktree must not authorize setup here.');
  const created = write(newRevision);
  assert.equal(created.status, 0, created.stderr);
  const generated = await readFile(path, 'utf8');
  assert.ok(generated.startsWith('[mcp_servers.spectorque-workspace]\n'));
  assert.match(write(check('configured')).stdout, /^Already configured:/u);
  assert.equal(await readFile(path, 'utf8'), generated);

  const old = generated.replace(/^command = .*$/mu, 'command = ' + JSON.stringify(join(target, 'missing-node')) + ' # keep this comment')
    .replace(/^args = .*$/mu, 'args = ' + JSON.stringify([join(target, 'old-plugin', 'server.mjs')]));
  const foreign = '# keep this section\nnotes = """\n[mcp_servers.spectorque-workspace]\nquotes"""""\n\n' +
    'options = { paths = [\n  "one", "two",\n], enabled = true }\n' +
    'values = [42, -2.7e+2, 0xff, 0o755, 0b1010, 2024-02-29T10:08:30Z, 10:08:30]\n' +
    '[[skills.config]]\npath = "one"\nenabled = true\n[[skills.config]]\npath = "two"\nenabled = false\n\n' +
    '[mcp_servers.other]\ncommand = "other"\n\n';
  await writeFile(path, foreign);
  const appended = write(check('missing'));
  assert.equal(appended.status, 0, appended.stderr);
  assert.equal(await readFile(path, 'utf8'), foreign + '\n' + generated);
  await mkdir(join(configDir, 'environments'));
  const environment = join(configDir, 'environments', 'environment.toml');
  await writeFile(environment, '# existing workbench action\n');
  const stale = (foreign + old).replaceAll('\n', '\r\n');
  await writeFile(path, stale);
  const revision = check('stale');
  assert.equal(await readFile(path, 'utf8'), stale);
  await writeFile(path, stale + '# concurrent edit\r\n');
  assert.match(write(revision).stderr, /configuration changed/u);
  assert.equal(await readFile(path, 'utf8'), stale + '# concurrent edit\r\n');
  const repaired = write(check('stale'));
  assert.equal(repaired.status, 0, repaired.stderr);
  const expected = foreign + generated.replace(/^command = .*$/mu, '$& # keep this comment') + '# concurrent edit\n';
  const repairedConfig = await readFile(path, 'utf8');
  assert.equal(repairedConfig, expected.replaceAll('\n', '\r\n'));
  assert.doesNotMatch(repairedConfig, /\u007f/u, 'Stale repair must escape DEL in the installed runtime path.');
  assert.equal(await readFile(environment, 'utf8'), '# existing workbench action\n');
  check('configured');

  const lock = join(configDir, '.spectorque-config.lock');
  const { setupLockScope } = await import(pathToFileURL(join(install, 'workspace-config.mjs')).href);
  const scope = await setupLockScope();
  const recordOwner = async (pid, ownerScope = scope ?? 'unknown') => {
    await mkdir(lock);
    const name = ownerScope + '-' + pid + '-' + randomUUID();
    await writeFile(join(lock, name), '');
    return name;
  };
  await writeFile(path, stale);
  const lockedRevision = check('stale');
  const liveOwner = await recordOwner(process.pid);
  const locked = write(lockedRevision);
  assert.notEqual(locked.status, 0);
  assert.match(locked.stderr, /Cannot acquire the SpecTorque setup lock/u);
  assert.deepEqual(await readdir(lock), [liveOwner]);
  assert.equal(await readFile(path, 'utf8'), stale);
  await rm(lock, { recursive: true });
  const exited = spawnSync(process.execPath, ['-e', ''], { cwd: scratch, env });
  assert.equal(exited.status, 0);
  const foreignScope = scope === '0000000000000000' ? '1111111111111111' : '0000000000000000';
  const foreignOwner = await recordOwner(exited.pid, foreignScope);
  const foreignLock = write(lockedRevision);
  assert.notEqual(foreignLock.status, 0);
  assert.match(foreignLock.stderr, /owner cannot be verified/u);
  assert.deepEqual(await readdir(lock), [foreignOwner]);
  assert.equal(await readFile(path, 'utf8'), stale);
  await rm(lock, { recursive: true });
  if (scope) await recordOwner(exited.pid);
  else await mkdir(lock);
  const recovered = write(lockedRevision);
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.equal(await readFile(path, 'utf8'), repairedConfig.replace('# concurrent edit\r\n', ''));
  assert.deepEqual((await readdir(configDir)).sort(), ['config.toml', 'environments']);
  assert.equal(await readFile(environment, 'utf8'), '# existing workbench action\n');

  for (const custom of ['mcp_servers = { "spectorque-workspace" = { enabled = false } }\n', 'value = "text"\rignored = true\n',
    'x = true false\n', 'x = 1garbage\n', 'x = [1 2]\n', 'x = { a = 1, a = 2 }\n',
    'x = { a = 1,\n b = 2 }\n', '[other]\nx = 1\nx = 2\n',
    'x = "\\q"\n', 'x = 2025-02-29\n',
    generated.replace('\nargs', '\nenabled = false\nargs'),
    generated.replace('[mcp_servers.spectorque-workspace.env]\nSPECTORQUE_ROOT', '"env.SPECTORQUE_ROOT"')]) {
    await writeFile(path, custom);
    const result = run('--check');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Cannot safely merge/u);
    assert.equal(await readFile(path, 'utf8'), custom);
  }
  if (process.platform !== 'win32') {
    const delTarget = join(scratch, 'worktree with \u007f in its name');
    await mkdir(delTarget);
    const checked = runAt(delTarget, '--check');
    assert.equal(checked.status, 0, checked.stderr);
    assert.ok(!checked.stdout.match(/^command = .*\u007f/mu), 'TOML command values must escape DEL.');
    const written = runAt(delTarget, '--write', '--expect', check('missing', delTarget));
    assert.equal(written.status, 0, written.stderr);
    const config = await readFile(join(delTarget, '.codex/config.toml'), 'utf8');
    assert.doesNotMatch(config, /\u007f/u);
    const cwd = /^cwd = (.+)$/mu.exec(config)?.[1];
    assert.equal(JSON.parse(cwd), await realpath(delTarget));
    check('configured', delTarget);
    const outside = join(scratch, 'outside.toml');
    await writeFile(outside, 'private = true\n');
    await rm(path);
    await symlink(outside, path);
    assert.match(run('--check').stderr, /Cannot safely merge/u);
    assert.equal(await readFile(outside, 'utf8'), 'private = true\n');
  }
}

function readActionCommand(output) {
  const block = /\n\[\[actions\]\]\nname = "Open SpecTorque workbench"\nicon = "run"\ncommand = ("[^\n]+")\n/u.exec(output);
  assert.ok(block, 'Setup must print the workbench action.');
  const command = JSON.parse(block[1]);
  assert.equal(command, output.trimEnd().split('\n').at(-1), 'The action must run the same command as the terminal fallback.');
  return command;
}

async function withProcess(args, options, callback, executable = process.execPath) {
  const child = spawn(executable, args, {
    cwd: scratch, env: { ...env, ...options }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close').catch(() => {});
  const lines = createInterface({ input: child.stdout });
  child.stderr.on('data', chunk => process.stderr.write(chunk));
  child.stdin.on('error', () => {});
  try {
    await callback(child, lines);
  } finally {
    lines.close();
    child.kill();
    await closed;
  }
}

async function checkMcp() {
  await withProcess([join(install, 'runtime/server.mjs')], { SPECTORQUE_ROOT: worktree }, async (child, lines) => {
    const input = lines[Symbol.asyncIterator]();
    let sequence = 0;
    const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
    async function request(method, params) {
      const id = ++sequence;
      send({ id, method, params });
      const timeout = AbortSignal.timeout(8000);
      const next = await Promise.race([input.next(), once(timeout, 'abort').then(() => { throw new Error('MCP timeout: ' + method); })]);
      assert.ok(!next.done, 'MCP exited during ' + method);
      const response = JSON.parse(next.value);
      assert.equal(response.id, id);
      assert.ok(!response.error, JSON.stringify(response.error));
      return response.result;
    }
    const init = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'package-check', version: '1' } });
    assert.equal(init.serverInfo.name, 'spectorque-workspace', 'spec-view names this server');
    // The server asks a Codex host for the chat's working directory, only to warn about a binding for another work tree (#117).
    assert.ok(init.capabilities.experimental?.['codex/sandbox-state'], 'The server must ask the host for the sandbox state.');
    send({ method: 'notifications/initialized' });
    const { tools } = await request('tools/list', {});
    assert.deepEqual(tools.map(tool => tool.name).sort(), ['assess_worktree', 'open_spectorque', 'preview_refinement']);
    assert.ok(tools.every(tool => tool.annotations.readOnlyHint));
    const open = tools.find(tool => tool.name === 'open_spectorque');
    assert.deepEqual(Object.keys(open.inputSchema.properties).sort(), ['base', 'changed', 'feature'], 'spec-view passes these arguments');
    const elsewhere = join(scratch, 'another worktree');
    await mkdir(elsewhere);
    const hostMeta = cwd => ({ 'codex/sandbox-state': { sandboxCwd: pathToFileURL(cwd).href } });
    const quiet = await request('tools/call', { name: 'open_spectorque', arguments: {}, _meta: hostMeta(worktree) });
    assert.deepEqual(quiet.content, [{ type: 'text', text: 'SpecTorque viewer opened.' }]);
    const warned = await request('tools/call', { name: 'open_spectorque', arguments: {}, _meta: hostMeta(elsewhere) });
    assert.equal(warned._meta?.bindingMismatch, true, 'A chat in another work tree must be reported.');
    assert.match(warned.content[1].text, /\$spec-setup/u);
    assert.ok(!warned.content.some(item => item.text.includes(scratch)), 'The warning must not name a path.');
    const { contents } = await request('resources/read', { uri: open._meta.ui.resourceUri });
    assert.equal(contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.equal(contents[0].text, await readFile(join(install, 'runtime/viewer.html'), 'utf8'));
    const response = await request('tools/call', { name: 'assess_worktree', arguments: { feature: 'specs/demo' } });
    assert.deepEqual(response.content, [{ type: 'text', text: 'Local assessment available in the viewer.' }]);
    assert.equal(response.structuredContent, undefined);
    const view = response._meta.assessmentView;
    assert.equal(view.root, await realpath(worktree));
    assert.equal(view.feature, 'specs/demo');
    assert.ok(view.assessment.findings.some(f => f.evidence.some(e => e.path === 'specs/demo/spec.md' && e.line === 2)));
  });
}

async function checkWorkbench(actionCommand) {
  const args = actionCommand ? ['-c', 'exec ' + actionCommand] : [join(install, 'runtime/workbench.mjs'), 'serve', '--embedded', '--root', worktree, '--port', '0'];
  await withProcess(args, {}, async (_child, lines) => {
    const timeout = AbortSignal.timeout(8000);
    const output = lines[Symbol.asyncIterator]();
    const [address, workspace] = await Promise.race([
      Promise.all([output.next(), output.next()]),
      once(timeout, 'abort').then(() => { throw new Error('Workbench startup timed out.'); }),
    ]);
    const url = /^SpecTorque workbench: (http:\/\/127\.0\.0\.1:\d+)$/.exec(address.value)?.[1];
    assert.ok(url, address.value);
    assert.equal(workspace.value, 'Workspace: ' + await realpath(worktree));
    const page = await fetch(url + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<title>SpecTorque<\/title>|<title>SpecTorque[^<]*<\/title>/);
    assert.equal((await fetch(url + '/?review=1')).status, 200);
    const session = await (await fetch(url + '/api/session')).json();
    assert.match(session.token, /^[a-f0-9]{64}$/);
  }, actionCommand ? '/bin/sh' : process.execPath);
}
