import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { productVersion } from './versions.mjs';
import { PUBLIC_SKILLS, assertCanonicalSkill, assertSquareIcon, readBundle, text } from './read-bundle.mjs';

// Validates what Anthropic would receive: the ZIP from package:claude or the extracted folder of a public tag.
// Every runtime, skill and asset the manifest, MCP config and hooks module name must be inside it.
// Pass --require-claude to fail instead of skipping the client's own validation when `claude` is not installed.
const args = process.argv.slice(2);
const requireClaude = args.includes('--require-claude');
const version = await productVersion();
const target = resolve(args.find(arg => !arg.startsWith('--')) ?? 'artifacts/spectorque-claude-' + version + '.zip');
const entries = await readBundle(target);
const read = path => { assert.ok(entries[path], path + ' is not in the bundle.'); return text(entries[path]); };
const insideBundle = (path, from) => {
  const resolved = posix.normalize(from ? posix.join(posix.dirname(from), path) : path.replace(/^\.\//u, ''));
  assert.ok(!resolved.startsWith('../') && entries[resolved], `${from ?? 'plugin.json'} names ${path}, which is not in the bundle.`);
  return resolved;
};

const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
assert.equal(manifest.version, version);
for (const file of ['README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES', 'web-dist/index.html']) read(file);
assert.ok(!Object.keys(entries).some(path => /(^|\/)(tests|node_modules|\.git)\//u.test(path)), 'Tests and dependencies stay out of the bundle.');

// Listing assets: the icon the directory shows and the skills it advertises.
assertSquareIcon(entries[insideBundle(manifest.icon)], 'icon');
for (const url of [manifest.documentationUrl, manifest.supportUrl, manifest.privacyPolicyUrl, manifest.homepage]) assert.match(url, /^https:\/\//u);
const skills = Object.keys(entries).filter(path => /^skills\/[^/]+\/SKILL\.md$/u.test(path)).map(path => path.split('/')[1]).sort();
assert.deepEqual(skills, PUBLIC_SKILLS);
for (const name of skills) await assertCanonicalSkill(entries, name);
assert.equal(insideBundle(manifest.skills + '/' + PUBLIC_SKILLS[0] + '/SKILL.md'), `skills/${PUBLIC_SKILLS[0]}/SKILL.md`, 'plugin.json skills must point at the bundled skills folder.');

// Runtime: the MCP server and the Mods hooks module with everything they load.
const mcp = JSON.parse(read(insideBundle(manifest.mcpServers)));
const servers = Object.values(mcp.mcpServers);
assert.ok(servers.length > 0);
for (const server of servers) {
  assert.equal(server.command, 'node');
  const [mcpEntry] = server.args;
  assert.ok(mcpEntry.startsWith('${CLAUDE_PLUGIN_ROOT}/'), 'MCP entry must be relative to the plugin root.');
  insideBundle(mcpEntry.replace('${CLAUDE_PLUGIN_ROOT}/', ''));
}
const hooks = JSON.parse(read('hooks/hooks.json'));
assert.ok(hooks.modules?.length > 0, 'hooks/hooks.json names no module.');
for (const module of hooks.modules) {
  const path = insideBundle(module, 'hooks/hooks.json');
  const source = read(path);
  // Static and dynamic imports and `new URL('<relative>', import.meta.url)` are the ways the module reaches another file.
  const loaded = [...source.matchAll(/(?:from|import\()\s*(['"])(\.[^'"]+)\1/gu), ...source.matchAll(/new URL\((['"])(\.[^'"]+)\1,\s*import\.meta\.url\)/gu)].map(match => match[2]);
  assert.ok(loaded.length > 0, path + ' loads nothing; the check would be vacuous.');
  for (const file of loaded) insideBundle(file, path);
}

// The catalog entry must describe this plugin and its tags must be searchable through the plugin's own keywords.
const catalog = JSON.parse(await readFile('.claude-plugin/marketplace.json', 'utf8')).plugins[0];
assert.equal(catalog.name, manifest.name);
assert.equal(catalog.displayName, manifest.displayName);
assert.equal(catalog.source.version, version);
for (const tag of catalog.tags) assert.ok(manifest.keywords.includes(tag), `catalog tag ${tag} is not a plugin keyword.`);
console.log(`Claude bundle valid: ${Object.keys(entries).length} files, version ${version}.`);

// The client's own check, on a folder with only the bundle's files.
const probe = spawnSync('claude', ['--version'], { encoding: 'utf8' });
if (probe.error || probe.status !== 0) {
  assert.ok(!requireClaude, '`claude` is not installed; --require-claude refuses to skip its validation.');
  console.log('claude plugin validate: not run (the claude CLI is not installed). Package contents were still checked above.');
} else {
  const folder = await mkdtemp(join(tmpdir(), 'spectorque-claude-bundle-'));
  try {
    for (const [path, bytes] of Object.entries(entries)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), bytes);
    }
    const run = spawnSync('claude', ['plugin', 'validate', '--profile', 'directory', '--strict', folder], { encoding: 'utf8' });
    assert.equal(run.status, 0, `claude plugin validate failed:\n${run.stdout}${run.stderr}`);
    console.log(`claude plugin validate --profile directory --strict passed (${probe.stdout.trim()}).`);
  } finally { await rm(folder, { recursive: true, force: true }); }
}
