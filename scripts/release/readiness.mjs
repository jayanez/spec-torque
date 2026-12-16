// Release readiness of the checked-out tree: the documentation and metadata that, left for later, forced new
// candidates in 0.5.0 (README "What's new", compatibility rows, pinned captures, catalogs). Errors block a candidate;
// warnings are listed in the tracking issue for a person to judge.
// Usage: node scripts/release/readiness.mjs [--json] [--base <ref>]   (base defaults to the latest v* tag)
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { productVersion, readTarget, RELEASED_TARGETS, releasedVersion, VERSION_TARGETS } from '../versions.mjs';
import { escapeRegExp, isMain, parseArgs, REPOSITORY, run } from './cli.mjs';

const root = resolve(import.meta.dirname, '../..');
const PINNED = new RegExp(`https://raw\\.githubusercontent\\.com/${REPOSITORY.replace('/', '\\/')}/([0-9a-f]{40})/([^)\\s"'>]+)`, 'gu');
/** Files whose pinned image URLs are published (README, guides, host READMEs and package manifests). */
const PINNED_SOURCES = ['README.md', 'docs', 'integrations'];
/** Sources of what the captures show, and the captures themselves. */
const UI_PATHS = ['src/web', 'integrations/codex/viewer.ts', 'integrations/vscode/src', 'integrations/pi/src', 'integrations/opencode/src'];
const HISTORICAL = /^docs\/(listing-search-|compatibility|precision|codex-desktop-probe|host-common-qualification|windows-qualification)/u;
const CAPTURE_PATHS =['docs/assets/workbench', 'docs/assets/panels', 'docs/assets/listing'];

const git = (args, cwd) => run('git', args, { cwd });

async function filesUnder(dir, cwd, match) {
  const entries = await readdir(join(cwd, dir), { recursive: true, withFileTypes: true });
  return entries
    .filter(entry => entry.isFile() && match(entry.name) && !entry.parentPath.includes('node_modules'))
    .map(entry => join(entry.parentPath, entry.name).slice(cwd.length + 1).replaceAll('\\', '/'));
}

/** Every pinned URL in the published sources, with the file it appears in. */
export async function pinnedUrls(cwd = root) {
  const files = ['README.md'];
  for (const dir of PINNED_SOURCES.slice(1)) files.push(...await filesUnder(dir, cwd, name => /\.(md|json)$/u.test(name)));
  const found = [];
  for (const file of files) {
    const text = await readFile(join(cwd, file), 'utf8');
    for (const [, sha, path] of text.matchAll(PINNED)) found.push({ file, sha, path });
  }
  return found;
}

/** The checks, each `{ id, level: 'error' | 'warning', ok, detail }`. Pure inputs make them testable. */
export function evaluate({ version, readme, changelog, compatibility, today, released, versionCopies, releasedCopies, pins, captures }) {
  const checks = [];
  const add = (id, level, ok, detail) => checks.push({ id, level, ok, detail });
  const lines = text => text.split(/\r?\n/u);

  const whatsNew = lines(readme).find(line => /^## What's new in /u.test(line));
  add('readme-whats-new', 'error', whatsNew === `## What's new in ${version}`,
    whatsNew ? `README heading is "${whatsNew}"; expected "## What's new in ${version}".` : 'README has no "## What\'s new in" section.');

  const heading = lines(changelog).find(line => line.startsWith('## '));
  const dated = heading && new RegExp(`^## ${escapeRegExp(version)} — (\\d{4}-\\d{2}-\\d{2})$`, 'u').exec(heading);
  add('changelog-dated', 'error', Boolean(dated) && dated[1] <= today,
    dated ? (dated[1] <= today ? `CHANGELOG ${version} is dated ${dated[1]} (freeze date).` : `CHANGELOG date ${dated[1]} is in the future.`)
      : `The newest CHANGELOG section is "${heading ?? 'missing'}"; expected "## ${version} — YYYY-MM-DD".`);

  add('released-catalogs', 'error', released === version && releasedCopies.every(copy => copy.value === (copy.field === 'date' ? dated?.[1] : version)),
    releasedCopies.filter(copy => copy.value !== (copy.field === 'date' ? dated?.[1] : version)).map(copy => `${copy.path} has ${copy.value}`).join('; ')
      || 'Catalogs and CITATION.cff name this release. Run `npm run version:sync` if this fails.');

  const drift = versionCopies.filter(copy => copy.value !== version);
  add('version-copies', 'error', !drift.length, drift.map(copy => `${copy.path} has ${copy.value}`).join('; ') || 'Every manifest carries the product version.');

  // Written during qualification, so it cannot block cutting the candidate.
  const row = new RegExp(`^## (?:.*[^\\d.])?${escapeRegExp(version)}(?:[^\\d.]|$)`, 'u');
  const hasRow = lines(compatibility).some(line => row.test(line));
  add('compatibility-row', 'warning', hasRow, `docs/compatibility.md ${hasRow ? 'has' : 'needs'} a "## ${version} …" qualification section.`);

  const missing = pins.filter(pin => !pin.exists);
  add('pinned-images-exist', 'error', !missing.length,
    missing.map(pin => `${pin.file}: ${pin.sha.slice(0, 8)}/${pin.path} not found`).join('; ') || `${pins.length} pinned URLs resolve.`);

  // Qualification records and dated measurements are evidence for the version they name and keep their pins.
  const outdated = pins.filter(pin => pin.exists && pin.current === false && !HISTORICAL.test(pin.file));
  add('pinned-images-current', 'warning', !outdated.length,
    outdated.map(pin => `${pin.file} pins ${pin.removed ? 'a file removed from this tree:' : 'an older'} ${pin.path}`).join('; ') || 'Pinned images match the files in this tree.');

  add('captures-fresh', 'warning', !captures.stale,
    captures.stale ? `UI sources changed on ${captures.uiDate} after the last capture (${captures.captureDate}); run \`npm run docs:capture\` before cutting the candidate.`
      : 'Captures are newer than the last UI change.');
  return checks;
}

/** Reads the tree and git history the checks need. */
/** The latest calendar date on Earth (UTC+14), the same "today" release-tag.yml and release.yml use. */
export const latestToday = (now = Date.now()) => new Date(now + 14 * 3600e3).toISOString().slice(0, 10);

export async function gather({ base, today = latestToday() } = {}) {
  const cwd = root;
  const read = path => readFile(join(cwd, path), 'utf8').catch(() => '');
  const version = await productVersion();
  const released = await releasedVersion().then(r => r.version, () => null);
  const pins = (await pinnedUrls(cwd)).map(pin => {
    let exists = true;
    try { git(['cat-file', '-e', `${pin.sha}:${pin.path}`], cwd); } catch { exists = false; }
    let current = null;
    let removed = false;
    if (exists) {
      try { git(['cat-file', '-e', `HEAD:${pin.path}`], cwd); } catch { removed = true; }
      current = !removed && git(['rev-parse', `${pin.sha}:${pin.path}`], cwd) === git(['rev-parse', `HEAD:${pin.path}`], cwd);
    }
    return { ...pin, exists, current, removed };
  });
  const lastDate = paths => {
    try { return git(['log', '-1', '--format=%cI', ...(base ? [`${base}..HEAD`] : []), '--', ...paths], cwd) || null; } catch { return null; }
  };
  const uiDate = lastDate(UI_PATHS);
  const captureDate = git(['log', '-1', '--format=%cI', '--', ...CAPTURE_PATHS], cwd) || null;
  return {
    version, released, today,
    readme: await read('README.md'),
    changelog: await read('CHANGELOG.md'),
    compatibility: await read('docs/compatibility.md'),
    versionCopies: await Promise.all(VERSION_TARGETS.map(async t => ({ path: t.path, value: await readTarget(t) }))),
    releasedCopies: await Promise.all(RELEASED_TARGETS.map(async t => ({ path: t.path, field: t.field, value: await readTarget(t) }))),
    pins,
    // Committer times, not days: a UI change later on the same day as the captures still makes them stale.
    captures: { uiDate, captureDate, stale: Boolean(uiDate && captureDate && Date.parse(uiDate) > Date.parse(captureDate)) },
  };
}

export function latestTag(cwd = root) {
  try { return git(['describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD'], cwd); } catch { return undefined; }
}

if (isMain(import.meta.url)) {
  const { flags, values } = parseArgs(process.argv.slice(2), ['base']);
  const checks = evaluate(await gather({ base: values.base ?? latestTag() }));
  if (flags.has('json')) console.log(JSON.stringify({ ok: checks.every(c => c.ok || c.level !== 'error'), checks }, null, 2));
  else for (const c of checks) console.log(`${c.ok ? 'ok  ' : c.level === 'error' ? 'FAIL' : 'warn'} ${c.id}: ${c.detail}`);
  process.exitCode = checks.some(c => !c.ok && c.level === 'error') ? 1 : 0;
}
