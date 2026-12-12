import { execFile } from 'node:child_process';
import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { byCodePoint, classifyArtifact, classifyPath, isFrameworkTemplate, isSpecCandidate, listFeatures, READ_LIMIT, scopePath, type DiscoveryOptions, type FeatureSummary, type PathClassification } from '../core/artifacts.js';
import type { ArtifactSet, DecisionConfig } from '../core/types.js';
import { parseDecisionConfig } from '../core/decisions.js';

/** Directory names never read as project input, in git and walk mode alike. */
export const excludedNames = new Set(['.git', 'node_modules', 'dist', 'web-dist', 'coverage', '.venv', 'vendor', '.spec-torque', '.spectorque']);
const MAX_DEPTH = 12;
const MAX_VISITED = 25_000;
const MAX_INDEXED = 25_000;
const CONFIG_FILE = '.spectorque.json';

export type DiscoveryMode = 'git' | 'walk';
export interface WorkspaceIndex {
  root: string; name: string; mode: DiscoveryMode;
  /** Root-relative folder the caller started in, when it is below the root. */
  focus: string | null;
  entries: PathClassification[];
  features: FeatureSummary[];
  /** H176 (#176): the specification folders `.spectorque.json` declares, which classification takes into account. */
  specFolders?: readonly string[];
  /** H188 (#188): the decision markers and headings `.spectorque.json` declares in `specs.decisions`, which analysis takes into account. */
  decisions?: DecisionConfig;
  /** H176 (#176): listed Markdown paths that are not specification candidates, so a requested path can say why it is not read. */
  skipped?: readonly string[];
}

/**
 * A scope that cannot be read, by cause: no git work tree, an unusable base revision, more documents
 * than one read takes, an unknown feature, an invalid `.spectorque.json`, folders nested too deeply,
 * a document over 1 MB, or (H187) a requested path that holds no analyzed document. Messages carry only IDs, revisions and file names, never absolute paths,
 * so hosts may show them.
 */
export class ScopeError extends Error {
  constructor(readonly reason: 'git' | 'base' | 'limit' | 'feature' | 'config' | 'depth' | 'size' | 'path', message: string, options?: ErrorOptions) { super(message, options); }
}

/** Whether a feature ID names a selectable feature: one with an active (non-archived) specification, as every feature list shows. */
export const hasFeature = (features: readonly { id: string }[], id: string) => features.some(feature => feature.id === id);


// Git runs without a shell, without repository-configured filesystem monitors and without
// inherited repository overrides, so a hostile checkout cannot redirect or execute anything.
// It never touches the network: a partial clone does not fetch a missing object (#9), with
// GIT_NO_LAZY_FETCH (git 2.44+) and, for any git, no transport protocol allowed.
function git(cwd: string, args: string[]): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CEILING_DIRECTORIES', 'GIT_EXTERNAL_DIFF']) delete env[key];
  return new Promise((done, fail) => execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'diff.external=', '-c', 'protocol.allow=never', ...args], { cwd, env, maxBuffer: 256 * 1024 * 1024, timeout: 60_000, windowsHide: true }, (error, stdout) => error ? fail(error) : done(stdout)));
}
const lines0 = (out: string) => out.split('\0').filter(Boolean);

/** The git work tree containing `directory`, or null outside git (or when git is unavailable). */
export async function gitWorkTree(directory: string): Promise<{ toplevel: string; prefix: string } | null> {
  try {
    const [toplevel = '', prefix = ''] = (await git(directory, ['rev-parse', '--show-toplevel', '--show-prefix'])).split(/\r?\n/);
    if (!toplevel) return null;
    return { toplevel: await realpath(toplevel), prefix: prefix.replace(/\/+$/, '') };
  } catch { return null; }
}

/** Whether a git executable runs at all: tells "git is not available" apart from "not a work tree". */
export const gitAvailable = () => git(process.cwd(), ['--version']).then(() => true, () => false);

/**
 * Implicit root: the toplevel of the work tree that contains `cwd`, focused on `cwd` when it is
 * a subfolder. Outside git the root is `cwd` itself. Explicit roots never go through here.
 */
export async function resolveImplicitRoot(cwd: string): Promise<{ root: string; focus: string | null }> {
  const tree = await gitWorkTree(cwd);
  if (!tree) return { root: await realpath(cwd), focus: null };
  return { root: tree.toplevel, focus: tree.prefix || null };
}

/**
 * H176 (#176): where an explicit local target (a CLI folder or file argument) lies in a git work tree: its toplevel and the
 * target's repository-relative path, so classification and reported paths are the repository's. A target that does not
 * exist is placed by its nearest existing folder, so the notice can say so. Null outside a work tree, or when the
 * repository ignores the target: it is then read as a plain folder, as before.
 */
export async function workTreeTarget(target: string): Promise<{ root: string; path: string } | null> {
  let folder = resolve(target);
  const rest: string[] = [];
  while (!await stat(folder).then(info => info.isDirectory(), () => false)) {
    const up = dirname(folder);
    if (up === folder) return null;
    rest.unshift(basename(folder));
    folder = up;
  }
  const tree = await gitWorkTree(folder);
  if (!tree) return null;
  const path = [tree.prefix, ...rest].filter(Boolean).join('/');
  if (path && await git(tree.toplevel, ['check-ignore', '-q', '--', path]).then(() => true, () => false)) return null;
  return { root: tree.toplevel, path };
}

/**
 * `.spectorque.json`: `include` and `submodules` widen the listing; `specs` says how specifications are read. H176 (#176)
 * defines `specs.folders`; H188 (#188) adds `specs.decisions`, the project's decision markers and headings.
 */
export interface ScopeConfig { include: string[]; submodules: boolean; specFolders: string[]; decisions?: DecisionConfig }
const NO_CONFIG: ScopeConfig = { include: [], submodules: false, specFolders: [] };

// Validated by hand: discovery stays dependency-free so archived engine revisions can be replayed.
function parseScopeConfig(raw: unknown): ScopeConfig {
  const problems: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new ScopeError('config', `Invalid ${CONFIG_FILE}: root: expected an object`);
  const value = raw as Record<string, unknown>;
  // Key names are repository text that hosts may show to a model, so they are counted, not repeated.
  const unknown = Object.keys(value).filter(key => !['include', 'submodules', 'specs'].includes(key)).length;
  if (unknown) problems.push(`${unknown} unrecognized ${unknown === 1 ? 'key' : 'keys'} (allowed: include, submodules, specs)`);
  const include = value.include ?? [];
  if (!Array.isArray(include) || include.length > 50) problems.push('include: expected at most 50 glob strings');
  else include.forEach((glob, i) => {
    if (typeof glob !== 'string' || !glob || glob.length > 500) problems.push(`include.${i}: expected a non-empty string up to 500 characters`);
    else if (/^[\\/]|^[A-Za-z]:|^:|\\/.test(glob) || glob.split('/').includes('..')) problems.push(`include.${i}: use relative glob patterns inside the work tree (no "..", absolute paths, backslashes or pathspec magic)`);
  });
  const submodules = value.submodules ?? false;
  if (typeof submodules !== 'boolean') problems.push('submodules: expected a boolean');
  const { folders: specFolders, decisions } = parseSpecs(value.specs === undefined ? {} : value.specs, problems);
  if (problems.length) throw new ScopeError('config', `Invalid ${CONFIG_FILE}: ${problems.join('; ')}`);
  return { include: include as string[], submodules: submodules as boolean, specFolders, ...decisions ? { decisions } : {} };
}

/** H176 (#176): `specs.folders`, folders below the root that hold specifications (plain relative paths, no globs). H188 (#188): `specs.decisions`. */
function parseSpecs(specs: unknown, problems: string[]): { folders: string[]; decisions?: DecisionConfig } {
  if (typeof specs !== 'object' || specs === null || Array.isArray(specs)) { problems.push('specs: expected an object'); return { folders: [] }; }
  const value = specs as Record<string, unknown>;
  const unknown = Object.keys(value).filter(key => key !== 'folders' && key !== 'decisions').length;
  if (unknown) problems.push(`specs: ${unknown} unrecognized ${unknown === 1 ? 'key' : 'keys'} (allowed: folders, decisions)`);
  const decisions = value.decisions === undefined ? undefined : parseDecisionConfig(value.decisions, problems);
  const folders = value.folders === undefined ? [] : value.folders;
  if (!Array.isArray(folders) || folders.length > 50) { problems.push('specs.folders: expected at most 50 folder paths'); return { folders: [], decisions }; }
  const valid: string[] = [];
  folders.forEach((folder, i) => {
    if (typeof folder !== 'string' || !folder || folder.length > 500) problems.push(`specs.folders.${i}: expected a non-empty string up to 500 characters`);
    else if (/^[\\/]|^[A-Za-z]:|^:|\\|[*?[\]{}!]/.test(folder) || folder.split('/').includes('..') || scopePath(folder) === '') problems.push(`specs.folders.${i}: use a relative folder below the root (no "..", absolute paths, backslashes, globs or the root itself)`);
    else valid.push(scopePath(folder));
  });
  return { folders: valid, decisions };
}

/** Reads `.spectorque.json` at the root. Configuration may only widen discovery inside the work tree. */
export async function loadScopeConfig(root: string): Promise<ScopeConfig> {
  const file = join(root, CONFIG_FILE);
  const info = await lstat(file).catch(() => null);
  if (!info) return NO_CONFIG;
  if (!info.isFile()) throw new ScopeError('config', `${CONFIG_FILE} must be a regular file.`);
  if (info.size > 65_536) throw new ScopeError('config', `${CONFIG_FILE} exceeds 64 KB.`);
  let raw: unknown;
  const text = await readFile(file, 'utf8').catch(cause => { throw new ScopeError('config', `${CONFIG_FILE} cannot be read.`, { cause }); });
  try { raw = JSON.parse(text); } catch (cause) { throw new ScopeError('config', `${CONFIG_FILE} is not valid JSON.`, { cause }); }
  return parseScopeConfig(raw);
}

export const excludedPath = (path: string) => path.split('/').some(segment => excludedNames.has(segment) || segment.startsWith('.env'));
/**
 * Whether discovery indexes a path: a candidate name outside the fixed exclusions (framework templates are not
 * candidates). Paths are `/`-separated; a literal backslash in a name (possible in git on POSIX, impossible to check out
 * on Windows) would read as a folder separator, so such a path is a fixed exclusion (#3).
 */
export const isIndexedPath = (path: string, options: DiscoveryOptions = {}) => !path.includes('\\') && isSpecCandidate(path, true, options) && !excludedPath(path);
/** Whether `path` is `root` or lies below it (a child folder named `..drafts` is inside). */
export const within = (root: string, path: string) => { const rel = relative(root, path); return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };
/**
 * Whether a root-relative path resolves inside the canonical root: a symbolic link in a parent folder can lead outside
 * it, while the file itself is still a regular file (#6). Missing paths are not inside.
 */
export const resolvesInside = (root: string, path: string) => realpath(join(root, path)).then(target => within(root, target), () => false);

async function listWithGit(root: string, config: ScopeConfig): Promise<string[]> {
  const files = new Set<string>();
  // Nested work trees, submodules and embedded repositories appear as one `dir/` entry: never crossed.
  for (const path of lines0(await git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.']))) files.add(path);
  if (config.submodules) for (const path of lines0(await git(root, ['ls-files', '-z', '--cached', '--recurse-submodules', '--', '.']))) files.add(path);
  if (config.include.length) for (const path of lines0(await git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', ...config.include.map(glob => `:(glob)${glob}`)]))) files.add(path);
  return [...files].filter(path => !path.endsWith('/'));
}

async function listWithWalk(root: string): Promise<string[]> {
  const files: string[] = [];
  let visited = 0;
  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH) throw new ScopeError('depth', `Directory depth exceeds ${MAX_DEPTH}; choose a smaller workspace.`);
    const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => byCodePoint(a.name, b.name));
    // A nested repository or work tree has its own boundary.
    if (depth > 0 && entries.some(entry => entry.name === '.git')) return;
    for (const entry of entries) {
      if (++visited > MAX_VISITED) throw new Error('Workspace is too large; open a git work tree or narrow the scope with --feature or --path.');
      if (entry.isSymbolicLink() || excludedNames.has(entry.name) || entry.name.startsWith('.env')) continue;
      const full = join(directory, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile()) files.push(relative(root, full).split(sep).join('/'));
    }
  }
  await walk(root, 0);
  return files;
}

/** Lists Markdown candidates inside the boundary and classifies them by path, without reading content. */
export async function indexWorkspace(rootInput: string, focus: string | null = null, extra?: (path: string) => boolean): Promise<WorkspaceIndex> {
  const root = await realpath(resolve(rootInput));
  const config = await loadScopeConfig(root);
  const tree = await gitWorkTree(root);
  // An explicitly chosen folder that its repository ignores is still read, as a plain folder.
  const ignored = tree?.prefix ? await git(tree.toplevel, ['check-ignore', '-q', '--', tree.prefix + '/']).then(() => true, () => false) : false;
  const mode: DiscoveryMode = tree && !ignored ? 'git' : 'walk';
  const listed = mode === 'git' ? await listWithGit(root, config) : await listWithWalk(root);
  const options = { specFolders: config.specFolders };
  const candidates = listed.filter(path => isIndexedPath(path, options) || (extra && !path.includes('\\') && !excludedPath(path) && !isFrameworkTemplate(path) && extra(path))).sort(byCodePoint);
  const skipped = listed.filter(path => /\.md$/i.test(path) && !path.includes('\\') && !excludedPath(path) && !isFrameworkTemplate(path) && !isIndexedPath(path, options));
  if (candidates.length > MAX_INDEXED) throw new Error('Workspace is too large; narrow the scope with --feature or --path.');
  const entries: PathClassification[] = [];
  for (const path of candidates) {
    if (path.split('/').length - 1 > MAX_DEPTH) throw new ScopeError('depth', `Directory depth exceeds ${MAX_DEPTH}; choose a smaller workspace.`);
    // Sparse checkouts list paths absent from disk; symbolic links are never followed, in the path or a parent folder.
    const info = await lstat(join(root, path)).catch(() => null);
    if (!info?.isFile() || !await resolvesInside(root, path)) continue;
    entries.push(classifyPath(path, '', options));
  }
  return { root, name: basename(root), mode, focus, entries, features: listFeatures(entries), specFolders: config.specFolders, ...config.decisions ? { decisions: config.decisions } : {}, skipped };
}

/**
 * Validates a base revision and resolves its merge-base with HEAD: the commit the current branch started from. Each
 * failure names only the revision: an unknown one, a shallow clone that lacks the shared history, or no shared history.
 */
export async function mergeBase(root: string, target: string): Promise<string> {
  if (!/^[\w./@^~-]+$/.test(target) || target.startsWith('-')) throw new ScopeError('base', 'Invalid base revision.');
  await git(root, ['rev-parse', '--verify', '--quiet', `${target}^{commit}`]).catch(cause => { throw new ScopeError('base', `Unknown base revision: ${target}. Name another base branch.`, { cause }); });
  return (await git(root, ['merge-base', 'HEAD', target]).catch(async cause => {
    const shallow = (await git(root, ['rev-parse', '--is-shallow-repository']).catch(() => '')).trim() === 'true';
    throw new ScopeError('base', shallow
      ? `Cannot find a merge-base with ${target} in this shallow clone. Fetch the full history (for example fetch-depth: 0), or name another base.`
      : `Cannot find a merge-base with ${target}. Name another base branch.`, { cause });
  })).trim();
}

/** Runs git for a change report or --changed; a failure keeps only the operation name, since git's text can name remotes or paths. */
const gitStep = (root: string, args: string[], what: string) =>
  git(root, args).catch(cause => { throw new ScopeError('git', `Cannot ${what}.`, { cause }); });

/** Root-relative paths that differ between `commit` and the work tree, plus untracked paths. Renames count as a deletion and an addition. */
export async function pathsChangedSince(root: string, commit: string): Promise<string[]> {
  const what = `compare the work tree with ${commit.slice(0, 12)}`;
  const changed = new Set([
    ...lines0(await gitStep(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', '--relative', commit, '--', '.'], what)),
    ...lines0(await gitStep(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', '.'], what)),
  ]);
  return [...changed].sort(byCodePoint);
}

/**
 * Root-relative paths changed on the current branch: committed since the merge-base with `base`,
 * plus uncommitted and untracked changes. `base` defaults to the remote default branch.
 */
export async function changedPaths(root: string, base?: string): Promise<string[]> {
  if (!await gitWorkTree(root)) throw new ScopeError('git', '--changed needs a git work tree.');
  let target = base;
  if (!target) {
    const remoteHead = await git(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).then(s => s.trim(), () => '');
    if (!remoteHead) throw new ScopeError('base', 'No default upstream branch found. Name a base branch: --changed --base develop on the CLI, base in MCP tools, or /spectorque --changed develop in host commands.');
    target = remoteHead;
  }
  return pathsChangedSince(root, await mergeBase(root, target));
}

// ---- Change report (#130): the base side, read from git objects with the same hardening ----

/**
 * The paths both sides of a change report can show. `committable`: tracked and untracked files without
 * `.spectorque.json` widening, since ignored files that `include` adds and submodule files are in no commit of this
 * repository and would read as added on every run. `sparse`: tracked paths outside a sparse checkout, absent from disk
 * by design, which would read as removed.
 */
export async function comparablePaths(root: string): Promise<{ committable: Set<string>; sparse: Set<string> }> {
  const committable = new Set(await listWithGit(root, NO_CONFIG));
  const tagged = lines0(await gitStep(root, ['ls-files', '-z', '-t', '--cached', '--', '.'], 'list the work tree'));
  return { committable, sparse: new Set(tagged.filter(line => line.startsWith('S ')).map(line => line.slice(2))) };
}

/** A document in a commit: its path classification and blob ID. */
export interface RevisionEntry extends PathClassification { blob: string }
export interface RevisionIndex extends WorkspaceIndex { commit: string; entries: RevisionEntry[] }

/**
 * Lists a commit's Markdown candidates below the root with the work-tree filters (`isIndexedPath`, depth). Only blobs:
 * a submodule (gitlink) is never crossed and a symbolic link never followed. Nothing is read, so a partial clone
 * fetches no blob here.
 */
export async function indexRevision(root: string, commit: string, options: DiscoveryOptions = {}): Promise<RevisionIndex> {
  const at = `at base ${commit.slice(0, 7)}`;
  const entries: RevisionEntry[] = [];
  for (const record of lines0(await gitStep(root, ['ls-tree', '-r', '-z', commit, '--', '.'], `list the documents ${at}`))) {
    const tab = record.indexOf('\t');
    const [mode, type, blob] = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (type !== 'blob' || mode === '120000' || !isIndexedPath(path, options)) continue;
    if (path.split('/').length - 1 > MAX_DEPTH) throw new ScopeError('depth', `Directory depth exceeds ${MAX_DEPTH} ${at}; choose a smaller folder.`);
    entries.push({ ...classifyPath(path, '', options), blob });
  }
  if (entries.length > MAX_INDEXED) throw new ScopeError('limit', `More than ${MAX_INDEXED} candidate documents ${at}; choose a smaller folder.`);
  entries.sort((a, b) => byCodePoint(a.path, b.path));
  return { root, name: basename(root), mode: 'git', focus: null, commit, entries, features: listFeatures(entries), specFolders: options.specFolders, ...options.decisions ? { decisions: options.decisions } : {} };
}

/** Runs `task` on every item, 16 at a time, keeping their order. */
async function batched<T, R>(items: T[], task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += 16) results.push(...await Promise.all(items.slice(i, i + 16).map(task)));
  return results;
}

/**
 * Reads selected documents of a commit under the read limits: the count first, then every size (`cat-file -s`) before
 * any content. `git cat-file blob` applies no textconv, smudge or external filter.
 */
export async function readRevision(root: string, name: string, commit: string, selected: RevisionEntry[], options: DiscoveryOptions = {}): Promise<ArtifactSet> {
  const at = `at base ${commit.slice(0, 7)}`;
  if (selected.length > READ_LIMIT) throw new ScopeError('limit', `More than ${READ_LIMIT} artifacts in this scope ${at} (${selected.length}). Select a feature with --feature, or narrow with --path.`);
  const what = (entry: RevisionEntry) => `read ${basename(entry.path)} ${at}`;
  // A blob a partial clone lacks is never fetched (#9): say so, naming only the document and the base.
  const size = (entry: RevisionEntry) => git(root, ['cat-file', '-s', entry.blob]).catch(async cause => {
    const present = await git(root, ['cat-file', '-e', entry.blob]).then(() => true, () => false);
    throw new ScopeError('git', present ? `Cannot ${what(entry)}.` : `Cannot ${what(entry)}: it is not in this clone, and a change report never fetches. Fetch the base history first.`, { cause });
  });
  const sizes = await batched(selected, async entry => Number((await size(entry)).trim()));
  const large = selected.find((_, i) => !(sizes[i] <= 1_000_000));
  if (large) throw new ScopeError('size', `Artifact exceeds 1 MB ${at}: ${basename(large.path)}`);
  const artifacts = await batched(selected, async entry => classifyArtifact(entry.path, await gitStep(root, ['cat-file', 'blob', entry.blob], what(entry)), options));
  return { name, artifacts, ...options.decisions ? { decisions: options.decisions } : {} };
}

/** Features with at least one changed non-instruction artifact. */
export async function changedFeatures(index: WorkspaceIndex, base?: string): Promise<string[]> {
  const changed = new Set(await changedPaths(index.root, base));
  const touched = new Set(index.entries.filter(e => e.role !== 'instructions' && changed.has(e.path)).map(e => e.featureId));
  return index.features.map(f => f.id).filter(id => touched.has(id));
}
