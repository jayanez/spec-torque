import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { productVersion, releasedVersion } from './versions.mjs';
import { NETWORK } from './network-patterns.mjs';
import { stripHtmlComments } from './strip-html-comments.mjs';
import { PUBLIC_SKILLS, assertCanonicalSkill, assertSquareIcon, checkoutPath, readBundle, text } from './read-bundle.mjs';

// Validates what Anthropic would receive: the ZIP from package:claude or the extracted folder of a public tag.
// Every runtime, skill and asset the manifest, MCP config and hooks module name must be inside it.
// Pass --require-claude to fail instead of skipping the client's own validation when `claude` is not installed.
const args = process.argv.slice(2);
const requireClaude = args.includes('--require-claude');
const version = await productVersion();
const target = resolve(args.find(arg => !arg.startsWith('--')) ?? 'artifacts/spectorque-claude-' + version + '.zip');
const entries = await readBundle(target);
const read = path => { assert.ok(Object.hasOwn(entries, path), path + ' is not in the bundle.'); return text(entries[path]); };
const insideBundle = (path, from) => {
  const resolved = posix.normalize(from ? posix.join(posix.dirname(from), path) : path.replace(/^\.\//u, ''));
  assert.ok(!resolved.startsWith('../') && Object.hasOwn(entries, resolved), `${from ?? 'plugin.json'} names ${path}, which is not in the bundle.`);
  return resolved;
};

const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
assert.equal(manifest.version, version);
for (const file of ['README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES', 'web-dist/index.html']) read(file);
// The README is the directory listing: its disclosure section must exist, be prose, and name the destinations the code can reach.
const readme = stripHtmlComments(read('README.md').replace(/\r\n?/gu, '\n')).replace(/^ {0,3}(```|~~~)[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gmu, '');
const section = /^## What this plugin runs, sends and stores[ \t]*$/mu.exec(readme);
assert.ok(section, 'README.md lacks the "What this plugin runs, sends and stores" section.');
const body = readme.slice(section.index + section[0].length).split(/^## /mu)[0];
assert.ok(body.split(/\s+/u).filter(Boolean).length >= 40, 'The README section needs at least 40 words outside fenced code blocks.');
for (const fact of ['api.github.com', 'api.openai.com', '127.0.0.1:11434', 'confirmations.json', 'no telemetry']) assert.ok(body.includes(fact), `The README section does not mention ${fact}.`);
// The plugin loads only these three runtimes, and the MCP server, which the README says holds no network code, must not.
assert.deepEqual(Object.keys(entries).filter(path => path.startsWith('dist/')).sort(), ['dist/cli.js', 'dist/mcp.js', 'dist/presentation.js']);
assert.ok(!NETWORK.test(read('dist/mcp.js')), 'dist/mcp.js contains network code; the README says the MCP server has none.');
assert.ok(!Object.keys(entries).some(path => /(^|\/)(tests|node_modules|\.git)(\/|$)/u.test(path)), 'Tests and dependencies stay out of the bundle.');
// Only the plugin's own folders and files; the skills folders hold SKILL.md alone.
const TOP = new Set(['.claude-plugin', '.mcp.json', 'hooks', 'dist', 'web-dist', 'skills', 'assets', 'README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES']);
const stray = Object.keys(entries).filter(path => !TOP.has(path.split('/')[0]) || (path.startsWith('skills/') && !/^skills\/[^/]+\/SKILL\.md$/u.test(path)));
assert.deepEqual(stray, [], 'Files outside the plugin layout.');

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
  assert.match(module, /^\.\//u, 'hooks module paths must be relative to the plugin: ' + module);
  const path = insideBundle(module, 'hooks/hooks.json');
  const source = read(path);
  // Static and dynamic imports and `new URL('<relative>', import.meta.url)` are the ways the module reaches another file.
  const loaded = [...source.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*(['"])(\.[^'"]+)\1/gu), ...source.matchAll(/new URL\((['"])(\.[^'"]+)\1,\s*import\.meta\.url\)/gu)].map(match => match[2]);
  assert.ok(loaded.length > 0, path + ' loads nothing; the check would be vacuous.');
  // Anything this scan cannot resolve to a literal path must not pass unnoticed.
  const dynamic = (source.match(/\bimport\s*\(|import\.meta\.resolve\s*\(|createRequire\s*\(/gu) ?? []).length;
  const literal = (source.match(/\bimport\s*\(\s*(['"])\.[^'"]+\1\s*\)/gu) ?? []).length;
  assert.equal(dynamic, literal, path + ' loads a file by a means this check cannot follow.');
  for (const file of loaded) insideBundle(file, path);
}

// The catalog entry must describe this plugin and its tags must be searchable through the plugin's own keywords.
const catalog = JSON.parse(await readFile(checkoutPath('.claude-plugin/marketplace.json'), 'utf8')).plugins[0];
assert.equal(catalog.name, manifest.name);
assert.equal(catalog.displayName, manifest.displayName);
// The catalog pins the latest released package (docs/releases.md#versioning-and-releases); at a release tag that is this version.
assert.equal(catalog.source.version, (await releasedVersion()).version);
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
    const run = spawnSync('claude', ['plugin', 'validate', '--profile', 'directory', '--strict', folder], { encoding: 'utf8', timeout: 180_000 });
    assert.equal(run.status, 0, `claude plugin validate failed:\n${run.stdout}${run.stderr}`);
    console.log(`claude plugin validate --profile directory --strict passed (${probe.stdout.trim()}).`);
  } finally { await rm(folder, { recursive: true, force: true }); }
}
