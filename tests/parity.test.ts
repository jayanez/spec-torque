import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { analyze, classifyArtifact, selectFeature } from '../src/core.js';
import { hostIndex, readScope, scopeRequest, listFeatures, scopeChoices, scopeLabel, scopeValue, choiceScope, scopeArgs, workbenchScope, openWorkbench, findingFilters, findingMatches, matchFeatures, presentation, LABELS } from '../src/integration.js';
import { bindWorkspace } from '../src/node/scoped-review.js';
import { startServer } from '../src/node/server.js';
import { serveArgs } from '../integrations/vscode/src/scope-items.js';

const exec = promisify(execFile);
const tsx = import.meta.resolve('tsx');
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
async function put(root: string, path: string, content: string) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
const withoutTime = ({ createdAt: _, ...rest }: { createdAt: string }) => rest;

async function mcpAnalyze(cwd: string, scope: { feature: string } | { changed: true }) {
  const child = spawn(process.execPath, ['--import', tsx, resolve('src/mcp.ts')], { cwd, env: { ...process.env, SPECTORQUE_ROOT: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    const lines = createInterface({ input: child.stdout });
    const replies = new Map<number, (value: any) => void>();
    lines.on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message); });
    let id = 0;
    const request = (method: string, params: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
    await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'parity', version: '1' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const index = JSON.parse((await request('tools/call', { name: 'discover_specs', arguments: { index: true } })).result.content[0].text);
    const assessment = JSON.parse((await request('tools/call', { name: 'analyze_specs', arguments: scope })).result.content[0].text);
    return { features: index.features.map((f: { id: string }) => f.id), assessment };
  } finally { child.kill(); }
}

test('CLI, MCP, the workbench, Codex and the in-process adapters agree on features and assessments', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-parity-'));
  try {
    await git(root, 'init', '-q');
    await put(root, '.gitignore', '.claude/worktrees/\n');
    await put(root, 'AGENTS.md', '# Agents\nRequirements use FR IDs.\n');
    for (const [id, text] of [['001-booking', 'The system MUST be fast.'], ['002-payments', 'The system MUST refund within 5 days.']]) {
      await put(root, `specs/${id}/spec.md`, `# ${id}\n\n- FR-001: ${text}\n`);
      await put(root, `specs/${id}/plan.md`, '# Plan\nImplements FR-001.\n');
      await put(root, `specs/${id}/tasks.md`, '- [ ] T001 Implement FR-001.\n');
    }
    await put(root, 'docs/notes/product-spec.md', '# Product\nThe service SHOULD log requests.\n');
    await put(root, '.specify/templates/spec-template.md', '# Feature Specification: [FEATURE NAME]\n');
    await put(root, '.kittify/missions/software-dev/templates/spec-template.md', '# Feature Specification: [FEATURE NAME]\n');
    await put(root, '.claude/worktrees/copy/specs/009-copy/spec.md', '# Copy\n- FR-001: Copy.\n');
    await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'fixture');
    const feature = 'specs/002-payments';

    // OpenCode and Pi read through the shared host index in process.
    const index = await hostIndex(join(root, 'specs'));
    const features = index.features.map(f => f.id);
    assert.deepEqual(features, ['specs/001-booking', 'specs/002-payments', 'docs/notes']);
    assert.deepEqual(listFeatures(index.entries).map(f => f.id), features);
    const expected: any = withoutTime(await analyze(await readScope(index, scopeRequest({ kind: 'feature', id: feature }))) as any);
    // 98b (#98): codes and params are part of what every host must agree on.
    assert.ok(expected.practices.length && expected.findings.every((f: { code?: string }) => f.code) && expected.practices.every((p: { reasonCode?: string }) => p.reasonCode));
    assert.ok(expected.artifacts.some((a: { path: string }) => a.path === 'AGENTS.md'));

    // The Claude pane and scripts use the CLI.
    const cliFeatures = JSON.parse((await exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'features', '--json'], { cwd: join(root, 'specs') })).stdout);
    assert.deepEqual(cliFeatures.features.map((f: { id: string }) => f.id), features);
    const cli = JSON.parse((await exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'analyze', root, '--feature', feature, '--json'])).stdout);
    assert.deepEqual(withoutTime(cli), expected);

    // Generic MCP hosts.
    const mcp = await mcpAnalyze(root, { feature });
    assert.deepEqual(mcp.features, features);
    assert.deepEqual(withoutTime(mcp.assessment), expected);

    // Codex Desktop.
    const codex = await (await bindWorkspace(root)).assess(feature);
    assert.deepEqual(codex.features, features);
    assert.deepEqual(withoutTime(codex.assessment as any), expected);

    // The common workbench, used by VS Code and every host handoff.
    const { server, url } = await startServer(root, 0, { feature });
    try {
      const token = (await (await fetch(url + '/api/session')).json()).token;
      const headers = { 'X-SpecTorque-Token': token };
      const listed = await (await fetch(url + '/api/features', { headers })).json();
      assert.deepEqual(listed.features.map((f: { id: string }) => f.id), features);
      assert.equal(listed.preselected, feature);
      assert.equal(listed.changed, false);
      const set = await (await fetch(url + '/api/workspace?feature=' + encodeURIComponent(feature), { headers })).json();
      assert.deepEqual(withoutTime(await analyze(set) as any), expected);
    } finally { server.close(); server.closeAllConnections(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('H176 (#176): every host lists and accepts the same generic and declared specification features', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-parity-h176-'));
  try {
    await git(root, 'init', '-q');
    await put(root, '.spectorque.json', JSON.stringify({ specs: { folders: ['docs/requisitos'] } }));
    await put(root, 'AGENTS.md', '# Agents\nThe agent MUST run tests quickly and commit.\n');
    await put(root, 'docs/specs/platform/limits.md', '# Limits\n\n- The system MUST answer within 2 seconds.\n');
    await put(root, 'docs/specs/platform/deep/paging.md', '# Paging\n\n- The system MUST page results.\n');
    await put(root, 'docs/specs/search/spec.md', '# Search\n\n- El sistema debe buscar.\n');
    await put(root, 'docs/requisitos/pagos/cobro.md', '# Cobro\n\n- El sistema DEBE cobrar en 5 segundos.\n');
    await put(root, 'specs/001-booking/spec.md', '# Booking\n\n- FR-001: The system MUST book.\n');
    await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'fixture');
    const feature = 'docs/specs/platform';

    const index = await hostIndex(root);
    const features = index.features.map(f => f.id);
    assert.deepEqual(features, ['specs/001-booking', 'docs/requisitos/pagos', 'docs/specs/platform', 'docs/specs/search']);
    assert.deepEqual(listFeatures(index.entries).map(f => f.id), features);
    const expected: any = withoutTime(await analyze(await readScope(index, scopeRequest({ kind: 'feature', id: feature }))) as any);
    assert.deepEqual(expected.artifacts.map((a: { path: string }) => a.path), ['AGENTS.md', 'docs/specs/platform/deep/paging.md', 'docs/specs/platform/limits.md']);
    assert.ok(!expected.findings.some((f: { evidence: { path: string }[] }) => f.evidence[0].path === 'AGENTS.md'));

    const cliFeatures = JSON.parse((await exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'features', '--json'], { cwd: root })).stdout);
    assert.deepEqual(cliFeatures.features.map((f: { id: string }) => f.id), features);
    assert.deepEqual(withoutTime(JSON.parse((await exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'analyze', '--feature', feature, '--json'], { cwd: root })).stdout)), expected);
    const mcp = await mcpAnalyze(root, { feature });
    assert.deepEqual(mcp.features, features);
    assert.deepEqual(withoutTime(mcp.assessment), expected);
    const codex = await (await bindWorkspace(root)).assess(feature);
    assert.deepEqual(codex.features, features);
    assert.deepEqual(withoutTime(codex.assessment as any), expected);
    const { server, url } = await startServer(root, 0, { feature });
    try {
      const token = (await (await fetch(url + '/api/session')).json()).token;
      const headers = { 'X-SpecTorque-Token': token };
      assert.deepEqual((await (await fetch(url + '/api/features', { headers })).json()).features.map((f: { id: string }) => f.id), features);
      assert.deepEqual(withoutTime(await analyze(await (await fetch(url + '/api/workspace?feature=' + encodeURIComponent(feature), { headers })).json()) as any), expected);
    } finally { server.close(); server.closeAllConnections(); }
    // hasFeature: an ID outside the list is rejected the same way everywhere.
    await assert.rejects(exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'analyze', '--feature', 'docs/specs', '--json'], { cwd: root }), /Unknown feature: docs\/specs/);
    await assert.rejects(startServer(root, 0, { feature: 'docs/specs' }), /Unknown feature: docs\/specs/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('H189 (#189): every host reports a reference defined outside the feature scope at the same location', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-parity-h189-'));
  try {
    await git(root, 'init', '-q');
    await put(root, 'specs/001-checkout/spec.md', '# Checkout\n\n- FR-001: The system MUST log every access.\n');
    await put(root, 'specs/001-checkout/plan.md', '# Plan\n\n- Reuse the limiter of FR-032.\n');
    await put(root, 'specs/002-platform/spec.md', '# Platform\n\n- FR-032: The system MUST limit requests per client.\n');
    await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'fixture');
    const feature = 'specs/001-checkout';
    const index = await hostIndex(root);
    const expected: any = withoutTime(await analyze(await readScope(index, scopeRequest({ kind: 'feature', id: feature }))) as any);
    assert.deepEqual(expected.findings.filter((f: { practiceId: string }) => f.practiceId === 'I2.3').map((f: { code: string; params: unknown }) => [f.code, f.params]),
      [['I2.3.defined-outside-scope', { id: 'FR-032', path: 'specs/002-platform/spec.md', line: 3 }]]);
    const cli = (...args: string[]) => exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), ...args], { cwd: root });
    assert.deepEqual(withoutTime(JSON.parse((await cli('analyze', '--feature', feature, '--json')).stdout)), expected);
    assert.deepEqual(withoutTime((await mcpAnalyze(root, { feature })).assessment), expected);
    assert.deepEqual(withoutTime((await (await bindWorkspace(root)).assess(feature)).assessment as any), expected);
    // GitHub mode and the in-browser workbench select the feature from a whole set.
    const whole = await readScope(await hostIndex(root));
    assert.deepEqual(withoutTime(await analyze(selectFeature(whole, feature)) as any), expected);
    const { server, url } = await startServer(root, 0, { feature });
    try {
      const token = (await (await fetch(url + '/api/session')).json()).token;
      const set = await (await fetch(url + '/api/workspace?feature=' + encodeURIComponent(feature), { headers: { 'X-SpecTorque-Token': token } })).json();
      assert.deepEqual(withoutTime(await analyze(set) as any), expected);
    } finally { server.close(); server.closeAllConnections(); }
    // Discovery lists the scope's documents only.
    assert.deepEqual(Object.keys(JSON.parse((await cli('discover', '--feature', feature, '--json')).stdout)), ['name', 'artifacts']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

async function workbenchSet(url: string) {
  const token = (await (await fetch(url + '/api/session')).json()).token;
  const headers = { 'X-SpecTorque-Token': token };
  const listed = await (await fetch(url + '/api/features', { headers })).json();
  return { listed, set: await (await fetch(url + '/api/workspace?changed=1', { headers })).json(), headers };
}

test('"Changed on this branch" reads the same documents in VS Code, Codex and every workbench hand-off as in the CLI, MCP, OpenCode and Pi', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-parity-changed-'));
  try {
    await git(root, 'init', '-q');
    await put(root, 'AGENTS.md', '# Agents\nRequirements use FR IDs.\n');
    for (const id of ['001-booking', '002-payments']) await put(root, `specs/${id}/spec.md`, `# ${id}\n\n- FR-001: The system MUST be fast.\n`);
    await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'base');
    // The default upstream branch, as a clone records it, without a network remote.
    await git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    await git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    // Two features change on the branch (one edited, one new); 002-payments does not.
    await put(root, 'specs/001-booking/spec.md', '# 001-booking\n\n- FR-001: The system MUST respond within 2 seconds.\n');
    await put(root, 'specs/003-refunds/spec.md', '# 003-refunds\n\n- FR-001: The system MUST refund as needed.\n');

    // OpenCode and Pi read the changed set through the shared host index.
    const expectedSet = await readScope(await hostIndex(root), scopeRequest({ kind: 'changed' }));
    const paths = expectedSet.artifacts.map(a => a.path);
    assert.ok(paths.includes('specs/001-booking/spec.md') && paths.includes('specs/003-refunds/spec.md'));
    assert.ok(!paths.includes('specs/002-payments/spec.md'));
    const expected: any = withoutTime(await analyze(expectedSet) as any);

    // The Claude pane and scripts use the CLI's --changed.
    const cli = JSON.parse((await exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'analyze', root, '--changed', '--json'])).stdout);
    assert.deepEqual(withoutTime(cli), expected);
    assert.deepEqual(withoutTime((await mcpAnalyze(root, { changed: true })).assessment), expected);

    // Codex Desktop assesses every changed feature, not one, and previews and exports that same set.
    const workspace = await bindWorkspace(root);
    const codex = await workspace.assess(null, { changed: true });
    assert.deepEqual(codex.features, ['specs/001-booking', 'specs/003-refunds']);
    assert.deepEqual(withoutTime(codex.assessment as any), expected);
    const revision = codex.assessment!.id;
    const finding = codex.assessment!.findings.find(f => f.evidence[0]?.path === 'specs/003-refunds/spec.md')!;
    assert.ok(finding, 'the changed set has a finding in the new feature');
    const proposal = await workspace.propose({ feature: null, changed: true, revision, findingId: finding.id, replacement: finding.evidence[0].text.replace('as needed', '[NEEDS CLARIFICATION: define when]') });
    assert.equal(proposal.path, 'specs/003-refunds/spec.md');
    const exported = await workspace.exportScope({ root: codex.root, feature: null, changed: true, revision, createdAt: codex.assessment!.createdAt }, 'json');
    assert.deepEqual(withoutTime(exported.assessment as any), expected);
    // A packet cannot combine the changed set with a feature.
    await assert.rejects(workspace.propose({ feature: 'specs/001-booking', changed: true, revision, findingId: finding.id, replacement: 'x' }), /Use only one of feature, paths or changed/);

    // OpenCode hands its changed scope to the in-process workbench.
    const opened = await openWorkbench(root, { kind: 'changed' });
    try {
      const { listed, set } = await workbenchSet(opened.url);
      assert.equal(listed.changed, true);
      assert.deepEqual(withoutTime(await analyze(set) as any), expected);
      // Review and export packets copied from the Codex viewer carry the changed set to the workbench.
      const send = (route: string, payload: unknown) => fetch(opened.url + '/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': opened.token }, body: JSON.stringify(payload) });
      const reviewed = await send('scoped-review', { root: codex.root, feature: null, changed: true, revision, findingId: finding.id, proposal });
      assert.equal(reviewed.status, 200);
      const exportedHere = await send('scoped-export', { selection: { root: codex.root, feature: null, changed: true, revision, createdAt: codex.assessment!.createdAt }, format: 'json' });
      assert.deepEqual(withoutTime((await exportedHere.json()).assessment), expected);
    } finally { opened.server.close(); opened.server.closeAllConnections(); }

    // The Claude pane, VS Code and OpenCode open the workbench on the same part of a scope.
    for (const scope of [{ kind: 'all' }, { kind: 'feature', id: 'specs/001-booking' }, { kind: 'path', path: 'specs' }, { kind: 'changed' }, { kind: 'changed', base: 'main' }] as const) {
      assert.deepEqual(['serve', '--embedded', '--root', root, '--port', '0', ...scopeArgs(workbenchScope(scope))], serveArgs(root, scopeValue(workbenchScope(scope))));
    }

    // The Claude pane starts the workbench process with the arguments for its changed scope.
    const child = spawn(process.execPath, ['--import', tsx, resolve('src/cli.ts'), 'serve', '--root', root, '--port', '0', ...scopeArgs(workbenchScope({ kind: 'changed' }))], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      const url = await new Promise<string>((done, fail) => {
        let text = '';
        child.stdout.on('data', chunk => { text += chunk; const match = text.match(/SpecTorque workbench: (http:\/\/127\.0\.0\.1:\d+)/); if (match) done(match[1]); });
        child.once('exit', code => fail(new Error('serve exited with ' + code)));
      });
      const { listed, set, headers } = await workbenchSet(url);
      assert.equal(listed.preselected, null);
      assert.equal(listed.changed, true);
      assert.deepEqual(set.artifacts.map((a: { path: string }) => a.path), paths);
      assert.deepEqual(withoutTime(await analyze(set) as any), expected);
      // A request cannot combine the changed set with a feature, or choose its own base revision.
      const mixed = await fetch(url + '/api/workspace?changed=1&feature=specs/002-payments', { headers });
      assert.equal(mixed.status, 400);
      assert.match((await mixed.json()).error, /Use only one of feature, paths or changed/);
      const rebased = await (await fetch(url + '/api/workspace?changed=1&base=HEAD', { headers })).json();
      assert.deepEqual(rebased.artifacts.map((a: { path: string }) => a.path), paths);
      // Only the value 1 selects the changed set.
      const whole = await (await fetch(url + '/api/workspace?changed=0', { headers })).json();
      assert.ok(whole.artifacts.some((a: { path: string }) => a.path === 'specs/002-payments/spec.md'));
    } finally { child.kill(); }
    // The server reads the changed set against the base it was started with.
    await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'branch');
    const { server, url } = await startServer(root, 0, { changed: true, base: 'HEAD' });
    try {
      const token = (await (await fetch(url + '/api/session')).json()).token;
      const reply = await fetch(url + '/api/workspace?changed=1', { headers: { 'X-SpecTorque-Token': token } });
      assert.equal(reply.status, 400);
      assert.match((await reply.json()).error, /No feature changed on this branch/);
    } finally { server.close(); server.closeAllConnections(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the workbench rejects a preselection that combines a feature with the changed set', async () => {
  await assert.rejects(startServer('.', 0, { feature: 'specs/001-a', changed: true }), /Use only one of feature, paths or changed/);
  await assert.rejects(startServer('.', 0, { base: 'develop' }), /A base revision requires changed/);
  // serve --changed checks git and the base when it starts, not on the first browser read.
  const outside = await mkdtemp(join(tmpdir(), 'spectorque-not-git-'));
  try { await assert.rejects(startServer(outside, 0, { changed: true }), /--changed needs a git work tree/); }
  finally { await rm(outside, { recursive: true, force: true }); }
});

test('serve --feature rejects an unknown feature at start, and the workbench never widens a vanished one', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-preselect-'));
  try {
    await put(root, 'specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n');
    await put(root, 'specs/002-b/spec.md', '# B\n\n- FR-001: The system MUST be fast.\n');
    await assert.rejects(startServer(root, 0, { feature: 'specs/003-missing' }), /Unknown feature: specs\/003-missing\. List the feature IDs with spectorque features/);
    // A feature removed while the server runs is reported, not replaced by the whole work tree.
    const { server, url } = await startServer(root, 0, { feature: 'specs/002-b' });
    try {
      await rm(join(root, 'specs/002-b'), { recursive: true });
      const token = (await (await fetch(url + '/api/session')).json()).token;
      const headers = { 'X-SpecTorque-Token': token };
      const listed = await (await fetch(url + '/api/features', { headers })).json();
      assert.equal(listed.preselected, 'specs/002-b');
      const read = await fetch(url + '/api/workspace?feature=specs%2F002-b', { headers });
      assert.equal(read.status, 400);
      const rejected = await read.json();
      assert.match(rejected.error, /specs\/002-b is no longer in this work tree/);
      // The cause is machine-readable, so the workbench can tell a removed feature from a failed request.
      assert.equal(rejected.reason, 'feature');
    } finally { server.close(); server.closeAllConnections(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

// The pane renders with the shared presentation and scope helpers themselves (dist/presentation.js, #166).
test('shared host selectors: finding filters, scope values and choices', async () => {
  const set = { name: 'Parity', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n- FR-002: The system MUST respond as needed.\n')] };
  const assessment = await analyze(set);
  // The finding filter (#190): every option selects the findings its count names.
  const mixed = { ...assessment, findings: [...assessment.findings, { ...assessment.findings[0], practiceId: 'A0.1', severity: 'error' as const, evidence: [{ path: 'specs/002-b/spec.md', line: 2, text: 'x' }] }] };
  assert.equal(findingFilters(mixed)[0].value, 'all');
  assert.ok(findingFilters(mixed).some(o => o.value === 's:error'));
  for (const { value } of findingFilters(mixed)) {
    const picked = mixed.findings.filter(f => findingMatches(f, value));
    assert.equal(picked.length, Number(/\((\d+)\)$/.exec(findingFilters(mixed).find(o => o.value === value)!.label)![1]));
  }
  // Select values round-trip to their scope.
  for (const scope of [{ kind: 'all' }, { kind: 'feature', id: 'specs/001-a' }, { kind: 'path', path: 'docs' }, { kind: 'changed' }, { kind: 'changed', base: 'develop' }] as const) {
    assert.deepEqual(choiceScope(scopeValue(scope)), scope);
  }
  // Host selectors use the same labels as the pane.
  const index = { root: '/r', name: 'r', mode: 'git' as const, focus: null, entries: [], features: [{ id: 'specs/001-a', framework: 'spec-kit' as const, layout: true, artifacts: 1 }, { id: 'docs/notes', framework: 'generic' as const, layout: false, artifacts: 1 }] };
  assert.deepEqual(scopeChoices(index).map(c => c.title), [LABELS.allDocuments, LABELS.changed, 'specs/001-a', 'Other · docs/notes']);
  // A filtered selector keeps its scope entries and lists only the matching features, ignoring case and spaces.
  assert.deepEqual(scopeChoices(index, undefined, ' NOTES ').map(c => c.title), [LABELS.allDocuments, LABELS.changed, 'Other · docs/notes']);
  assert.deepEqual(matchFeatures(index.features, '').map(f => f.id), ['specs/001-a', 'docs/notes']);
});
