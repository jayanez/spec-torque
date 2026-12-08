// Automated, reproducible Track A spike for #117: what does the Codex host give an MCP server, headless?
// It registers a dependency-free probe server in several ways, one variable at a time, drives a real
// `codex app-server` (and `codex exec`) against a scripted loopback model provider, and records the probe's
// cwd, environment names, initialize request, roots and tool-call `_meta`. It is not shipped.
//
//   node scripts/spike-codex-binding.mjs [--out <dir>] [--only <id,id>] [--repeat <n>] [--list] [--summarize <result.json>]
//
// Uses CODEX_EXECUTABLE (default `codex`) with an isolated CODEX_HOME per scenario and no credentials.
// The model provider and `chatgpt_base_url` point at a loopback server that answers with scripted
// tool calls, so no inference request leaves the machine. Other Codex network traffic is not blocked by
// this script; analytics and feedback are disabled and any request to the loopback server is counted.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const repository = resolve(import.meta.dirname, '..');
const shippedServer = join(repository, 'integrations', 'codex', 'runtime', 'server.mjs');
const executable = process.env.CODEX_EXECUTABLE ?? 'codex';
const probeSource = join(import.meta.dirname, 'codex-binding-spike', 'probe-server.mjs');
const q = JSON.stringify;

const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const only = option('--only')?.split(',');
for (const flag of ['--only', '--out', '--repeat', '--summarize']) {
  if (args.includes(flag) && (args[args.indexOf(flag) + 1] === undefined || args[args.indexOf(flag) + 1].startsWith('--'))) throw new Error(flag + ' needs a value.');
}

/** What each scenario varies. Everything else is the baseline: legacy plugin `.mcp.json`, no `cwd`, trusted project. */
const baseline = { plugin: 'legacy', project: 'none', trust: 'trusted', thread: 'repo', sandboxState: false, driver: 'app-server' };
const scenarios = [
  // Variable 1: how the server is registered.
  { id: 'reg-legacy-nocwd', variable: 'registration', note: 'Plugin .mcp.json without cwd (the shape qualified in Desktop).' },
  { id: 'reg-legacy-cwd', variable: 'registration', plugin: 'legacy-cwd', note: 'Plugin .mcp.json with an explicit absolute cwd (control).' },
  { id: 'reg-portable', variable: 'registration', plugin: 'portable', note: 'Agent Plugins mcp.json (portable format) without cwd.' },
  { id: 'reg-project-nocwd', variable: 'registration', plugin: 'none', project: 'nocwd', note: 'Project .codex/config.toml server without cwd.' },
  { id: 'reg-project-cwd', variable: 'registration', plugin: 'none', project: 'cwd', note: 'Project .codex/config.toml server with explicit cwd (what $spec-setup writes).' },
  // Variable 2: where the thread (chat) works.
  { id: 'cwd-repo-root', variable: 'thread cwd', note: 'Thread cwd is the repository root; the app-server process cwd is an unrelated directory.' },
  { id: 'cwd-subdirectory', variable: 'thread cwd', thread: 'subdirectory', note: 'Thread cwd is a subdirectory of the repository.' },
  { id: 'cwd-linked-worktree', variable: 'thread cwd', thread: 'worktree', note: 'Thread cwd is a linked git worktree of the repository.' },
  { id: 'cwd-symlink', variable: 'thread cwd', thread: 'symlink', note: 'Thread cwd is given through a symbolic link to the repository.' },
  { id: 'cwd-two-threads', variable: 'thread cwd', thread: 'repo+worktree', note: 'Two threads in one app-server, one per worktree.' },
  { id: 'cwd-no-git', variable: 'thread cwd', thread: 'plain', note: 'Thread cwd is a directory outside any git work tree.' },
  { id: 'cwd-turn-override', variable: 'thread cwd', thread: 'repo>turn-worktree', note: 'The thread starts in the repository; a later turn overrides cwd to the worktree.' },
  // Variable 3: trust of the project.
  { id: 'trust-unlisted', variable: 'project trust', trust: 'unlisted', note: 'Project has no trust entry (as in a project never opened).' },
  { id: 'trust-untrusted', variable: 'project trust', trust: 'untrusted', note: 'Project is marked untrusted.' },
  { id: 'trust-untrusted-project-config', variable: 'project trust', trust: 'untrusted', plugin: 'none', project: 'cwd', expectListed: false, note: 'Project-scoped server in an untrusted project.' },
  { id: 'trust-unlisted-project-config', variable: 'project trust', trust: 'unlisted', plugin: 'none', project: 'cwd', expectListed: false, note: 'Project-scoped server in a project with no trust entry.' },
  // Variable 4: what the server advertises.
  { id: 'meta-sandbox-state', variable: 'server capability', sandboxState: true, note: 'Server advertises the experimental codex/sandbox-state capability.' },
  { id: 'meta-sandbox-state-subdirectory', variable: 'server capability', sandboxState: true, thread: 'subdirectory', note: 'sandbox-state with the thread in a subdirectory.' },
  { id: 'meta-sandbox-state-worktree', variable: 'server capability', sandboxState: true, thread: 'worktree', note: 'sandbox-state with the thread in a linked worktree.' },
  { id: 'meta-sandbox-state-no-git', variable: 'server capability', sandboxState: true, thread: 'plain', note: 'sandbox-state with the thread outside any work tree.' },
  // Variable 5: driver.
  { id: 'driver-exec', variable: 'driver', driver: 'exec', note: '`codex exec -C <repo>` instead of app-server.' },
  { id: 'driver-exec-worktree', variable: 'driver', driver: 'exec', thread: 'worktree', note: '`codex exec -C <worktree>`.' },
  { id: 'driver-exec-sandbox-state', variable: 'driver', driver: 'exec', sandboxState: true, note: '`codex exec` with the sandbox-state capability.' },
  // Track B (what `$spec-setup` writes) when the committed config is checked out into another worktree.
  { id: 'trackb-config-in-linked-worktree', variable: 'binding mismatch', plugin: 'none', project: 'cwd', thread: 'worktree', note: 'The project config (cwd of the main checkout) is committed, so a linked worktree contains it and the chat runs in the worktree.' },
  { id: 'trackb-config-in-linked-worktree-sandbox-state', variable: 'binding mismatch', plugin: 'none', project: 'cwd', thread: 'worktree', sandboxState: true, note: 'The same, with the server advertising sandbox-state (what a mismatch guard would read).' },
  // The shipped server (integrations/codex/runtime/server.mjs, built by `npm run package:integrations`) with the Track B binding.
  { id: 'guard-bound-worktree', variable: 'binding guard', plugin: 'none', project: 'cwd', realServer: true, thread: 'repo', expectWarning: false, note: 'Shipped server, chat in the bound worktree: no warning expected.' },
  { id: 'guard-config-in-linked-worktree', variable: 'binding guard', plugin: 'none', project: 'cwd', realServer: true, thread: 'worktree', expectWarning: true, note: 'Shipped server, committed config checked out into a linked worktree: warning expected.' },
];

if (option('--summarize')) {
  // Rebuilds the human summary from a recorded result file, without running Codex.
  const file = resolve(option('--summarize'));
  await writeFile(file.replace(/\.json$/u, '.md'), summarize(JSON.parse(await readFile(file, 'utf8'))));
  process.exit(0);
}
const out = resolve(option('--out') ?? join(repository, '.spec-torque', 'codex-binding-spike-' + new Date().toISOString().replaceAll(/[:.]/g, '-')));
if (args.includes('--list')) {
  for (const s of scenarios) console.log(s.id.padEnd(34), s.variable.padEnd(15), s.note);
  process.exit(0);
}
await mkdir(out, { recursive: true });
const run = await realpath(await mkdtemp(join(await realpath(out), 'run-')));

// -- loopback model provider ------------------------------------------------------------------------------------
const providerLog = [];
const provider = createServer((req, res) => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    providerLog.push({ method: req.method, path: req.url, bytes: body.length });
    if (req.method !== 'POST' || !req.url.endsWith('/responses')) { res.writeHead(404).end(); return; }
    let parsed;
    try { parsed = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
    const call = findProbeTool(parsed);
    // The model has answered once the newest input item is the tool output (earlier turns may hold older ones).
    const answered = Array.isArray(parsed.input) && parsed.input.at(-1)?.type === 'function_call_output';
    const id = 'resp-' + providerLog.length;
    const events = [{ type: 'response.created', response: { id } }];
    if (call && !answered) {
      providerLog.at(-1).toolCall = call;
      events.push({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'call-' + id, ...(call.namespace ? { namespace: call.namespace } : {}), name: call.name, arguments: '{}' } });
    } else {
      providerLog.at(-1).toolCall = call ? 'answered' : 'tool-not-exposed';
      if (answered) providerLog.at(-1).toolOutput = outputText(parsed.input.at(-1).output);
      events.push({ type: 'response.output_item.done', item: { type: 'message', role: 'assistant', id: 'msg-' + id, content: [{ type: 'output_text', text: call ? 'recorded' : 'probe tool not exposed' }] } });
    }
    events.push({ type: 'response.completed', response: { id, usage: { input_tokens: 0, input_tokens_details: null, output_tokens: 0, output_tokens_details: null, total_tokens: 0 } } });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''));
  });
});
await new Promise(done => provider.listen(0, '127.0.0.1', done));
const providerUrl = 'http://127.0.0.1:' + provider.address().port;

/** The text of a function-call output: a string, a JSON list of MCP content blocks or a list of items. */
function outputText(output) {
  const blocks = typeof output === 'string' ? (() => { try { return JSON.parse(output); } catch { return output; } })() : output;
  return Array.isArray(blocks) ? blocks.map(block => block?.text ?? '').join(' / ') : String(blocks);
}

/** The tool the scripted model calls: the probe's `record`, or the shipped server's `open_spectorque`. */
let probeTool = 'record';

/** The probe tool as the model request exposes it: a child of an `mcp__<server>` namespace or a flat function. */
function findProbeTool(body) {
  const walk = (node, namespace) => {
    if (!node || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) { for (const item of node) { const hit = walk(item, namespace); if (hit) return hit; } return undefined; }
    if (typeof node.name === 'string' && /^mcp__/.test(node.name) && Array.isArray(node.tools)) namespace = node.name;
    if (typeof node.name === 'string' && node.name === probeTool && (namespace || /^mcp__/.test(node.name)) && (node.type === 'function' || node.parameters)) {
      return namespace ? { namespace, name: node.name } : { name: node.name };
    }
    for (const value of Object.values(node)) { const hit = walk(value, namespace); if (hit) return hit; }
    return undefined;
  };
  return walk(body.tools, undefined);
}

// -- fixtures ---------------------------------------------------------------------------------------------------
function git(cwd, ...gitArgs) {
  return execFileSync('git', ['-c', 'user.name=spike', '-c', 'user.email=spike@example.invalid', '-c', 'commit.gpgsign=false', ...gitArgs], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
}

async function writePlugin(root, variant, trace, sandboxState) {
  const plugin = join(root, 'plugins', 'probe');
  await mkdir(join(plugin, '.codex-plugin'), { recursive: true });
  await mkdir(join(root, '.agents', 'plugins'), { recursive: true });
  await copyFile(probeSource, join(plugin, 'probe-server.mjs'));
  await writeFile(join(root, '.agents', 'plugins', 'marketplace.json'), q({
    name: 'spike', plugins: [{ name: 'probe', source: { source: 'local', path: './plugins/probe' }, policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Developer Tools' }],
  }));
  const env = { SPECTORQUE_SPIKE_TRACE: trace, SPECTORQUE_SPIKE_LABEL: 'plugin-' + variant, ...(sandboxState ? { SPECTORQUE_SPIKE_SANDBOX_STATE: '1' } : {}) };
  const server = join(plugin, 'probe-server.mjs');
  if (variant === 'portable') {
    await writeFile(join(plugin, 'plugin.json'), q({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'probe', version: '0.0.1', description: 'Binding spike probe.' }));
    await writeFile(join(plugin, 'mcp.json'), q({ $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { probe: { type: 'stdio', command: 'node', args: ['${PLUGIN_ROOT}/probe-server.mjs'], env } } }));
    return;
  }
  await writeFile(join(plugin, '.codex-plugin', 'plugin.json'), q({ name: 'probe', version: '0.0.1', description: 'Binding spike probe.', mcpServers: './.mcp.json' }));
  await writeFile(join(plugin, '.mcp.json'), q({ mcpServers: { probe: { command: process.execPath, args: [server], env, ...(variant === 'legacy-cwd' ? { cwd: join(root, 'explicit-cwd') } : {}) } } }));
  if (variant === 'legacy-cwd') await mkdir(join(root, 'explicit-cwd'));
}

// -- Codex app-server driver ------------------------------------------------------------------------------------
function launch(argv, options) {
  const child = spawn(executable, argv, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
  const stderr = [];
  child.stderr.on('data', chunk => stderr.push(chunk));
  return { child, stderr: () => Buffer.concat(stderr).toString('utf8') };
}

async function appServer({ cwd, env }) {
  const { child, stderr } = launch(['app-server', '--stdio'], { cwd, env: { ...env, RUST_LOG: 'warn' } });
  const lines = createInterface({ input: child.stdout });
  const notifications = [];
  const pending = new Map();
  let sequence = 0;
  const fail = error => { for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(error); } pending.clear(); };
  child.on('error', fail);
  child.on('exit', () => fail(new Error('Codex app-server exited. ' + stderr().slice(-500))));
  const closed = once(child, 'close').catch(() => {});
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  const serverRequests = [];
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const waiter = pending.get(message.id);
    if (waiter && message.method === undefined) {
      clearTimeout(waiter.timer); pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error))); else waiter.resolve(message.result);
    } else if (message.id !== undefined && message.method) {
      serverRequests.push(message.method);
      send({ id: message.id, error: { code: -32601, message: 'Interactive requests are disabled in the spike.' } });
    } else if (message.method) {
      notifications.push(message);
    }
  });
  const request = (method, params, timeout = 30_000) => new Promise((resolveRequest, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Timed out: ' + method)); }, timeout);
    pending.set(id, { resolve: resolveRequest, reject, timer });
    send({ id, method, params });
  });
  const initialize = await request('initialize', { clientInfo: { name: 'spectorque_binding_spike', version: '0.1.0' }, capabilities: { experimentalApi: true } });
  send({ method: 'initialized', params: {} });
  async function turn(threadId, text, extra = {}) {
    const mark = notifications.length;
    await request('turn/start', { threadId, input: [{ type: 'text', text, text_elements: [] }], ...extra });
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const done = notifications.slice(mark).find(n => n.method === 'turn/completed' && n.params?.threadId === threadId);
      if (done) return done.params.turn?.status ?? 'unknown';
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('Turn did not complete.');
  }
  return {
    request, turn, initialize, serverRequests, stderr,
    async close() { lines.close(); child.kill(); await closed; },
  };
}

/** The probe's trace. A missing file (the probe never started, or the shipped server writes none) is empty; unreadable lines are kept as `invalid-trace-line` events. */
async function readTrace(path) {
  let text;
  try { text = await readFile(path, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return text.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return { event: 'invalid-trace-line' }; } });
}

// -- one scenario -----------------------------------------------------------------------------------------------
async function runScenario(definition) {
  const s = { expectListed: true, ...baseline, ...definition };
  if (s.realServer && !existsSync(shippedServer)) throw new Error('Run `npm run package:integrations` first: ' + shippedServer + ' is missing.');
  const root = await realpath(await mkdtemp(join(run, s.id + '-')));
  const repo = join(root, 'repo');
  const worktree = join(root, 'worktree');
  const plain = join(root, 'plain');
  const link = join(root, 'link');
  const elsewhere = join(root, 'elsewhere');
  await Promise.all([mkdir(repo), mkdir(plain), mkdir(elsewhere)]);
  git(repo, 'init', '-q', '--template=');
  await mkdir(join(repo, 'specs', 'one'), { recursive: true });
  await writeFile(join(repo, 'specs', 'one', 'spec.md'), '# Fixture\n');
  await writeFile(join(plain, 'note.md'), 'not a repository\n');
  const trace = join(root, 'trace.ndjson');

  if (s.project !== 'none') {
    await mkdir(join(repo, '.codex'));
    const server = join(root, 'project-probe.mjs');
    await copyFile(probeSource, server);
    // The shipped server is bound as `$spec-setup` writes it: cwd and SPECTORQUE_ROOT of this checkout.
    await writeFile(join(repo, '.codex', 'config.toml'), (s.realServer ? [
      '[mcp_servers.probe]', 'command = ' + q(process.execPath), 'args = [' + q(shippedServer) + ']', 'cwd = ' + q(repo),
      '[mcp_servers.probe.env]', 'SPECTORQUE_ROOT = ' + q(repo), '',
    ] : [
      '[mcp_servers.probe]', 'command = ' + q(process.execPath), 'args = [' + q(server) + ']',
      ...(s.project === 'cwd' ? ['cwd = ' + q(repo)] : []),
      '[mcp_servers.probe.env]', 'SPECTORQUE_SPIKE_TRACE = ' + q(trace), 'SPECTORQUE_SPIKE_LABEL = "project-' + s.project + '"',
      ...(s.sandboxState ? ['SPECTORQUE_SPIKE_SANDBOX_STATE = "1"'] : []), '',
    ]).join('\n'));
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'fixture');
  git(repo, 'worktree', 'add', '-q', '--detach', worktree);
  await symlink(repo, link);

  const home = join(root, 'home');
  await mkdir(home);
  const projects = [];
  if (s.trust !== 'unlisted') for (const path of [repo, worktree, plain]) projects.push('[projects.' + q(path) + ']', 'trust_level = ' + q(s.trust));
  await writeFile(join(home, 'config.toml'), [
    'model_provider = "spike"', 'model = "spike-model"', 'chatgpt_base_url = ' + q(providerUrl),
    '[model_providers.spike]', 'name = "Loopback spike"', 'base_url = ' + q(providerUrl + '/v1'), 'wire_api = "responses"',
    '[analytics]', 'enabled = false', '[feedback]', 'enabled = false', ...projects, '',
  ].join('\n'));
  const env = { ...process.env, CODEX_HOME: home };
  delete env.OPENAI_API_KEY; delete env.CODEX_API_KEY; delete env.CODEX_THREAD_ID;
  const cli = (...argv) => execFileSync(executable, argv, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  const result = { id: s.id, variable: s.variable, note: s.note, setup: { plugin: s.plugin, project: s.project, trust: s.trust, thread: s.thread, driver: s.driver, sandboxState: s.sandboxState } };
  if (s.plugin !== 'none') {
    await writePlugin(join(root, 'market'), s.plugin, trace, s.sandboxState);
    cli('plugin', 'marketplace', 'add', join(root, 'market'));
    cli('plugin', 'add', 'probe@spike');
  }
  const requestsBefore = providerLog.length;
  probeTool = s.realServer ? 'open_spectorque' : 'record';
  const cwds = { repo, subdirectory: join(repo, 'specs', 'one'), worktree, symlink: link, plain };
  result.paths = { repo, worktree, plain, link, elsewhere, subdirectory: cwds.subdirectory };

  if (s.driver === 'exec') {
    const cwd = cwds[s.thread];
    const argv = ['exec', '--skip-git-repo-check', '--json', '-C', cwd, 'call the probe'];
    const child = launch(argv, { cwd: elsewhere, env });
    child.child.stdin.end();
    let timer;
    const [code] = await Promise.race([once(child.child, 'close'), new Promise((_, reject) => { timer = setTimeout(() => { child.child.kill(); reject(new Error('codex exec timed out')); }, 90_000); })]).finally(() => clearTimeout(timer));
    result.exec = { exitCode: code, threadCwd: cwd };
    if (code !== 0) result.stderrTail = child.stderr().slice(-400);
  } else {
    const server = await appServer({ cwd: elsewhere, env });
    try {
      result.client = server.initialize.userAgent;
      result.threads = [];
      for (const spec of s.thread.split('+')) {
        const [start, override] = spec.split('>turn-');
        const cwd = cwds[start];
        const { thread } = await server.request('thread/start', { cwd, ephemeral: true, modelProvider: 'spike', model: 'spike-model' });
        const entry = { threadCwd: cwd, threadId: thread.id };
        const inventory = await server.request('mcpServerStatus/list', { threadId: thread.id });
        const status = inventory.data.find(item => item.name === 'probe');
        entry.inventory = { serverListed: Boolean(status), tools: status ? Object.keys(status.tools ?? {}) : [], otherServers: inventory.data.map(item => item.name).filter(name => name !== 'probe') };
        if (status && s.realServer) {
          // The shipped server: the answer to `open_spectorque` is what a Codex user sees.
          try {
            const direct = await server.request('mcpServer/tool/call', { threadId: thread.id, server: 'probe', tool: 'open_spectorque', arguments: {} });
            entry.open = { isError: Boolean(direct.isError), text: (direct.content ?? []).map(item => item.text), bindingMismatch: direct._meta?.bindingMismatch ?? false };
          } catch (error) { entry.open = { error: String(error.message).slice(0, 200) }; }
        } else if (status) {
          try {
            const direct = await server.request('mcpServer/tool/call', { threadId: thread.id, server: 'probe', tool: 'record', arguments: {} });
            entry.direct = { isError: Boolean(direct.isError), cwd: direct.structuredContent?.cwd };
          } catch (error) { entry.direct = { error: String(error.message).slice(0, 200) }; }
        }
        const turnsFrom = providerLog.length;
        entry.turn = await server.turn(thread.id, 'call the probe').catch(error => 'error: ' + error.message);
        // The shipped server's answer to the model is the tool output the scripted model receives next.
        if (s.realServer && entry.open) entry.open.turnText = providerLog.slice(turnsFrom).find(item => item.toolOutput !== undefined)?.toolOutput ?? null;
        if (override) {
          entry.override = { cwd: cwds[override], turn: await server.turn(thread.id, 'call the probe again', { cwd: cwds[override] }).catch(error => 'error: ' + error.message) };
        }
        result.threads.push(entry);
      }
      result.unansweredServerRequests = server.serverRequests;
      // Host warnings about plugins or MCP servers explain a server that is not listed.
      result.hostWarnings = server.stderr().replaceAll(/\u001b\[[0-9;]*m/gu, '').split('\n').filter(line => /plugin|mcp/iu.test(line)).slice(0, 8).map(line => line.slice(0, 900));
    } finally {
      await server.close();
    }
  }
  const requests = providerLog.slice(requestsBefore);
  result.provider = {
    responsesRequests: requests.filter(entry => entry.path.endsWith('/responses')).length,
    otherRequests: requests.filter(entry => !entry.path.endsWith('/responses')).map(entry => entry.method + ' ' + entry.path),
    toolCalls: requests.map(entry => entry.toolCall).filter(Boolean),
  };
  result.trace = await readTrace(trace);
  result.derived = await derive(result, { repo, worktree, cwds });
  result.problems = problemsOf(result, s);
  return result;
}

const real = path => realpath(path).catch(() => path);

/**
 * What a scenario that did not go as designed looks like, so a failed step is reported as a failure and not
 * recorded as the host not sending something: a turn or tool call that failed, a server that should have been
 * listed and was not, a call that could not be attributed to a thread, probe-side errors, and a shipped-server
 * answer that differs from the warning the scenario expects.
 */
function problemsOf(result, s) {
  const problems = [];
  if (result.exec && result.exec.exitCode !== 0) problems.push('codex exec exited ' + result.exec.exitCode + ': ' + (result.stderrTail ?? '').replaceAll(/\s+/gu, ' '));
  for (const thread of result.threads ?? []) {
    if (s.expectListed && !thread.inventory.serverListed) problems.push('the probe server was not listed' + (result.hostWarnings?.length ? ': ' + result.hostWarnings[0].slice(0, 200) : ''));
    if (!s.expectListed && thread.inventory.serverListed) problems.push('a server that should be gated was listed');
    for (const [name, value] of [['direct call', thread.direct], ['open_spectorque', thread.open]]) {
      if (value && (value.error || value.isError)) problems.push(name + ' failed: ' + (value.error ?? 'isError'));
    }
    for (const turn of [thread.turn, thread.override?.turn]) if (turn !== undefined && turn !== 'completed') problems.push('turn ended as ' + turn);
    if (s.realServer && s.expectWarning !== undefined && thread.open?.turnText !== undefined) {
      const warned = /Warning: /u.test(thread.open.turnText ?? '');
      if (warned !== s.expectWarning) problems.push('the model turn ' + (warned ? 'carried' : 'did not carry') + ' the binding warning, expected ' + (s.expectWarning ? 'one' : 'none'));
    }
  }
  if (s.expectListed && result.derived.some(row => row.via === 'unknown-thread')) problems.push('a probe call could not be attributed to a thread');
  const bad = result.trace.filter(event => ['handler-error', 'invalid-json', 'invalid-trace-line'].includes(event.event)).length;
  if (bad) problems.push(bad + ' probe-side errors in the trace');
  if (s.expectListed && !s.realServer && !result.trace.some(event => event.event === 'tools-call')) problems.push('the probe recorded no tool call');
  return problems;
}

/**
 * Relates every recorded path to the cwd the chat really had, before paths are made anonymous: the server's
 * process cwd, each turn-metadata workspace key and the sandbox-state cwd. `alias` is a path that resolves to
 * the same directory (a symbolic link).
 */
async function derive(result, { repo, worktree, cwds }) {
  const toplevel = { repo, subdirectory: repo, symlink: repo, worktree };
  async function relate(path, expected) {
    if (path === undefined || path === null) return 'absent';
    const top = expected.top && await real(expected.top);
    const resolved = await real(path);
    const same = resolved === expected.cwd;
    if (path === expected.cwd) return expected.cwd === top ? 'thread-cwd (is git root)' : 'thread-cwd';
    if (same) return 'alias of thread-cwd';
    if (top && path === top) return 'git-root';
    if (top && resolved === top) return 'alias of git-root';
    return 'other';
  }
  const expectation = async name => ({ cwd: await real(cwds[name]), top: toplevel[name] });
  const threads = new Map();
  for (const entry of result.threads ?? []) {
    const start = Object.keys(cwds).find(key => cwds[key] === entry.threadCwd);
    threads.set(entry.threadId, { start: await expectation(start), override: entry.override && await expectation(Object.keys(cwds).find(key => cwds[key] === entry.override.cwd)), turns: 0 });
  }
  if (result.exec) threads.set(undefined, { start: await expectation(Object.keys(cwds).find(key => cwds[key] === result.exec.threadCwd)), turns: 0 });
  const rows = [];
  for (const event of result.trace.filter(item => item.event === 'tools-call')) {
    const meta = event.meta ?? {};
    const thread = threads.get(result.exec ? undefined : meta.threadId);
    if (!thread) { rows.push({ via: 'unknown-thread' }); continue; }
    const turn = Boolean(meta['x-codex-turn-metadata']);
    const expected = turn && thread.turns++ >= 1 && thread.override ? thread.override : thread.start;
    const workspaces = Object.keys(meta['x-codex-turn-metadata']?.workspaces ?? {});
    const sandbox = meta['codex/sandbox-state']?.sandboxCwd;
    rows.push({
      via: turn ? 'model turn' : 'direct call',
      serverCwd: await relate(event.realCwd, expected),
      turnWorkspaces: turn ? (workspaces.length ? await Promise.all(workspaces.map(path => relate(path, expected))) : ['empty']) : 'not sent',
      sandboxCwd: sandbox === undefined ? 'not sent' : await relate(sandbox.startsWith('file://') ? decodeURIComponent(new URL(sandbox).pathname) : sandbox, expected),
    });
  }
  return rows;
}

// -- normalization and summary ----------------------------------------------------------------------------------
const homeDir = process.env.HOME;
function normalize(value) {
  let text = JSON.stringify(value);
  const replacements = [[run, '<RUN>'], [homeDir, '<HOME>']];
  for (const [from, to] of replacements) if (from) text = text.replaceAll(from, to).replaceAll(from.replaceAll('/', '\\/'), to);
  text = text.replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu, '<uuid>').replaceAll(/\b[0-9a-f]{40}\b/gu, '<sha>');
  return JSON.parse(text);
}

/** The sandbox policy is large and repeats under a deprecated alias: keep its cwd, type and writable paths. */
function compactMeta(meta) {
  if (!meta) return meta;
  const { 'codex/sandbox-state-meta': alias, ...rest } = meta;
  const state = rest['codex/sandbox-state'];
  if (state) {
    rest['codex/sandbox-state'] = {
      sandboxCwd: state.sandboxCwd,
      permissionProfile: state.permissionProfile?.type,
      writablePaths: (state.permissionProfile?.file_system?.entries ?? []).filter(entry => entry.access === 'write' && entry.path?.type === 'path').map(entry => entry.path.path),
      aliasIdentical: JSON.stringify(alias) === JSON.stringify(state),
    };
  }
  return rest;
}

function pick(scenario) {
  const pids = [...new Set(scenario.trace.map(event => event.pid))];
  const process = event => 'p' + (pids.indexOf(event.pid) + 1);
  const starts = scenario.trace.filter(event => event.event === 'start');
  const inits = scenario.trace.filter(event => event.event === 'initialize');
  const calls = scenario.trace.filter(event => event.event === 'tools-call');
  const roots = scenario.trace.filter(event => event.event === 'roots-list' || event.event === 'roots-not-advertised');
  const names = [...new Set(starts.flatMap(event => event.env.names))];
  return {
    processes: starts.map(event => ({ process: process(event), label: event.label, cwd: event.realCwd, pwd: event.env.values.PWD ?? null })),
    initialize: inits[0] && { protocolVersion: inits[0].params?.protocolVersion, clientInfo: inits[0].params?.clientInfo, capabilities: inits[0].params?.capabilities },
    envValues: starts[0]?.env.values,
    envNamesCodexOrPlugin: names.filter(name => /^(?:CODEX|PLUGIN|CLAUDE|SPECTORQUE|PWD|OLDPWD|INIT_CWD)/u.test(name)),
    roots: roots.map(event => ({ process: process(event), advertised: event.event === 'roots-list', ...(event.event === 'roots-list' ? { result: event.result } : {}) })),
    calls: calls.map(event => ({ process: process(event), cwd: event.realCwd, metaKeys: Object.keys(event.meta ?? {}), meta: compactMeta(event.meta) })),
  };
}

/** One row per scenario (repeats grouped): how often each relation to the chat's real cwd was observed. */
function summarize(report) {
  const groups = new Map();
  for (const item of report.scenarios) {
    const id = item.id.replace(/\.r\d+$/u, '');
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item);
  }
  const tally = values => {
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].map(([value, count]) => count === values.length ? value : value + ' ' + count + '/' + values.length).join('; ') || 'no call';
  };
  const lines = [
    '# Codex binding spike (#117)', '',
    'Codex `' + report.codex + '`, ' + report.platform + ', Node ' + report.node + '. ' + report.limits, '',
    'Relations are to the directory the chat really had: `thread-cwd`, `git-root`, `alias` (a symbolic link to it), `empty` (no workspace sent), `not sent`.', '',
    '| Scenario | Varies | Probe listed | Server process cwd (direct call) | Server process cwd (model turn) | Turn metadata `workspaces` | `sandboxCwd` (direct call) | `sandboxCwd` (model turn) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const [id, items] of groups) {
    const rows = items.flatMap(item => (item.derived ?? []).map(row => ({ ...row, item })));
    const calls = via => rows.filter(row => row.via === via);
    const listed = tally(items.flatMap(item => (item.threads ?? []).map(thread => thread.inventory?.serverListed ? 'yes' : 'no')).concat(items.filter(item => item.exec).map(item => (item.derived?.length ? 'yes' : 'no'))));
    const turns = calls('model turn');
    lines.push('| ' + [
      '`' + id + '`' + (items.some(item => item.error || item.problems?.length) ? ' (PROBLEMS)' : ''), items[0].variable, listed,
      tally(calls('direct call').map(row => row.serverCwd)),
      tally(turns.map(row => row.serverCwd)),
      tally(turns.map(row => Array.isArray(row.turnWorkspaces) ? row.turnWorkspaces.join(', ') : row.turnWorkspaces)),
      calls('direct call').length ? tally(calls('direct call').map(row => row.sandboxCwd)) : 'no call',
      turns.length ? tally(turns.map(row => row.sandboxCwd)) : 'no call',
    ].join(' | ') + ' |');
  }
  // Totals over every recorded call, so the claims in the docs are numbers a rerun can reproduce.
  const all = report.scenarios.flatMap(item => (item.derived ?? []).map(row => ({ ...row, setup: item.setup }))).filter(row => row.via === 'model turn' || row.via === 'direct call');
  const part = (rows, test) => rows.filter(test).length + '/' + rows.length;
  const turns = all.filter(row => row.via === 'model turn');
  const directs = all.filter(row => row.via === 'direct call');
  const advertised = row => row.setup.sandboxState;
  const inherits = row => row.setup.plugin === 'legacy' || (row.setup.plugin === 'none' && row.setup.project === 'nocwd');
  lines.push('', '## Totals', '',
    '- Process cwd equals the chat cwd when the server is registered without `cwd` (legacy plugin `.mcp.json`, project config): ' + part(all.filter(inherits), row => row.serverCwd.startsWith('thread-cwd')) + ' calls.',
    '- Turn metadata `workspaces` was empty on ' + part(turns, row => Array.isArray(row.turnWorkspaces) && row.turnWorkspaces[0] === 'empty') + ' model-turn calls.',
    '- `sandboxCwd` reached a server that advertised `codex/sandbox-state`: ' + part(turns.filter(advertised), row => row.sandboxCwd !== 'not sent') + ' model-turn calls and ' + part(directs.filter(advertised), row => row.sandboxCwd !== 'not sent') + ' direct app-server calls.',
    '- `sandboxCwd` reached a server that did not advertise it: ' + part(all.filter(row => !advertised(row)), row => row.sandboxCwd !== 'not sent') + ' calls.');
  const guarded = [...groups].filter(([, items]) => items.some(item => item.threads?.some(thread => thread.open)));
  if (guarded.length) {
    lines.push('', '## Shipped server, `open_spectorque` called through the host', '', '| Scenario | Direct call result | Model turn result |', '| --- | --- | --- |');
    for (const [id, items] of guarded) {
      const opens = items.flatMap(item => item.threads.map(thread => thread.open));
      lines.push('| `' + id + '` | ' + tally(opens.map(open => open.error ?? open.text.join(' / '))) + ' | ' + tally(opens.map(open => open.turnText?.replaceAll(/\s+/gu, ' ').replace(/^Wall time: [\d.]+ seconds Output: (?:\/ )?/u, '') ?? 'no tool output')) + ' |');
    }
  }
  const fact = report.scenarios.find(item => item.observed?.initialize);
  if (fact) {
    lines.push('', '`initialize` received by the probe: protocol `' + fact.observed.initialize.protocolVersion + '`, client `' + JSON.stringify(fact.observed.initialize.clientInfo) + '`, capabilities `' + JSON.stringify(fact.observed.initialize.capabilities) + '`. MCP roots were advertised in ' +
      report.scenarios.filter(item => item.observed?.roots.some(root => root.advertised)).length + ' of ' + report.scenarios.filter(item => item.observed?.roots.length).length + ' scenarios that started a probe.');
    lines.push('', 'Environment names the probe received (server started by a plugin): `' + (fact.observed.envNamesCodexOrPlugin.join('`, `') || 'none matching') + '` plus the host default set; `PLUGIN_ROOT`, `PWD` and `CODEX_*` were absent unless listed.');
  }
  return lines.join('\n') + '\n';
}

const repeat = Number(option('--repeat') ?? 1);
if (!Number.isInteger(repeat) || repeat < 1 || repeat > 50) throw new Error('--repeat must be an integer from 1 to 50.');
for (const id of only ?? []) if (!scenarios.some(item => item.id === id)) throw new Error('Unknown scenario: ' + id + '. Use --list.');
const selected = scenarios.filter(item => !only || only.includes(item.id)).flatMap(item =>
  Array.from({ length: repeat }, (_, index) => repeat === 1 ? item : { ...item, id: item.id + '.r' + (index + 1) }));
const results = [];
try {
  for (const definition of selected) {
    process.stderr.write('scenario ' + definition.id + '\n');
    try {
      results.push(await runScenario(definition));
    } catch (error) {
      results.push({ id: definition.id, variable: definition.variable, note: definition.note, error: String(error.stack ?? error).slice(0, 2000), trace: [] });
    }
  }
} finally {
  await new Promise(done => provider.close(done));
}

const codexVersion = (() => { try { return execFileSync(executable, ['--version'], { encoding: 'utf8' }).trim(); } catch (error) { return 'unavailable: ' + error.message; } })();
const report = normalize({
  schema: 'spectorque.codex-binding-spike/1',
  generated: new Date().toISOString().slice(0, 10),
  codex: codexVersion,
  node: process.version,
  platform: process.platform + '/' + process.arch,
  limits: 'Headless app-server and exec against a scripted loopback provider with a dependency-free probe server. It is not Codex Desktop and not a native client acceptance.',
  scenarios: results.map(item => ({ ...item, observed: pick(item) })),
});
await writeFile(join(out, 'codex-binding-spike.json'), JSON.stringify(report, null, 2) + '\n');
await writeFile(join(out, 'codex-binding-spike.md'), summarize(report));
const failed = results.filter(item => item.error || item.problems?.length);
console.log(JSON.stringify({ out, scenarios: results.length, failed: failed.map(item => ({ id: item.id, problems: item.error ? [item.error.split('\n')[0]] : item.problems })) }, null, 2));
if (failed.length) process.exitCode = 1;
