import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { productVersion } from './versions.mjs';
import { PUBLIC_SKILLS as SKILLS, assertCanonicalSkill, assertSquareIcon, readBundle, text } from './read-bundle.mjs';

// Validates the actual public-directory ZIP, not its inputs. OpenAI's portal refuses packages with apps references
// or lifecycle hooks. The package declares exactly one MCP server, the hosted read-only one at mcp.spectorque.dev,
// without authentication, headers or secrets; it has no viewer or local runtime. OpenAI refused the skills-only
// package on 2026-12-18 because a plugin's MCP server must be declared in the uploaded ZIP.
// Usage: node scripts/verify-codex-skills-package.mjs [zip] [--sha256 <hex>] [--version <x.y.z>]
// The expected digest comes from exactly one source: --sha256 (a release asset has no .sha256 file) or the sibling file.
// Sources, read on 2026-12-16. https://developers.openai.com/plugins/deploy/submission-errors lists the final-submission
// limits enforced here: root `description` at most 1,024 characters (`plugin_description_too_long`); display name and
// short description one line of at most 30; long description at most 4,000; developer name one line of at most 80; at
// most 20 capabilities of at most 120; at most 3 starter prompts that are unique, one line, at most 128 and without an
// `@` mention; a plugin name of at most 64 characters; and a skill identity `plugin:skill` of at most 64
// (`skill_identity_too_long`). The supported category list comes from the submission page and the portal dashboard,
// and the 2:1 brand-color contrast rule from the submission page. These are this repository's own stricter rules: the
// kebab-case plugin name (OpenAI allows ASCII letters, digits, `_` and `-`) and the 25-keyword cap, which the
// submission-errors page does not state.

const argv = process.argv.slice(2);
const option = name => { const at = argv.indexOf(`--${name}`); return at < 0 ? undefined : argv[at + 1]; };
const valued = new Set(['--sha256', '--version']);
const positional = argv.filter((arg, i) => !arg.startsWith('--') && !valued.has(argv[i - 1]));
const version = option('version') ?? await productVersion();
const archive = resolve(positional[0] ?? 'artifacts/spectorque-codex-skills-' + version + '.zip');
const bytes = await readFile(archive);
const actual = createHash('sha256').update(bytes).digest('hex');
const given = option('sha256');
if (given !== undefined) {
  assert.match(given, /^[0-9a-f]{64}$/u, '--sha256 must be 64 lowercase hex digits.');
  assert.ok(!existsSync(archive + '.sha256'), 'Give either --sha256 or a sibling .sha256 file, not both.');
  assert.equal(actual, given, 'The ZIP does not match --sha256.');
} else {
  assert.equal((await readFile(archive + '.sha256', 'utf8')).split(' ')[0], actual, 'The .sha256 file does not match the ZIP.');
}
const entries = await readBundle(archive);
const expected = ['.codex-plugin/plugin.json', '.mcp.json', 'LICENSE', 'NOTICE', 'assets/icon.png', ...SKILLS.map(name => `skills/${name}/SKILL.md`)].sort();
assert.deepEqual(Object.keys(entries).sort(), expected, 'The ZIP must hold exactly the manifest, the MCP declaration, notices, icon and three skills.');

const CATEGORIES = ['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication', 'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other'];
// WCAG relative luminance of a #RRGGBB colour, and the contrast ratio between two luminances.
const luminance = hex => {
  const channel = at => { const v = parseInt(hex.slice(at, at + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const contrastWithWhite = hex => contrast(luminance(hex), 1);
// Against the dark-mode surface #212121.
const contrastWithDark = hex => contrast(luminance(hex), luminance('#212121'));

const manifest = JSON.parse(text(entries['.codex-plugin/plugin.json']));
const openai = manifest.extensions?.['com.openai'] ?? {};
const ui = manifest.interface;
assert.equal(manifest.version, version);
assert.equal(manifest.skills, './skills/');
for (const field of ['apps', 'hooks']) assert.ok(!(field in manifest) && !(field in openai), `The public portal rejects ${field}.`);
assert.ok(!('mcpServers' in openai), 'mcpServers belongs at the top level of the manifest.');
assert.equal(manifest.mcpServers, './.mcp.json', 'mcpServers must be "./.mcp.json".');
// The one hosted server, exactly: no other server, no headers, keys, tokens or environment, and auth type none.
const HOSTED_MCP = { mcpServers: { spectorque: { url: 'https://mcp.spectorque.dev/mcp', extensions: { 'com.openai': { auth: { type: 'none' } } } } } };
{
  const raw = text(entries['.mcp.json']);
  assert.doesNotMatch(raw, /"(?:headers?|authorization|[a-z_-]*token|[a-z_-]*secret|api[_-]?key|password|env)"\s*:|\bbearer\s/iu, '.mcp.json must not carry headers, keys or secrets.');
  assert.deepEqual(JSON.parse(raw), HOSTED_MCP, '.mcp.json must declare only the spectorque server at https://mcp.spectorque.dev/mcp with auth type none.');
}
for (const field of ['test_credentials', 'reviewer_instructions']) assert.ok(!(field in (openai.review ?? {})), `The ZIP must not carry review.${field}: OpenAI rejects it in ZIP metadata.`);
// Review cases (https://developers.openai.com/plugins/deploy/submission, read on 2026-12-20): initial MCP review needs
// exactly five positive and three negative cases. demo_recording_url may be absent: the owner enters it in the portal.
{
  const HOSTED_TOOLS = new Set(JSON.parse(await readFile(new URL('../tests/fixtures/remote/tools-list.json', import.meta.url), 'utf8')).tools.map(tool => tool.name));
  const filled = value => typeof value === 'string' && value.trim().length > 0;
  const cases = openai.review?.test_cases ?? {};
  assert.ok(Array.isArray(cases.positive) && cases.positive.length === 5, 'review.test_cases.positive: exactly 5 cases.');
  assert.ok(Array.isArray(cases.negative) && cases.negative.length === 3, 'review.test_cases.negative: exactly 3 cases.');
  cases.positive.forEach((item, at) => {
    for (const field of ['description', 'prompt', 'tools_triggered', 'expected_behavior']) assert.ok(filled(item?.[field]), `review.test_cases.positive[${at}].${field} is required.`);
    assert.ok(item.description.length <= 4000, `review.test_cases.positive[${at}].description: at most 4000 characters.`);
    const tools = item.tools_triggered.split(',').map(name => name.trim());
    assert.ok(tools.every(name => HOSTED_TOOLS.has(name)), `review.test_cases.positive[${at}].tools_triggered must name only hosted tools: ${[...HOSTED_TOOLS].join(', ')}.`);
  });
  cases.negative.forEach((item, at) => { for (const field of ['description', 'prompt']) assert.ok(filled(item?.[field]), `review.test_cases.negative[${at}].${field} is required.`); });
  assert.ok(filled(openai.publication?.release_notes), 'publication.release_notes is required.');
}

assert.ok(!openai.onboardingSkill, 'The onboarding skill belongs to the full integration.');
for (const field of ['displayName', 'shortDescription', 'longDescription', 'developerName', 'category', 'websiteURL', 'supportURL', 'privacyPolicyURL', 'brandColor', 'logo', 'composerIcon'])
  assert.ok(typeof ui?.[field] === 'string' && ui[field].trim(), 'interface.' + field);
{
  const oneLine = value => !/[\r\n\t]/u.test(value);
  assert.match(manifest.name, /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/u, 'name: kebab-case (lowercase letters, digits and single hyphens), at most 64 characters.');
  assert.ok(typeof manifest.description === 'string' && manifest.description.trim() && manifest.description.length <= 1024, 'description: 1 to 1024 characters (OpenAI plugin_description_too_long).');
  assert.ok(ui.displayName.length <= 30 && oneLine(ui.displayName), 'interface.displayName: one line of at most 30 characters.');
  assert.ok(ui.shortDescription.length <= 30 && oneLine(ui.shortDescription), 'interface.shortDescription: one line of at most 30 characters.');
  assert.ok(ui.longDescription.length <= 4000, 'interface.longDescription: at most 4000 characters.');
  assert.ok(ui.developerName.length <= 80, 'interface.developerName: at most 80 characters.');
  assert.ok(CATEGORIES.includes(ui.category), `interface.category must be one of: ${CATEGORIES.join(', ')}.`);
  assert.ok(ui.capabilities?.length > 0 && ui.capabilities.length <= 20 && ui.capabilities.every(item => typeof item === 'string' && item.trim() && item.length <= 120), 'interface.capabilities: 1 to 20 entries of at most 120 characters.');
  const prompts = ui.defaultPrompt;
  assert.ok(prompts?.length >= 1 && prompts.length <= 3 && prompts.every(prompt => typeof prompt === 'string' && prompt.trim() && prompt.length <= 128 && oneLine(prompt) && !prompt.includes('@')), 'interface.defaultPrompt: 1 to 3 one-line prompts of at most 128 characters, without @ mentions.');
  assert.equal(new Set(prompts).size, prompts.length, 'interface.defaultPrompt: prompts must be unique.');
  assert.match(ui.brandColor, /^#[0-9A-Fa-f]{6}$/u, 'interface.brandColor must be #RRGGBB.');
  assert.ok(contrastWithWhite(ui.brandColor) >= 2, 'interface.brandColor needs a contrast ratio of at least 2:1 against white.');
  if (ui.brandColorDark !== undefined) {
    assert.match(ui.brandColorDark, /^#[0-9A-Fa-f]{6}$/u, 'interface.brandColorDark must be #RRGGBB.');
    assert.ok(contrastWithDark(ui.brandColorDark) >= 2, 'interface.brandColorDark needs a contrast ratio of at least 2:1 against #212121.');
  }
  assert.ok(manifest.keywords?.length > 0 && manifest.keywords.length <= 25, 'keywords: 1 to 25 entries.');
}
assert.ok(typeof ui.termsOfServiceURL === 'string' && ui.termsOfServiceURL.length <= 1024, 'interface.termsOfServiceURL is required for an MCP plugin.');
for (const url of [manifest.homepage, manifest.repository, ui.websiteURL, ui.supportURL, ui.privacyPolicyURL, ui.termsOfServiceURL]) assert.match(url, /^https:\/\//u);
for (const field of ['logo', 'composerIcon']) {
  assert.match(ui[field], /^\.\/assets\//u, field);
  const image = entries[ui[field].slice(2)];
  assert.ok(image, field + ' is not in the ZIP.');
  assertSquareIcon(image, field);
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
  const description = /^description: (.{20,})$/mu.exec(header)?.[1];
  assert.ok(description, name + ' has no description.');
  assert.ok(description.length <= 1024, name + ' description: at most 1024 characters.');
  assert.ok(`${manifest.name}:${name}`.length <= 64, `${manifest.name}:${name} is longer than 64 characters (OpenAI skill_identity_too_long).`);
  assert.ok(/^compatibility: .+$/mu.test(header), name + ' does not say what needs the full installation.');
  assert.doesNotMatch(body, MCP_ONLY, name + ' depends on the viewer or on package files outside the ZIP.');
  await assertCanonicalSkill(entries, name);
}
console.log(`OpenAI directory ZIP valid (skills + hosted MCP): ${Object.keys(entries).length} files, version ${version}, ${bytes.length} bytes.`);
