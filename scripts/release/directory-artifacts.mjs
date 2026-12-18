// Prepares what the plugin directories receive from a published release, without rebuilding anything:
//   - Anthropic: a commit on the `claude-plugin` branch and an annotated tag `claude-plugin/v<version>` whose
//     `claude-plugin/` folder holds the exact entries of `spectorque-claude-<version>.zip`;
//   - OpenAI: the `spectorque-codex-skills-<version>.zip` asset, checked against OpenAI's limits.
// Every input is a release asset checked against SHA256SUMS. The commit is verified from the committed tree
// (git archive, byte-for-byte against the ZIP, then verify-claude-package.mjs), not from the inputs.
// Run it from a checkout of the release tag `v<version>`: the verifiers compare the bundle with the checkout's
// canonical skills and version, so any other checkout is refused up front.
// Refs are decided against the remote, not the local repository: the branch and tag are fetched (forced) before
// building, and a push happens only when the push target lacks the tag. Versions must increase on the branch.
// Nothing is pushed unless --push is given and DIRECTORY_PUSH_URL (https://) names the remote; when that variable is
// set, a dry run reads it too. --dry-run works in a scratch repository and never updates refs, not even in a --work
// repository. --work is an empty directory or a bare repository dedicated to this script, used by one run at a time.
// `--only openai` skips the Anthropic ref altogether (no branch, tag or push) and prepares only the OpenAI ZIP; it is
// for a version whose Claude bundle cannot pass this repository's verifier (the 0.5.1 backfill).
// Usage: node scripts/release/directory-artifacts.mjs <version> [--dry-run] [--push] [--json] [--no-claude]
//        [--write-observations] [--only openai] [--work <dir>]
// Reads the public GitHub API and release assets; GITHUB_TOKEN, when set, raises the rate limit.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { readBundle } from '../read-bundle.mjs';
import { readTar } from './archive.mjs';
import { isMain, parseArgs, REPOSITORY, VERSION_PATTERN } from './cli.mjs';
import { productVersion } from '../versions.mjs';
import { parseSums } from './verify-published.mjs';

const root = resolve(import.meta.dirname, '../..');
export const CANDIDATES = 'docs/directory-candidates.md';
export const BRANCH = 'claude-plugin';
export const FOLDER = 'claude-plugin';
export const tagFor = version => `claude-plugin/v${version}`;
export const IDENTITY = { name: 'jayanez', email: '7823750+jayanez@users.noreply.github.com' };
export const FETCH_URL = `https://github.com/${REPOSITORY}.git`;

// Layout limits read on 2026-12-16 (claude.com/docs/directory/publish.md and the pre-submission checklist). The
// checks below are this builder's own and are stricter than Anthropic's in places. Anthropic's real limits are:
// 10,000 files and folders in the repository, 50 MiB archived and 256 MiB unpacked; `.gitattributes` with
// export-ignore, export-subst or filter attributes; and `node_modules` beside a lockfile. This builder refuses
// every `.gitattributes`, every `node_modules/` path and a bundle of 10,000 or more entries, so it never builds
// something Anthropic's rules could reject, and it may refuse something they would accept.
// Size and count holds: a non-media file of 256 KiB or more, or more than 512 files, makes the directory hold the
// version for a reviewer. The directory may also hold for other reasons this script cannot see: unreadable or
// minified code, files run by MCP servers or hooks, and other binaries.
export const HELD_BYTES = 256 * 1024;
export const BLOCK_BYTES = 5 * 1024 * 1024;
export const MAX_ENTRIES = 10_000;
export const MAX_FILES = 512;
const MEDIA = /\.(png|jpe?g|gif|webp|svg|woff2?|ttf|otf|eot)$/iu;
const JUNK = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

const KiB = bytes => `${(bytes / 1024).toFixed(1)} KiB`;

/**
 * The directory's layout rules over the bundle entries (path to bytes). `blocking` problems make the portal
 * refuse the folder; `holds` are size and count holds that only send each version to a reviewer.
 */
export function checkAnthropicLayout(entries) {
  const blocking = [];
  const holds = [];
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
    else if (size >= HELD_BYTES && !MEDIA.test(base)) holds.push(`${name}: ${KiB(size)} (256 KiB or more)`);
  }
  if (names.length > MAX_FILES) holds.push(`more than ${MAX_FILES} files (${names.length})`);
  return { blocking, holds, files: names.length };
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

/**
 * The root README of the distribution branch: fixed text, so the tree is deterministic. It is part of the root tree
 * that identifies a version: changing this template makes a rerun for an already published version fail with
 * "different tree", because its tag keeps the old README. Change it only deliberately (a test pins the text).
 */
export const distributionReadme = (version, zip, digest) => `# SpecTorque Claude plugin distribution

This branch is generated from \`${zip}\` (sha256 \`${digest}\`) by scripts/release/directory-artifacts.mjs. Do not edit it.

The plugin folder is \`${FOLDER}/\`. Its source is in the \`develop\` branch under \`integrations/claude\`; the build and the directory submission steps are described in [docs/directory-candidates.md](https://github.com/${REPOSITORY}/blob/develop/docs/directory-candidates.md).

Version: ${version}. Tag: \`${tagFor(version)}\`.
`;

export const commitMessage = (version, zip, digest) => `SpecTorque ${version} Claude plugin bundle\n\n${zip} sha256 ${digest}\n`;

const SEMVER = /^\d+\.\d+\.\d+$/u;
const numbers = version => {
  if (!SEMVER.test(String(version))) throw new Error(`Not a major.minor.patch version: ${JSON.stringify(version)}.`);
  return version.split('.').map(Number);
};
/** True when `a` is semver-greater than `b` (major.minor.patch only). */
export function newerThan(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/**
 * What to do given the root trees already in the repository (hex ids or undefined), pure so it can be tested:
 * `unchanged` when the tag exists with the same tree, an error when it exists with another one, `tagged-tip`
 * when the branch tip already holds the tree without the tag, otherwise `created`. A new commit must carry a
 * version greater than the tip's, or the branch would move back (still a fast-forward) to an older release.
 */
export function decide({ tag, tagTree, tipTree, tree, version, tipVersion }) {
  if (tag) {
    if (tagTree === tree) return 'unchanged';
    throw new Error(`The tag ${tag} exists with a different tree (${tagTree ?? 'unreadable'}, computed ${tree}); tags are immutable.`);
  }
  if (tipTree === tree) return 'tagged-tip';
  if (tipVersion !== undefined && !newerThan(version, tipVersion)) {
    throw new Error(`Refusing ${version}: the ${BRANCH} branch is already at ${tipVersion}, and a new commit must carry a greater version.`);
  }
  return 'created';
}

// ---- git plumbing (no shell: argument arrays only) ----

// A repository exported by a hook (GIT_DIR and friends) must never replace the one this script names with -C.
const REPOSITORY_VARIABLES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'];
const baseEnv = () => {
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' };
  for (const name of REPOSITORY_VARIABLES) delete env[name];
  return env;
};
/** Hides credentials in a URL (`https://user:pass@host`, `x-access-token:...@host`) in any text. */
export const redact = text => String(text).replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s'"]+@/giu, '$1***@');
export function git(repo, args, { input, env = {}, allowFail = false } = {}) {
  const result = spawnSync('git', ['-C', repo, ...args], { input, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, env: { ...baseEnv(), ...env } });
  if (result.status !== 0 && !allowFail) throw new Error(redact(`git ${args.join(' ')} failed: ${result.stderr?.toString().trim() || result.error?.message}`));
  return result.status === 0 ? result.stdout : undefined;
}
const gitText = (repo, args, options) => git(repo, args, options)?.toString('utf8').trim();
const optional = (repo, args) => gitText(repo, args, { allowFail: true }) || undefined;

/**
 * Opens (or initialises) the bare work repository and fetches the branch and tags that exist at `fetchUrl`,
 * forced. The local branch and tags of this namespace are deleted first, so the repository mirrors the remote and a
 * build that was never pushed is rebuilt (deterministically) instead of being inherited.
 */
// Long and short (8.3) names, slash style and drive-letter case all name one folder on Windows.
const canonical = path => {
  const real = realpathSync.native(path);
  return process.platform === 'win32' ? real.toLowerCase() : real;
};
const samePath = (a, b) => canonical(a) === canonical(b);

export function prepareRepo(dir, fetchUrl) {
  mkdirSync(dir, { recursive: true });
  if (readdirSync(dir).length === 0) execFileSync('git', ['init', '--bare', '-q', dir], { env: baseEnv() });
  else if (gitText(dir, ['rev-parse', '--is-bare-repository'], { allowFail: true }) !== 'true'
    || !samePath(gitText(dir, ['rev-parse', '--absolute-git-dir']), dir)) {
    // The second test refuses a subdirectory of a bare repository: the directory must be the repository itself.
    throw new Error(`${dir} is not a bare git repository. --work must be an empty directory or a bare repository dedicated to this script.`);
  }
  if (!fetchUrl) return dir;
  // Mirror the remote for this namespace: a branch or tag built here but never pushed must not survive, or it could
  // become the parent of the next commit and reach the remote without its own tag.
  const local = gitText(dir, ['for-each-ref', '--format=%(refname)', `refs/heads/${BRANCH}`, `refs/tags/${FOLDER}/`]).split('\n').filter(Boolean);
  for (const ref of local) git(dir, ['update-ref', '-d', ref]);
  const listing = gitText(dir, ['ls-remote', fetchUrl, `refs/heads/${BRANCH}`, `refs/tags/${FOLDER}/*`]);
  const refs = listing.split('\n').filter(Boolean).map(line => line.split(/\s+/u)[1]).filter(ref => !ref.endsWith('^{}'));
  if (refs.length) git(dir, ['fetch', '--no-tags', '--quiet', fetchUrl, ...refs.map(ref => `+${ref}:${ref}`)]);
  return dir;
}

/** The repository to build in. A dry run never touches a caller's `--work` repository: it uses `scratchDir`. */
export function openRepo({ work, dryRun, scratchDir, fetchUrl }) {
  return prepareRepo(work && !dryRun ? work : scratchDir, fetchUrl);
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

/**
 * Creates (or finds) the distribution commit and tag for `version` in `repo`.
 * `entries` are the ZIP's files (path to bytes); `publishedAt` dates commit and tag so the result is deterministic.
 */
export function buildDistribution(repo, { version, zip, digest, entries, publishedAt }) {
  const tag = tagFor(version);
  const files = Object.entries(entries).map(([path, data]) => [`${FOLDER}/${path}`, data]);
  const root = writeTree(repo, [...files, ['README.md', Buffer.from(distributionReadme(version, zip, digest))]]);
  const tree = root;
  const tip = optional(repo, ['rev-parse', '--verify', '-q', `refs/heads/${BRANCH}^{commit}`]);
  const tagged = optional(repo, ['rev-parse', '--verify', '-q', `refs/tags/${tag}^{commit}`]);
  const treeOf = commit => optional(repo, ['rev-parse', '--verify', '-q', `${commit}^{tree}`]);
  let tipVersion;
  if (tip && !tagged) {
    try { tipVersion = JSON.parse(gitText(repo, ['show', `${tip}:${FOLDER}/.claude-plugin/plugin.json`])).version; } catch { tipVersion = undefined; }
    if (typeof tipVersion !== 'string' || !/^\d+\.\d+\.\d+$/u.test(tipVersion)) throw new Error(`The ${BRANCH} tip ${tip.slice(0, 12)} has no readable plugin version, so the order of versions cannot be checked.`);
  }
  const state = decide({
    tag: tagged ? tag : undefined,
    tagTree: tagged ? treeOf(tagged) : undefined,
    tipTree: tip ? treeOf(tip) : undefined,
    tree, version, tipVersion,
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

/** `https://` only; `allowFileUrl` is a test-only switch for a local bare repository. */
export function checkRemoteUrl(url, { allowFileUrl = false } = {}) {
  if (/^https:\/\//u.test(url ?? '') || (allowFileUrl && /^file:\/\//u.test(url ?? ''))) return url;
  throw new Error('The remote URL (DIRECTORY_PUSH_URL or DIRECTORY_FETCH_URL) must be an https:// URL.');
}

/** What a remote holds for this distribution: the branch tip and the commit the tag peels to. */
export function remoteStatus(repo, url, built) {
  const listing = gitText(repo, ['ls-remote', url, `refs/heads/${BRANCH}`, `refs/tags/${built.tag}`, `refs/tags/${built.tag}^{}`]);
  const refs = new Map(listing.split('\n').filter(Boolean).map(line => { const [id, name] = line.split(/\s+/u); return [name, id]; }));
  const tagCommit = refs.get(`refs/tags/${built.tag}^{}`) ?? refs.get(`refs/tags/${built.tag}`);
  if (tagCommit && tagCommit !== built.commit) throw new Error(`The remote tag ${built.tag} names ${tagCommit.slice(0, 12)}, not ${built.commit.slice(0, 12)}; tags are immutable.`);
  return { branch: refs.get(`refs/heads/${BRANCH}`), tagCommit, published: tagCommit === built.commit };
}

/**
 * Decides against the remote, not the local refs: with `push` it pushes unless the target already has the identical
 * tag (`unchanged`); otherwise it only reports whether `pushUrl` already has it. One atomic push, no force.
 */
export function publishDistribution(repo, built, { push = false, pushUrl, allowFileUrl = false } = {}) {
  if (push) checkRemoteUrl(pushUrl, { allowFileUrl });
  const status = remoteStatus(repo, pushUrl, built);
  if (!push) return { remote: 'not-pushed', published: status.published };
  if (status.published) return { remote: 'unchanged', published: true };
  git(repo, ['push', '--atomic', pushUrl, `${built.commit}:refs/heads/${BRANCH}`, `refs/tags/${built.tag}`]);
  return { remote: 'pushed', published: true };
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

/** A copy of an environment without the push URL (and so without its token). */
export function withoutPushUrl(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => name !== 'DIRECTORY_PUSH_URL'));
}

/** Runs one of this repository's verifiers without a shell. */
function verifier(script, args, env = process.env) {
  const result = spawnSync(process.execPath, [join(root, 'scripts', script), ...args], { cwd: root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim() };
}

// ---- observations ----

export const OBSERVATION_COLUMNS = ['Directory', 'Version', 'Artifact (file, SHA-256)', 'Ref / commit', 'Prepared', 'Verified', 'Submitted', 'Validation / review', 'Published', 'Evidence'];

/** The rows automation can write: Anthropic and OpenAI, artifact, ref (only when the remote has it), Prepared and Verified. Other cells stay as they are. */
export function observationRows(result, date) {
  const { version } = result;
  const verified = ok => `${date} ${ok ? 'passed' : 'failed'}`;
  const claude = result.claude;
  const openai = {
    directory: 'OpenAI plugin directory', version,
    cells: {
      artifact: `\`${result.codexSkills.asset}\` \`${result.codexSkills.sha256}\``,
      ref: '—', prepared: `${date} downloaded`, verified: verified(result.codexSkills.ok),
    },
  };
  // Without the Anthropic ref (`--only openai`) that row is left as it is.
  if (!claude) return [openai];
  return [
    {
      directory: 'Anthropic plugin directory', version,
      cells: {
        artifact: `\`${claude.asset}\` \`${claude.sha256}\``,
        // The ref is recorded only once the remote has it.
        ref: claude.published ? `\`${tagFor(version)}\` @ \`${claude.commit.slice(0, 12)}\`` : undefined,
        prepared: `${date} ${claude.state}`,
        verified: verified(true) + (claude.clientValidated ? '' : ' (without `claude plugin validate`)'),
      },
    },
    openai,
  ];
}

/**
 * True when the "Directory observations" table of `markdown` already has the artifact cell filled for that directory and
 * version (its dates differ on a re-run, so only the key and a non-placeholder artifact count). Keyed by the
 * OBSERVATION_COLUMNS layout: Directory, Version, Artifact.
 */
export function hasObservation(markdown, directory, version) {
  const lines = markdown.split(/\r?\n/u);
  const heading = lines.findIndex(line => TABLE_HEADING.test(line));
  if (heading < 0) return false;
  const split = line => line.replace(/^\|\s*|\s*\|\s*$/gu, '').split(/\s*\|\s*/u);
  const first = lines.findIndex((line, i) => i > heading && line.startsWith('|'));
  if (first < 0) return false;
  for (let i = first + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const cells = split(lines[i]);
    if (cells[OBSERVATION_COLUMNS.indexOf('Directory')] === directory && cells[OBSERVATION_COLUMNS.indexOf('Version')] === version
      && !['', '—'].includes(cells[OBSERVATION_COLUMNS.indexOf('Artifact (file, SHA-256)')] ?? '')) return true;
  }
  return false;
}

/** The directory and version of every row an observations patch adds, as [directory, version] pairs. */
export function patchRowKeys(patch) {
  return patch.split(/\r?\n/u).filter(line => line.startsWith('+|')).map(line => line.slice(1).replace(/^\|\s*|\s*\|\s*$/gu, '').split(/\s*\|\s*/u).slice(0, 2));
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
    COLUMN_KEYS.forEach((key, k) => { if (cells[key] !== undefined) row[2 + k] = cells[key]; });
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
  const {
    work, noClaude = false, push = false, dryRun = false, release, allowFileUrl = false, only,
    fetchUrl = process.env.DIRECTORY_FETCH_URL || FETCH_URL, pushUrl = process.env.DIRECTORY_PUSH_URL, date = new Date().toISOString().slice(0, 10),
  } = options;
  // The push URL carries the token: it goes to git alone, as an argument. Remove it from this process's environment and
  // from the environment of the verifiers (`claude plugin validate` and the rest), which never need it.
  delete process.env.DIRECTORY_PUSH_URL;
  const verifierEnv = withoutPushUrl(options.verifierEnv ?? process.env);
  if (only !== undefined && only !== 'openai') throw new Error(`--only accepts "openai", not ${JSON.stringify(only)}.`);
  const withClaude = only !== 'openai';
  if (push && !dryRun) {
    if (!pushUrl) throw new Error('--push needs DIRECTORY_PUSH_URL to name the remote.');
    checkRemoteUrl(pushUrl, { allowFileUrl });
  }
  // The verifiers compare the bundle with this checkout's canonical skills and version.
  // Build and push use the same repository: whenever DIRECTORY_PUSH_URL is set, even in a dry run, fetch from it, so
  // the preview builds on the tip the real push would extend.
  const remoteUrl = pushUrl || fetchUrl;
  // Whatever the mode: a value such as `--upload-pack=...` or `ext::...` must never reach git as an option or transport.
  checkRemoteUrl(remoteUrl, { allowFileUrl });
  const checkout = await productVersion();
  if (checkout !== version) throw new Error(`This checkout is version ${checkout}, not ${version}. Run it from a checkout of the release tag v${version}.`);
  const claudeZip = `spectorque-claude-${version}.zip`;
  const codexZip = `spectorque-codex-skills-${version}.zip`;
  const source = release ?? await readRelease(version);
  const sums = parseSums((await source.bytes('SHA256SUMS')).toString('utf8'));
  const assets = new Map([[codexZip, await source.bytes(codexZip)]]);
  if (withClaude) assets.set(claudeZip, await source.bytes(claudeZip));
  const digests = checkAssetDigests(sums, assets, [...assets.keys()]);

  const scratch = mkdtempSync(join(tmpdir(), 'directory-artifacts-'));
  try {
    let claude = null;
    if (withClaude) {
      const zipPath = join(scratch, claudeZip);
      await writeFile(zipPath, assets.get(claudeZip));
      const entries = await readBundle(zipPath);
      const layout = checkAnthropicLayout(entries);
      if (layout.blocking.length) throw new Error(`The Claude bundle breaks Anthropic's layout rules:\n- ${layout.blocking.join('\n- ')}`);

      const repo = openRepo({ work, dryRun, scratchDir: join(scratch, 'work.git'), fetchUrl: remoteUrl });
      const built = buildDistribution(repo, { version, zip: claudeZip, digest: digests[claudeZip], entries, publishedAt: source.publishedAt });

      // Verify what was committed, not what went in.
      const committed = committedFiles(repo, built.commit);
      const problems = compareTrees(committed.files, entries, committed.badModes);
      if (problems.length) throw new Error(`The committed tree differs from the ZIP:\n- ${problems.join('\n- ')}`);
      const folder = await extractCommitted(committed, join(scratch, 'extracted'));
      const claudeCheck = verifier('verify-claude-package.mjs', [folder, ...(noClaude ? [] : ['--require-claude'])], verifierEnv);
      if (!claudeCheck.ok) throw new Error(`verify-claude-package.mjs failed on the committed folder:\n${claudeCheck.output}`);
      const publication = publishDistribution(repo, built, { push: push && !dryRun, pushUrl: remoteUrl, allowFileUrl });
      claude = {
        asset: claudeZip, sha256: digests[claudeZip], commit: built.commit, tag: built.tag, branchParent: built.branchParent ?? null,
        state: built.state, holds: layout.holds, files: layout.files, tree: built.tree, clientValidated: !noClaude,
        remote: publication.remote, published: publication.published, pushed: publication.remote === 'pushed',
      };
    }

    const codexPath = join(scratch, codexZip);
    await writeFile(codexPath, assets.get(codexZip));
    const codexCheck = verifier('verify-codex-skills-package.mjs', [codexPath, '--sha256', digests[codexZip], '--version', version], verifierEnv);

    const result = {
      version,
      claude,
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
  const claudeLines = !claude ? ['Claude plugin: skipped (--only openai); no branch, tag or push.'] : [
    `Claude plugin: ${claude.asset} sha256 ${claude.sha256}`,
    `  ${claude.state}: ${claude.tag} -> ${claude.commit} (tree ${claude.tree}), parent ${claude.branchParent ?? 'none'}${claude.remote === 'pushed' ? ', pushed' : claude.published ? ', already on the remote' : ', not on the remote'}`,
    `  ${claude.files} files; committed tree matches the ZIP byte for byte; verify-claude-package passed${claude.clientValidated ? ' with claude plugin validate' : ' WITHOUT claude plugin validate (--no-claude)'}`,
    claude.holds.length
      ? `  Size and count holds (the directory may hold a version for a reviewer):\n${claude.holds.map(item => `    - ${item}`).join('\n')}\n  The directory may also hold for reasons not measured here: unreadable or minified code, files run by MCP servers or hooks, and other binaries.`
      : '  No size or count hold. The directory may still hold for reasons not measured here: unreadable or minified code, files run by MCP servers or hooks, and other binaries.',
  ];
  const lines = [
    `SpecTorque ${result.version} directory artifacts${dryRun ? ' (dry run: nothing pushed)' : ''}`,
    ...claudeLines,
    `OpenAI skills ZIP: ${codexSkills.asset} sha256 ${codexSkills.sha256} ${codexSkills.ok ? 'passed' : `FAILED\n${codexSkills.problem}`}`,
  ];
  return lines.join('\n');
}

if (isMain(import.meta.url)) {
  const usage = 'Usage: npm run release:directory-artifacts -- <version> [--dry-run] [--push] [--json] [--no-claude] [--write-observations] [--only openai] [--work <dir>]';
  let parsed;
  try { parsed = parseArgs(process.argv.slice(2), ['work', 'only', 'observations-present', 'observations-patch']); } catch (error) { console.error(`${error.message}\n${usage}`); process.exit(2); }
  const { positional, flags, values } = parsed;
  if (positional.length !== 1 || !VERSION_PATTERN.test(positional[0])) { console.error(usage); process.exit(2); }
  if (values['observations-present']) {
    // Exit 0 when the markdown file already has every row of the patch (by directory and version), 1 otherwise.
    const [markdown, patch] = [await readFile(resolve(values['observations-present']), 'utf8'), await readFile(resolve(values['observations-patch'] ?? ''), 'utf8')];
    const missing = patchRowKeys(patch).filter(([directory, version]) => !hasObservation(markdown, directory, version));
    for (const [directory, version] of missing) console.log(`missing: ${directory} ${version}`);
    process.exit(missing.length ? 1 : 0);
  }
  if (flags.has('write-observations') && flags.has('dry-run')) { console.error(`--write-observations cannot be combined with --dry-run: a dry run records nothing.\n${usage}`); process.exit(2); }
  try {
    const outcome = await prepareDirectories(positional[0], { work: values.work && resolve(values.work), noClaude: flags.has('no-claude'), only: values.only, push: flags.has('push'), dryRun: flags.has('dry-run') });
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
