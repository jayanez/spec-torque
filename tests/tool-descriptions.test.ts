import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { createRemoteHandler } from '../src/remote/server.js';

type Tool = { name: string; inputSchema: { properties?: Record<string, { description?: string; maxLength?: number }> }; _meta?: { ui?: { visibility?: string[] } } };

const initialize = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'descriptions', version: '1' } } };
const list = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };

async function spawned(t: TestContext, entry: string): Promise<Tool[]> {
  const child = spawn(process.execPath, ['--import', 'tsx', entry], { env: { ...process.env, SPECTORQUE_ROOT: resolve('fixtures') }, stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(() => { child.kill(); });
  const send = (message: unknown) => child.stdin.write(JSON.stringify(message) + '\n');
  const timer = setTimeout(() => child.kill(), 30_000);
  try {
    send(initialize);
    for await (const line of createInterface({ input: child.stdout })) {
      const message = JSON.parse(line);
      if (message.id === 1) { send({ jsonrpc: '2.0', method: 'notifications/initialized' }); send(list); }
      if (message.id === 2) return message.result.tools;
    }
  } finally { clearTimeout(timer); }
  throw new Error(entry + ' ended without listing its tools.');
}

async function hosted(): Promise<Tool[]> {
  const response = await createRemoteHandler()(new Request('https://spectorque.test/mcp', { method: 'POST', body: JSON.stringify(list),
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' } }), {});
  const text = await response.text();
  return JSON.parse(text.startsWith('{') ? text : text.split('\n').find(line => line.startsWith('data:'))!.slice(5)).result.tools;
}

const servers: Record<string, { tools: (t: TestContext) => Promise<Tool[]>; names: string[] }> = {
  stdio: { tools: t => spawned(t, 'src/mcp.ts'), names: ['analyze_specs', 'create_specs', 'discover_specs', 'export_report', 'propose_refinement', 'refinement_context', 'spectorque_status', 'verify_changes'] },
  hosted: { tools: hosted, names: ['analyze_specs', 'create_specs', 'export_report', 'propose_refinement', 'refinement_context', 'spectorque_status', 'verify_changes'] },
  codex: { tools: t => spawned(t, 'integrations/codex/server.ts'), names: ['open_spectorque'] },
};

for (const [server, { tools, names }] of Object.entries(servers)) {
  test(`every model-visible parameter of the ${server} server has a description`, async t => {
    // A tool whose visibility names only the app is called by the panel, and the model never sees its schema.
    const visible = (await tools(t)).filter(tool => tool._meta?.ui?.visibility?.includes('model') ?? true);
    assert.deepEqual(visible.map(tool => tool.name).sort(), names);
    const missing = visible.flatMap(tool => Object.entries(tool.inputSchema.properties ?? {})
      .filter(([, parameter]) => !parameter.description?.trim()).map(([name]) => `${tool.name}.${name}`));
    assert.deepEqual(missing, []);
    const replacement = visible.find(tool => tool.name === 'propose_refinement')?.inputSchema.properties?.replacement;
    if (replacement) assert.equal(replacement.maxLength, 20_000);
  });
}
