import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
// No `claude` on PATH, whatever the case of the variable's name: the client's own validation is skipped here.
// An empty directory, not an empty string, because an empty PATH can mean the working directory.
const noClaude = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'path')), PATH: mkdtempSync(join(tmpdir(), 'spectorque-no-claude-')) };
const run = (script: string, path: string, ...flags: string[]) => spawnSync(process.execPath, [script, path, ...flags], { encoding: 'utf8', env: noClaude });
const problem = (result: { stdout: string; stderr: string }) => result.stderr + result.stdout;

test('the public Codex ZIP passes its validator and each portal rule fails it when broken', async () => {
  execFileSync(process.execPath, ['scripts/package-codex-skills.mjs'], { stdio: 'pipe' });
  const archive = `artifacts/spectorque-codex-skills-${version}.zip`;
  const ok = run('scripts/verify-codex-skills-package.mjs', archive);
  assert.equal(ok.status, 0, problem(ok));
  const original = unzipSync(await readFile(archive));
  // The hosted MCP declaration, exactly: one server, the hosted URL, auth type none, nothing else.
  assert.deepEqual(JSON.parse(Buffer.from(original['.mcp.json']).toString('utf8')), { mcpServers: { spectorque: { url: 'https://mcp.spectorque.dev/mcp', extensions: { 'com.openai': { auth: { type: 'none' } } } } } });
  assert.equal(Buffer.from(original['.mcp.json']).toString('utf8'), (await readFile('integrations/codex-directory/.mcp.json', 'utf8')).replaceAll('\r\n', '\n'));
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
    const mcp = (entries: Record<string, Uint8Array>, change: (m: any) => void) => {
      const m = JSON.parse(Buffer.from(entries['.mcp.json']).toString('utf8'));
      change(m);
      entries['.mcp.json'] = Buffer.from(JSON.stringify(m));
    };
    await broken('no-mcp', e => { delete e['.mcp.json']; }, /exactly the manifest/u);
    await broken('empty-mcp', e => { e['.mcp.json'] = Buffer.from('{}'); }, /only the spectorque server/u);
    await broken('extra-server', e => mcp(e, m => { m.mcpServers.other = { url: 'https://example.com/mcp', extensions: { 'com.openai': { auth: { type: 'none' } } } }; }), /only the spectorque server/u);
    await broken('wrong-url', e => mcp(e, m => { m.mcpServers.spectorque.url = 'https://example.com/mcp'; }), /only the spectorque server/u);
    await broken('no-auth', e => mcp(e, m => { delete m.mcpServers.spectorque.extensions; }), /only the spectorque server/u);
    await broken('oauth', e => mcp(e, m => { m.mcpServers.spectorque.extensions['com.openai'].auth = { type: 'oauth' }; }), /only the spectorque server/u);
    await broken('headers', e => mcp(e, m => { m.mcpServers.spectorque.headers = { 'X-Api-Key': 'abc' }; }), /headers, keys or secrets/u);
    await broken('bearer', e => mcp(e, m => { m.mcpServers.spectorque.note = 'Bearer abc'; }), /headers, keys or secrets/u);
    await broken('no-mcp-servers', e => manifest(e, m => { delete m.mcpServers; }), /mcpServers must be/u);
    await broken('nested-mcp-servers', e => manifest(e, m => { m.extensions['com.openai'].mcpServers = './.mcp.json'; }), /top level/u);
    await broken('no-terms', e => manifest(e, m => { delete m.interface.termsOfServiceURL; }), /termsOfServiceURL/u);
    await broken('http-terms', e => manifest(e, m => { m.interface.termsOfServiceURL = 'http://example.com/terms'; }), /https/u);
    await broken('brand-color-dark', e => manifest(e, m => { m.interface.brandColorDark = '#173f4f'; }), /brandColorDark/u);
    await broken('skill', e => { delete e['skills/spec-refine/SKILL.md']; }, /exactly the manifest/u);
    await broken('edited-skill', e => { e['skills/spec-review/SKILL.md'] = Buffer.from(Buffer.from(e['skills/spec-review/SKILL.md']).toString() + '\nOpen the viewer.\n'); }, /depends on the viewer/u);
    await broken('edited-skill-text', e => { e['skills/spec-review/SKILL.md'] = Buffer.from(Buffer.from(e['skills/spec-review/SKILL.md']).toString() + '\nExtra.\n'); }, /differs from the canonical skill/u);
    await broken('traversal', e => { e['../escape.txt'] = Buffer.from('x'); }, /Unsafe archive entry/u);
    await broken('short-description', e => manifest(e, m => { m.interface.shortDescription = 'x'.repeat(31); }), /shortDescription/u);
    await broken('icon', e => { e['assets/icon.png'] = Buffer.from('not a png'); }, /square PNG/u);
    await broken('subtitle', e => manifest(e, m => { m.extensions['com.openai'].publication.translations['es-ES'].subtitle = 'x'.repeat(31); }), /at most 30 characters/u);
    await broken('prompts', e => manifest(e, m => { m.interface.defaultPrompt = ['a', 'b', 'c', 'd']; }), /defaultPrompt/u);
    await broken('top-level-hooks', e => manifest(e, m => { m.hooks = './hooks/hooks.json'; }), /rejects hooks/u);
    await broken('credentials', e => manifest(e, m => { m.extensions['com.openai'].review = { test_credentials: 'x' }; }), /credentials/u);
    const review = (m: any) => m.extensions['com.openai'].review;
    await broken('reviewer-instructions', e => manifest(e, m => { review(m).reviewer_instructions = 'Sign in as admin.'; }), /reviewer_instructions/u);
    await broken('four-positive', e => manifest(e, m => { review(m).test_cases.positive.pop(); }), /exactly 5 cases/u);
    await broken('six-positive', e => manifest(e, m => { review(m).test_cases.positive.push(review(m).test_cases.positive[0]); }), /exactly 5 cases/u);
    await broken('two-negative', e => manifest(e, m => { review(m).test_cases.negative.pop(); }), /exactly 3 cases/u);
    await broken('no-cases', e => manifest(e, m => { delete review(m).test_cases; }), /exactly 5 cases/u);
    for (const field of ['description', 'prompt', 'tools_triggered', 'expected_behavior'])
      await broken('positive-no-' + field, e => manifest(e, m => { delete review(m).test_cases.positive[1][field]; }), new RegExp(`positive\\[1\\]\\.${field} is required`, 'u'));
    for (const field of ['description', 'prompt'])
      await broken('negative-no-' + field, e => manifest(e, m => { delete review(m).test_cases.negative[2][field]; }), new RegExp(`negative\\[2\\]\\.${field} is required`, 'u'));
    await broken('long-case-description', e => manifest(e, m => { review(m).test_cases.positive[0].description = 'x'.repeat(4001); }), /at most 4000 characters/u);
    await broken('unknown-tool', e => manifest(e, m => { review(m).test_cases.positive[3].tools_triggered = 'refinement_context, apply_refinement'; }), /only hosted tools/u);
    await broken('tools-array', e => manifest(e, m => { review(m).test_cases.positive[0].tools_triggered = ['analyze_specs']; }), /tools_triggered is required/u);
    await broken('no-release-notes', e => manifest(e, m => { delete m.extensions['com.openai'].publication.release_notes; }), /release_notes/u);
    await broken('onboarding', e => manifest(e, m => { m.extensions['com.openai'].onboardingSkill = './skills/spec-review/SKILL.md'; }), /onboarding skill/u);
    await broken('no-spanish', e => manifest(e, m => { delete m.extensions['com.openai'].publication.translations['es-ES']; }), /Spanish listing text/u);
    await broken('long-prompt', e => manifest(e, m => { m.interface.defaultPrompt = ['x'.repeat(129)]; }), /defaultPrompt/u);
    await broken('no-capabilities', e => manifest(e, m => { m.interface.capabilities = []; }), /capabilities/u);
    await broken('http-link', e => manifest(e, m => { m.interface.privacyPolicyURL = 'http://example.com/privacy'; }), /https/u);
    await broken('multiline-subtitle', e => manifest(e, m => { m.extensions['com.openai'].publication.translations['es-ES'].subtitle = 'a\nb'; }), /subtitle/u);
    await broken('long-description', e => manifest(e, m => { m.extensions['com.openai'].publication.translations['es-ES'].description = 'x'.repeat(4001); }), /description/u);
    await broken('logo-outside-assets', e => manifest(e, m => { m.interface.logo = './icon.png'; }), /logo/u);
    await broken('version', e => manifest(e, m => { m.version = '0.0.0'; }), /0\.0\.0/u);
    // OpenAI's current limits, read on 2026-12-16 (build/plugins and plugin-guidelines).
    await broken('category', e => manifest(e, m => { m.interface.category = 'Coding'; }), /interface\.category must be one of/u);
    await broken('root-description', e => manifest(e, m => { m.description = 'x'.repeat(1025); }), /plugin_description_too_long/u);
    await broken('display-name', e => manifest(e, m => { m.interface.displayName = 'x'.repeat(31); }), /displayName/u);
    await broken('long-description-ui', e => manifest(e, m => { m.interface.longDescription = 'x'.repeat(4001); }), /longDescription/u);
    await broken('developer-name', e => manifest(e, m => { m.interface.developerName = 'x'.repeat(81); }), /developerName/u);
    await broken('capability-length', e => manifest(e, m => { m.interface.capabilities = ['x'.repeat(121)]; }), /capabilities/u);
    await broken('too-many-capabilities', e => manifest(e, m => { m.interface.capabilities = Array.from({ length: 21 }, (_, i) => 'c' + i); }), /capabilities/u);
    await broken('prompt-mention', e => manifest(e, m => { m.interface.defaultPrompt = ['Ask @someone to review']; }), /without @ mentions/u);
    await broken('prompt-duplicate', e => manifest(e, m => { m.interface.defaultPrompt = ['Same prompt', 'Same prompt']; }), /unique/u);
    await broken('prompt-multiline', e => manifest(e, m => { m.interface.defaultPrompt = ['a\nb']; }), /one-line/u);
    await broken('brand-color-format', e => manifest(e, m => { m.interface.brandColor = 'teal'; }), /#RRGGBB/u);
    await broken('brand-color-contrast', e => manifest(e, m => { m.interface.brandColor = '#f5f5f5'; }), /contrast/u);
    await broken('keywords', e => manifest(e, m => { m.keywords = Array.from({ length: 26 }, (_, i) => 'k' + i); }), /keywords: 1 to 25/u);
    await broken('plugin-name', e => manifest(e, m => { m.name = 'spec torque'; }), /name: kebab-case/u);
    await broken('plugin-name-case', e => manifest(e, m => { m.name = 'SpecTorque'; }), /name: kebab-case/u);
    await broken('plugin-name-length', e => manifest(e, m => { m.name = 'a'.repeat(65); }), /name: kebab-case/u);
    await broken('skill-identity', e => manifest(e, m => { m.name = 'a'.repeat(60); }), /skill_identity_too_long/u);
    // A release asset has no .sha256 file: --sha256 is the only source of the expected digest.
    const asset = zipSync(original);
    await writeFile(join(scratch, 'asset.zip'), asset);
    const digestOf = createHash('sha256').update(asset).digest('hex');
    const direct = spawnSync(process.execPath, ['scripts/verify-codex-skills-package.mjs', join(scratch, 'asset.zip'), '--sha256', digestOf, '--version', version], { encoding: 'utf8', env: noClaude });
    assert.equal(direct.status, 0, problem(direct));
    const wrong = spawnSync(process.execPath, ['scripts/verify-codex-skills-package.mjs', join(scratch, 'asset.zip'), '--sha256', '0'.repeat(64)], { encoding: 'utf8', env: noClaude });
    assert.notEqual(wrong.status, 0);
    assert.match(problem(wrong), /does not match --sha256/u);
    await writeFile(join(scratch, 'asset.zip.sha256'), digestOf + '  asset.zip\n');
    const both = spawnSync(process.execPath, ['scripts/verify-codex-skills-package.mjs', join(scratch, 'asset.zip'), '--sha256', digestOf], { encoding: 'utf8', env: noClaude });
    assert.notEqual(both.status, 0);
    assert.match(problem(both), /either --sha256 or a sibling/u);
    // The digest file is part of the contract.
    await writeFile(join(scratch, 'digest.zip'), zipSync(original));
    await writeFile(join(scratch, 'digest.zip.sha256'), '0'.repeat(64) + '  digest.zip\n');
    const digest = run('scripts/verify-codex-skills-package.mjs', join(scratch, 'digest.zip'));
    assert.notEqual(digest.status, 0);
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
    'dist/cli.js': '', 'dist/mcp.js': '', 'dist/presentation.js': '', 'web-dist/index.html': '<html></html>',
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
      ['license', 'LICENSE', /LICENSE/u],
      ['readme', 'README.md', /README\.md/u],
      ['mcp-config', '.mcp.json', /\.mcp\.json/u],
      ['hooks-module', 'hooks/register.js', /register\.js/u],
    ] as const) {
      const copy = join(scratch, name);
      await claudeBundle(copy);
      await rm(join(copy, missing));
      const result = run('scripts/verify-claude-package.mjs', copy);
      assert.notEqual(result.status, 0, name + ' passed');
      assert.match(problem(result), expected, name);
    }
    const mutated = async (name: string, change: (root: string) => Promise<void>, expected: RegExp) => {
      const copy = join(scratch, name);
      await claudeBundle(copy);
      await change(copy);
      const result = run('scripts/verify-claude-package.mjs', copy);
      assert.notEqual(result.status, 0, name + ' passed');
      assert.match(problem(result), expected, name);
    };
    const editManifest = (change: (m: any) => void) => async (root: string) => {
      const path = join(root, '.claude-plugin/plugin.json');
      const m = JSON.parse(await readFile(path, 'utf8'));
      change(m);
      await writeFile(path, JSON.stringify(m));
    };
    await mutated('tests-inside', async root => { await mkdir(join(root, 'tests'), { recursive: true }); await writeFile(join(root, 'tests/pane.test.ts'), ''); }, /Tests and dependencies/u);
    await mutated('extra-skill', async root => { await mkdir(join(root, 'skills/spec-view'), { recursive: true }); await writeFile(join(root, 'skills/spec-view/SKILL.md'), 'x'); }, /spec-view/u);
    await mutated('network-in-mcp', async root => { await writeFile(join(root, 'dist/mcp.js'), "import { request } from 'node:https';"); }, /network code/u);
    await mutated('unused-runtime', async root => { await writeFile(join(root, 'dist/integration.js'), ''); }, /dist\/integration\.js/u);
    await mutated('no-disclosure', async root => { await writeFile(join(root, 'README.md'), '# SpecTorque\n'); }, /What this plugin runs/u);
    await mutated('hidden-disclosure', async root => { const text = await readFile(join(root, 'README.md'), 'utf8'); await writeFile(join(root, 'README.md'), text.replace(/^## What this plugin runs.*$/mu, m => '<!--\n' + m + '\n-->')); }, /What this plugin runs/u);
    await mutated('unclosed-comment-disclosure', async root => { const text = await readFile(join(root, 'README.md'), 'utf8'); await writeFile(join(root, 'README.md'), text.replace(/^## What this plugin runs.*$/mu, m => '<!--\n' + m)); }, /What this plugin runs/u);
    await mutated('nested-comment-disclosure', async root => { const text = await readFile(join(root, 'README.md'), 'utf8'); await writeFile(join(root, 'README.md'), text.replace(/^## What this plugin runs.*$/mu, m => '<!<!-- -->-- ' + m + ' -->')); }, /What this plugin runs/u);
    await mutated('sends-telemetry', async root => { const text = await readFile(join(root, 'README.md'), 'utf8'); await writeFile(join(root, 'README.md'), text.replaceAll('no telemetry', 'sends telemetry')); }, /no telemetry/u);
    await mutated('get-builtin-network', async root => { await writeFile(join(root, 'dist/mcp.js'), "process.getBuiltinModule('node:https');"); }, /network code/u);
    await mutated('version', editManifest(m => { m.version = '0.0.0'; }), /0\.0\.0/u);
    await mutated('http-support', editManifest(m => { m.supportUrl = 'http://example.com'; }), /https/u);
    await mutated('flat-icon', async root => { const icon = Buffer.from(await readFile('docs/assets/brand/icon-256.png')); icon.writeUInt32BE(100, 20); await writeFile(join(root, 'assets/icon.png'), icon); }, /square PNG/u);
    await mutated('edited-skill', async root => { await writeFile(join(root, 'skills/spec-review/SKILL.md'), 'changed'); }, /differs from the canonical skill/u);
    await mutated('hook-import', async root => { await writeFile(join(root, 'hooks/register.js'), 'const a = await import("../dist/missing.js");\n'); }, /missing\.js/u);
    await mutated('side-effect-import', async root => { await writeFile(join(root, 'hooks/register.js'), "import '../dist/missing.js';\n"); }, /missing\.js/u);
    await mutated('template-import', async root => { await writeFile(join(root, 'hooks/register.js'), 'import { a } from "../dist/cli.js";\nawait import(`../dist/${a}.js`);\n'); }, /cannot follow/u);
    await mutated('absolute-module', async root => { await writeFile(join(root, 'hooks/hooks.json'), JSON.stringify({ modules: ['/register.js'] })); }, /relative to the plugin/u);
    await mutated('stray-file', async root => { await writeFile(join(root, '.env'), 'x'); }, /outside the plugin layout/u);
    await mutated('skill-extra-file', async root => { await writeFile(join(root, 'skills/spec-review/extra.md'), 'x'); }, /outside the plugin layout/u);
    await mutated('no-hook-modules', async root => { await writeFile(join(root, 'hooks/hooks.json'), JSON.stringify({ modules: [] })); }, /names no module/u);
  } finally { await rm(scratch, { recursive: true, force: true }); }
});

// #266 D2: the release attaches the Spec Kit extension; its archive holds exactly the instructions, at the product version.
test('the Spec Kit extension ZIP holds the command, its manifest at the product version and the notices', async () => {
  execFileSync(process.execPath, ['scripts/package-speckit.mjs'], { stdio: 'pipe' });
  const archive = `artifacts/spectorque-speckit-${version}.zip`;
  const entries = unzipSync(await readFile(archive));
  assert.deepEqual(Object.keys(entries).sort(), ['LICENSE', 'NOTICE', 'README.md', 'commands/speckit.spectorque.review.md', 'extension.yml']);
  const { parse } = await import('yaml');
  const manifest = parse(new TextDecoder().decode(entries['extension.yml']));
  assert.equal(manifest.extension.version, version);
  assert.deepEqual(manifest.requires.tools, [{ name: 'spectorque', required: true, version: '>=' + version }]);
  assert.deepEqual(manifest.provides.commands.map((c: { name: string; file: string }) => [c.name, c.file]), [['speckit.spectorque.review', 'commands/speckit.spectorque.review.md']]);
  const sidecar = await readFile(archive + '.sha256', 'utf8');
  assert.equal(sidecar, createHash('sha256').update(await readFile(archive)).digest('hex') + `  spectorque-speckit-${version}.zip\n`);
});

test('HTML comment stripping leaves no comment opener behind', async () => {
  const { stripHtmlComments } = await import('../scripts/strip-html-comments.mjs');
  for (const [input, expected] of [
    ['a<!-- x -->b', 'ab'], ['a<!-- x', 'a'], ['a<!-- x --> b <!-- y -->c', 'a b c'],
    ['<!<!-- x -->-- y -->z', 'z'], ['<<!-- x -->!-- y --> z', ' z'], ['<!-- a <!-- b --> c -->d', ' c -->d'], ['plain', 'plain'],
  ] as const) {
    const out = stripHtmlComments(input);
    assert.equal(out, expected, input);
    assert.ok(!out.includes('<!--'), input);
  }
});
