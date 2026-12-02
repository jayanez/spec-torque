import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { bindWorkspace } from '../src/node/scoped-review.js';
import { analyze, discoverWorkspace, selectFeature, openWorkbench } from '../src/integration.js';

test('Codex scopes the review to its configured root and rejects stale proposals', async () => {
  await assert.rejects(bindWorkspace(undefined), /absolute root/);
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-'));
  try {
    await cp('fixtures/en-draft', root, { recursive: true });
    const workspace = await bindWorkspace(root);
    const all = await workspace.assess(null);
    const feature = all.features[0];
    assert.ok(feature);
    const { assessment } = await workspace.assess(feature);
    assert.equal(assessment.id, (await analyze(selectFeature(await discoverWorkspace(root), feature))).id);
    await assert.rejects(workspace.assess('missing-feature'), /unavailable/);
    const finding = assessment.findings.find(item => item.evidence[0]?.text.includes('fast'));
    assert.ok(finding);
    const evidence = finding.evidence[0];
    const file = join(root, evidence.path);
    const original = await readFile(file);
    const input = { feature, revision: assessment.id, findingId: finding.id, replacement: evidence.text.replace('fast', '[NEEDS CLARIFICATION: define fast]') };
    const proposal = await workspace.propose(input);
    assert.equal(proposal.original, evidence.text);
    assert.deepEqual(await readFile(file), original);
    const review = { root: all.root, feature, revision: assessment.id, findingId: finding.id, proposal };
    const { server, token, url } = await openWorkbench(root);
    const send = (route: string, payload: unknown) => fetch(url + '/api/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': token },
      body: JSON.stringify(payload),
    });
    try {
      const checked = await send('scoped-review', review);
      assert.equal(checked.status, 200);
      assert.deepEqual((await checked.json()).proposal, proposal);
      const selection = { root: all.root, feature, revision: assessment.id, createdAt: assessment.createdAt };
      const jsonResponse = await send('scoped-export', { selection, format: 'json' });
      assert.equal(jsonResponse.status, 200);
      assert.deepEqual((await jsonResponse.json()).assessment, assessment);
      const zipResponse = await send('scoped-export', { selection, format: 'zip' });
      assert.equal(zipResponse.status, 200);
      const zipped = unzipSync(Buffer.from((await zipResponse.json()).archive, 'base64'));
      assert.deepEqual(Object.keys(zipped).sort(), assessment.artifacts.map(item => item.path).sort());
      for (const [path, bytes] of Object.entries(zipped)) assert.deepEqual(Buffer.from(bytes), await readFile(join(root, path)));
      assert.equal((await send('scoped-export', { selection: { ...selection, root: all.root + '/other' }, format: 'zip' })).status, 400);

      assert.equal((await send('scoped-apply', { review })).status, 400);
      for (const invalid of [{ ...review, root: all.root + '/other' }, { ...review, proposal: { ...proposal, path: 'another.md' } }]) {
        assert.equal((await send('scoped-apply', { review: invalid, approved: true })).status, 400);
      }
      assert.deepEqual(await readFile(file), original);
      const external = Buffer.concat([original, Buffer.from('\nExternal edit\n')]);
      await writeFile(file, external);
      await assert.rejects(workspace.propose(input), /stale/);
      assert.equal((await send('scoped-export', { selection, format: 'zip' })).status, 400);
      assert.equal((await send('scoped-apply', { review, approved: true })).status, 400);
      assert.deepEqual(await readFile(file), external);
      await writeFile(file, original);
      assert.equal((await send('scoped-apply', { review, approved: true })).status, 200);
      assert.deepEqual(await readFile(file), Buffer.from(original.toString('utf8').replace(proposal.original, () => proposal.replacement)));
      assert.equal((await send('scoped-apply', { review, approved: true })).status, 400);
    } finally {
      await new Promise<void>(done => server.close(() => done()));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// The Codex MCP server over stdio, as Codex Desktop starts it for a bound worktree.
async function codexServer(root: string) {
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('integrations/codex/server.ts')], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
  const replies = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message.result); });
  let id = 0;
  const call = (name: string, args: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n'); });
  await new Promise<any>(done => { replies.set(0, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }) + '\n'); });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  return { call, close: () => child.kill(), stderr: () => stderr };
}

test('the Codex server reads the changed set against the base the viewer carries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-changed-'));
  const git = (...args: string[]) => promisify(execFile)('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: root });
  const server = await codexServer(root);
  try {
    await git('init', '-q');
    for (const id of ['specs/001-a', 'specs/002-b']) { await mkdir(join(root, id), { recursive: true }); await writeFile(join(root, id, 'spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n'); }
    await git('add', '-A'); await git('commit', '-qm', 'base');
    // No origin/HEAD: the changed set needs the explicit base.
    await git('switch', '-qc', 'work');
    await writeFile(join(root, 'specs/002-b/spec.md'), '# Spec\n\n- FR-001: The system MUST refund as needed.\n');
    assert.match((await server.call('open_spectorque', { base: 'main' })).content[0].text, /A base revision requires changed/);
    await server.call('open_spectorque', { changed: true, base: 'main' });
    const opened = (await server.call('assess_worktree', { feature: null, initial: true }))._meta.assessmentView;
    assert.equal(opened.base, 'main');
    assert.deepEqual(opened.features, ['specs/002-b']);
    const finding = opened.assessment.findings.find((f: { evidence: { text: string }[] }) => f.evidence[0]?.text.includes('as needed'));
    assert.ok(finding);
    // Later reads use the base the viewer sends, not whatever a later open stored.
    await server.call('open_spectorque', {});
    const again = (await server.call('assess_worktree', { feature: null, changed: true, base: 'main' }))._meta.assessmentView;
    assert.equal(again.assessment.id, opened.assessment.id);
    const replacement = finding.evidence[0].text.replace('as needed', '[NEEDS CLARIFICATION: define when]');
    const preview = await server.call('preview_refinement', { feature: null, changed: true, base: 'main', revision: opened.assessment.id, findingId: finding.id, replacement });
    assert.equal(preview._meta.proposal.path, 'specs/002-b/spec.md');
    // Without the base there is no default branch to compare with.
    assert.equal((await server.call('assess_worktree', { feature: null, changed: true })).isError, true);
  } finally { server.close(); await rm(root, { recursive: true, force: true }); }
});

type ScopeArgs = { feature?: string; changed?: boolean; base?: string };
/**
 * A scope the Codex server cannot read fails in every tool that takes it (#146): opening the viewer,
 * assessing and previewing a change name the same cause, and none of them shows a worktree path.
 */
async function scopeFailure(server: Awaited<ReturnType<typeof codexServer>>, args: ScopeArgs, paths: string[]) {
  const selection = { feature: args.feature ?? null, ...(args.changed ? { changed: true } : {}), ...(args.base ? { base: args.base } : {}) };
  const results = [
    await server.call('open_spectorque', args),
    await server.call('assess_worktree', selection),
    await server.call('preview_refinement', { ...selection, revision: '0'.repeat(64), findingId: 'x', replacement: 'y' }),
  ];
  for (const result of results) {
    assert.equal(result.isError, true, JSON.stringify(result));
    for (const path of paths) assert.ok(!result.content[0].text.includes(path), result.content[0].text);
  }
  const [open, assess, preview] = results;
  assert.equal(assess._meta?.scopeError, open._meta?.scopeError);
  assert.equal(preview._meta?.scopeError, open._meta?.scopeError);
  return { reason: open._meta?.scopeError, text: open.content[0].text };
}

test('the Codex server names why a scope could not be assessed, without the worktree path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-causes-'));
  const plain = await mkdtemp(join(tmpdir(), 'spectorque-codex-plain-'));
  const git = (...args: string[]) => promisify(execFile)('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: root });
  await git('init', '-q');
  for (const dir of [root, plain]) { await mkdir(join(dir, 'specs/001-a'), { recursive: true }); await writeFile(join(dir, 'specs/001-a/spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n'); }
  await git('add', '-A'); await git('commit', '-qm', 'base');
  const server = await codexServer(root);
  const outside = await codexServer(plain);
  const dirs = [root, plain];
  try {
    const unknown = await scopeFailure(server, { feature: 'specs/009-missing' }, dirs);
    assert.equal(unknown.reason, 'feature');
    assert.match(unknown.text, /specs\/009-missing/);
    // No origin/HEAD and no base: the cause is the base, with a form that works.
    const unbased = await scopeFailure(server, { changed: true }, dirs);
    assert.equal(unbased.reason, 'base');
    assert.match(unbased.text, /base/);
    assert.equal((await scopeFailure(server, { changed: true, base: 'no-such-branch' }, dirs)).reason, 'base');
    assert.equal((await scopeFailure(outside, { changed: true }, dirs)).reason, 'git');
    // A viewer rendered after a failed open names the same cause, never the scope opened before.
    await server.call('open_spectorque', { feature: 'specs/001-a' });
    await server.call('open_spectorque', { feature: 'specs/009-missing' });
    assert.equal((await server.call('assess_worktree', { feature: null, initial: true }))._meta?.scopeError, 'feature');
  } finally { server.close(); outside.close(); await rm(root, { recursive: true, force: true }); await rm(plain, { recursive: true, force: true }); }
});

test('the Codex server names configuration, nesting and file-size causes, without the worktree path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-more-'));
  const spec = '# Spec\n\n- FR-001: The system MUST be fast.\n';
  await mkdir(join(root, 'specs/001-a'), { recursive: true });
  await writeFile(join(root, 'specs/001-a/spec.md'), spec);
  const server = await codexServer(root);
  try {
    await writeFile(join(root, '.spectorque.json'), JSON.stringify({ root: '/' }));
    const config = await scopeFailure(server, {}, [root]);
    assert.equal(config.reason, 'config');
    assert.match(config.text, /\.spectorque\.json/);
    await rm(join(root, '.spectorque.json'));
    const deep = join(root, ...Array.from({ length: 14 }, (_, i) => 'd' + i));
    await mkdir(deep, { recursive: true });
    await writeFile(join(deep, 'spec.md'), spec);
    assert.equal((await scopeFailure(server, {}, [root])).reason, 'depth');
    await rm(join(root, 'd0'), { recursive: true, force: true });
    await writeFile(join(root, 'specs/001-a/spec.md'), spec + 'x'.repeat(1_000_001));
    // Opening reads no content, so the oversized file is named when the viewer assesses it.
    assert.equal((await server.call('open_spectorque', { feature: 'specs/001-a' })).isError, undefined);
    const size = await server.call('assess_worktree', { feature: 'specs/001-a' });
    assert.equal(size._meta?.scopeError, 'size');
    assert.ok(!size.content[0].text.includes(root), size.content[0].text);
  } finally { server.close(); await rm(root, { recursive: true, force: true }); }
});

test('the Codex server keeps other errors generic and logs them locally, since they can carry paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-generic-'));
  await mkdir(join(root, 'specs/001-a'), { recursive: true });
  await writeFile(join(root, 'specs/001-a/spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n');
  const server = await codexServer(root);
  try {
    await server.call('open_spectorque', {});
    // The bound worktree disappears: indexing fails with a file-system error that names the absolute path.
    await rm(root, { recursive: true, force: true });
    const result = await server.call('assess_worktree', { feature: null, initial: true });
    assert.equal(result.isError, true);
    assert.equal(result.content[0].text, 'The requested scope could not be assessed.');
    assert.equal(result._meta?.scopeError, undefined);
    // Opening reads the file system too, so its other errors stay generic as well.
    const open = await server.call('open_spectorque', { feature: 'specs/001-a' });
    assert.equal(open.isError, true);
    assert.equal(open.content[0].text, 'The viewer was not opened, because the requested scope cannot be read.');
    assert.equal(open._meta?.scopeError, undefined);
    await new Promise(done => setTimeout(done, 100));
    assert.match(server.stderr(), /SpecTorque assess_worktree:/);
    assert.match(server.stderr(), /SpecTorque open_spectorque:/);
  } finally { server.close(); await rm(root, { recursive: true, force: true }); }
});

test('the Codex preview tells a stale assessment from a rejected wording, and neither is a scope error', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-codex-preview-'));
  await mkdir(join(root, 'specs/001-a'), { recursive: true });
  await writeFile(join(root, 'specs/001-a/spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n');
  const server = await codexServer(root);
  try {
    const view = (await server.call('assess_worktree', { feature: 'specs/001-a' }))._meta.assessmentView;
    const finding = view.assessment.findings.find((f: { evidence: { text: string }[] }) => f.evidence[0]?.text.includes('fast'));
    const preview = (revision: string, replacement: string) => server.call('preview_refinement', { feature: 'specs/001-a', revision, findingId: finding.id, replacement });
    const stale = await preview('0'.repeat(64), '- FR-001: The system MUST respond within 2 seconds.');
    assert.equal(stale.isError, true);
    assert.equal(stale._meta.stale, true);
    assert.equal(stale._meta.scopeError, undefined);
    // Dropping the requirement ID is rejected by the preservation checks.
    const rejected = await preview(view.assessment.id, 'The system MUST respond within 2 seconds.');
    assert.equal(rejected.isError, true);
    assert.equal(rejected._meta.stale, false);
    assert.equal(rejected._meta.scopeError, undefined);
    assert.equal(rejected.content[0].text, 'The change could not be previewed.');
  } finally { server.close(); await rm(root, { recursive: true, force: true }); }
});
