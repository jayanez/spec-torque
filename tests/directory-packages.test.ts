import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
// No `claude` on PATH, whatever the case of the variable's name: the client's own validation is skipped here.
const noClaude = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'path')), PATH: '' };
const run = (script: string, path: string, ...flags: string[]) => spawnSync(process.execPath, [script, path, ...flags], { encoding: 'utf8', env: noClaude });
const problem = (result: { stdout: string; stderr: string }) => result.stderr + result.stdout;

test('the public Codex ZIP passes its validator and each portal rule fails it when broken', async () => {
  execFileSync(process.execPath, ['scripts/package-codex-skills.mjs'], { stdio: 'pipe' });
  const archive = `artifacts/spectorque-codex-skills-${version}.zip`;
  const ok = run('scripts/verify-codex-skills-package.mjs', archive);
  assert.equal(ok.status, 0, problem(ok));
  const original = unzipSync(await readFile(archive));
  const scratch = await mkdtemp(join(tmpdir(), 'spectorque-codex-skills-'));
  const broken = async (name: string, change: (entries: Record<string, Uint8Array>) => void, expected: RegExp) => {
    const entries = { ...original };
    change(entries);
    const bytes = zipSync(entries);
    const path = join(scratch, name + '.zip');
    await writeFile(path, bytes);
    await writeFile(path + '.sha256', createHash('sha256').update(bytes).digest('hex') + '  ' + name + '.zip\n');
    const result = run('scripts/verify-codex-skills-package.mjs', path);
    assert.notEqual(result.status, 0, name + ' passed');
    assert.match(problem(result), expected, name);
  };
  const manifest = (entries: Record<string, Uint8Array>, change: (m: any) => void) => {
    const m = JSON.parse(Buffer.from(entries['.codex-plugin/plugin.json']).toString('utf8'));
    change(m);
    entries['.codex-plugin/plugin.json'] = Buffer.from(JSON.stringify(m));
  };
  try {
    await broken('apps', e => manifest(e, m => { m.apps = './.app.json'; }), /rejects apps/u);
    await broken('hooks', e => manifest(e, m => { m.extensions['com.openai'].hooks = './hooks/hooks.json'; }), /rejects hooks/u);
    await broken('mcp', e => { e['.mcp.json'] = Buffer.from('{}'); }, /exactly the manifest/u);
    await broken('skill', e => { delete e['skills/spec-refine/SKILL.md']; }, /exactly the manifest/u);
    await broken('edited-skill', e => { e['skills/spec-review/SKILL.md'] = Buffer.from(Buffer.from(e['skills/spec-review/SKILL.md']).toString() + '\nOpen the viewer.\n'); }, /depends on the viewer/u);
    await broken('edited-skill-text', e => { e['skills/spec-review/SKILL.md'] = Buffer.from(Buffer.from(e['skills/spec-review/SKILL.md']).toString() + '\nExtra.\n'); }, /differs from the canonical skill/u);
    await broken('traversal', e => { e['../escape.txt'] = Buffer.from('x'); }, /Unsafe archive entry/u);
    await broken('short-description', e => manifest(e, m => { m.interface.shortDescription = 'x'.repeat(31); }), /shortDescription/u);
    await broken('icon', e => { e['assets/icon.png'] = Buffer.from('not a png'); }, /square PNG/u);
    await broken('subtitle', e => manifest(e, m => { m.extensions['com.openai'].publication.translations['es-ES'].subtitle = 'x'.repeat(31); }), /at most 30 characters/u);
    await broken('prompts', e => manifest(e, m => { m.interface.defaultPrompt = ['a', 'b', 'c', 'd']; }), /defaultPrompt/u);
    await broken('version', e => manifest(e, m => { m.version = '0.0.0'; }), /0\.0\.0/u);
  } finally { await rm(scratch, { recursive: true, force: true }); }
});

// A bundle shaped like integrations/claude after package:integrations, with stand-ins for the generated runtime.
async function claudeBundle(root: string) {
  const files: Record<string, string | Buffer> = {
    '.claude-plugin/plugin.json': await readFile('integrations/claude/.claude-plugin/plugin.json'),
    '.mcp.json': await readFile('integrations/claude/.mcp.json'),
    'hooks/hooks.json': await readFile('integrations/claude/hooks/hooks.json'),
    'hooks/register.js': await readFile('integrations/claude/hooks/register.js'),
    'README.md': await readFile('integrations/claude/README.md'),
    'assets/icon.png': await readFile('docs/assets/brand/icon-256.png'),
    LICENSE: 'license', NOTICE: 'notice', THIRD_PARTY_NOTICES: 'third party',
    'dist/cli.js': '', 'dist/mcp.js': '', 'dist/integration.js': '', 'dist/presentation.js': '', 'web-dist/index.html': '<html></html>',
  };
  for (const name of ['spec-author', 'spec-refine', 'spec-review']) files[`skills/${name}/SKILL.md`] = await readFile(`skills/${name}/SKILL.md`);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

test('the Claude bundle validator requires every referenced runtime, skill and asset', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'spectorque-claude-bundle-test-'));
  try {
    const bundle = join(scratch, 'ok');
    await claudeBundle(bundle);
    const ok = run('scripts/verify-claude-package.mjs', bundle);
    assert.equal(ok.status, 0, problem(ok));
    assert.match(ok.stdout, /claude plugin validate: not run/u, 'a skipped client validation must be said, not silent');
    const strict = run('scripts/verify-claude-package.mjs', bundle, '--require-claude');
    assert.notEqual(strict.status, 0);
    assert.match(problem(strict), /--require-claude/u);
    for (const [name, missing, expected] of [
      ['runtime', 'dist/mcp.js', /dist\/mcp\.js/u],
      ['pane-text', 'dist/presentation.js', /dist\/presentation\.js/u],
      ['cli', 'dist/cli.js', /dist\/cli\.js/u],
      ['icon', 'assets/icon.png', /assets\/icon\.png/u],
      ['skill', 'skills/spec-review/SKILL.md', /spec-review/u],
      ['workbench', 'web-dist/index.html', /web-dist\/index\.html/u],
    ] as const) {
      const copy = join(scratch, name);
      await claudeBundle(copy);
      await rm(join(copy, missing));
      const result = run('scripts/verify-claude-package.mjs', copy);
      assert.notEqual(result.status, 0, name + ' passed');
      assert.match(problem(result), expected, name);
    }
  } finally { await rm(scratch, { recursive: true, force: true }); }
});
