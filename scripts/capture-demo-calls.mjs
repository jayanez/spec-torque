// Real calls to the hosted SpecTorque MCP server for the demo video. Nothing here is mocked:
// every response shown in the video comes from https://mcp.spectorque.dev/mcp at capture time.
// The prompts are the OpenAI review test cases in integrations/codex-directory/.codex-plugin/plugin.json.
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export const ENDPOINT = 'https://mcp.spectorque.dev/mcp';
// The server allows 10 requests per 10 s per IP; one call every 1.5 s stays well below it.
const PACE_MS = 1500;
let id = 0;

async function rpc(method, params) {
  await delay(PACE_MS);
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  if (!response.ok) throw new Error(`${method}: HTTP ${response.status}`);
  const text = await response.text();
  const data = text.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6))).find(m => m.id === id) ?? JSON.parse(text);
  if (data.error) throw new Error(`${method}: ${data.error.message}`);
  return data.result;
}

const call = async (name, args) => {
  const result = await rpc('tools/call', { name, arguments: args });
  if (result.isError) throw new Error(`${name}: ${result.content?.[0]?.text}`);
  return { name, args, text: result.content.map(c => c.text ?? '').join('\n'), structured: result.structuredContent };
};

// The spec text after the colon of a test-case prompt, and the path it names.
const specOf = prompt => prompt.slice(prompt.indexOf('\n\n') + 2);

export async function runDemoCalls() {
  const manifest = JSON.parse(await readFile('integrations/codex-directory/.codex-plugin/plugin.json', 'utf8'));
  const cases = manifest.extensions['com.openai'].review.test_cases;
  const [analyze, exportCase, draft, refine, compare] = cases.positive;
  const path = 'specs/booking/spec.md';
  const set = content => ({ name: 'Room booking', artifacts: [{ path, content }] });

  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spectorque-demo-capture', version: '1' } });
  const tools = (await rpc('tools/list')).tools.map(t => ({ name: t.name, title: t.title, readOnly: t.annotations?.readOnlyHint === true }));

  const spec = specOf(analyze.prompt);
  const scenes = [];
  scenes.push({ case: analyze, calls: [await call('analyze_specs', { set: set(spec) })] });
  scenes.push({ case: exportCase, calls: [await call('export_report', { set: set(specOf(exportCase.prompt)) })] });
  scenes.push({ case: draft, calls: [await call('create_specs', {
    name: 'Meeting room booking', purpose: 'Users can book a meeting room.', actors: '', behavior: ['Users can book a meeting room.'],
    success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'en',
  })] });
  const refineSpec = specOf(refine.prompt);
  const line = refineSpec.split('\n').findIndex(l => l.startsWith('FR-001')) + 1;
  const context = await call('refinement_context', { content: refineSpec, line, language: 'en' });
  const proposal = await call('propose_refinement', {
    content: refineSpec, line, path,
    // The server refuses invented quantities, so the rewrite asks for the missing product decision.
    replacement: 'FR-001: The system MUST be [NEEDS CLARIFICATION: define the response-time limit and measurement conditions].',
    reason: '"fast" has no measurable limit; the rewrite keeps FR-001 and MUST and asks for the missing decision.',
  });
  scenes.push({ case: refine, calls: [context, proposal] });
  const before = compare.prompt.split('Before:\n')[1].split('\n\nAfter:\n')[0];
  const after = compare.prompt.split('\n\nAfter:\n')[1];
  scenes.push({ case: compare, calls: [await call('verify_changes', { base: { name: 'before', artifacts: [{ path, content: before }] }, head: { name: 'after', artifacts: [{ path, content: after }] } })] });
  return { endpoint: ENDPOINT, server: init.serverInfo, capturedAt: new Date().toISOString(), tools, scenes, negative: cases.negative };
}
