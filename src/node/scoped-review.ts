import { isAbsolute } from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { analyze } from '../core/analyze.js';
import { inFeatureScope } from '../core/artifacts.js';
import { createProposal } from '../core/refine.js';
import { checkScopeRequest, discoverWorkspace, readWorkspaceArtifactBytes } from './workspace.js';
import { changedFeatures, indexWorkspace, ScopeError, type WorkspaceIndex } from './scope.js';
import { zipArtifactBytes } from '../web/archive.js';
import type { Assessment, PatchProposal } from '../core/types.js';

interface AssessOptions { changed?: boolean; base?: string }
interface AssessmentView<T> { root: string; feature: string | null; features: string[]; total: number; assessment: T }

/** What an assessment read: one feature, the features changed on the branch, or (neither) the whole worktree. */
interface Selection { feature: string | null; changed?: boolean; base?: string }
interface ReviewInput extends Selection { revision: string; findingId: string; replacement: string }
interface ScopedExport extends Selection { root: string; revision: string; createdAt: string }
interface ScopedReview extends Selection { root: string; revision: string; findingId: string; proposal: PatchProposal }

export class StaleAssessmentError extends Error {}
const MAX_UNSCOPED = 500;

export async function bindWorkspace(configuredRoot: string | undefined) {
  if (!configuredRoot || !isAbsolute(configuredRoot)) throw new Error('Configure the trusted worktree with an absolute root.');
  const root = await realpath(configuredRoot);
  if (!(await stat(root)).isDirectory()) throw new Error('The configured worktree is not a directory.');

  async function load(selection: Selection, index?: WorkspaceIndex) {
    checkScopeRequest(selection);
    index ??= await indexWorkspace(root);
    const { feature } = selection;
    if (feature !== null && !index.features.some(item => item.id === feature)) throw new ScopeError('feature', `The selected feature is unavailable: ${feature}. Refresh the workspace.`);
    let scope;
    if (selection.changed) {
      // A review or export of a changed set that has since emptied is stale, not broken.
      const features = await changedFeatures(index, selection.base);
      if (!features.length) throw new StaleAssessmentError('No feature changed on this branch. Refresh.');
      scope = await discoverWorkspace(root, { features }, index);
    } else scope = await discoverWorkspace(root, { feature }, index);
    return { scope, assessment: await analyze(scope) };
  }

  /**
   * Assesses one feature, every feature changed on the branch (`changed` without a feature), or
   * the whole worktree when it fits the read limit. With `changed`, the feature list narrows to
   * features touched on the branch. A worktree or changed set too large for one read, or a branch
   * with no changed feature, returns its features without an assessment, so a viewer can ask for one.
   */
  async function assess(feature: string, options?: AssessOptions): Promise<AssessmentView<Assessment>>;
  async function assess(feature: string | null, options?: AssessOptions): Promise<AssessmentView<Assessment | null>>;
  async function assess(feature: string | null, options: AssessOptions = {}): Promise<AssessmentView<Assessment | null>> {
    const index = await indexWorkspace(root);
    const features = options.changed ? await changedFeatures(index, options.base) : index.features.map(item => item.id);
    const view = { root, feature, features, total: index.entries.length };
    const unscoped = options.changed ? index.entries.filter(entry => features.some(id => inFeatureScope(entry, id))).length : index.entries.length;
    if (feature === null && ((options.changed && !features.length) || unscoped > MAX_UNSCOPED)) return { ...view, assessment: null };
    // The changed set read from the features listed above, so git runs once per assessment.
    const assessment = feature === null && options.changed
      ? await analyze(await discoverWorkspace(root, { features }, index))
      : (await load({ feature }, index)).assessment;
    return { ...view, assessment };
  }

  async function propose(input: ReviewInput) {
    const { scope, assessment } = await load(input);
    if (assessment.id !== input.revision) throw new StaleAssessmentError('The assessment is stale. Refresh and select the finding again.');
    const finding = assessment.findings.find(item => item.id === input.findingId);
    const evidence = finding?.evidence[0];
    const artifact = scope.artifacts.find(item => item.path === evidence?.path);
    if (!finding || !evidence || !artifact) throw new Error('The finding is unavailable in this scope.');
    return createProposal(artifact.path, artifact.content, evidence.line, input.replacement, finding.suggestion);
  }

  return {
    assess,
    async exportScope(selection: ScopedExport, format: 'json' | 'zip') {
      if (selection.root !== root) throw new Error('The export belongs to another worktree.');
      const { scope, assessment } = await load(selection);
      if (assessment.id !== selection.revision) throw new StaleAssessmentError('The assessment is stale. Refresh before exporting.');
      if (format === 'json') return { assessment: { ...assessment, createdAt: selection.createdAt } };

      const files = [];
      let size = 0;
      for (const artifact of scope.artifacts) {
        const bytes = await readWorkspaceArtifactBytes(root, artifact.path);
        const decoded = bytes.toString('utf8');
        if (!bytes.equals(Buffer.from(decoded))) throw new Error('An artifact is not valid UTF-8.');
        if (decoded !== artifact.content) throw new StaleAssessmentError('An artifact changed. Refresh before exporting.');
        size += bytes.length;
        if (size > 20_000_000) throw new Error('Artifact archive exceeds 20 MB. Export one feature at a time.');
        files.push({ path: artifact.path, bytes });
      }
      return { archive: Buffer.from(zipArtifactBytes(files)).toString('base64') };
    },
    propose,
    async validateReview(review: ScopedReview) {
      if (review.root !== root) throw new Error('The proposal belongs to another worktree.');
      const current = await propose({ ...review, replacement: review.proposal.replacement });
      if (!isDeepStrictEqual(current, review.proposal)) throw new Error('The proposal differs from the current worktree review.');
      return current;
    },
  };
}
