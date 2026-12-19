import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRemoteHandler } from '../src/remote/server.js';

// Snapshot of what a client sees of the hosted server: the instructions and the full tools/list (names, descriptions, input schemas, annotations).
// Directories re-review a plugin's tools after publication (OpenAI does; Anthropic reviews the server), so a change here must be deliberate:
// update the fixture in the same change with `UPDATE_SNAPSHOT=1 npx tsx --test tests/remote-tools-snapshot.test.ts` and review the diff.
const fixture = resolve(import.meta.dirname, 'fixtures/remote/tools-list.json');
const handle = createRemoteHandler();
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' };
async function rpc(body: unknown): Promise<any> {
  const response = await handle(new Request('https://spectorque.test/mcp', { method: 'POST', headers: HEADERS, body: JSON.stringify(body) }), {});
  assert.equal(response.status, 200);
  const text = await response.text();
  return JSON.parse(text.startsWith('{') ? text : text.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).at(-1)!);
}

test('the hosted tools/list and instructions match the committed snapshot', async () => {
  const started = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'snapshot', version: '1' } } });
  const listed = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = [...listed.result.tools].sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
  const actual = { instructions: started.result.instructions, tools };
  if (process.env.UPDATE_SNAPSHOT === '1') await writeFile(fixture, JSON.stringify(actual, null, 2) + '\n');
  assert.deepEqual(actual, JSON.parse(await readFile(fixture, 'utf8')), 'The hosted tool surface changed. If that is intended, regenerate the fixture (see the comment above) and note that directories re-review tool changes.');
});
