// One product version, many copies. The root package.json is the source of truth;
// every file in VERSION_TARGETS carries a copy that `npm run version:sync` rewrites and
// tests/manifests.test.ts checks. Engine and rubric versions are independent
// (src/core/analyze.ts) and are never touched here.
//
// The marketplace catalogs and CITATION.cff name the latest *released* version instead: the
// catalogs are read from the default branch by `claude/codex plugin marketplace add`, so they must
// never pin an npm version that is not published yet. That version is the newest dated changelog
// section (`## 0.5.0 — 2026-12-15`); dating a section in the release commit moves them.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const json = (path, get, set) => ({ path, kind: 'json', get, set });

export const VERSION_TARGETS = [
  json('integrations/claude/.claude-plugin/plugin.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/claude/package.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/codex/plugin.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/codex/package.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/opencode/package.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/pi/package.json', m => m.version, (m, v) => { m.version = v; }),
  json('integrations/vscode/package.json', m => m.version, (m, v) => { m.version = v; }),
  json('server.json', m => m.version, (m, v) => { m.version = v; }),
  json('server.json', m => m.packages[0].version, (m, v) => { m.packages[0].version = v; }),
];

const text = (path, key) => ({ path, kind: 'text', get: t => new RegExp(`^${key}: (.+)$`, 'mu').exec(t)?.[1], set: (t, v) => t.replace(new RegExp(`^${key}: .+$`, 'mu'), `${key}: ${v}`) });
/** Copies of the latest released version (`version`) or its release date (`date`). */
export const RELEASED_TARGETS = [
  { ...json('.claude-plugin/marketplace.json', m => m.plugins[0].source.version, (m, v) => { m.plugins[0].source.version = v; }), field: 'version' },
  { ...json('.agents/plugins/marketplace.json', m => m.plugins[0].source.version, (m, v) => { m.plugins[0].source.version = v; }), field: 'version' },
  { ...text('CITATION.cff', 'version'), field: 'version' },
  { ...text('CITATION.cff', 'date-released'), field: 'date' },
];

/** The newest dated changelog section: the latest released version and its date. */
export async function releasedVersion() {
  const changelog = await readFile(resolve(root, 'CHANGELOG.md'), 'utf8');
  const match = /^## (\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})$/mu.exec(changelog);
  if (!match) throw new Error('CHANGELOG.md has no dated release section.');
  return { version: match[1], date: match[2] };
}

export async function productVersion() {
  return JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8')).version;
}

export async function readTarget(target) {
  const text = await readFile(resolve(root, target.path), 'utf8');
  return target.kind === 'json' ? target.get(JSON.parse(text)) : target.get(text);
}

export async function writeTarget(target, version) {
  const file = resolve(root, target.path);
  const text = await readFile(file, 'utf8');
  if (target.kind === 'text') return writeFile(file, target.set(text, version));
  const manifest = JSON.parse(text);
  target.set(manifest, version);
  await writeFile(file, JSON.stringify(manifest, null, 2) + '\n');
}
