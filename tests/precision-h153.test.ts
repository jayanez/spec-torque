import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { analyze, classifyArtifact, isFrameworkTemplate, isSpecCandidate } from '../src/core.js';
import { importGitHub } from '../src/node/github.js';
import { indexWorkspace } from '../src/node/scope.js';
import { readScope } from '../src/node/workspace.js';
import { scopeDiff } from '../scripts/precision/scope-judge.js';

// H153 (#153): Spec Kit command prompts (`speckit.<command>.md`) are framework scaffolding, never discovered.
const twins = JSON.parse(readFileSync(new URL('../fixtures/precision/h153-paths.json', import.meta.url), 'utf8')) as { excluded: string[]; kept: string[] };
const { cases } = JSON.parse(readFileSync(new URL('../fixtures/precision/h153-scopes.json', import.meta.url), 'utf8')) as { cases: { id: string; files: Record<string, string>; candidate: string[] }[] };

test('Spec Kit command prompts are not discovery candidates in either mode', () => {
  for (const path of twins.excluded) for (const basenameOnly of [true, false]) assert.equal(isSpecCandidate(path, basenameOnly), false, `${path} (${basenameOnly ? 'workspace' : 'GitHub'})`);
});

// H176 (#176, R4): a preset's or extension's `commands/` folder is scaffolding whatever the file name, so that kept path moved.
const presetCommand = (path: string) => /(?:^|\/)\.specify\/(?:presets|extensions)\/[^/]+\/commands\//i.test(path);
test('specs named like commands and other command-folder files stay candidates', () => {
  for (const path of twins.kept) for (const basenameOnly of [true, false]) assert.equal(isSpecCandidate(path, basenameOnly), !presetCommand(path), `${path} (${basenameOnly ? 'workspace' : 'GitHub'})`);
  assert.ok(twins.kept.some(presetCommand), 'the H176 change is exercised');
});

test('the EN/ES scope twins discover only the real documents and change nothing else', async () => {
  for (const entry of cases) {
    const all = Object.entries(entry.files).map(([path, content]) => classifyArtifact(path, content));
    const selected = { baseline: { name: 'b', artifacts: all }, candidate: { name: 'c', artifacts: all.filter(a => isSpecCandidate(a.path, true)) } };
    assert.deepEqual(selected.candidate.artifacts.map(a => a.path).sort(), entry.candidate, entry.id);
    const d = scopeDiff(await analyze(selected.baseline), await analyze(selected.candidate), selected, isFrameworkTemplate);
    assert.equal(d.kind, 'kept', entry.id);
    assert.deepEqual(d.breaks, [], entry.id);
  }
});

test('an explicit scope naming a command prompt or a preset command folder fails with a reason', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h153-'));
  const put = async (path: string, text: string) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), text); };
  try {
    await put('.specify/presets/lean/commands/speckit.implement.md', '# Implement\n\nYou MUST run every task.\n');
    await put('.specify/presets/lean/commands/plan.md', '# Plan notes\n');
    await put('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST export.\n');
    const index = await indexWorkspace(root);
    assert.deepEqual(index.entries.map(e => e.path), ['specs/001-a/spec.md']);
    await assert.rejects(readScope(index, { paths: ['.specify/presets/lean/commands/speckit.implement.md'] }),
      /speckit\.implement\.md is a Spec Kit command file\. Spec Kit command files are not analyzed\./);
    await assert.rejects(readScope(index, { paths: ['.specify/presets/lean/commands/speckit.implement.md/'] }), /is a Spec Kit command file/);
    await assert.rejects(readScope(index, { paths: ['.specify\\presets\\lean\\commands\\SPECKIT.IMPLEMENT.MD'] }), /is a Spec Kit command file/);
    await assert.rejects(readScope(index, { feature: '.specify/presets/lean/commands/speckit.implement.md' }), /is a Spec Kit command file/);
    await assert.rejects(readScope(index, { paths: ['.specify/presets/lean/commands'] }), /\.specify\/presets\/lean\/commands is a Spec Kit command folder\. Spec Kit command files are not analyzed\./);
    await assert.rejects(readScope(index, { paths: ['.specify/presets/lean/commands/plan.md'] }), /plan\.md is a Spec Kit command file\./);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('GitHub import neither fetches nor returns command prompts', async () => {
  const tree = ['.github/prompts/speckit.plan.prompt.md', '.specify/presets/lean/commands/speckit.converge.md', 'specs/001-a/spec.md', 'docs/speckit-plan.md']
    .map((path, i) => ({ path, type: 'blob', size: 10, sha: `sha${i}` }));
  const fetched: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    fetched.push(url);
    const body = url.endsWith('/demo/repo') ? { default_branch: 'main', private: false }
      : url.includes('/commits/') ? { sha: 'c0ffee' }
      : url.includes('/git/trees/') ? { tree, truncated: false }
      : { encoding: 'base64', content: Buffer.from('# Spec\n').toString('base64') };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    assert.deepEqual((await importGitHub('demo/repo')).artifacts.map(a => a.path), ['specs/001-a/spec.md', 'docs/speckit-plan.md']);
    assert.deepEqual(fetched.filter(u => u.includes('/git/blobs/')).map(u => u.split('/').at(-1)), ['sha2', 'sha3']);
  } finally { globalThis.fetch = original; }
});

test('a GitHub tree URL naming a command prompt fails before any request', async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => { requests++; throw new Error('no network'); }) as typeof fetch;
  try {
    await assert.rejects(importGitHub('https://github.com/demo/repo/tree/main/.claude/commands/speckit.plan.md'), /is a Spec Kit command file\. Spec Kit command files are not analyzed\./);
    assert.equal(requests, 0);
  } finally { globalThis.fetch = original; }
});
