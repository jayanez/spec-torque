import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { analyze, markdownReport } from '../src/core.js';
import { creditFor } from '../src/core/confirmation.js';
import { terminalSummary } from '../src/integration.js';
import { contentHash } from '../src/core/artifacts.js';
import { confirmPractice, loadCredit } from '../src/node/confirmations.js';
import { startServer } from '../src/node/server.js';
import { bindWorkspace } from '../src/node/scoped-review.js';
import { discoverWorkspace } from '../src/node/workspace.js';

const exec = promisify(execFile);
const SPEC = '# A\n\nTemplate: spec-kit\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n';
async function workTree() {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-surfaces-'));
  await mkdir(join(root, 'specs/001-a'), { recursive: true });
  await writeFile(join(root, 'specs/001-a/spec.md'), SPEC);
  await writeFile(join(root, 'specs/001-a/plan.md'), '# Plan\n\nImplements FR-001 with a queue.\n');
  await writeFile(join(root, 'specs/001-a/tasks.md'), '- [ ] T001 Implement FR-001.\n');
  return root;
}
const request = async () => ({ practiceId: 'I1.1', evidence: [{ path: 'specs/001-a/spec.md', line: 1 }], reviewer: 'Ana Reviewer', revision: 'e'.repeat(64), artifacts: [{ path: 'specs/001-a/spec.md', hash: await contentHash(SPEC) }] });
const cli = (root: string, command: string, ...args: string[]) => exec(process.execPath, ['--import', 'tsx', resolve('src/cli.ts'), command, root, ...args]);

test('the workbench server confirms a practice, lists the stored confirmations and refuses what the work tree contradicts', async t => {
  const root = await workTree();
  const { server, url, token } = await startServer(root, 0);
  t.after(async () => { server.close(); await rm(root, { recursive: true, force: true }); });
  const headers = { 'X-SpecTorque-Token': token, 'Content-Type': 'application/json' };
  const call = (path: string, body?: unknown) => fetch(`${url}/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.deepEqual(await (await call('confirmations')).json(), { confirmations: [] });
  // Not approved by the person: refused.
  assert.equal((await call('confirm', { ...await request(), approved: false })).status, 400);
  const done = await call('confirm', { ...await request(), approved: true });
  assert.equal(done.status, 200);
  const saved = await done.json() as { practiceId: string; reviewer: string };
  assert.deepEqual([saved.practiceId, saved.reviewer], ['I1.1', 'Ana Reviewer']);
  const listed = await (await call('confirmations')).json() as { confirmations: unknown[] };
  assert.deepEqual(listed.confirmations, [saved]);
  // A line that does not exist and an unknown practice are refused with their code.
  const missing = await call('confirm', { ...await request(), evidence: [{ path: 'specs/001-a/spec.md', line: 99 }], approved: true });
  assert.deepEqual([missing.status, (await missing.json() as { reason: string }).reason], [400, 'missingLine']);
  const unknown = await call('confirm', { ...await request(), practiceId: 'Z9.9', approved: true });
  assert.equal((await unknown.json() as { reason: string }).reason, 'unknownPractice');
  // Text the reviewer did not see (the hash differs from the disk) is refused.
  const changed = await call('confirm', { ...await request(), artifacts: [{ path: 'specs/001-a/spec.md', hash: 'f'.repeat(64) }], approved: true });
  assert.match((await changed.json() as { error: string }).error, /changed since it was assessed/);
  // A confirmation file that cannot be read is reported, not hidden.
  await writeFile(join(root, '.spectorque/confirmations.json'), '{');
  const broken = await (await call('confirmations')).json() as { confirmations: unknown[]; problem: string };
  assert.deepEqual(broken.confirmations, []);
  assert.match(broken.problem, /not valid JSON/);
});

test('the CLI report, summary and credit command name the confirmations while analyze --json stays canonical', async t => {
  const root = await workTree();
  t.after(() => rm(root, { recursive: true, force: true }));
  const canonical = JSON.parse((await cli(root, 'analyze', '--json')).stdout);
  await confirmPractice(root, await request());
  const withFile = JSON.parse((await cli(root, 'analyze', '--json')).stdout);
  const { createdAt: _a, ...before } = canonical; const { createdAt: _b, ...after } = withFile;
  assert.deepEqual(after, before);
  assert.ok(!JSON.stringify(withFile).includes('Ana Reviewer'));
  const credit = JSON.parse((await cli(root, 'credit', '--json')).stdout);
  assert.equal(credit.confirmed, 0.4);
  assert.deepEqual(credit.records.map((r: { practiceId: string; state: string }) => [r.practiceId, r.state]), [['I1.1', 'credited']]);
  const report = (await cli(root, 'report')).stdout;
  assert.match(report, /## Confirmations/);
  assert.match(report, /\*\*I1\.1\*\* · confirmed, credited · Ana Reviewer/);
  assert.match((await cli(root, 'analyze')).stdout, /\(automatic .* · \+0\.4 confirmed/);
  assert.match((await cli(root, 'report', '--language', 'es')).stdout, /confirmada, con crédito/);
  // Editing the cited document makes it stale in every output.
  await writeFile(join(root, 'specs/001-a/spec.md'), SPEC + '- FR-002: The system MUST log bookings.\n');
  assert.match((await cli(root, 'report')).stdout, /\*\*I1\.1\*\* · stale: a cited document changed, confirm again/);
  assert.equal(JSON.parse((await cli(root, 'credit', '--json')).stdout).confirmed, 0);
});

test('MCP export_report and the Codex export name the confirmations; the assessments stay canonical', async t => {
  const root = await workTree();
  t.after(() => rm(root, { recursive: true, force: true }));
  await confirmPractice(root, await request());
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/mcp.ts'], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { child.kill(); });
  const replies = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message); });
  let id = 0;
  const rpc = (method: string, params: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const exported = (await rpc('tools/call', { name: 'export_report', arguments: {} })).result.structuredContent.result as string;
  assert.match(exported, /## Confirmations/);
  assert.match(exported, /\*\*I1\.1\*\* · confirmed, credited · Ana Reviewer · \d{4}-\d{2}-\d{2} · revision `eeeeeeee`/);
  const analyzed = JSON.parse((await rpc('tools/call', { name: 'analyze_specs', arguments: {} })).result.content[0].text);
  assert.ok(!JSON.stringify(analyzed).includes('Ana Reviewer'));

  const workspace = await bindWorkspace(root);
  const view = await workspace.assess(null);
  assert.equal(view.credit!.confirmed, 0.4);
  const assessment = await analyze(await discoverWorkspace(root));
  assert.equal(view.assessment!.id, assessment.id);
  const json = await workspace.exportScope({ root: view.root, feature: null, revision: view.assessment!.id, createdAt: new Date().toISOString() }, 'json');
  assert.equal(json.credit!.records[0].reviewer, 'Ana Reviewer');
  assert.ok(!JSON.stringify(json.assessment).includes('Ana Reviewer'));
  // Without a confirmation the export is exactly what it was.
  await rm(join(root, '.spectorque'), { recursive: true });
  const plain = await workspace.exportScope({ root: view.root, feature: null, revision: view.assessment!.id, createdAt: '2026-12-09T10:00:00.000Z' }, 'json');
  assert.deepEqual(Object.keys(plain), ['assessment']);
  assert.equal(await readFile(join(root, 'specs/001-a/spec.md'), 'utf8'), SPEC);
});

test('every surface computes the same credit and prints the same text from one confirmation file', async t => {
  const root = await workTree();
  const { server, url, token } = await startServer(root, 0);
  t.after(async () => { server.close(); await rm(root, { recursive: true, force: true }); });
  await confirmPractice(root, await request());
  await confirmPractice(root, { ...await request(), practiceId: 'I3.1', evidence: [{ path: 'specs/001-a/plan.md', line: 1 }], artifacts: [{ path: 'specs/001-a/plan.md', hash: await contentHash('# Plan\n\nImplements FR-001 with a queue.\n') }] });
  const assessment = await analyze(await discoverWorkspace(root));
  const expected = await loadCredit(root, assessment);
  assert.deepEqual(expected.records.map(r => [r.practiceId, r.state]), [['I1.1', 'credited'], ['I3.1', 'pending']]);
  // Codex, the CLI and the workbench (which computes the credit from the stored records and its own assessment) agree.
  assert.deepEqual((await (await bindWorkspace(root)).assess(null)).credit, expected);
  assert.deepEqual(JSON.parse((await cli(root, 'credit', '--json')).stdout), expected);
  const stored = await (await fetch(`${url}/api/confirmations`, { headers: { 'X-SpecTorque-Token': token } })).json() as { confirmations: Parameters<typeof creditFor>[1] };
  assert.deepEqual(creditFor(assessment, stored.confirmations), expected);
  // And the text every terminal host and the report print from it.
  const summary = terminalSummary(assessment, 'en', expected).join('\n');
  assert.equal((await cli(root, 'analyze')).stdout.trimEnd(), summary.trimEnd());
  assert.equal((await cli(root, 'report')).stdout.trimEnd(), markdownReport(assessment, 'en', expected).trimEnd());
  assert.match(summary, /\(automatic .* · \+0\.4 confirmed/);
  assert.match(summary, /I1\.1 · confirmed, credited ·/);
  assert.match(summary, /I3\.1 · confirmed, no credit yet ·/);
});
