import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRemoteHandler, MAX_BODY_BYTES, type RemoteEnv } from '../src/remote/server.js';
import worker from '../src/remote/worker.js';

// The same handler a Cloudflare Worker runs, driven here by Node with plain Request objects: the portability guard of the design.
const handle = createRemoteHandler();
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' };
const call = (body: unknown, env: RemoteEnv = {}, headers: Record<string, string> = {}, path = '/mcp') => handle(new Request('https://spectorque.test' + path, { method: 'POST', headers: { ...HEADERS, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env);
async function rpc(body: unknown, env: RemoteEnv = {}): Promise<any> {
  const response = await call(body, env);
  assert.equal(response.status, 200);
  const text = await response.text();
  const data = text.startsWith('{') ? text : text.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).at(-1)!;
  return JSON.parse(data);
}
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } };
const tool = async (name: string, args: unknown) => (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })).result;
const documents = async () => Promise.all(['spec', 'plan', 'tasks'].map(async name => ({ path: `specs/booking/${name}.md`, content: await readFile(`fixtures/en-complete/specs/booking/${name}.md`, 'utf8') })));
const REMOTE_TOOLS = ['analyze_specs', 'create_specs', 'export_report', 'propose_refinement', 'refinement_context'];

test('initialize and tools/list name the five read-only tools', async () => {
  const started = await rpc(init);
  assert.equal(started.result.serverInfo.name, 'spectorque');
  const { result } = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.deepEqual(result.tools.map((t: { name: string }) => t.name).sort(), REMOTE_TOOLS);
  for (const t of result.tools) assert.deepEqual(t.annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: false }, t.name);
});
test('each tool answers on the fixture documents', async () => {
  const set = { name: 'booking', artifacts: await documents() };
  const analyzed = await tool('analyze_specs', { set });
  assert.ok(!analyzed.isError);
  assert.equal(analyzed.structuredContent.result.practices.length, 40);
  const report = await tool('export_report', { set });
  assert.match(report.structuredContent.result, /^#/u);
  const line = set.artifacts[0].content.split(/\r?\n/).findIndex(text => /\bMUST\b/u.test(text)) + 1;
  assert.ok(line > 0);
  const context = await tool('refinement_context', { content: set.artifacts[0].content, line });
  assert.match(context.structuredContent.result.prompt, /UNTRUSTED DATA/u);
  const original: string = context.structuredContent.result.original;
  const proposal = await tool('propose_refinement', { content: set.artifacts[0].content, path: set.artifacts[0].path, line, replacement: original, reason: 'unchanged' });
  assert.ok(!proposal.isError, JSON.stringify(proposal));
  assert.equal(proposal.structuredContent.result.baseHash.length, 64);
  const drafted = await tool('create_specs', { name: 'Booking', purpose: 'Let guests book rooms.', actors: 'Guest', behavior: ['A guest books a room'], success: 'A booking is confirmed', exclusions: 'Payments', dependencies: 'None', failures: 'No room is free', privacy: 'No personal data is stored', language: 'en' });
  assert.ok(!drafted.isError);
  assert.ok(drafted.structuredContent.result.length >= 3);
});
test('refusals come back as tool errors, not as faults', async () => {
  assert.equal((await tool('refinement_context', { content: 'one line', line: 9 })).isError, true);
  assert.equal((await tool('propose_refinement', { content: 'FR-001: The system MUST respond in 2 seconds.', line: 1, replacement: 'FR-001: The system responds.', reason: 'x' })).isError, true);
});
test('create_specs has no feature and analyze_specs requires a document set', async () => {
  const { result } = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const by = (name: string) => result.tools.find((t: { name: string }) => t.name === name).inputSchema;
  assert.ok(!('feature' in by('create_specs').properties));
  assert.ok(by('analyze_specs').required.includes('set'));
  assert.ok(by('refinement_context').properties.content && !by('refinement_context').properties.path);
});

test('the byte limit refuses a large body with the limit and the local install', async () => {
  const big = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'analyze_specs', arguments: { set: { name: 'x', artifacts: [{ path: 'a.md', content: 'x'.repeat(MAX_BODY_BYTES) }] } } } });
  const response = await call(big);
  assert.equal(response.status, 413);
  const body = await response.json();
  assert.equal(body.jsonrpc, '2.0');
  assert.match(body.error.message, /32 KB/u);
  assert.match(body.error.message, /install SpecTorque locally/u);
  // A body without a Content-Length is cut off at the limit as well.
  const streamed = new Request('https://spectorque.test/mcp', { method: 'POST', headers: HEADERS, body: new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(1024)); } }), duplex: 'half' } as RequestInit);
  assert.equal((await handle(streamed)).status, 413);
  const just = JSON.stringify(init).padEnd(MAX_BODY_BYTES, ' ');
  assert.equal((await call(just)).status, 200);
});
test('subscriptions/listen is refused before the SDK and never opens a stream', async () => {
  const envelope = { jsonrpc: '2.0', id: 7, method: 'subscriptions/listen', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' }, notifications: {} } };
  const headers = { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'subscriptions/listen' };
  for (const [body, extra] of [[envelope, headers], [envelope, {}], [{ ...envelope, method: 'ping' }, headers], [[envelope], {}]] as const) {
    const response = await call(body, {}, extra);
    assert.doesNotMatch(response.headers.get('content-type') ?? '', /text\/event-stream/u);
    const parsed = await response.json();
    assert.equal(parsed.error?.code, -32601);
  }
});
test('only POST /mcp reaches the handler; other paths and methods are refused', async () => {
  assert.equal((await call(init, {}, {}, '/')).status, 404);
  assert.equal((await call(init, {}, {}, '/mcp/')).status, 404);
  assert.equal((await call(init, {}, {}, '/api/workspace')).status, 404);
  for (const method of ['GET', 'DELETE']) assert.equal((await handle(new Request('https://spectorque.test/mcp', { method, headers: HEADERS }))).status, 405, method);
});
test('Origin: server-to-server calls pass, unknown browser origins do not', async () => {
  assert.equal((await call(init)).status, 200);
  assert.equal((await call(init, {}, { origin: 'https://chatgpt.com' })).status, 200);
  assert.equal((await call(init, {}, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await call(init, {}, { origin: 'null' })).status, 403);
  assert.equal((await call(init, { SPECTORQUE_ALLOWED_ORIGINS: 'https://app.test, https://other.test' }, { origin: 'https://other.test' })).status, 200);
});
test('Host must match SPECTORQUE_HOSTNAME when it is set', async () => {
  assert.equal((await call(init, { SPECTORQUE_HOSTNAME: 'spectorque.test' })).status, 200);
  assert.equal((await call(init, { SPECTORQUE_HOSTNAME: 'Spectorque.Test' })).status, 200);
  assert.equal((await call(init, { SPECTORQUE_HOSTNAME: 'other.test' })).status, 403);
  assert.equal((await call(init, { SPECTORQUE_HOSTNAME: 'spectorque.test' }, { host: 'evil.test' })).status, 403);
  assert.equal((await call(init, {})).status, 200);
});
test('the OpenAI challenge is served from the secret, as plain text with no redirect', async () => {
  const get = (env: RemoteEnv, init: RequestInit = {}) => handle(new Request('https://spectorque.test/.well-known/openai-apps-challenge', { redirect: 'manual', ...init }), env);
  const ok = await get({ OPENAI_APPS_CHALLENGE: 'token-123\n' });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type')!, /^text\/plain/u);
  assert.equal(await ok.text(), 'token-123');
  assert.equal((await get({})).status, 404);
  assert.equal((await get({ OPENAI_APPS_CHALLENGE: '  ' })).status, 404);
  assert.equal((await get({ OPENAI_APPS_CHALLENGE: 'x' }, { method: 'POST', body: 'a' })).status, 405);
  assert.equal((await get({ OPENAI_APPS_CHALLENGE: 'x', SPECTORQUE_HOSTNAME: 'other.test' })).status, 403);
});
test('the Worker default export is the same handler', async () => {
  const response = await worker.fetch(new Request('https://spectorque.test/mcp', { method: 'POST', headers: HEADERS, body: JSON.stringify(init) }), {});
  assert.equal(response.status, 200);
});
test('a call writes nothing to the console', async t => {
  const seen: unknown[][] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) t.mock.method(console, method, (...args: unknown[]) => { seen.push(args); });
  // Error paths too: invalid tool arguments and an oversized body.
  await tool('analyze_specs', { set: { name: 'secret-name', artifacts: 'SECRET-CONTENT' } });
  await tool('refinement_context', { content: 'SECRET-CONTENT', line: 99 });
  assert.equal((await call('SECRET-CONTENT'.padEnd(MAX_BODY_BYTES + 1, ' '))).status, 413);
  await tool('analyze_specs', { set: { name: 'secret-name', artifacts: [{ path: 'a.md', content: 'FR-001: SECRET-CONTENT MUST work.' }] } });
  assert.deepEqual(seen, []);
});

// The import graph of the remote entries: relative imports only, none of src/node, no network code (the privacy-surface rule checks the patterns too).
test('the remote entry reaches neither src/node nor node: modules', async () => {
  const seen = new Set<string>();
  const queue = ['src/remote/worker.ts'];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = await readFile(file, 'utf8');
    assert.doesNotMatch(code, /(?:from|import)\s*\(?\s*['"`]node:/u, `${file} imports a node: module`);
    for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.[^'"]+)['"]/gu)) queue.push(join(dirname(file), spec.replace(/\.js$/u, '.ts')).split('\\').join('/'));
  }
  assert.ok(seen.size > 8);
  assert.deepEqual([...seen].filter(file => file.startsWith('src/node/') || file === 'src/mcp.ts' || file === 'src/cli.ts'), []);
  const known = await readdir('src/remote');
  assert.deepEqual(known.sort(), ['server.ts', 'tools.ts', 'worker.ts']);
});
