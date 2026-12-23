import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRemoteHandler, MAX_BODY_BYTES, type RemoteEnv } from '../src/remote/server.js';
import worker from '../src/remote/worker.js';
import { compareChanges, classifyArtifact } from '../src/core.js';
import { refinementRequest } from '../src/core/refine.js';
import { readPlanning } from '../src/node/planning.js';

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
const REMOTE_TOOLS = ['analyze_specs', 'create_specs', 'export_report', 'propose_refinement', 'refinement_context', 'spectorque_status', 'verify_changes'];

test('initialize and tools/list name the seven read-only tools', async () => {
  const started = await rpc(init);
  assert.equal(started.result.serverInfo.name, 'spectorque');
  const { result } = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.deepEqual(result.tools.map((t: { name: string }) => t.name).sort(), REMOTE_TOOLS);
  for (const t of result.tools) {
    // Directory review requires a human title and the read-only hints on every tool.
    assert.ok(typeof t.title === 'string' && t.title.trim().length > 0 && t.title.length <= 64, `${t.name} has a title`);
    assert.deepEqual(t.annotations, { title: t.title, readOnlyHint: true, destructiveHint: false, openWorldHint: false }, t.name);
  }
  assert.equal(new Set(result.tools.map((t: { title: string }) => t.title)).size, REMOTE_TOOLS.length, 'titles are distinct');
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
test('verify_changes compares two supplied sets and spectorque_status reads status and roadmap', async () => {
  const head = { name: 'booking', artifacts: await documents() };
  const base = { name: 'booking', artifacts: head.artifacts.map(a => ({ ...a, content: a.content.replace(/\bMUST\b/u, 'SHOULD') })) };
  const verified = await tool('verify_changes', { base, head });
  assert.ok(!verified.isError, JSON.stringify(verified));
  const report = verified.structuredContent.result;
  assert.equal(report.schemaVersion, '1.0');
  assert.equal(report.scope.mode, 'all');
  assert.ok(report.lines.total > 0 && report.lines.changed > 0);
  for (const key of ['definitions', 'checks', 'outOfScope', 'findings', 'limit']) assert.ok(key in report, key);
  const same = (await tool('verify_changes', { base: head, head })).structuredContent.result;
  assert.equal(same.lines.changed, 0);
  for (const view of ['status', 'roadmap']) {
    const status = await tool('spectorque_status', { set: head, view });
    assert.ok(!status.isError, JSON.stringify(status));
    assert.equal(status.structuredContent.result.view, view);
    assert.ok(Array.isArray(status.structuredContent.result.units));
  }
  assert.equal((await tool('spectorque_status', { set: head })).structuredContent.result.view, 'status');
});
test('verify_changes returns what compareChanges returns for the supplied sets, base-only features included', async () => {
  const head = { name: 'booking', artifacts: await documents() };
  const removed = { path: 'specs/legacy/spec.md', content: '# Legacy\n\nFR-001: The system MUST archive old bookings.\n' };
  const base = { name: 'booking', artifacts: [...head.artifacts.map(a => ({ ...a, content: a.content.replace(/\bMUST\b/u, 'SHOULD') })), removed] };
  const classified = (set: typeof base) => ({ name: set.name, artifacts: set.artifacts.map(a => classifyArtifact(a.path, a.content)) });
  const [b, h] = [classified(base), classified(head)];
  const features = [...new Set([...b.artifacts, ...h.artifacts].filter(a => a.role !== 'instructions' && !a.archived).map(a => a.featureId))].sort();
  const expected = await compareChanges(b, h, { base: { requested: 'supplied base set', commit: '' }, uncommitted: false, scope: { mode: 'all', features, paths: null }, changedOutside: [], partial: [] });
  assert.ok(expected.scope.features.includes('specs/legacy'), 'the feature present only in base is in scope');
  const actual = (await tool('verify_changes', { base, head })).structuredContent.result;
  assert.deepEqual(actual.scope, JSON.parse(JSON.stringify(expected.scope)));
  const { limit: actualLimit, ...actualRest } = actual, { limit: expectedLimit, ...expectedRest } = expected;
  assert.deepEqual(actualRest, JSON.parse(JSON.stringify(expectedRest)));
  assert.ok(actualLimit.startsWith(expectedLimit));
  assert.match(actualLimit, /git was not read/u);
});
test('spectorque_status returns the report the local tool prints for the same documents', async () => {
  const set = { name: 'booking', artifacts: await documents() };
  for (const view of ['status', 'roadmap'] as const) assert.deepEqual((await tool('spectorque_status', { set, view })).structuredContent.result, JSON.parse(JSON.stringify(await readPlanning('fixtures/en-complete', view))), view);
});
test('spectorque_status refuses impact and changed as local only, and both tools validate their input', async () => {
  const set = { name: 'booking', artifacts: await documents() };
  for (const args of [{ set, view: 'impact' }, { set, view: 'impact', base: 'main' }, { set, changed: true }, { set, base: 'main' }]) {
    const refused = await tool('spectorque_status', args);
    assert.equal(refused.isError, true);
    assert.match(refused.content[0].text, /local only/u);
  }
  assert.equal((await tool('spectorque_status', { set, view: 'nope' })).isError, true);
  assert.equal((await tool('spectorque_status', {})).isError, true);
  assert.equal((await tool('verify_changes', { base: set })).isError, true);
  assert.equal((await tool('verify_changes', { base: set, head: { name: 'x', artifacts: 'text' } })).isError, true);
  const { result } = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const by = (name: string) => result.tools.find((t: { name: string }) => t.name === name).inputSchema;
  assert.deepEqual([...by('verify_changes').required].sort(), ['base', 'head']);
  assert.ok(by('spectorque_status').required.includes('set'));
});
test('refinement_context carries the text around the line of a document over the limit', async () => {
  const content = Array.from({ length: 500 }, (_, i) => `- FR-${i + 1}: The system MUST keep record ${i + 1}.`).join('\n');
  const { prompt } = (await tool('refinement_context', { content, line: 400 })).structuredContent.result;
  assert.equal(prompt, refinementRequest(content, 400).prompt);
  assert.ok(prompt.includes('FR-399:') && !prompt.includes('FR-1:'));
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
  for (const [body, extra] of [[envelope, headers], [envelope, {}], [{ ...envelope, method: 'ping' }, headers]] as const) {
    const response = await call(body, {}, extra);
    assert.doesNotMatch(response.headers.get('content-type') ?? '', /text\/event-stream/u);
    const parsed = await response.json();
    assert.equal(parsed.error?.code, -32601);
  }
});
test('a batch holding subscriptions/listen is refused whole, one error per request with an id', async () => {
  const listen = { jsonrpc: '2.0', id: 7, method: 'subscriptions/listen', params: {} };
  const response = await call([listen, { jsonrpc: '2.0', id: 8, method: 'tools/list' }, { jsonrpc: '2.0', method: 'notifications/initialized' }]);
  assert.equal(response.status, 200);
  assert.doesNotMatch(response.headers.get('content-type') ?? '', /text\/event-stream/u);
  const parsed = await response.json();
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((entry: any) => [entry.id, entry.error.code]), [[7, -32601], [8, -32600]]);
  assert.match(parsed[1].error.message, /^Batch refused: it contains subscriptions\/listen/u);
  const alone = await (await call([{ jsonrpc: '2.0', id: 9, method: 'tools/list' }])).text();
  assert.doesNotMatch(alone, /Batch refused/u);
  const notificationsOnly = await call([{ jsonrpc: '2.0', method: 'subscriptions/listen', params: {} }, { jsonrpc: '2.0', method: 'notifications/initialized' }]);
  assert.equal(notificationsOnly.status, 202);
  assert.equal(await notificationsOnly.text(), '');
});
test('only POST /mcp reaches the handler; other paths and methods are refused', async () => {
  assert.equal((await call(init, {}, {}, '/')).status, 404);
  assert.equal((await call(init, {}, {}, '/mcp/')).status, 404);
  assert.equal((await call(init, {}, {}, '/api/workspace')).status, 404);
  for (const method of ['GET', 'DELETE']) assert.equal((await handle(new Request('https://spectorque.test/mcp', { method, headers: HEADERS }))).status, 405, method);
});
test('Origin: any request that carries one is refused, server-to-server calls pass', async () => {
  assert.equal((await call(init)).status, 200);
  for (const origin of ['https://chatgpt.com', 'https://chat.openai.com', 'null', 'https://chatgpt.com.evil.test', 'https://evil.test']) assert.equal((await call(init, {}, { origin })).status, 403, origin);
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
  await tool('verify_changes', { base: 'SECRET-CONTENT', head: 'SECRET-CONTENT' });
  await tool('spectorque_status', { set: { name: 'secret-name', artifacts: [{ path: 'specs/a/tasks.md', content: '- [ ] T001 SECRET-CONTENT' }] }, view: 'impact' });
  await tool('analyze_specs', { set: { name: 'secret-name', artifacts: [{ path: 'a.md', content: 'FR-001: SECRET-CONTENT MUST work.' }] } });
  assert.deepEqual(seen, []);
});
