// Dependency-free MCP stdio probe for the Codex binding spike (#117). It records what a host gives a
// server it launches: process cwd, selected environment, the initialize request, whether the client
// advertises roots (and what roots/list returns), and the `_meta` of every tool call. It reads no
// project document and writes only the NDJSON trace named by SPECTORQUE_SPIKE_TRACE.
import { appendFileSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';

const tracePath = process.env.SPECTORQUE_SPIKE_TRACE;
const advertiseSandboxState = process.env.SPECTORQUE_SPIKE_SANDBOX_STATE === '1';
const label = process.env.SPECTORQUE_SPIKE_LABEL ?? 'probe';
// Names whose values are recorded as they are. Every other variable is recorded by name only.
const valueNames = /^(?:PWD|OLDPWD|INIT_CWD|PLUGIN_ROOT|PLUGIN_DATA|CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CODEX_[A-Z0-9_]*|SPECTORQUE_[A-Z0-9_]*)$/u;
const secretNames = /KEY|TOKEN|SECRET|AUTH|PASSWORD/iu;

if (!tracePath) { process.stderr.write('SPECTORQUE_SPIKE_TRACE is not set.\n'); process.exit(2); }

function trace(event, data = {}) {
  try {
    appendFileSync(tracePath, JSON.stringify({ event, label, pid: process.pid, ...data }) + '\n');
  } catch (error) {
    // A trace that cannot be written must be loud: the run would otherwise read as "the host sent nothing".
    process.stderr.write('Cannot write the spike trace: ' + error.message + '\n');
  }
}

function environment() {
  const names = Object.keys(process.env).sort();
  const values = {};
  for (const name of names) if (valueNames.test(name) && !secretNames.test(name)) values[name] = process.env[name];
  return { names: names.filter(name => !secretNames.test(name)), values };
}

function cwdRecord() {
  let real = null;
  try { real = realpathSync(process.cwd()); } catch { /* the directory may have been removed */ }
  return { cwd: process.cwd(), realCwd: real, argv: process.argv.slice(1) };
}

const out = message => process.stdout.write(JSON.stringify(message) + '\n');
const pending = new Map();
let nextId = 1000;
let clientCapabilities = {};

function request(method, params) {
  const id = nextId++;
  return new Promise(resolve => {
    const timer = setTimeout(() => { pending.delete(id); resolve({ timedOut: true }); }, 3000);
    pending.set(id, value => { clearTimeout(timer); resolve(value); });
    out({ jsonrpc: '2.0', id, method, params });
  });
}

const tools = [{
  name: 'record',
  description: 'Return the cwd, environment names and request metadata this server received.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}];

async function handle(message) {
  const { id, method, params } = message;
  if (method === undefined) {
    // A response to a request this server sent (roots/list).
    pending.get(id)?.(message.error ? { error: message.error } : message.result);
    pending.delete(id);
    return;
  }
  if (method === 'initialize') {
    clientCapabilities = params?.capabilities ?? {};
    trace('initialize', { params, ...cwdRecord(), env: environment() });
    out({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {}, ...(advertiseSandboxState ? { experimental: { 'codex/sandbox-state': {} } } : {}) },
        serverInfo: { name: 'spectorque-binding-spike', version: '0.0.1' },
      },
    });
  } else if (method === 'notifications/initialized') {
    // Ask for roots only when the client advertised the capability; a client that did not must not be asked.
    if (clientCapabilities.roots) {
      const result = await request('roots/list', {});
      trace(result?.timedOut ? 'roots-list-timeout' : 'roots-list', { result });
    }
    else trace('roots-not-advertised', { capabilities: clientCapabilities });
  } else if (method === 'tools/list') {
    out({ jsonrpc: '2.0', id, result: { tools } });
  } else if (method === 'tools/call') {
    const record = { ...cwdRecord(), tool: params?.name, meta: params?._meta ?? null, env: environment() };
    trace('tools-call', record);
    out({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'recorded' }], structuredContent: { cwd: record.cwd, realCwd: record.realCwd, metaKeys: Object.keys(params?._meta ?? {}) } } });
  } else if (method === 'ping') {
    out({ jsonrpc: '2.0', id, result: {} });
  } else if (id !== undefined) {
    out({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  }
}

trace('start', { ...cwdRecord(), env: environment() });
const lines = createInterface({ input: process.stdin });
lines.on('line', line => {
  let message;
  try { message = JSON.parse(line); } catch { trace('invalid-json'); return; }
  handle(message).catch(error => trace('handler-error', { message: String(error) }));
});
lines.on('close', () => { trace('stdin-closed'); process.exit(0); });
