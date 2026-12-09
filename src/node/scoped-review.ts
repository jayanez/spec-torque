import { isAbsolute } from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { analyze } from '../core/analyze.js';
import { inFeatureScope } from '../core/artifacts.js';
import { createProposal } from '../core/refine.js';
import { checkScopeRequest, discoverWorkspace, readWorkspaceArtifactBytes } from './workspace.js';
import { changedFeatures, hasFeature, indexWorkspace, ScopeError, type WorkspaceIndex } from './scope.js';
import { ARCHIVE_LIMIT, ArchiveError, zipArtifactBytes } from '../web/archive.js';
import { showsCredit } from '../core/presentation.js';
import type { Credit } from '../core/confirmation.js';
import type { Assessment, PatchProposal } from '../core/types.js';
import { loadCredit } from './confirmations.js';

interface AssessOptions { changed?: boolean; base?: string }
/** `credit` (#216): the work tree's confirmations applied to the assessment, apart from the automatic credit. */
interface AssessmentView<T> { root: string; feature: string | null; features: string[]; total: number; assessment: T; credit?: Credit }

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

  /**
   * Rejects a selection that cannot be read before any content is: combined modifiers, an unknown
   * feature, or (changed) no usable base. Returns the index and, for changed, the changed features.
   */
  async function resolveSelection(selection: Selection, index?: WorkspaceIndex) {
    checkScopeRequest(selection);
    index ??= await indexWorkspace(root);
    const { feature } = selection;
    if (feature !== null && !hasFeature(index.features, feature)) throw new ScopeError('feature', `The selected feature is unavailable: ${feature}. Refresh the workspace.`);
    return { index, changed: selection.changed ? await changedFeatures(index, selection.base) : undefined };
  }

  async function load(selection: Selection, known?: WorkspaceIndex) {
    const { index, changed } = await resolveSelection(selection, known);
    // A review or export of a changed set that has since emptied is stale, not broken.
    if (changed && !changed.length) throw new StaleAssessmentError('No feature changed on this branch. Refresh.');
    const scope = await discoverWorkspace(root, changed ? { features: changed } : { feature: selection.feature }, index);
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
    // A feature may be read in changed mode (the viewer's list narrows to changed features), so the
    // changed set and the feature are checked apart; load checks the feature.
    const { index, changed } = await resolveSelection({ feature: null, ...options });
    const features = changed ?? index.features.map(item => item.id);
    const view = { root, feature, features, total: index.entries.length };
    const unscoped = options.changed ? index.entries.filter(entry => features.some(id => inFeatureScope(entry, id))).length : index.entries.length;
    if (feature === null && ((options.changed && !features.length) || unscoped > MAX_UNSCOPED)) return { ...view, assessment: null };
    // The changed set read from the features listed above, so git runs once per assessment.
    const assessment = feature === null && options.changed
      ? await analyze(await discoverWorkspace(root, { features }, index))
      : (await load({ feature }, index)).assessment;
    return { ...view, assessment, credit: await loadCredit(root, assessment) };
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
    /** Checks that a selection can be read, as opening a viewer on it requires; reads no document content. */
    async check(selection: Selection) { await resolveSelection(selection); },
    async exportScope(selection: ScopedExport, format: 'json' | 'zip'): Promise<{ assessment?: Assessment; credit?: Credit; archive?: string }> {
      if (selection.root !== root) throw new Error('The export belongs to another worktree.');
      const { scope, assessment } = await load(selection);
      if (assessment.id !== selection.revision) throw new StaleAssessmentError('The assessment is stale. Refresh before exporting.');
      // The JSON export names the confirmations too, when there are any (#216); the assessment stays the canonical record.
      if (format === 'json') { const credit = await loadCredit(root, assessment); return { assessment: { ...assessment, createdAt: selection.createdAt }, ...(showsCredit(credit) ? { credit } : {}) }; }

      const files = [];
      let size = 0;
      for (const artifact of scope.artifacts) {
        const bytes = await readWorkspaceArtifactBytes(root, artifact.path);
        const decoded = bytes.toString('utf8');
        if (!bytes.equals(Buffer.from(decoded))) throw new Error('An artifact is not valid UTF-8.');
        if (decoded !== artifact.content) throw new StaleAssessmentError('An artifact changed. Refresh before exporting.');
        size += bytes.length;
        if (size > ARCHIVE_LIMIT) throw new ArchiveError('tooLarge');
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
