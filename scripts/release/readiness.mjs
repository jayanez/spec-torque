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
const HISTORICAL = /^docs\/(listing-search-|compatibility|precision|codex-desktop-probe|host-common-qualification|windows-qualification)/u;
/** Each scripted capture and the sources of what it shows. Compared one by one: a new image says nothing about the older ones. */
export const CAPTURES = [
  [/^docs\/assets\/(?:workbench\/.*\.jpg|listing\/booking-)/u, ['src/web']],
  [/^docs\/assets\/panels\/vscode\.png$/u, ['src/web', 'integrations/vscode/src']],
  [/^docs\/assets\/panels\/codex\.png$/u, ['integrations/codex/viewer.ts']],
  [/^docs\/assets\/panels\/opencode\.png$/u, ['integrations/opencode/tui.tsx']],
  [/^docs\/assets\/(?:panels\/pi\.png|listing\/pi-)/u, ['integrations/pi/index.ts']],
];

/** What a person can see or do, and the texts that describe it. A date cannot tell whether a text is right, only that nobody has edited it since. */
const INTERFACE = ['src/web/*.tsx', 'src/locales', 'src/cli.ts', 'src/tool-schemas.ts'];
const PROVIDERS = ['src/web/ProviderConnection.tsx', 'src/web/SourcesPage.tsx', 'src/node/lifecycle-session.ts', 'src/node/lifecycle-discover.ts', 'src/node/lifecycle-read.ts', 'src/node/lifecycle-github-read.ts', 'src/node/lifecycle-transport.ts', 'src/node/lifecycle-azure.ts', 'src/node/lifecycle-jira.ts', 'src/node/lifecycle-github.ts', 'src/core/lifecycle-provider.ts', 'src/node/server.ts'];
const EMBEDDING = ['src/integration.ts', 'src/node/server.ts'];
const host = name => [`integrations/${name}/README.md`, [`integrations/${name}`, `:(exclude)integrations/${name}/README.md`, `:(exclude)integrations/${name}/tests`, `:(exclude)integrations/${name}/package.json`, ...EMBEDDING]];
export const DESCRIBED = Object.fromEntries([
  ['README.md', [...INTERFACE, ...PROVIDERS]], ['docs/es.md', [...INTERFACE, ...PROVIDERS]], ['site/copy.ts', [...INTERFACE, ...PROVIDERS]],
  ['docs/assets/workbench/how-it-works.archify.json', ['src/web/App.tsx', 'src/web/ReviewPanel.tsx', 'src/web/ScopedExport.tsx', ...PROVIDERS]],
  ['docs/workbench-providers.md', PROVIDERS], ['docs/workbench-providers.es.md', PROVIDERS], ['docs/listing-kit.md', PROVIDERS],
  ['docs/privacy.md', [...PROVIDERS, 'src/node/provider.ts', 'src/remote']], ['docs/integrations.md', ['src/tool-schemas.ts', ...EMBEDDING]],
  ...['claude', 'codex', 'opencode', 'pi', 'vscode'].map(host),
]);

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
export function evaluate({ version, readme, changelog, compatibility, today, released, versionCopies, releasedCopies, pins, captures, docs }) {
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

  // npm resolves a relative image against the default branch, so changing the file would change the page of a published version.
  const relative = [...readme.matchAll(/!\[[^\]]*\]\((docs\/assets\/[^)\s]+)\)|<img[^>]*src="(docs\/assets\/[^"]+)"/gu)].map(match => match[1] ?? match[2]);
  add('readme-images-pinned', 'error', !relative.length,
    relative.length ? `README images need a URL pinned to a commit: ${relative.join(', ')}.` : 'Every README image is pinned to a commit.');

  add('docs-fresh', 'warning', !docs.stale.length,
    docs.stale.length ? `Read each text against the commits made since its last edit:${docs.stale.map(text => `\n       ${text.path}: ${text.commits.length > 5 ? `${text.commits.length} commits, the latest ` : ''}${text.commits.slice(0, 5).join(', ')}`).join('')}`
      : 'Every text was edited after the last change to what it describes.');

  // Written for the candidate; published as it stands, it would call the released version a candidate.
  const candidate = new RegExp(`(?<![\\d.])${escapeRegExp(version)}\\s+(?:release\\s+)?candidate|candidat[eoa]\\s+(?:[^\\s.]+\\s+){0,3}${escapeRegExp(version)}(?!\\.?\\d)`, 'iu');
  const provisional = docs.texts.filter(text => candidate.test(text.content)).map(text => text.path);
  add('candidate-wording', 'error', !provisional.length,
    provisional.length ? `${provisional.join(', ')} still call${provisional.length === 1 ? 's' : ''} ${version} a candidate.` : `No published text calls ${version} a candidate.`);

  add('captures-fresh', 'warning', !captures.stale.length,
    captures.stale.length ? `The interface changed after ${captures.stale.join(', ')}; run \`npm run docs:capture\` before cutting the candidate.`
      : 'Every scripted capture is newer than the last change to what it shows.');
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
  // Committer times, not days: a UI change later on the same day as a capture still makes it stale.
  const outdated = git(['ls-files', '--', 'docs/assets'], cwd).split('\n').filter(path => {
    const sources = CAPTURES.find(([pattern]) => pattern.test(path))?.[1];
    const changed = sources && lastDate(sources);
    return changed && Date.parse(changed) > Date.parse(git(['log', '-1', '--format=%cI', '--', path], cwd));
  });
  const stale = Object.entries(DESCRIBED).map(([path, sources]) => {
    const edited = git(['log', '-1', '--format=%H', '--', path], cwd);
    if (!edited) return { path, commits: ['not committed yet'] };
    const commits = git(['log', '--no-merges', '--format=%h', `${edited}..HEAD`, '--', ...sources], cwd);
    return { path, commits: commits ? commits.split('\n') : [] };
  }).filter(text => text.commits.length);
  return {
    docs: { stale, texts: await Promise.all([...Object.keys(DESCRIBED), 'docs/assets/README.md'].map(async path => ({ path, content: await read(path) }))) },
    version, released, today,
    readme: await read('README.md'),
    changelog: await read('CHANGELOG.md'),
    compatibility: await read('docs/compatibility.md'),
    versionCopies: await Promise.all(VERSION_TARGETS.map(async t => ({ path: t.path, value: await readTarget(t) }))),
    releasedCopies: await Promise.all(RELEASED_TARGETS.map(async t => ({ path: t.path, field: t.field, value: await readTarget(t) }))),
    pins,
    captures: { stale: outdated },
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
