import { LimitError } from '../core/limits.js';
import { constants } from 'node:fs';
import { lstat, readFile, readdir, realpath, stat, mkdir, writeFile, rename, unlink, open } from 'node:fs/promises';
import { resolve, isAbsolute, dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { byCodePoint, classifyArtifact, classifyPath, contentHash, directoryOf, fitsReadLimit, inFeatureScope, inPathScope, isFrameworkTemplate, holdsDocuments, listFeatures, notAnalyzedReason, READ_LIMIT, scopePath, SIZE_LIMIT, type PathClassification } from '../core/artifacts.js';
import { changedFeatures, comparablePaths, excludedPath, gitAvailable, hasFeature, indexRevision, indexWorkspace, isIndexedPath, mergeBase, pathsChangedSince, readRevision, resolvesInside, ScopeError, within, type WorkspaceIndex } from './scope.js';
import { applyProposal } from '../core/refine.js';
import { definitionsIn } from '../core/analyze.js';
import { compareChanges } from '../core/changes.js';
import { draftArtifacts, type DraftConvention } from '../core/builder.js';
import type { Artifact, ArtifactSet, OutsideDefinition, BuilderAnswers, ChangeReport, ChangeScope, PatchProposal } from '../core/types.js';
function lexicalPath(root: string, path: string): string {
  if (!path || isAbsolute(path) || path.includes('\0')) throw new Error('Invalid relative artifact path.');
  const target = resolve(root, path);
  if (!within(root, target)) throw new Error('Artifact path is outside the workspace.');
  return target;
}
export async function resolveArtifactPath(root: string, path: string): Promise<string> {
  const canonicalRoot = await realpath(root);
  const target = await realpath(lexicalPath(canonicalRoot, path));
  if (!within(canonicalRoot, target)) throw new Error('Artifact path resolves outside the workspace.');
  if (!/\.md$/i.test(target)) throw new Error('Only Markdown artifacts may be edited.');
  return target;
}
export interface DiscoveryScope {
  /** One feature ID (its artifacts plus ancestor instructions). */
  feature?: string | null;
  /** Several feature IDs, read together. */
  features?: string[];
  /** Root-relative folder or file prefixes (plus ancestor instructions). */
  paths?: string[];
  /** H189 (#189): whether to list the definitions of the active specifications outside the scope (default true). */
  outside?: boolean;
}

/** Reads the selected scope of a workspace. Discovery of the boundary itself never reads content. */
export async function discoverWorkspace(root: string, scope: DiscoveryScope = {}, index?: WorkspaceIndex): Promise<ArtifactSet> {
  const workspace = index ?? await indexWorkspace(root);
  const { feature = null, features, paths, outside: listOutside = true } = scope;
  const selected = workspace.entries.filter(entry =>
    (feature === null || inFeatureScope(entry, feature)) &&
    (!features || features.some(id => inFeatureScope(entry, id))) &&
    (!paths || inPathScope(entry, paths)));
  const set = await readEntries(workspace, selected);
  const outside = listOutside ? await outsideDefinitions(workspace, new Set(selected.map(entry => entry.path))) : [];
  return outside.length ? { ...set, outside } : set;
}

/**
 * H189 (#189): the definitions in the active specification documents a scope does not read. Each is read under the per-document
 * limit; a document over 1 MB, gone since indexing or resolving outside the work tree gives no definition, as it could not be read
 * in a scope either. Any other read error fails the read.
 */
async function outsideDefinitions(workspace: WorkspaceIndex, scope: ReadonlySet<string>) {
  const definitions: OutsideDefinition[] = [];
  for (const entry of workspace.entries) {
    if (entry.role !== 'spec' || entry.archived || scope.has(entry.path)) continue;
    const read = await boundedRead(workspace.root, entry.path).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    // One document at a time, so only its definitions are kept.
    if (read && 'text' in read) definitions.push(...definitionsIn([classifyArtifact(entry.path, read.text, workspace)]));
  }
  return definitions;
}

/**
 * A work-tree document's text, checked at read time: a path that resolves outside the work tree (a parent folder replaced by a
 * symbolic link since indexing, #6) or a document over the size limit is not read, and the reason says which.
 */
async function boundedRead(root: string, path: string): Promise<{ text: string } | { reason: 'outside' | 'size' }> {
  const target = await realpath(join(root, path));
  if (!within(root, target)) return { reason: 'outside' };
  if ((await stat(target)).size > SIZE_LIMIT) return { reason: 'size' };
  return { text: await readFile(target, 'utf8') };
}

/**
 * One regular work-tree file by its root-relative path, whether or not git ignores it: never a symbolic link, device,
 * pipe or folder, and at most 1 MB, checked on the open handle so the file cannot be swapped in between. A missing file
 * fails with its ENOENT error.
 */
export async function readWorkTreeFile(root: string, path: string): Promise<string> {
  const target = lexicalPath(root, path);
  if (!(await lstat(target)).isFile()) throw new Error(`Expected a regular file, not a link or special file: ${basename(path)}`);
  // O_NOFOLLOW and O_NONBLOCK are absent on Windows, where lstat above already refused links.
  const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) throw new Error(`Expected a regular file, not a link or special file: ${basename(path)}`);
    if (opened.size > SIZE_LIMIT) throw new ScopeError('size', `File exceeds 1 MB: ${basename(path)}`);
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

/** Reads selected work-tree entries under the read limits: 500 documents, 1 MB each. */
async function readEntries(workspace: WorkspaceIndex, selected: PathClassification[], narrow = '--path or --changed'): Promise<ArtifactSet> {
  if (selected.length > READ_LIMIT) {
    throw new ScopeError('limit', `More than ${READ_LIMIT} artifacts in this scope (${selected.length}, ${workspace.features.length} features). Select a feature with --feature, or narrow with ${narrow}.`);
  }
  const artifacts: Artifact[] = [];
  for (const entry of selected) {
    // A file gone since indexing fails on its own error, as before, not as an escape.
    const read = await boundedRead(workspace.root, entry.path);
    if ('reason' in read) {
      if (read.reason === 'outside') throw new Error(`Artifact resolves outside the workspace: ${basename(entry.path)}`);
      throw new ScopeError('size', `Artifact exceeds 1 MB: ${basename(entry.path)}`);
    }
    artifacts.push(classifyArtifact(entry.path, read.text, workspace));
  }
  return { name: workspace.name, artifacts, ...workspace.decisions ? { decisions: workspace.decisions } : {} };
}
/** `outside`: see DiscoveryScope (H189); discovery that only lists documents turns it off. */
export interface ScopeRequest { feature?: string | null; paths?: string[]; changed?: boolean; base?: string; outside?: boolean }

/** Rejects a request that combines scopes, or names a base revision without changed. */
export function checkScopeRequest(request: ScopeRequest): void {
  if ([(request.feature ?? null) !== null, Boolean(request.paths?.length), Boolean(request.changed)].filter(Boolean).length > 1) throw new Error('Use only one of feature, paths or changed.');
  if (request.base !== undefined && !request.changed) throw new Error('A base revision requires changed.');
}

/** Rejects a feature ID that is not a selectable feature (see hasFeature). */
export function checkFeature(index: WorkspaceIndex, feature: string): void {
  if (!hasFeature(index.features, feature)) throw new ScopeError('feature', `Unknown feature: ${feature}. List the feature IDs with spectorque features, or discover_specs in MCP.`);
}

/** Rejects absolute paths and paths that climb out of the workspace. */
function checkRelativePaths(paths: string[] | undefined): void {
  if (paths?.some(p => isAbsolute(p) || p.replaceAll('\\', '/').split('/').includes('..'))) throw new Error('Paths must be relative to the workspace.');
}

/** H176 (#176): the rule a Markdown file must meet to be read as a specification document. */
/** The same rule in GitHub mode, which reads no `.spectorque.json`. */
export const GITHUB_CANDIDATE_RULE = 'discovery reads a Markdown file that is named like a specification document (spec, plan, tasks, requirements…) or lies below a specs/ folder; GitHub mode reads no .spectorque.json.';
export const CANDIDATE_RULE = 'discovery reads a Markdown file that is named like a specification document (spec, plan, tasks, requirements…), lies below a specs/ folder, or lies below a folder that .spectorque.json declares in specs.folders.';

/** H176 (#176): why a requested path holds no analyzed document, in the words every source uses. */
export type NoDocumentCause = 'not-candidate' | 'no-candidates' | 'not-listed' | 'missing';
export const noDocumentMessage = (path: string, cause: NoDocumentCause, rule = CANDIDATE_RULE) => `${path} holds no analyzed document. ${
  cause === 'not-candidate' ? `It is not a specification candidate: ${rule}`
  : cause === 'no-candidates' ? `Its Markdown files are not specification candidates: ${rule}`
  : cause === 'not-listed' ? 'Discovery lists no Markdown file there (ignored, excluded or not Markdown).' : 'It does not exist.'}`;

/**
 * H187 (#187), H176 (#176): why a requested work-tree path holds no analyzed document: its Markdown files are not
 * specification candidates, discovery lists no Markdown file there (ignored, excluded or none), or it does not exist.
 */
export async function noDocumentReason(index: Pick<WorkspaceIndex, 'root' | 'skipped'>, path: string): Promise<string> {
  const p = scopePath(path);
  const skipped = index.skipped?.filter(entry => entry === p || entry.startsWith(p + '/')) ?? [];
  // A path that resolves outside the root (through a symbolic link) reads as missing, so the reason never probes outside it.
  return noDocumentMessage(path, skipped.includes(p) ? 'not-candidate' : skipped.length ? 'no-candidates'
    : await resolvesInside(index.root, p) ? 'not-listed' : 'missing');
}

/**
 * Rejects paths outside the workspace and an explicit scope that names framework scaffolding. A scope that names a
 * folder holding indexed documents is a folder, never a command file, even when its name looks like one (#5): template
 * folders and command files hold no indexed document.
 */
async function checkExplicitScope(index: Pick<WorkspaceIndex, 'root' | 'skipped'>, feature: string | null, paths: string[] | undefined, focus: string | null, entries: readonly { path: string }[], implicitFocus: string | null = null): Promise<void> {
  checkRelativePaths(paths);
  const folder = (scope: string) => { const prefix = scopePath(scope) + '/'; return entries.some(entry => entry.path.startsWith(prefix)); };
  // H92 (#92), H153 (#153): an explicit scope naming framework scaffolding would read nothing; say why.
  const template = [feature, ...(paths ?? []), focus].find(p => p && isFrameworkTemplate(p) && !folder(p));
  if (template) throw new Error(notAnalyzedReason(template));
  // H187 (#187), H176 (#176): a requested path with no indexed document would read only the instruction files above it; say
  // so, and why. The focus folder (the index's subfolder working directory, which library hosts pass on as a path) is
  // implicit and keeps that reading.
  const empty = paths?.find(p => !holdsDocuments(entries, p) && (implicitFocus === null || scopePath(p) !== scopePath(implicitFocus)));
  if (empty !== undefined) throw new ScopeError('path', await noDocumentReason(index, empty));
}

/**
 * Turns invocation modifiers into a read. Modifiers only narrow: one of feature, paths or changed;
 * otherwise the index focus (a subfolder cwd) or the whole boundary.
 */
export async function readScope(index: WorkspaceIndex, request: ScopeRequest = {}): Promise<ArtifactSet> {
  const feature = request.feature ?? null;
  const paths = request.paths?.length ? request.paths : undefined;
  checkScopeRequest(request);
  await checkExplicitScope(index, feature, paths, feature === null && !paths && !request.changed ? index.focus : null, index.entries, index.focus);
  if (feature !== null) {
    checkFeature(index, feature);
    return discoverWorkspace(index.root, { feature, outside: request.outside }, index);
  }
  if (paths) return discoverWorkspace(index.root, { paths, outside: request.outside }, index);
  if (request.changed) {
    const features = await changedFeatures(index, request.base);
    if (!features.length) throw new Error('No feature changed on this branch.');
    return discoverWorkspace(index.root, { features, outside: request.outside }, index);
  }
  return discoverWorkspace(index.root, { ...index.focus ? { paths: [index.focus] } : {}, outside: request.outside }, index);
}

/**
 * The builder's draft (#191). With `answers.feature`, it reads the specifications and task lists under the feature's parent
 * folder, where its sibling features are, passes the other documents there by path only, and lists the sibling folders on
 * disk that hold none: every folder counts for the next `NNN-` prefix and for the refusal to write into it. `index` is only
 * built then.
 */
export async function draftSpecs(answers: BuilderAnswers, index: () => Promise<WorkspaceIndex>): Promise<{ artifacts: Artifact[]; convention?: DraftConvention }> {
  if (!answers.feature) return draftArtifacts(answers);
  const workspace = await index();
  checkFeature(workspace, answers.feature);
  const parent = directoryOf(answers.feature);
  const under = workspace.entries.filter(entry => entry.role !== 'instructions' && inPathScope(entry, [parent]));
  const read = under.filter(entry => !entry.archived && (entry.role === 'spec' || entry.role === 'tasks'));
  const [{ artifacts }, listed] = await Promise.all([readEntries(workspace, read), readdir(join(workspace.root, parent), { withFileTypes: true })]);
  const contents = new Map(artifacts.map(a => [a.path, a]));
  const folders = listed.filter(entry => entry.isDirectory() && !excludedPath(parent + entry.name)).map(entry => parent + entry.name);
  return draftArtifacts(answers, under.map(entry => contents.get(entry.path) ?? { ...entry, content: '' }), folders);
}

/** A change report request: a base revision and at most one of feature or paths. */
export interface ChangeRequest { base: string; feature?: string | null; paths?: string[] }

/**
 * Change report (#130): reads one scope at the base commit (the merge-base of HEAD and the requested revision) and in
 * the work tree, under the same limits on each side, and compares them with `compareChanges`. Without feature or paths
 * the whole work tree is read when each side fits one read; otherwise only the features changed since the base, and the
 * report's limit says so. The index focus (a subfolder working directory) does not narrow a change report.
 */
export async function readChanges(index: WorkspaceIndex, request: ChangeRequest): Promise<ChangeReport> {
  const feature = request.feature ?? null;
  const paths = request.paths?.length ? request.paths : undefined;
  checkScopeRequest({ feature, paths });
  checkRelativePaths(paths);
  if (index.mode !== 'git') {
    throw new ScopeError('git', await gitAvailable() ? 'A change report needs a git work tree.' : 'A change report needs git, and no git executable was found on PATH.');
  }
  const base = { requested: request.base, commit: await mergeBase(index.root, request.base) };
  // Only paths a commit can hold and the work tree shows are compared on both sides (see comparablePaths).
  const comparable = await comparablePaths(index.root);
  const headEntries = index.entries.filter(entry => comparable.committable.has(entry.path));
  const head = { ...index, entries: headEntries, features: listFeatures(headEntries) };
  const options = { specFolders: index.specFolders, decisions: index.decisions };
  const revision = await indexRevision(index.root, base.commit, options);
  revision.entries = revision.entries.filter(entry => !comparable.sparse.has(entry.path));
  revision.features = listFeatures(revision.entries);
  await checkExplicitScope(index, feature, paths, null, [...head.entries, ...revision.entries]);
  const candidate = (path: string) => isIndexedPath(path, options) && !isFrameworkTemplate(path) && !comparable.sparse.has(path);
  const changedSince = (await pathsChangedSince(index.root, base.commit)).filter(candidate).map(path => classifyPath(path, '', options));
  const changed = [...new Set(changedSince.filter(entry => entry.role !== 'instructions').map(entry => entry.featureId))].sort(byCodePoint);

  let mode: ChangeScope['mode'];
  let selects: (entry: PathClassification) => boolean;
  if (feature !== null) {
    // Each side's own list, after its filters (#2): a feature that exists only through `include` or outside a sparse
    // checkout is on neither comparable side. A feature deleted since the base stays selectable.
    if (!hasFeature(revision.features, feature)) checkFeature(head, feature);
    mode = 'feature'; selects = entry => inFeatureScope(entry, feature);
  } else if (paths) {
    mode = 'paths'; selects = entry => inPathScope(entry, paths);
  } else if (fitsReadLimit(head) && fitsReadLimit(revision)) {
    mode = 'all'; selects = () => true;
  } else {
    mode = 'changed'; selects = entry => changed.some(id => inFeatureScope(entry, id));
  }
  const headSet = await readEntries(head, head.entries.filter(selects), '--path');
  const baseSet = await readRevision(index.root, index.name, base.commit, revision.entries.filter(selects), options);

  let features: string[];
  switch (mode) {
    case 'feature': features = [feature!]; break;
    case 'changed': features = changed; break;
    // The features of every document read (#14): a feature selected only through its plan or tasks is in scope too, so
    // its changed IDs are checked, and a partial selection of it is named in the limit.
    default: features = [...new Set([...headSet.artifacts, ...baseSet.artifacts].filter(a => a.role !== 'instructions' && !a.archived).map(a => a.featureId))].sort(byCodePoint);
  }
  // Paths can select part of a feature: its other documents may cite a changed ID and are not read.
  const allEntries = [...head.entries, ...revision.entries].filter(entry => entry.role !== 'instructions');
  const partial = mode === 'paths' ? [...new Set(allEntries.filter(entry => !selects(entry) && features.includes(entry.featureId)).map(entry => entry.featureId))].sort(byCodePoint) : [];
  const uncommitted = (await pathsChangedSince(index.root, 'HEAD')).some(path => candidate(path) && selects(classifyPath(path, '', options)));
  return compareChanges(baseSet, headSet, {
    base, uncommitted,
    scope: { mode, features, paths: paths ?? null },
    changedOutside: changed.filter(id => !features.includes(id)),
    partial,
  });
}

export async function readWorkspaceArtifactBytes(root: string, path: string): Promise<Buffer> {
  const target = await resolveArtifactPath(root, path);
  if ((await stat(target)).size > 1_000_000) throw new LimitError('document-size', 'Artifact exceeds 1 MB.');
  const bytes = await readFile(target);
  if (bytes.length > 1_000_000) throw new LimitError('document-size', 'Artifact exceeds 1 MB.');
  return bytes;
}
export async function readWorkspaceArtifact(root: string, path: string): Promise<string> {
  return (await readWorkspaceArtifactBytes(root, path)).toString('utf8');
}
export async function applyWorkspaceProposal(root: string, proposal: PatchProposal): Promise<string> {
  const content = await readWorkspaceArtifact(root, proposal.path);
  const updated = await applyProposal(content, proposal);
  await replaceWorkspaceContent(root, proposal.path, proposal.baseHash, updated);
  return updated;
}
export async function replaceWorkspaceContent(root: string, path: string, expectedHash: string, updated: string): Promise<void> {
  const target = await resolveArtifactPath(root, path);
  const lockPath = `${target}.spectorque-lock`;
  const lock = await open(lockPath, 'wx').catch(() => { throw new Error('Another edit is in progress.'); });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    const sourceBytes = await readFile(target);
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(sourceBytes);
    if (await contentHash(content) !== expectedHash) throw new Error('Source changed: this edit is stale.');
    const mode = (await stat(target)).mode;
    await writeFile(temp, updated, { flag: 'wx', mode });
    if (!(await readFile(target)).equals(sourceBytes)) throw new Error('Source changed during the edit.');
    await rename(temp, target);
  } finally {
    await lock.close();
    await unlink(lockPath).catch(() => {});
    await unlink(temp).catch(() => {});
  }
}
export async function writeNewArtifacts(root: string, artifacts: Artifact[]): Promise<void> {
  const canonicalRoot = await realpath(root);
  const targets = artifacts.map(a => lexicalPath(canonicalRoot, a.path));
  if (new Set(targets).size !== targets.length) throw new Error('Duplicate artifact paths.');
  for (const target of targets) {
    if (!/\.md$/i.test(target)) throw new Error('Only Markdown output is supported.');
    let parent = dirname(target);
    while (parent !== canonicalRoot) {
      try {
        const canonicalParent = await realpath(parent);
        if (!within(canonicalRoot, canonicalParent)) throw new Error('Output path resolves outside the workspace.');
        break;
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      parent = dirname(parent);
    }
    if (await stat(target).then(() => true, e => { if (e.code === 'ENOENT') return false; throw e; })) throw new Error('Output already exists; choose another project name.');
  }
  const created: string[] = [];
  try {
    for (let i = 0; i < targets.length; i++) {
      await mkdir(dirname(targets[i]), { recursive: true });
      await writeFile(targets[i], artifacts[i].content, { flag: 'wx' });
      created.push(targets[i]);
    }
  } catch (error) { await Promise.all(created.map(path => unlink(path))); throw error; }
}
