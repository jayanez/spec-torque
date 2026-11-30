import { readFile, realpath, stat, mkdir, writeFile, rename, unlink, open } from 'node:fs/promises';
import { resolve, relative, isAbsolute, dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { classifyArtifact, classifyPath, contentHash, inFeatureScope, inPathScope, isFrameworkTemplate, isSpecCandidate, listFeatures, notAnalyzedReason, READ_LIMIT, type PathClassification } from '../core/artifacts.js';
import { changedFeatures, excludedPath, hasFeature, indexRevision, indexWorkspace, pathsChangedSince, readRevision, resolveBase, ScopeError, uncommittedPaths, type WorkspaceIndex } from './scope.js';
import { applyProposal } from '../core/refine.js';
import { compareChanges } from '../core/changes.js';
import type { Artifact, ArtifactSet, ChangeReport, ChangeScope, PatchProposal } from '../core/types.js';
function lexicalPath(root: string, path: string): string {
  if (!path || isAbsolute(path) || path.includes('\0')) throw new Error('Invalid relative artifact path.');
  const target = resolve(root, path);
  const rel = relative(root, target);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Artifact path is outside the workspace.');
  return target;
}
export async function resolveArtifactPath(root: string, path: string): Promise<string> {
  const canonicalRoot = await realpath(root);
  const target = await realpath(lexicalPath(canonicalRoot, path));
  const rel = relative(canonicalRoot, target);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Artifact path resolves outside the workspace.');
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
}

/** Reads the selected scope of a workspace. Discovery of the boundary itself never reads content. */
export async function discoverWorkspace(root: string, scope: DiscoveryScope = {}, index?: WorkspaceIndex): Promise<ArtifactSet> {
  const workspace = index ?? await indexWorkspace(root);
  const { feature = null, features, paths } = scope;
  return readEntries(workspace, workspace.entries.filter(entry =>
    (feature === null || inFeatureScope(entry, feature)) &&
    (!features || features.some(id => inFeatureScope(entry, id))) &&
    (!paths || inPathScope(entry, paths))));
}

/** Reads selected work-tree entries under the read limits: 500 documents, 1 MB each. */
async function readEntries(workspace: WorkspaceIndex, selected: PathClassification[]): Promise<ArtifactSet> {
  if (selected.length > READ_LIMIT) {
    throw new ScopeError('limit', `More than ${READ_LIMIT} artifacts in this scope (${selected.length}, ${workspace.features.length} features). Select a feature with --feature, or narrow with --path or --changed.`);
  }
  const artifacts: Artifact[] = [];
  for (const entry of selected) {
    const full = join(workspace.root, entry.path);
    if ((await stat(full)).size > 1_000_000) throw new ScopeError('size', `Artifact exceeds 1 MB: ${basename(entry.path)}`);
    artifacts.push(classifyArtifact(entry.path, await readFile(full, 'utf8')));
  }
  return { name: workspace.name, artifacts };
}
export interface ScopeRequest { feature?: string | null; paths?: string[]; changed?: boolean; base?: string }

/** Rejects a request that combines scopes, or names a base revision without changed. */
export function checkScopeRequest(request: ScopeRequest): void {
  if ([(request.feature ?? null) !== null, Boolean(request.paths?.length), Boolean(request.changed)].filter(Boolean).length > 1) throw new Error('Use only one of feature, paths or changed.');
  if (request.base !== undefined && !request.changed) throw new Error('A base revision requires changed.');
}

/** Rejects a feature ID that is not a selectable feature (see hasFeature). */
export function checkFeature(index: WorkspaceIndex, feature: string): void {
  if (!hasFeature(index.features, feature)) throw new ScopeError('feature', `Unknown feature: ${feature}. List the feature IDs with spectorque features, or discover_specs in MCP.`);
}

/**
 * Turns invocation modifiers into a read. Modifiers only narrow: one of feature, paths or changed;
 * otherwise the index focus (a subfolder cwd) or the whole boundary.
 */
/** Rejects paths outside the workspace and an explicit scope that names framework scaffolding. */
function checkExplicitScope(feature: string | null, paths: string[] | undefined, focus: string | null): void {
  if (paths?.some(p => isAbsolute(p) || p.replaceAll('\\', '/').split('/').includes('..'))) throw new Error('Paths must be relative to the workspace.');
  // H92 (#92), H153 (#153): an explicit scope naming framework scaffolding would read nothing; say why.
  const template = [feature, ...(paths ?? []), focus].find(p => p && isFrameworkTemplate(p));
  if (template) throw new Error(notAnalyzedReason(template));
}

export async function readScope(index: WorkspaceIndex, request: ScopeRequest = {}): Promise<ArtifactSet> {
  const feature = request.feature ?? null;
  const paths = request.paths?.length ? request.paths : undefined;
  checkScopeRequest(request);
  checkExplicitScope(feature, paths, feature === null && !paths && !request.changed ? index.focus : null);
  if (feature !== null) {
    checkFeature(index, feature);
    return discoverWorkspace(index.root, { feature }, index);
  }
  if (paths) return discoverWorkspace(index.root, { paths }, index);
  if (request.changed) {
    const features = await changedFeatures(index, request.base);
    if (!features.length) throw new Error('No feature changed on this branch.');
    return discoverWorkspace(index.root, { features }, index);
  }
  return discoverWorkspace(index.root, index.focus ? { paths: [index.focus] } : {}, index);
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
  const paths = request.paths?.length ? request.paths : null;
  checkScopeRequest({ feature, paths: paths ?? undefined });
  checkExplicitScope(feature, paths ?? undefined, null);
  if (index.mode !== 'git') throw new ScopeError('git', 'A change report needs a git work tree.');
  const base = await resolveBase(index.root, request.base);
  const revision = await indexRevision(index.root, base.commit);
  const candidate = (path: string) => isSpecCandidate(path, true) && !excludedPath(path) && !isFrameworkTemplate(path);
  const known = new Set([...index.features, ...revision.features].map(f => f.id));
  const changedSince = (await pathsChangedSince(index.root, base.commit)).filter(candidate).map(path => classifyPath(path));
  const changed = [...new Set(changedSince.filter(e => e.role !== 'instructions' && known.has(e.featureId)).map(e => e.featureId))].sort(byCodePoint);
  let mode: ChangeScope['mode'];
  let selects: (entry: PathClassification) => boolean;
  if (feature !== null) {
    if (!hasFeature(index.features, feature) && !hasFeature(revision.features, feature)) throw new ScopeError('feature', `Unknown feature: ${feature}. List the feature IDs with spectorque features, or discover_specs in MCP.`);
    [mode, selects] = ['feature', entry => inFeatureScope(entry, feature)];
  } else if (paths) [mode, selects] = ['paths', entry => inPathScope(entry, paths)];
  else if (index.entries.length <= READ_LIMIT && revision.entries.length <= READ_LIMIT) [mode, selects] = ['all', () => true];
  else [mode, selects] = ['changed', entry => changed.some(id => inFeatureScope(entry, id))];
  const baseEntries = revision.entries.filter(selects);
  const headSet = await readEntries(index, index.entries.filter(selects));
  const baseSet: ArtifactSet = { name: index.name, artifacts: (await readRevision(index.root, base.commit, baseEntries)).map(d => classifyArtifact(d.path, d.content)) };
  const features = feature !== null ? [feature] : mode === 'changed' ? changed
    : [...new Set([...listFeatures(headSet.artifacts), ...listFeatures(baseSet.artifacts)].map(f => f.id))].sort(byCodePoint);
  const uncommitted = (await uncommittedPaths(index.root)).some(path => candidate(path) && selects(classifyPath(path)));
  return compareChanges(baseSet, headSet, {
    base, uncommitted,
    scope: { mode, features, paths },
    changedOutside: changed.filter(id => !features.includes(id)),
  });
}
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export async function readWorkspaceArtifactBytes(root: string, path: string): Promise<Buffer> {
  const target = await resolveArtifactPath(root, path);
  if ((await stat(target)).size > 1_000_000) throw new Error('Artifact exceeds 1 MB.');
  const bytes = await readFile(target);
  if (bytes.length > 1_000_000) throw new Error('Artifact exceeds 1 MB.');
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
    const content = await readFile(target, 'utf8');
    if (await contentHash(content) !== expectedHash) throw new Error('Source changed: this edit is stale.');
    const mode = (await stat(target)).mode;
    await writeFile(temp, updated, { flag: 'wx', mode });
    if (await readFile(target, 'utf8') !== content) throw new Error('Source changed during the edit.');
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
        const rel = relative(canonicalRoot, canonicalParent);
        if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Output path resolves outside the workspace.');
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
