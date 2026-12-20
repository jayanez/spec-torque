import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ENGINE_VERSION, RUBRIC_VERSION, reachableTotal } from '../src/core/analyze.js';
import { TOOLS } from '../scripts/mcp-routes.mjs';
import { releasedVersion } from '../scripts/versions.mjs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const { version: stableVersion } = await releasedVersion();
const markdown = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', ...readdirSync('docs').filter(f => f.endsWith('.md')).map(f => 'docs/' + f), ...readdirSync('docs/design').filter(f => f.endsWith('.md')).map(f => 'docs/design/' + f),
  'docs/assets/README.md', ...['claude', 'codex', 'opencode', 'pi', 'vscode'].map(h => `integrations/${h}/README.md`)];
// Documents that describe the current release; qualification records are historical and exempt.
const CURRENT = ['README.md', 'docs/releases.md', 'docs/integrations.md', 'docs/es.md', ...['claude', 'codex', 'opencode', 'pi', 'vscode'].map(h => `integrations/${h}/README.md`)];

// GitHub heading anchors: lower case, punctuation dropped, spaces to hyphens.
const slug = (heading: string) => heading.trim().toLowerCase().replace(/[`*_]/gu, '').replace(/[^\p{L}\p{N} -]/gu, '').replace(/ /gu, '-');
const anchors = (path: string) => new Set(readFileSync(path, 'utf8').split(/\r?\n/u).filter(l => /^#{1,6} /u.test(l)).map(l => slug(l.replace(/^#+ /u, ''))));
const withoutCode = (text: string) => text.replace(/```[\s\S]*?```/gu, '').replace(/`[^`\n]*`/gu, '');

test('relative links and images in the documentation resolve', () => {
  const broken: string[] = [];
  for (const file of markdown) {
    const text = withoutCode(readFileSync(file, 'utf8'));
    const targets = [...text.matchAll(/\]\(([^)\s]+)\)/gu), ...text.matchAll(/(?:src|href)="([^"]+)"/gu)].map(m => m[1]);
    for (const target of targets) {
      if (/^(?:[a-z]+:|\/\/)/iu.test(target)) continue;
      const [path, anchor] = target.split('#');
      const resolved = path ? resolve(dirname(file), decodeURIComponent(path)) : resolve(file);
      if (!existsSync(resolved)) { broken.push(`${file}: ${target}`); continue; }
      if (anchor && resolved.endsWith('.md') && !anchors(resolved).has(anchor)) broken.push(`${file}: ${target} (anchor)`);
    }
  }
  assert.deepEqual(broken, []);
});

test('published install examples name only the latest dated release', () => {
  const stale: string[] = [];
  for (const file of CURRENT) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:spectorque[\w-]*@|spectorque[\w-]*-)(\d+\.\d+\.\d+)/gu)) if (m[1] !== stableVersion) stale.push(`${file}: ${m[0]}`);
  }
  assert.deepEqual(stale, [], `Expected published version ${stableVersion}; update the install docs (historical records belong elsewhere)`);
});

test('the publication line links the current GitHub release', () => {
  for (const [file, label] of [['README.md', 'Where it is published'], ['docs/es.md', 'Dónde está publicado']]) {
    const line = readFileSync(file, 'utf8').split(/\r?\n/u).find(l => l.startsWith(`**${label}:**`));
    assert.ok(line, `${file}: publication line`);
    assert.deepEqual([...line.matchAll(/releases\/tag\/v(\d+\.\d+\.\d+)/gu)].map(m => m[1]), [stableVersion], file);
  }
});

test('stated MCP tool count and Node minimum match the server and package (#322)', () => {
  const words: Record<number, [string, string]> = { 7: ['seven', 'siete'], 8: ['eight', 'ocho'], 9: ['nine', 'nueve'], 10: ['ten', 'diez'] };
  const [en, es] = words[TOOLS.length]!;
  const site = readFileSync('site/copy.ts', 'utf8');
  for (const [file, word] of [['README.md', en], ['docs/es.md', es], ['site/copy.ts', en], ['site/copy.ts', es]] as const) {
    assert.match(readFileSync(file, 'utf8'), new RegExp(`\\b${word} (read-only tools|herramientas de solo lectura)`, 'iu'), `${file} states ${word} tools`);
  }
  const node = JSON.parse(readFileSync('package.json', 'utf8')).engines.node.replace(/^>=(\d+\.\d+)\.0$/u, '$1');
  assert.ok(site.includes(`Node.js ${node} or newer`) && site.includes(`Node.js ${node} o posterior`), `site copy names Node.js ${node}`);
});

test('README version badges match the product, engine and rubric', () => {
  const readme = readFileSync('README.md', 'utf8');
  assert.ok(readme.includes(`badge/product-${version}-`), 'product badge');
  assert.ok(readme.includes(`badge/engine-${ENGINE_VERSION}-`), 'engine badge');
  assert.ok(readme.includes(`badge/rubric-${RUBRIC_VERSION.replaceAll('-', '--')}-`), 'rubric badge');
  assert.ok(readFileSync('docs/rubric.md', 'utf8').includes(`Rubric \`${RUBRIC_VERSION}\`, used by engine ${ENGINE_VERSION}`), 'rubric reference');
  // The newest section names the product version; it stays `Unreleased` on develop until the release
  // commit dates it (release.yml refuses to publish an undated section).
  const newest = readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/u).find(l => l.startsWith('## '));
  assert.ok(newest, 'CHANGELOG.md has a ## section');
  assert.match(newest, new RegExp(`^## ${version.replaceAll('.', '\\.')} — (\\d{4}-\\d{2}-\\d{2}|Unreleased)$`, 'u'), 'the newest changelog section is the product version');
});

test('documented --min examples can pass: they are at or below the reachable maximum (#125)', () => {
  for (const file of ['README.md', 'docs/es.md']) {
    const values = [...readFileSync(file, 'utf8').matchAll(/--min[ =](\d+)/g)].map(m => Number(m[1]));
    assert.ok(values.length, file);
    for (const value of values) assert.ok(value <= reachableTotal()!, `${file}: --min ${value}`);
  }
});

test("the README 'What's new' section names the product version", () => {
  const headings = readFileSync('README.md', 'utf8').split(/\r?\n/u).filter(l => /^#{1,6} What's new in /u.test(l));
  assert.deepEqual(headings.map(l => l.replace(/^#+ What's new in /u, '').trim()), [version], 'one What\'s new section, for the current product version');
});

// Listings and READMEs pin images to a commit; the URL breaks if that commit or path is not on GitHub.
test('pinned raw.githubusercontent.com URLs name a local commit that contains the path', t => {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let shallow: string;
  try { shallow = git('rev-parse', '--is-shallow-repository'); } catch { return t.skip('not a git checkout'); }
  if (shallow === 'true') return t.skip('shallow clone: pinned commits are not available locally');
  const files = [...markdown, ...['claude', 'codex', 'opencode', 'pi', 'vscode'].map(h => `integrations/${h}/package.json`).filter(f => existsSync(f))];
  const missing: string[] = [];
  let seen = 0;
  for (const file of files) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/u)) {
      for (const m of line.matchAll(/https:\/\/raw\.githubusercontent\.com\/jayanez\/spec-torque\/([^/\s]+)\/([^\s)"'<>?#]+)/gu)) {
        seen++;
        const [, ref, raw] = m;
        const path = raw.replace(/[.,;:]+$/u, '');
        if (!/^[0-9a-f]{40}$/u.test(ref)) { missing.push(`${file}: ${ref} is not a full commit SHA`); continue; }
        try { git('cat-file', '-e', `${ref}^{commit}`); } catch { missing.push(`${file}: commit ${ref} not found`); continue; }
        try { git('cat-file', '-e', `${ref}:${decodeURIComponent(path)}`); } catch { missing.push(`${file}: ${path} not in ${ref}`); }
      }
    }
  }
  assert.ok(seen > 0, 'expected pinned image URLs in the documentation');
  assert.deepEqual(missing, []);
});
