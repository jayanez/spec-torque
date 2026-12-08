import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { geminiSkills, isolatedEnvironment, listingStatus, routeFor, SERVER_NAME, TOOLS } from './mcp-routes.mjs';

// Opt-in qualification of the documented MCP route of a terminal host (Claude Code, Codex CLI,
// Gemini CLI, OpenCode): register the stdio server with the host's own commands in a scratch home
// and read the host's listing back. It starts no model turn, needs no credentials and never writes
// to the specifications. Usage:
//   node scripts/qualify-mcp-routes.mjs <claude|codex|gemini|opencode> <host executable> [--cli <dist/cli.js>] [--out <dir>]
const repository = resolve(import.meta.dirname, '..');
const [host, executableArgument, ...rest] = process.argv.slice(2);
const option = name => { const at = rest.indexOf(name); return at < 0 ? undefined : rest[at + 1]; };
assert.ok(['claude', 'codex', 'gemini', 'opencode'].includes(host) && executableArgument, 'Usage: qualify-mcp-routes.mjs <claude|codex|gemini|opencode> <host executable> [--cli dist/cli.js] [--out dir]');
const executable = resolve(executableArgument);
const cli = resolve(option('--cli') ?? join(repository, 'dist/cli.js'));
const server = { command: process.execPath, args: [cli, 'mcp'] };

const sha256 = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const digestTree = async root => {
  const hash = createHash('sha256');
  for (const entry of (await readdir(root, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name)))) {
    const path = join(entry.parentPath, entry.name);
    hash.update(path.slice(root.length)).update(await readFile(path));
  }
  return hash.digest('hex');
};
const hostRun = (args, cwd, env) => {
  const result = spawnSync(executable, args, { cwd, env, encoding: 'utf8', timeout: 120_000, windowsHide: true });
  if (result.error) throw result.error;
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

/** Starts the exact server command the host will launch and reads its tool inventory over stdio. */
async function inventory(cwd) {
  const child = spawn(server.command, server.args, { cwd, env: { ...process.env, SPECTORQUE_ROOT: cwd }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const answers = new Map();
  lines.on('line', line => { try { const message = JSON.parse(line); if (message.id !== undefined) answers.set(message.id, message); } catch { /* not a protocol line */ } });
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  const answer = async id => { for (let waited = 0; waited < 30_000; waited += 50) { if (answers.has(id)) return answers.get(id); await delay(50); } throw new Error(`The stdio server did not answer request ${id}.`); };
  try {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spectorque-route-qualification', version: '0' } } });
    const initialized = await answer(1);
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (await answer(2)).result.tools;
    return { server: initialized.result.serverInfo, tools: tools.map(t => t.name).sort(), readOnly: tools.every(t => t.annotations?.destructiveHint === false) };
  } finally { child.kill(); lines.close(); }
}

const base = await realpath(await mkdtemp(join(tmpdir(), 'stq-mcp-')));
await mkdir(join(base, 'version-home/.codex'), { recursive: true });
const version = hostRun(['--version'], repository, isolatedEnvironment(host, join(base, 'version-home'))).output.trim().split('\n')[0];
const evidence = { host, hostVersion: version, hostExecutable: executableArgument, platform: `${process.platform}/${process.arch}`, node: process.version, serverCli: { path: cli, sha256: await sha256(cli) }, modelTurns: 0, cases: [] };

/** A fresh scratch home and project, so one case cannot satisfy another. */
async function scratch(label) {
  const root = join(base, label), home = join(root, 'home'), project = join(root, 'project');
  await mkdir(home, { recursive: true });
  await mkdir(project, { recursive: true });
  await mkdir(join(home, '.codex'), { recursive: true });
  await cp(join(repository, 'fixtures/en-draft'), project, { recursive: true });
  const context = { home, project, env: isolatedEnvironment(host, home), specs: await digestTree(join(project, 'specs')) };
  // OpenCode 2 answers `mcp` commands through a background service on one fixed port shared by every
  // profile; a private port keeps this scratch home from attaching to another profile's service.
  if (host === 'opencode') {
    const probe = createServer();
    await new Promise(done => probe.listen(0, '127.0.0.1', done));
    const port = probe.address().port;
    await new Promise(done => probe.close(done));
    assert.equal(hostRun(['service', 'set', 'port', String(port)], project, context.env).status, 0, 'OpenCode service port');
    services.push(context);
  }
  return context;
}

/** Lists until the host has read its configuration: OpenCode's first run in a new home can answer before it has loaded one. */
async function list(route, context, extraEnv = {}) {
  let last;
  for (let attempt = 1; attempt <= 4; attempt++) {
    last = hostRun(route.list, context.project, { ...context.env, ...extraEnv });
    if (listingStatus(host, last.output) !== 'absent') break;
    await delay(2000);
  }
  return { status: listingStatus(host, last.output), exit: last.status, output: last.output.trim() };
}

async function recordCase(label, scope, expectations) {
  const context = await scratch(label);
  const route = routeFor(host, server, scope);
  const added = hostRun(route.add, context.project, context.env);
  const record = { label, scope, add: { command: [host, ...route.add].join(' '), exit: added.status, output: added.output.trim() } };
  if (expectations.addFails) {
    assert.notEqual(added.status, 0, `${label}: the host must refuse this add.\n${added.output}`);
  } else {
    assert.equal(added.status, 0, `${label}: add failed.\n${added.output}`);
    for (const [name, expected, extraEnv, skills] of expectations.lists) {
      const listed = await list(route, context, extraEnv);
      assert.equal(listed.status, expected, `${label}/${name}: expected ${expected}, listing was:\n${listed.output}`);
      const entry = { name, expected, status: listed.status, output: listed.output };
      if (skills) {
        await cp(join(repository, 'skills'), join(context.project, '.agents/skills'), { recursive: true });
        const found = geminiSkills(hostRun(['skills', 'list'], context.project, { ...context.env, ...extraEnv }).output);
        assert.deepEqual(found, ['spec-author', 'spec-refine', 'spec-review'], `${label}/${name}: skills`);
        entry.skills = found;
      }
      record[name] = entry;
    }
  }
  record.specsUnchanged = (await digestTree(join(context.project, 'specs'))) === context.specs;
  assert.ok(record.specsUnchanged, `${label}: the specifications changed.`);
  evidence.cases.push(record);
  return context;
}

const services = [];
const first = await scratch('protocol');
evidence.protocol = await inventory(first.project);
assert.equal(evidence.protocol.server.name, SERVER_NAME);
assert.deepEqual(evidence.protocol.tools, TOOLS, 'The stdio server must offer the seven tools.');
assert.ok(evidence.protocol.readOnly, 'Every tool must declare destructiveHint false.');

if (host === 'claude') {
  await recordCase('local-scope', 'user', { lists: [['listing', 'connected']] });
  // Documented: a project .mcp.json waits for an interactive approval, so a headless listing does not connect.
  await recordCase('project-scope', 'project', { lists: [['listing', 'pending-approval']] });
} else if (host === 'codex') {
  // `codex mcp list` reports configuration only. The connection and every tool call are qualified through the app-server by npm run qualify:codex.
  await recordCase('user-config', 'user', { lists: [['listing', 'configured']] });
} else if (host === 'gemini') {
  // Documented: with folder trust enforced, stdio servers do not connect in an untrusted folder; a trusted one connects.
  await recordCase('user-scope', 'user', { lists: [['untrusted', 'disabled'], ['trusted', 'connected', { GEMINI_CLI_TRUST_WORKSPACE: 'true' }, true]] });
  await recordCase('project-scope-untrusted', 'project', { addFails: true });
} else {
  await recordCase('project-config', 'project', { lists: [['listing', 'connected']] });
}

for (const context of services) hostRun(['service', 'stop'], context.project, context.env);
const out = resolve(option('--out') ?? join(repository, '.spec-torque', `mcp-route-${host}-${process.platform}-${process.arch}`));
await mkdir(out, { recursive: true });
await writeFile(join(out, 'evidence.json'), JSON.stringify({ ...evidence, limits: 'Configuration route and host listing only: no model turn, no credentials, no tool call through the host. Interactive trust dialogs and conversational use are owner-run.' }, null, 2));
console.log(JSON.stringify({ host, version, cases: evidence.cases.map(c => c.label), evidence: join(out, 'evidence.json') }, null, 2));
