import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// @ts-expect-error plain ESM script without declarations
import { RELEASED_TARGETS, VERSION_TARGETS, productVersion, readTarget, releasedVersion } from '../scripts/versions.mjs';

const json = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const REPO = 'https://github.com/jayanez/spec-torque';
const HOSTS = ['claude', 'codex', 'opencode', 'pi'];

test('every product manifest carries the root version', async () => {
  const version = await productVersion();
  for (const target of VERSION_TARGETS) assert.equal(await readTarget(target), version, target.path + ' (run npm run version:sync)');
});

test('catalog pins and CITATION.cff name the latest released version, never an unpublished one', async () => {
  const released = await releasedVersion();
  for (const target of RELEASED_TARGETS)
    assert.equal(await readTarget(target), released[target.field as 'version' | 'date'], `${target.path} ${target.field} (run npm run version:sync)`);
  // The catalogs are read from the default branch: a pin ahead of the latest dated release would name a package npm does not have.
  const [major, minor, patch] = (await productVersion()).split('.').map(Number);
  const [rMajor, rMinor, rPatch] = released.version.split('.').map(Number);
  assert.ok(rMajor < major || (rMajor === major && (rMinor < minor || (rMinor === minor && rPatch <= patch))), 'the released version is not ahead of the product version');
});

test('marketplace catalogs point at the published host packages under the plugin names', async () => {
  const claude = await json('.claude-plugin/marketplace.json');
  const codex = await json('.agents/plugins/marketplace.json');
  for (const [catalog, host, manifest] of [[claude, 'claude', 'integrations/claude/.claude-plugin/plugin.json'], [codex, 'codex', 'integrations/codex/plugin.json']] as const) {
    assert.equal(catalog.plugins.length, 1);
    const [entry] = catalog.plugins;
    assert.equal(entry.name, (await json(manifest)).name);
    assert.equal(entry.source.source, 'npm');
    assert.equal(entry.source.package, (await json(`integrations/${host}/package.json`)).name);
  }
  assert.ok(!/^(claude|anthropic)-/u.test(claude.plugins[0].name), 'Claude rejects plugin names with a claude- or anthropic- prefix');
  assert.equal(codex.plugins[0].category, 'Developer Tools');
});

test('host npm packages carry publish metadata', async () => {
  for (const host of HOSTS) {
    const pkg = await json(`integrations/${host}/package.json`);
    assert.equal(pkg.license, 'Apache-2.0', host);
    assert.equal(pkg.repository.directory, 'integrations/' + host, host);
    assert.ok(pkg.repository.url.includes('jayanez/spec-torque'), host);
    assert.ok(pkg.description && pkg.homepage && pkg.bugs?.url && pkg.keywords?.length, host);
    assert.deepEqual(pkg.publishConfig, { access: 'public', provenance: true }, host);
    for (const required of ['README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES', 'assets']) assert.ok(pkg.files.includes(required), `${host} files ${required}`);
  }
  const pi = await json('integrations/pi/package.json');
  assert.match((await json('integrations/opencode/package.json')).description, /OpenCode 2\.x \(not V1\)/, 'OpenCode V1 and V2 plugins are not interchangeable');
  assert.match(pi.description, /\/spectorque/, 'Pi listing names its command');
  for (const [field, url] of Object.entries({ image: pi.pi.image, video: pi.pi.video })) assert.match(url, /^https:\/\/[^?#]*[0-9a-f]{40}[^?#]*\.(png|mp4)$/, `pi.${field} must be pinned to a commit`);
  assert.ok(pi.keywords.includes('pi-package'), 'Pi gallery uses the pi-package keyword');
  assert.ok(pi.keywords.includes('thinkrail-extension'), 'ThinkRail gallery uses the thinkrail-extension keyword');
  assert.deepEqual(pi.thinkrail, { api: '1.0', title: 'SpecTorque', server: './thinkrail.ts' });
  assert.ok(pi.files.includes(pi.thinkrail.server.slice(2)), 'The ThinkRail server entry must ship with the Pi package');
});

test('MCP Registry entry matches the npm package it lists', async () => {
  const server = await json('server.json');
  const pkg = await json('package.json');
  assert.equal(server.name, pkg.mcpName, 'the registry verifies ownership through mcpName');
  assert.match(server.name, /^io\.github\.jayanez\//u, 'GitHub OIDC login grants only the io.github.<owner> namespace');
  assert.ok(server.description.length <= 100, 'the registry schema caps description at 100 characters');
  const [entry] = server.packages;
  assert.equal(server.packages.length, 1);
  assert.deepEqual([entry.registryType, entry.registryBaseUrl, entry.identifier], ['npm', 'https://registry.npmjs.org', pkg.name]);
  assert.equal(entry.transport.type, 'stdio');
  assert.deepEqual(entry.packageArguments, [{ type: 'positional', value: 'mcp' }], 'clients start the server with `spectorque mcp`');
});

test('listing metadata: icons, links and VS Code identity', async () => {
  const claude = await json('integrations/claude/.claude-plugin/plugin.json');
  for (const key of ['homepage', 'repository', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl']) assert.ok(String(claude[key]).startsWith(REPO), key);
  assert.equal(claude.icon, './assets/icon.png');
  const codex = (await json('integrations/codex/plugin.json')).extensions['com.openai'].interface;
  assert.ok(codex.shortDescription.length <= 30);
  assert.equal(codex.logo, './assets/icon.png');
  const vscode = await json('integrations/vscode/package.json');
  assert.equal(vscode.publisher, 'jayanez');
  assert.equal(vscode.icon, 'assets/icon.png');
  assert.match(vscode.version, /^\d+\.\d+\.\d+$/u, 'the Marketplace accepts only major.minor.patch');
});

test('spec-view is a Codex-only skill that opens the viewer through open_spectorque', async () => {
  const lf = async (path: string) => (await readFile(path, 'utf8')).replace(/\r\n/gu, '\n');
  const skill = await lf('integrations/codex/skill-src/spec-view/SKILL.md');
  assert.match(skill, /^---\nname: spec-view\n/u);
  assert.match(skill, /^description: \S/mu);
  assert.match(skill, /open_spectorque/u);
  const metadata = await lf('integrations/codex/skill-src/spec-view/agents/openai.yaml');
  assert.match(metadata, /^policy:\n  allow_implicit_invocation: false$/mu);
  assert.doesNotMatch(metadata, /display_name/u, 'a display_name drops the "Spectorque:" prefix the other skills show in the $ menu');
  await assert.rejects(readFile('skills/spec-view/SKILL.md', 'utf8'), 'the shared skills reach Claude Code and Pi, which have no open_spectorque tool');
});

test('spec-workbench is a Codex-only skill that opens the workbench root', async () => {
  const directory = 'integrations/codex/skill-src/spec-workbench';
  const skill = (await readFile(directory + '/SKILL.md', 'utf8')).replace(/\r\n/gu, '\n');
  assert.match(skill, /^---\nname: spec-workbench\n/u);
  assert.match(skill, /\.\.\/\.\.\/runtime\/workbench\.mjs/u);
  assert.doesNotMatch(skill, /\?(?:review|export)=1/u);
  const metadata = (await readFile(directory + '/agents/openai.yaml', 'utf8')).replace(/\r\n/gu, '\n');
  assert.match(metadata, /^policy:\n  allow_implicit_invocation: false$/mu);
  assert.doesNotMatch(metadata, /display_name/u);
  await assert.rejects(readFile('skills/spec-workbench/SKILL.md', 'utf8'), { code: 'ENOENT' });
});

test('spec-setup is a Codex-only, explicit onboarding skill', async () => {
  const directory = 'integrations/codex/skill-src/spec-setup';
  const skill = (await readFile(directory + '/SKILL.md', 'utf8')).replace(/\r\n/gu, '\n');
  assert.match(skill, /^---\nname: spec-setup\n/u);
  assert.match(skill, /\.\.\/\.\.\/setup-workspace\.mjs/u);
  assert.match(skill, /--write <absolute-worktree> --expect <revision>/u);
  const metadata = (await readFile(directory + '/agents/openai.yaml', 'utf8')).replace(/\r\n/gu, '\n');
  assert.match(metadata, /^policy:\n  allow_implicit_invocation: false$/mu);
  assert.doesNotMatch(metadata, /display_name/u);
  const plugin = JSON.parse(await readFile('integrations/codex/plugin.json', 'utf8'));
  assert.equal(plugin.extensions['com.openai'].onboardingSkill, './skills/spec-setup/SKILL.md');
  await assert.rejects(readFile('skills/spec-setup/SKILL.md', 'utf8'), { code: 'ENOENT' });
});

test('catalog entries, plugin manifests and the directory manifest share one listing', async () => {
  const shared = ['spec-driven-development', 'sdd', 'spec-review', 'requirements-engineering', 'acceptance-criteria', 'requirements-traceability', 'agent-specifications'];
  const claude = await json('integrations/claude/.claude-plugin/plugin.json');
  const [claudeEntry] = (await json('.claude-plugin/marketplace.json')).plugins;
  assert.equal(claudeEntry.displayName, claude.displayName);
  assert.ok(claudeEntry.category && claudeEntry.description);
  assert.deepEqual(claudeEntry.tags, shared);
  const full = await json('integrations/codex/plugin.json');
  const directory = await json('integrations/codex-directory/.codex-plugin/plugin.json');
  const [codexEntry] = (await json('.agents/plugins/marketplace.json')).plugins;
  for (const manifest of [claude, full, directory]) for (const keyword of shared) assert.ok(manifest.keywords.includes(keyword), `${manifest.name}: ${keyword}`);
  const interfaces = [full.extensions['com.openai'].interface, directory.interface];
  for (const ui of interfaces) {
    assert.equal(ui.displayName, 'SpecTorque');
    assert.equal(ui.category, codexEntry.category);
    assert.ok(ui.shortDescription.length <= 30 && ui.capabilities.length > 0);
    assert.ok(ui.defaultPrompt.length <= 3 && ui.defaultPrompt.every((prompt: string) => prompt.length <= 128), 'the client caps starter prompts at three of 128 characters');
    assert.equal(ui.logo, './assets/icon.png');
    assert.equal(ui.composerIcon, './assets/icon.png');
  }
  for (const manifest of [full, directory]) {
    const { subtitle, description } = manifest.extensions['com.openai'].publication.translations['es-ES'];
    assert.ok(subtitle.length <= 30 && description.length <= 4000, manifest.name);
  }
  // The public portal refuses apps references and lifecycle hooks; the one MCP server is the hosted one, declared in .mcp.json.
  for (const field of ['apps', 'hooks']) assert.ok(!(field in directory) && !(field in directory.extensions['com.openai']), field);
  assert.equal(directory.mcpServers, './.mcp.json');
  assert.equal(directory.name, 'spectorque');
});
