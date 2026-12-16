// Prepares what the plugin directories receive from a published release, without rebuilding anything:
//   - Anthropic: a commit on the `claude-plugin` branch and an annotated tag `claude-plugin/v<version>` whose
//     `claude-plugin/` folder holds the exact entries of `spectorque-claude-<version>.zip`;
//   - OpenAI: the `spectorque-codex-skills-<version>.zip` asset, checked against OpenAI's current limits.
// Every input is a release asset checked against SHA256SUMS. The commit is verified from the committed tree
// (git archive, byte-for-byte against the ZIP, then verify-claude-package.mjs), not from the inputs.
// Nothing is pushed unless --push is given and DIRECTORY_PUSH_URL names the remote (an App-token URL in CI).
// Usage: node scripts/release/directory-artifacts.mjs <version> [--dry-run] [--push] [--json] [--no-claude]
//        [--write-observations] [--work <dir>]
// Reads the public GitHub API and release assets; GITHUB_TOKEN, when set, raises the rate limit.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { readBundle } from '../read-bundle.mjs';
import { readTar } from './archive.mjs';
import { isMain, parseArgs, REPOSITORY, VERSION_PATTERN } from './cli.mjs';
import { parseSums } from './verify-published.mjs';

const root = resolve(import.meta.dirname, '../..');
export const CANDIDATES = 'docs/directory-candidates.md';
export const BRANCH = 'claude-plugin';
export const FOLDER = 'claude-plugin';
export const tagFor = version => `claude-plugin/v${version}`;
export const IDENTITY = { name: 'jayanez', email: '7823750+jayanez@users.noreply.github.com' };
export const FETCH_URL = `https://github.com/${REPOSITORY}.git`;

// Anthropic's directory limits, read on 2026-12-16 (claude.com/docs/directory/publish.md and the pre-submission checklist).
export const HELD_BYTES = 256 * 1024;
export const BLOCK_BYTES = 5 * 1024 * 1024;
export const MAX_ENTRIES = 10_000;
export const MAX_FILES = 512;
const MEDIA = /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg|woff2?|ttf|otf|eot)$/iu;
const JUNK = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

const KiB = bytes => `${(bytes / 1024).toFixed(1)} KiB`;

/**
 * The directory's layout rules over the bundle entries (path to bytes). `blocking` problems make the portal
 * refuse the folder; `held` ones only send each version to a reviewer.
 */
export function checkAnthropicLayout(entries) {
  const blocking = [];
  const held = [];
  const names = Object.keys(entries);
  if (names.length >= MAX_ENTRIES) blocking.push(`${names.length} entries; the limit is ${MAX_ENTRIES - 1}`);
  for (const name of names) {
    const parts = name.split('/');
    const base = parts.at(-1);
    const size = entries[name].length;
    if (JUNK.has(base)) blocking.push(`${name}: system file`);
    if (parts.includes('__MACOSX')) blocking.push(`${name}: __MACOSX/ resource folder`);
    if (base === '.gitattributes') blocking.push(`${name}: .gitattributes (export-ignore is not allowed)`);
    if (parts.includes('node_modules')) blocking.push(`${name}: node_modules/ path`);
    if (size >= BLOCK_BYTES) blocking.push(`${name}: ${KiB(size)}; files must be under 5 MiB`);
    else if (size > HELD_BYTES && !MEDIA.test(base)) held.push(`${name}: ${KiB(size)} (over 256 KiB)`);
  }
  if (names.length > MAX_FILES) held.push(`more than ${MAX_FILES} files (${names.length})`);
  return { blocking, held, files: names.length };
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** The digest of each wanted asset, or an error when SHA256SUMS lacks it or the bytes differ. */
export function checkAssetDigests(sums, assets, wanted) {
  const digests = {};
  for (const name of wanted) {
    const expected = sums.get(name);
    if (!expected) throw new Error(`${name} is not listed in SHA256SUMS.`);
    const data = assets.get(name);
    if (!data) throw new Error(`${name} is not a release asset.`);
    if (sha256(data) !== expected) throw new Error(`${name} does not match SHA256SUMS.`);
    digests[name] = expected;
  }
  return digests;
}

/** The root README of the distribution branch: fixed text, so the tree is deterministic. */
export const distributionReadme = (version, zip, digest) => `# SpecTorque Claude plugin distribution

This branch is generated from \`${zip}\` (sha256 \`${digest}\`) by post-release.yml. Do not edit it.

The plugin folder is \`${FOLDER}/\`. Its source is in the \`develop\` branch under \`integrations/claude\`; the build and the directory submission steps are described in [docs/directory-candidates.md](https://github.com/${REPOSITORY}/blob/develop/docs/directory-candidates.md).

Version: ${version}. Tag: \`${tagFor(version)}\`.
`;

export const commitMessage = (version, zip, digest) => `SpecTorque ${version} Claude plugin bundle\n\n${zip} sha256 ${digest}\n`;

/**
 * What to do given the trees already in the repository (hex ids or undefined), pure so it can be tested:
 * `unchanged` when the tag exists with the same payload, an error when it exists with another one, `tagged-tip`
 * when the branch tip already holds the payload without the tag, otherwise `created`.
 */
export function decide({ tag, tagTree, tipTree, tree }) {
  if (tag) {
    if (tagTree === tree) return 'unchanged';
    throw new Error(`The tag ${tag} exists with a different ${FOLDER}/ tree (${tagTree ?? 'unreadable'}, computed ${tree}); tags are immutable.`);
  }
  return tipTree === tree ? 'tagged-tip' : 'created';
}

// ---- git plumbing (no shell: argument arrays only) ----

const baseEnv = () => ({ ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' });
export function git(repo, args, { input, env = {}, allowFail = false } = {}) {
  const result = spawnSync('git', ['-C', repo, ...args], { input, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, env: { ...baseEnv(), ...env } });
  if (result.status !== 0 && !allowFail) throw new Error(`git ${args.join(' ')} failed: ${result.stderr?.toString().trim() || result.error?.message}`);
  return result.status === 0 ? result.stdout : undefined;
}
const gitText = (repo, args, options) => git(repo, args, options)?.toString('utf8').trim();
const optional = (repo, args) => gitText(repo, args, { allowFail: true }) || undefined;

/** Opens (or initialises) the bare work repository and, when a URL is given, fetches the branch and tags that exist. */
export function prepareRepo(dir, fetchUrl) {
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, 'HEAD'))) execFileSync('git', ['init', '--bare', '-q', dir], { env: baseEnv() });
  if (!fetchUrl) return dir;
  const listing = gitText(dir, ['ls-remote', fetchUrl, `refs/heads/${BRANCH}`, `refs/tags/${FOLDER}/*`]);
  const refs = listing.split('\n').filter(Boolean).map(line => line.split(/\s+/u)[1]).filter(ref => !ref.endsWith('^{}'));
  if (refs.length) git(dir, ['fetch', '--no-tags', '--quiet', fetchUrl, ...refs.map(ref => `+${ref}:${ref}`)]);
  return dir;
}

/** Trees of `entries` (path to bytes) written to the repository; returns the id of the root tree. */
export function writeTree(repo, files) {
  const blobs = new Map();
  for (const [path, data] of files) blobs.set(path, gitText(repo, ['hash-object', '-w', '--stdin'], { input: Buffer.from(data) }));
  const build = prefix => {
    const lines = [];
    const folders = new Set();
    for (const [path, id] of blobs) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash < 0) lines.push(`100644 blob ${id}\t${rest}`);
      else folders.add(rest.slice(0, slash));
    }
    for (const folder of folders) lines.push(`040000 tree ${build(`${prefix}${folder}/`)}\t${folder}`);
    return gitText(repo, ['mktree', '-z'], { input: Buffer.from(lines.map(line => `${line}\0`).join('')) });
  };
  return build('');
}

const identityEnv = date => ({
  GIT_AUTHOR_NAME: IDENTITY.name, GIT_AUTHOR_EMAIL: IDENTITY.email, GIT_AUTHOR_DATE: date,
  GIT_COMMITTER_NAME: IDENTITY.name, GIT_COMMITTER_EMAIL: IDENTITY.email, GIT_COMMITTER_DATE: date,
});

const subtree = (repo, commit, path) => optional(repo, ['rev-parse', '--verify', '-q', `${commit}:${path}`]);

/**
 * Creates (or finds) the distribution commit and tag for `version` in `repo`.
 * `entries` are the ZIP's files (path to bytes); `publishedAt` dates commit and tag so the result is deterministic.
 */
export function buildDistribution(repo, { version, zip, digest, entries, publishedAt }) {
  const tag = tagFor(version);
  const files = Object.entries(entries).map(([path, data]) => [`${FOLDER}/${path}`, data]);
  const root = writeTree(repo, [...files, ['README.md', Buffer.from(distributionReadme(version, zip, digest))]]);
  const tree = subtree(repo, root, FOLDER);
  const tip = optional(repo, ['rev-parse', '--verify', '-q', `refs/heads/${BRANCH}^{commit}`]);
  const tagged = optional(repo, ['rev-parse', '--verify', '-q', `refs/tags/${tag}^{commit}`]);
  const state = decide({
    tag: tagged ? tag : undefined,
    tagTree: tagged ? subtree(repo, tagged, FOLDER) : undefined,
    tipTree: tip ? subtree(repo, tip, FOLDER) : undefined,
    tree,
  });
  if (state === 'unchanged') return { state, commit: tagged, tag, branchParent: optional(repo, ['rev-parse', '-q', '--verify', `${tagged}^`]), tree };
  let commit = tip;
  if (state === 'created') {
    const args = ['commit-tree', root, ...(tip ? ['-p', tip] : [])];
    commit = gitText(repo, args, { input: Buffer.from(commitMessage(version, zip, digest)), env: identityEnv(publishedAt) });
    git(repo, ['update-ref', `refs/heads/${BRANCH}`, commit, ...(tip ? [tip] : [''])]);
  }
  git(repo, ['-c', 'tag.gpgSign=false', 'tag', '-a', '-F', '-', tag, commit], { input: Buffer.from(commitMessage(version, zip, digest)), env: identityEnv(publishedAt) });
  return { state, commit, tag, branchParent: tip && state === 'created' ? tip : optional(repo, ['rev-parse', '-q', '--verify', `${commit}^`]), tree };
}

/** The committed folder as { path: bytes } (git archive of the commit) plus its modes, to compare with the ZIP. */
export function committedFiles(repo, commit) {
  const listing = gitText(repo, ['ls-tree', '-r', '-z', commit, FOLDER]).split('\0').filter(Boolean);
  const badModes = listing.filter(line => !line.startsWith('100644 blob ')).map(line => line.split('\t')[1]);
  const archive = git(repo, ['archive', '--format=tar', commit, FOLDER]);
  const files = new Map();
  for (const [name, bytes] of readTar(new Uint8Array(archive))) {
    if (!name.startsWith(`${FOLDER}/`)) throw new Error(`Unexpected path in the archive: ${name}`);
    files.set(name.slice(FOLDER.length + 1), bytes);
  }
  return { files, badModes };
}

/** Problems between the committed files and the ZIP's entries: missing, extra, different, or not a regular 100644 file. */
export function compareTrees(committed, entries, badModes = []) {
  const problems = badModes.map(path => `${path}: mode is not 100644`);
  for (const path of Object.keys(entries)) {
    const bytes = committed.get(path);
    if (!bytes) problems.push(`${path}: missing from the commit`);
    else if (Buffer.compare(Buffer.from(bytes), Buffer.from(entries[path]))) problems.push(`${path}: bytes differ from the ZIP`);
  }
  for (const path of committed.keys()) if (!Object.hasOwn(entries, path)) problems.push(`${path}: not in the ZIP`);
  return problems;
}

/** Extracts the committed folder to `dir` and returns the folder to verify. */
export async function extractCommitted(committed, dir) {
  for (const [path, bytes] of committed.files) {
    const target = join(dir, FOLDER, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
  return join(dir, FOLDER);
}

/** Runs one of this repository's verifiers without a shell. */
function verifier(script, args) {
  const result = spawnSync(process.execPath, [join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim() };
}

// ---- observations ----

export const OBSERVATION_COLUMNS = ['Directory', 'Version', 'Artifact (file, SHA-256)', 'Ref / commit', 'Prepared', 'Verified', 'Submitted', 'Validation / review', 'Published', 'Evidence'];

/** The rows automation can write: Anthropic and OpenAI, artifact, ref, Prepared and Verified. Other cells stay as they are. */
export function observationRows(result, date) {
  const { version } = result;
  const verified = ok => `${date} ${ok ? 'passed' : 'failed'}`;
  const claude = result.claude;
  return [
    {
      directory: 'Anthropic plugin directory', version,
      cells: {
        artifact: `\`${claude.asset}\` \`${claude.sha256}\``,
        ref: `\`${tagFor(version)}\` @ \`${claude.commit.slice(0, 12)}\``,
        prepared: `${date} ${claude.state}`,
        verified: verified(true) + (claude.clientValidated ? '' : ' (without `claude plugin validate`)'),
      },
    },
    {
      directory: 'OpenAI plugin directory', version,
      cells: {
        artifact: `\`${result.codexSkills.asset}\` \`${result.codexSkills.sha256}\``,
        ref: '—', prepared: `${date} downloaded`, verified: verified(result.codexSkills.ok),
      },
    },
  ];
}

const TABLE_HEADING = /^##\s+Directory observations\s*$/u;
const COLUMN_KEYS = ['artifact', 'ref', 'prepared', 'verified'];

/**
 * Writes rows into the "Directory observations" table: the row for the same directory and version is updated
 * (only the artifact, ref, Prepared and Verified cells; manual cells stay), otherwise a row is added after the
 * last row of that directory, or at the end of the table.
 */
export function writeObservationRows(markdown, rows) {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/u);
  const heading = lines.findIndex(line => TABLE_HEADING.test(line));
  if (heading < 0) throw new Error(`${CANDIDATES} has no "Directory observations" section.`);
  const first = lines.findIndex((line, i) => i > heading && line.startsWith('|'));
  if (first < 0) throw new Error('The "Directory observations" section has no table.');
  let last = first;
  while (last + 1 < lines.length && lines[last + 1].startsWith('|')) last++;
  const split = line => line.replace(/^\|\s*|\s*\|\s*$/gu, '').split(/\s*\|\s*/u);
  for (const { directory, version, cells } of rows) {
    const found = [];
    for (let i = first + 2; i <= last; i++) { const c = split(lines[i]); if (c[0] === directory) found.push(i); }
    const same = found.find(i => split(lines[i])[1] === version);
    const row = same !== undefined ? split(lines[same]) : [directory, version, '—', '—', '—', '—', '—', '—', '—', '—'];
    COLUMN_KEYS.forEach((key, k) => { row[2 + k] = cells[key]; });
    const text = `| ${row.join(' | ')} |`;
    if (same !== undefined) lines[same] = text;
    else lines.splice((found.at(-1) ?? last) + 1, 0, text);
    if (same === undefined) last++;
  }
  return lines.join(eol);
}

// ---- release access ----

const TIMEOUT_MS = 60_000;
export async function readRelease(version, { fetch: rawFetch = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  const get = (url, accept) => rawFetch(url, { headers: { accept, ...(token && new URL(url).hostname === 'api.github.com' ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const response = await get(`https://api.github.com/repos/${REPOSITORY}/releases/tags/v${version}`, 'application/vnd.github+json');
  if (!response.ok) throw new Error(`The release v${version} answered HTTP ${response.status}.`);
  const release = await response.json();
  if (release.draft || release.prerelease) throw new Error(`v${version} is not a stable release.`);
  const bytes = async name => {
    const asset = release.assets.find(a => a.name === name);
    if (!asset) throw new Error(`The release has no ${name} asset.`);
    const answer = await get(asset.browser_download_url, 'application/octet-stream');
    if (!answer.ok) throw new Error(`${name} answered HTTP ${answer.status}.`);
    return Buffer.from(await answer.arrayBuffer());
  };
  return { publishedAt: release.published_at, bytes };
}

// ---- orchestration ----

export async function prepareDirectories(version, options = {}) {
  const { work, noClaude = false, push = false, dryRun = false, fetchUrl, pushUrl = process.env.DIRECTORY_PUSH_URL, release, date = new Date().toISOString().slice(0, 10) } = options;
  if (push && !dryRun && !pushUrl) throw new Error('--push needs DIRECTORY_PUSH_URL to name the remote.');
  const claudeZip = `spectorque-claude-${version}.zip`;
  const codexZip = `spectorque-codex-skills-${version}.zip`;
  const source = release ?? await readRelease(version);
  const sums = parseSums((await source.bytes('SHA256SUMS')).toString('utf8'));
  const assets = new Map([[claudeZip, await source.bytes(claudeZip)], [codexZip, await source.bytes(codexZip)]]);
  const digests = checkAssetDigests(sums, assets, [claudeZip, codexZip]);

  const scratch = mkdtempSync(join(tmpdir(), 'directory-artifacts-'));
  try {
    const zipPath = join(scratch, claudeZip);
    await writeFile(zipPath, assets.get(claudeZip));
    const entries = await readBundle(zipPath);
    const layout = checkAnthropicLayout(entries);
    if (layout.blocking.length) throw new Error(`The Claude bundle breaks Anthropic's layout rules:\n- ${layout.blocking.join('\n- ')}`);

    const repo = prepareRepo(work ?? join(scratch, 'work.git'), fetchUrl ?? (work ? process.env.DIRECTORY_FETCH_URL : FETCH_URL));
    const built = buildDistribution(repo, { version, zip: claudeZip, digest: digests[claudeZip], entries, publishedAt: source.publishedAt });

    // Verify what was committed, not what went in.
    const committed = committedFiles(repo, built.commit);
    const problems = compareTrees(committed.files, entries, committed.badModes);
    if (problems.length) throw new Error(`The committed tree differs from the ZIP:\n- ${problems.join('\n- ')}`);
    const folder = await extractCommitted(committed, join(scratch, 'extracted'));
    const claudeCheck = verifier('verify-claude-package.mjs', [folder, ...(noClaude ? [] : ['--require-claude'])]);
    if (!claudeCheck.ok) throw new Error(`verify-claude-package.mjs failed on the committed folder:\n${claudeCheck.output}`);

    const codexPath = join(scratch, codexZip);
    await writeFile(codexPath, assets.get(codexZip));
    const codexCheck = verifier('verify-codex-skills-package.mjs', [codexPath, '--sha256', digests[codexZip], '--version', version]);

    let pushed = false;
    if (push && !dryRun && built.state !== 'unchanged') {
      git(repo, ['push', '--atomic', pushUrl, `${built.commit}:refs/heads/${BRANCH}`, `refs/tags/${built.tag}`]);
      pushed = true;
    }
    const result = {
      version,
      claude: {
        asset: claudeZip, sha256: digests[claudeZip], commit: built.commit, tag: built.tag, branchParent: built.branchParent ?? null,
        state: built.state, held: layout.held, files: layout.files, tree: built.tree, clientValidated: !noClaude, pushed,
      },
      codexSkills: { asset: codexZip, sha256: digests[codexZip], ok: codexCheck.ok, ...(codexCheck.ok ? {} : { problem: codexCheck.output }) },
      observations: [],
    };
    result.observations = observationRows(result, date);
    return { result, dryRun };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function report({ result, dryRun }) {
  const { claude, codexSkills } = result;
  const lines = [
    `SpecTorque ${result.version} directory artifacts${dryRun ? ' (dry run: nothing pushed)' : ''}`,
    `Claude plugin: ${claude.asset} sha256 ${claude.sha256}`,
    `  ${claude.state}: ${claude.tag} -> ${claude.commit} (tree ${claude.tree}), parent ${claude.branchParent ?? 'none'}${claude.pushed ? ', pushed' : ''}`,
    `  ${claude.files} files; committed tree matches the ZIP byte for byte; verify-claude-package passed${claude.clientValidated ? ' with claude plugin validate' : ' WITHOUT claude plugin validate (--no-claude)'}`,
    claude.held.length ? `  Held for a reviewer by Anthropic:\n${claude.held.map(item => `    - ${item}`).join('\n')}` : '  Nothing is held for a reviewer.',
    `OpenAI skills ZIP: ${codexSkills.asset} sha256 ${codexSkills.sha256} ${codexSkills.ok ? 'passed' : `FAILED\n${codexSkills.problem}`}`,
  ];
  return lines.join('\n');
}

if (isMain(import.meta.url)) {
  const usage = 'Usage: npm run release:directory-artifacts -- <version> [--dry-run] [--push] [--json] [--no-claude] [--write-observations] [--work <dir>]';
  let parsed;
  try { parsed = parseArgs(process.argv.slice(2), ['work']); } catch (error) { console.error(`${error.message}\n${usage}`); process.exit(2); }
  const { positional, flags, values } = parsed;
  if (positional.length !== 1 || !VERSION_PATTERN.test(positional[0])) { console.error(usage); process.exit(2); }
  try {
    const outcome = await prepareDirectories(positional[0], { work: values.work && resolve(values.work), noClaude: flags.has('no-claude'), push: flags.has('push'), dryRun: flags.has('dry-run') });
    console.log(flags.has('json') ? JSON.stringify(outcome.result, null, 2) : report(outcome));
    if (flags.has('write-observations')) {
      const file = resolve(root, CANDIDATES);
      await writeFile(file, writeObservationRows(await readFile(file, 'utf8'), outcome.result.observations));
    }
    process.exitCode = outcome.result.codexSkills.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
