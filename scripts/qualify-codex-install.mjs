import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { access, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import { analyze, discoverWorkspace, selectFeature } from '../dist/integration.js';
import { commitScratchRepository } from './scratch-git.mjs';

// Opt-in real-client check of the Codex ZIP through the Codex CLI's own plugin commands (#34): install from a local
// marketplace, discovery by the app-server, a project binding written by the packaged setup, isolation between two
// projects and a second profile, restart, removal and cleanup. No model turn is started: the model provider is a
// loopback trap that must receive nothing. Installed Codex Desktop is a different route (docs/codex-desktop-probe.md).
const run = promisify(execFile);
const executable = process.env.CODEX_EXECUTABLE ?? 'codex';
const manifest = JSON.parse(await readFile(new URL('../integrations/codex/plugin.json', import.meta.url), 'utf8'));
const zip = resolve(process.argv[2] ?? `artifacts/spectorque-codex-${manifest.version}.zip`);
const bytes = await readFile(zip);
const sha256 = createHash('sha256').update(bytes).digest('hex');
assert.equal((await readFile(zip + '.sha256', 'utf8')).split(' ')[0], sha256, 'The ZIP must match its published digest.');
const entries = unzipSync(bytes);
const canonical = path => path.replace(/^\\\\\?\\/, '').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
const within = (path, directory) => canonical(path).startsWith(canonical(directory) + '/');
const exists = path => access(path).then(() => true, () => false);

const version = (await run(executable, ['--version'])).stdout.trim();
await mkdir('.spec-torque', { recursive: true });
const output = await mkdtemp(resolve('.spec-torque/codex-install-'));
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-codex-install-')));
const native = { codex: version, node: process.version, platform: `${process.platform}/${process.arch}`, zip, sha256, cases: [], result: 'failed' };
const record = name => { native.cases.push({ name }); console.log('✓ ' + name); };

let inferenceRequests = 0;
const provider = createServer((req, res) => { inferenceRequests++; res.writeHead(503); res.end(); });
await new Promise(done => provider.listen(0, '127.0.0.1', done));
const providerUrl = `http://127.0.0.1:${provider.address().port}/v1`;
const user = join(scratch, 'user');
await mkdir(user);

// A profile of its own: CODEX_HOME and the user's home hold nothing that the operator installed.
function profileEnv(home) {
  const env = { ...process.env, CODEX_HOME: home, HOME: user, USERPROFILE: user };
  delete env.OPENAI_API_KEY; delete env.CODEX_API_KEY;
  return env;
}
const codex = (home, cwd, ...args) => run(executable, args, { cwd, env: profileEnv(home), timeout: 60_000 });

// Top-level keys must precede every table, so the offline provider is written before the plugin tables Codex added.
async function configure(home, roots) {
  const file = join(home, 'config.toml');
  const existing = (await exists(file)) ? await readFile(file, 'utf8') : '';
  const trust = roots.map(root => `[projects.${JSON.stringify(root)}]\ntrust_level = "trusted"\n`).join('');
  await writeFile(file, `model_provider = "offline"\nmodel = "offline"\n${existing}\n[model_providers.offline]\nname = "Offline qualification"\nbase_url = ${JSON.stringify(providerUrl)}\nwire_api = "responses"\n[analytics]\nenabled = false\n[feedback]\nenabled = false\n${trust}`);
}

// The app-server over stdio, as qualify-codex.mjs drives it.
async function appServer(home, cwd) {
  const child = spawn(executable, ['app-server', '--stdio'], { cwd, env: profileEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map();
  let sequence = 0;
  const exited = new Promise(done => child.once('exit', done));
  const fail = error => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); } pending.clear(); };
  child.on('error', fail);
  child.on('exit', () => fail(new Error('Codex app-server exited.')));
  child.stderr.on('data', () => {});
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    const message = JSON.parse(line), p = pending.get(message.id);
    if (p) { clearTimeout(p.timer); pending.delete(message.id); message.error ? p.reject(new Error(JSON.stringify(message.error))) : p.resolve(message.result); }
    else if (message.id !== undefined) child.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: 'Interactive requests are disabled in qualification.' } }) + '\n');
  });
  const request = (method, params) => new Promise((resolveRequest, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Codex timed out: ${method}`)); }, 60_000);
    pending.set(id, { resolve: resolveRequest, reject, timer });
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
  await request('initialize', { clientInfo: { name: 'spectorque_qualification', version: '0.1.0' }, capabilities: { experimentalApi: true } });
  child.stdin.write(JSON.stringify({ method: 'initialized', params: {} }) + '\n');
  return {
    request,
    async stop() {
      lines.close(); fail(new Error('Qualification complete.')); child.kill();
      await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error('Codex app-server did not exit.')), 10_000))]);
    },
  };
}

const pluginSkills = ['spec-author', 'spec-refine', 'spec-review', 'spec-setup', 'spec-view', 'spec-workbench'];
async function inspect(server, root, installedPath) {
  const listed = await server.request('skills/list', { cwds: [root], forceReload: true });
  const skills = listed.data[0].skills.filter(skill => skill.enabled && within(skill.path, installedPath)).map(skill => skill.name.split(':').pop()).sort();
  const { thread } = await server.request('thread/start', { cwd: root, ephemeral: true, modelProvider: 'offline', model: 'offline' });
  const inventory = await server.request('mcpServerStatus/list', { threadId: thread.id });
  const entry = inventory.data.find(status => status.name === 'spectorque-workspace');
  return { skills, tools: entry ? Object.keys(entry.tools) : [], thread: thread.id };
}

let success = false;
try {
  // 1. The archive becomes a local marketplace, as docs/integrations describe for an offline install.
  const market = join(scratch, 'marketplace');
  const source = join(market, 'plugins', 'spectorque');
  for (const [path, content] of Object.entries(entries)) {
    assert.ok(!path.startsWith('/') && !/[:\\]/.test(path) && !path.split('/').includes('..'), 'Unexpected path in the archive: ' + path);
    await mkdir(dirname(join(source, path)), { recursive: true });
    await writeFile(join(source, path), content, { flag: 'wx' });
  }
  await mkdir(join(market, '.agents', 'plugins'), { recursive: true });
  await writeFile(join(market, '.agents', 'plugins', 'marketplace.json'), JSON.stringify({
    name: 'spectorque-local',
    plugins: [{ name: 'spectorque', source: { source: 'local', path: './plugins/spectorque' }, policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Developer Tools' }],
  }, null, 2));
  const home = join(scratch, 'home');
  await mkdir(home);
  await codex(home, market, 'plugin', 'marketplace', 'add', '.');
  const added = JSON.parse((await codex(home, market, 'plugin', 'add', 'spectorque@spectorque-local', '--json')).stdout);
  assert.equal(added.pluginId, 'spectorque@spectorque-local');
  assert.equal(added.version, manifest.version);
  const installedPath = added.installedPath;
  for (const [path, content] of Object.entries(entries)) {
    // The host may rewrite its manifest for compatibility; every other installed file is the archive's byte for byte.
    if (path === 'plugin.json') continue;
    assert.deepEqual(await readFile(join(installedPath, path)), Buffer.from(content), `${path} differs from the archive`);
  }
  assert.equal(JSON.parse(await readFile(join(installedPath, 'plugin.json'), 'utf8')).version, manifest.version);
  assert.match((await codex(home, market, 'plugin', 'list')).stdout, /spectorque@spectorque-local\s+installed, enabled\s+\S+/);
  record('install: the ZIP installs from a local marketplace; installed files equal the archive; the plugin is listed as installed and enabled');

  // 2. Two disposable projects, each bound by the packaged setup to the installed runtime.
  const roots = {};
  for (const language of ['en', 'es']) {
    const root = join(scratch, language + '-project');
    await cp(resolve(`fixtures/${language}-draft`), root, { recursive: true });
    await commitScratchRepository(root);
    roots[language] = await realpath(root);
    const setup = (...args) => run(process.execPath, [join(installedPath, 'setup-workspace.mjs'), ...args], { cwd: scratch, timeout: 60_000 });
    const checked = (await setup('--check', root)).stdout;
    assert.match(checked, /^Project configuration: missing$/m);
    const revision = /^Config revision: (\S+)$/m.exec(checked)[1];
    await setup('--write', root, '--expect', revision);
    assert.match((await setup('--check', root)).stdout, /^Project configuration: configured$/m);
    const config = await readFile(join(root, '.codex', 'config.toml'), 'utf8');
    assert.ok(config.includes(JSON.stringify(roots[language])), 'The binding names the worktree root.');
    assert.ok(config.includes(JSON.stringify(join(installedPath, 'runtime', 'server.mjs'))), 'The binding names the installed runtime.');
  }
  await configure(home, Object.values(roots));
  record('binding: the packaged setup writes one project binding per worktree that names the installed runtime');

  // 3. Discovery and isolation: one app-server answers for both projects, and a second profile sees nothing.
  const server = await appServer(home, roots.en);
  const seen = {};
  for (const language of ['en', 'es']) {
    seen[language] = await inspect(server, roots[language], installedPath);
    assert.deepEqual(seen[language].skills, pluginSkills, `${language}: the plugin skills are discovered from the installed copy`);
    assert.ok(seen[language].tools.includes('open_spectorque'), `${language}: the project MCP server offers open_spectorque`);
  }
  record('discovery: the real app-server lists the six plugin skills from the installed copy and the project MCP tool in both projects');
  const ids = new Set();
  for (const language of ['en', 'es']) {
    const call = async (tool, args) => {
      const result = await server.request('mcpServer/tool/call', { threadId: seen[language].thread, server: 'spectorque-workspace', tool, arguments: args });
      assert.ok(!result.isError, JSON.stringify(result.content));
      return result;
    };
    await call('open_spectorque', {});
    const view = (await call('assess_worktree', { feature: null, initial: true }))._meta.assessmentView;
    assert.equal(canonical(view.root), canonical(roots[language]), `${language}: the viewer is bound to its own worktree`);
    const expected = await analyze(selectFeature(await discoverWorkspace(roots[language]), null));
    assert.equal(view.assessment.id, expected.id, `${language}: the assessment equals the shared engine's for this worktree`);
    ids.add(view.assessment.id);
  }
  assert.equal(ids.size, 2, 'The two projects must not share an assessment.');
  record('workspace isolation: in one app-server, each project\'s installed runtime assesses its own root and matches the shared engine, and the two revisions differ');
  const other = join(scratch, 'other-home');
  await mkdir(other);
  const second = await appServer(other, roots.en);
  const foreign = await second.request('skills/list', { cwds: [roots.en], forceReload: true });
  assert.deepEqual(foreign.data[0].skills.filter(skill => within(skill.path, installedPath)), [], 'A second profile must not inherit the install.');
  await second.stop();
  record('profile isolation: a second CODEX_HOME does not inherit the installed plugin');
  await server.stop();

  // 4. Restart: a new app-server process finds the same install and binding.
  const restarted = await appServer(home, roots.es);
  const again = await inspect(restarted, roots.es, installedPath);
  assert.deepEqual(again.skills, pluginSkills);
  assert.ok(again.tools.includes('open_spectorque'));
  await restarted.stop();
  record('restart: a new app-server process finds the install and the project binding');

  // 5. Removal and cleanup.
  await codex(home, market, 'plugin', 'remove', 'spectorque@spectorque-local');
  assert.equal(await exists(installedPath), false, 'plugin remove deletes the installed cache');
  await codex(home, market, 'plugin', 'marketplace', 'remove', 'spectorque-local');
  assert.ok(!(await codex(home, market, 'plugin', 'marketplace', 'list')).stdout.includes('spectorque-local'));
  const removed = await appServer(home, roots.en);
  const after = await removed.request('skills/list', { cwds: [roots.en], forceReload: true });
  assert.deepEqual(after.data[0].skills.filter(skill => within(skill.path, installedPath)), [], 'The removed plugin is no longer discovered.');
  await removed.stop();
  record('uninstall and cleanup: plugin and marketplace removal delete the installed cache and registration, and a new app-server no longer discovers the skills; every app-server exited');
  assert.equal(inferenceRequests, 0, 'No model request may reach the loopback trap.');
  record('no inference request reached the loopback model-provider trap');
  success = true;
} catch (error) {
  native.error = String(error?.stack ?? error);
  process.exitCode = 1;
} finally {
  native.result = success ? 'passed' : 'failed';
  native.inferenceRequests = inferenceRequests;
  await writeFile(join(output, 'evidence.json'), JSON.stringify(native, null, 2));
  await new Promise(done => provider.close(done));
  await rm(scratch, { recursive: true, force: true, maxRetries: 3 }).catch(error => console.warn('Scratch cleanup failed: ' + error.message));
  console.log(JSON.stringify({ result: native.result, codex: version, sha256, cases: native.cases.length, evidence: join(output, 'evidence.json'), error: native.error?.split('\n').slice(0, 6).join('\n') }, null, 2));
  process.exit(process.exitCode ?? 0);
}
