import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { geminiSkills, HOSTS, isolatedEnvironment, listingStatus, routeFor, SERVER_NAME, TOOLS } from './mcp-routes.mjs';

// Opt-in qualification of the documented MCP route of a terminal host (Claude Code, Codex CLI,
// Gemini CLI, OpenCode): register the stdio server with the host's own commands in a scratch home
// and read the host's listing back. It starts no model turn, needs no credentials and never writes
// to the specifications. Evidence is written even when a case fails. Usage:
//   node scripts/qualify-mcp-routes.mjs <claude|codex|gemini|opencode> <host executable> [--cli <dist/cli.js>] [--out <dir>] [--expect-version <text>]
const repository = resolve(import.meta.dirname, '..');
const usage = `Usage: qualify-mcp-routes.mjs <${HOSTS.join('|')}> <host executable> [--cli dist/cli.js] [--out dir] [--expect-version text]`;
// Strict: a misspelt flag or a flag without its value must not quietly drop the version pin or the packed server.
const { values: flags, positionals: [host, executableArgument, ...extra] } = (() => {
  try { return parseArgs({ allowPositionals: true, strict: true, options: { cli: { type: 'string' }, out: { type: 'string' }, 'expect-version': { type: 'string' } } }); }
  catch (error) { throw new Error(`${error.message}\n${usage}`); }
})();
assert.ok(HOSTS.includes(host) && executableArgument && !extra.length, usage);
const executable = resolve(executableArgument);
const cli = resolve(flags.cli ?? join(repository, 'dist/cli.js'));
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
const freePort = async () => {
  const probe = createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  return port;
};

/** Starts the exact server command the host will launch and reads its tool inventory over stdio. */
async function inventory(cwd) {
  const child = spawn(server.command, server.args, { cwd, env: { ...process.env, SPECTORQUE_ROOT: cwd }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let sequence = 0;
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; } // not a protocol line
    pending.get(message.id)?.(message);
  });
  const request = (method, params) => new Promise((done, fail) => {
    const id = ++sequence;
    const timer = setTimeout(() => fail(new Error(`The stdio server did not answer ${method}.`)), 30_000);
    // A JSON-RPC error is the server's own answer: report it, not a TypeError from reading its missing result.
    pending.set(id, message => { clearTimeout(timer); pending.delete(id); message.error ? fail(new Error(`${method}: ${message.error.message}`)) : done(message); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  try {
    const initialized = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spectorque-route-qualification', version: '0' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const tools = (await request('tools/list')).result.tools;
    return {
      server: initialized.result.serverInfo, tools: tools.map(t => t.name).sort(),
      readOnly: tools.every(t => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false),
    };
  } finally { child.kill(); lines.close(); }
}

const base = await realpath(await mkdtemp(join(tmpdir(), 'stq-mcp-')));
const services = [];
const scratchHome = join(base, 'version-home');
await mkdir(scratchHome, { recursive: true });
if (host === 'codex') await mkdir(join(scratchHome, '.codex'), { recursive: true }); // Codex exits when CODEX_HOME does not exist
let version = null;
const evidence = {
  host, hostVersion: null, hostExecutable: executableArgument, platform: `${process.platform}/${process.arch}`, node: process.version,
  serverCli: { path: cli, sha256: await sha256(cli) }, modelTurns: 'none: only configuration and listing commands run', cases: [],
};

/** A fresh scratch home and project, so one case cannot satisfy another. */
async function scratch(label) {
  const root = join(base, label), home = join(root, 'home'), project = join(root, 'project');
  await mkdir(home, { recursive: true });
  await mkdir(project, { recursive: true });
  if (host === 'codex') await mkdir(join(home, '.codex'), { recursive: true });
  await cp(join(repository, 'fixtures/en-draft'), project, { recursive: true });
  const context = { home, project, env: isolatedEnvironment(host, home), specs: await digestTree(join(project, 'specs')) };
  // OpenCode 2 answers `mcp` commands through a background service on one fixed port shared by every
  // profile; a private port keeps this scratch home from attaching to another profile's service.
  if (host === 'opencode') {
    assert.equal(hostRun(['service', 'set', 'port', String(await freePort())], project, context.env).status, 0, 'OpenCode service port');
    services.push(context);
  }
  return context;
}

/** Lists until the host has read its configuration: OpenCode's first run in a new home can answer before it has loaded one. Every attempt is kept. */
async function list(route, context, extraEnv = {}) {
  const attempts = [];
  let last;
  for (let attempt = 1; attempt <= 4; attempt++) {
    last = hostRun(route.list, context.project, { ...context.env, ...extraEnv });
    attempts.push({ exit: last.status, status: listingStatus(host, last.output) });
    if (attempts.at(-1).status !== 'absent') break;
    await delay(2000);
  }
  return { status: attempts.at(-1).status, exit: last.status, attempts, output: last.output.trim() };
}

async function recordCase(label, scope, expectations) {
  const context = await scratch(label);
  const route = routeFor(host, server, scope);
  const added = hostRun(route.add, context.project, context.env);
  const record = { label, scope, add: { command: [host, ...route.add].join(' '), exit: added.status, output: added.output.trim() } };
  evidence.cases.push(record);
  if (expectations.refusal) {
    // A refusal must be the documented one, not any failure (a bad flag or a missing binary also exits non-zero).
    assert.ok(typeof added.status === 'number' && added.status !== 0, `${label}: the host must refuse this add.\n${added.output}`);
    assert.match(added.output, expectations.refusal, `${label}: the refusal must name its reason.\n${added.output}`);
    assert.ok(!route.file || !existsSync(join(context.project, route.file)), `${label}: the refused add must not create ${route.file}.`);
  } else {
    assert.equal(added.status, 0, `${label}: add failed.\n${added.output}`);
    assert.ok(!route.file || existsSync(join(context.project, route.file)), `${label}: the host did not write ${route.file}.`);
    for (const { name, expected, env: extraEnv, skills } of expectations.lists) {
      const listed = await list(route, context, extraEnv);
      const entry = { name, expected, ...listed };
      record[name] = entry;
      assert.equal(listed.exit, 0, `${label}/${name}: the listing command failed.\n${listed.output}`);
      assert.equal(listed.status, expected, `${label}/${name}: expected ${expected}, listing was:\n${listed.output}`);
      if (host === 'codex') assert.ok(listed.output.includes(JSON.stringify(cli).slice(1, -1)), `${label}/${name}: the listing must name the packed server.`);
      if (skills) {
        await cp(join(repository, 'skills'), join(context.project, '.agents/skills'), { recursive: true });
        entry.skills = geminiSkills(hostRun(['skills', 'list'], context.project, { ...context.env, ...extraEnv }).output);
        assert.deepEqual(entry.skills, ['spec-author', 'spec-refine', 'spec-review'], `${label}/${name}: skills`);
      }
    }
  }
  record.specsUnchanged = (await digestTree(join(context.project, 'specs'))) === context.specs;
  assert.ok(record.specsUnchanged, `${label}: the specifications changed.`);
}

const out = resolve(flags.out ?? join(repository, '.spec-torque', `mcp-route-${host}-${process.platform}-${process.arch}`));
try {
  const versionRun = hostRun(['--version'], repository, isolatedEnvironment(host, scratchHome));
  version = evidence.hostVersion = versionRun.output.trim().split('\n')[0];
  assert.equal(versionRun.status, 0, `The host did not report its version:\n${versionRun.output}`);
  if (flags['expect-version']) assert.ok(new RegExp(`(?<![\\d.])${flags['expect-version'].replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\d.])`, 'u').test(versionRun.output), `Expected host version ${flags['expect-version']}, found ${version}.`);
  const first = await scratch('protocol');
  evidence.protocol = await inventory(first.project);
  assert.equal(evidence.protocol.server.name, SERVER_NAME);
  assert.deepEqual(evidence.protocol.tools, TOOLS, 'The stdio server must offer the seven tools.');
  assert.ok(evidence.protocol.readOnly, 'Every tool must declare readOnlyHint true and destructiveHint false.');

  if (host === 'claude') {
    await recordCase('local-scope', 'user', { lists: [{ name: 'listing', expected: 'connected' }] });
    // Documented: a project .mcp.json waits for an interactive approval, so a headless listing does not connect.
    await recordCase('project-scope', 'project', { lists: [{ name: 'listing', expected: 'pending-approval' }] });
  } else if (host === 'codex') {
    // `codex mcp list` reports configuration only. The connection and every tool call are qualified through the app-server by npm run qualify:codex.
    await recordCase('user-config', 'user', { lists: [{ name: 'listing', expected: 'configured' }] });
  } else if (host === 'gemini') {
    // Documented: with folder trust enforced, stdio servers do not connect in an untrusted folder; a trusted one connects.
    await recordCase('user-scope', 'user', { lists: [{ name: 'untrusted', expected: 'disabled' }, { name: 'trusted', expected: 'connected', env: { GEMINI_CLI_TRUST_WORKSPACE: 'true' }, skills: true }] });
    await recordCase('project-scope-untrusted', 'project', { refusal: /untrusted/i });
  } else {
    await recordCase('project-config', 'project', { lists: [{ name: 'listing', expected: 'connected' }] });
  }
  evidence.passed = true;
} catch (error) {
  evidence.passed = false;
  evidence.failure = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  for (const context of services) {
    try { const stopped = hostRun(['service', 'stop'], context.project, context.env); if (stopped.status !== 0) console.error(`OpenCode service stop exited ${stopped.status}: ${stopped.output.trim()}`); }
    catch (error) { console.error(`OpenCode service stop failed: ${error.message}`); }
  }
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'evidence.json'), JSON.stringify({ ...evidence, limits: 'Configuration route and host listing only: no model turn, no credentials, no tool call through the host. Interactive trust dialogs and conversational use are owner-run. Only Claude Code is told to disable its non-essential traffic and updater; any other host-side network traffic (update checks, usage statistics) is neither suppressed nor measured.' }, null, 2));
}
console.log(JSON.stringify({ host, version, cases: evidence.cases.map(c => c.label), evidence: join(out, 'evidence.json') }, null, 2));
