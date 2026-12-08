import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pngSize, readBundle, text } from './read-bundle.mjs';

// Validates the actual public-directory ZIP, not its inputs. OpenAI's portal refuses packages with apps references
// or lifecycle hooks, and a skills-only package has no MCP server, viewer or runtime.
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const archive = resolve(process.argv[2] ?? 'artifacts/spectorque-codex-skills-' + version + '.zip');
const bytes = await readFile(archive);
assert.equal((await readFile(archive + '.sha256', 'utf8')).split(' ')[0], createHash('sha256').update(bytes).digest('hex'), 'The .sha256 file does not match the ZIP.');
const entries = await readBundle(archive);
const SKILLS = ['spec-author', 'spec-refine', 'spec-review'];
const expected = ['.codex-plugin/plugin.json', 'LICENSE', 'NOTICE', 'assets/icon.png', ...SKILLS.map(name => `skills/${name}/SKILL.md`)].sort();
assert.deepEqual(Object.keys(entries).sort(), expected, 'The ZIP must hold exactly the manifest, notices, icon and three skills.');

const manifest = JSON.parse(text(entries['.codex-plugin/plugin.json']));
const openai = manifest.extensions?.['com.openai'] ?? {};
const ui = manifest.interface;
assert.equal(manifest.version, version);
assert.equal(manifest.skills, './skills/');
for (const field of ['apps', 'hooks', 'mcpServers']) assert.ok(!(field in manifest) && !(field in openai), `The public portal rejects ${field}.`);
assert.ok(!openai.review?.test_credentials && !openai.review?.reviewer_instructions, 'Reviewer credentials stay out of the package.');
assert.ok(!openai.onboardingSkill, 'The onboarding skill belongs to the full integration.');
for (const field of ['displayName', 'shortDescription', 'longDescription', 'developerName', 'category', 'websiteURL', 'supportURL', 'privacyPolicyURL', 'brandColor', 'logo', 'composerIcon'])
  assert.ok(typeof ui?.[field] === 'string' && ui[field].trim(), 'interface.' + field);
assert.ok(ui.capabilities?.length > 0 && ui.capabilities.every(item => typeof item === 'string' && item.trim()), 'interface.capabilities');
// The client caps starter prompts at three of 128 characters.
assert.ok(ui.defaultPrompt?.length >= 1 && ui.defaultPrompt.length <= 3 && ui.defaultPrompt.every(prompt => prompt.length <= 128), 'interface.defaultPrompt');
assert.ok(ui.shortDescription.length <= 30, 'interface.shortDescription: at most 30 characters.');
assert.ok(manifest.keywords?.length > 0);
for (const url of [manifest.homepage, manifest.repository, ui.websiteURL, ui.supportURL, ui.privacyPolicyURL]) assert.match(url, /^https:\/\//u);
for (const field of ['logo', 'composerIcon']) {
  assert.match(ui[field], /^\.\/assets\//u, field);
  const image = entries[ui[field].slice(2)];
  assert.ok(image, field + ' is not in the ZIP.');
  const size = pngSize(image);
  assert.ok(size && size.width === size.height && size.width >= 128, field + ' must be a square PNG of at least 128 px.');
}
const translations = openai.publication?.translations ?? {};
assert.ok(translations['es-ES'], 'Spanish listing text is missing.');
for (const [locale, { subtitle, description }] of Object.entries(translations)) {
  assert.ok(subtitle && subtitle.length <= 30 && !/[\n\t]/u.test(subtitle), `${locale} subtitle: one line of at most 30 characters.`);
  assert.ok(description?.trim() && description.length <= 4000, `${locale} description: 1 to 4000 characters.`);
}

// The skills are the canonical ones and must work on documents the user supplies.
const MCP_ONLY = /\bopen_spectorque\b|\bviewer\b|\.mcp\.json|\.app\.json/u;
for (const name of SKILLS) {
  const body = text(entries[`skills/${name}/SKILL.md`]);
  const header = /^---\n([\s\S]*?)\n---\n/u.exec(body)?.[1] ?? '';
  assert.equal(/^name: (.+)$/mu.exec(header)?.[1].trim(), name);
  assert.ok(/^description: .{20,}$/mu.test(header), name + ' has no description.');
  assert.ok(/^compatibility: .+$/mu.test(header), name + ' does not say what needs the full installation.');
  assert.doesNotMatch(body, MCP_ONLY, name + ' depends on the viewer or on package files outside the ZIP.');
  assert.equal(body, text(await readFile(`skills/${name}/SKILL.md`)), name + ' differs from the canonical skill.');
}
console.log(`Codex skills ZIP valid: ${Object.keys(entries).length} files, version ${version}, ${bytes.length} bytes.`);
