export * from './core/types.js';
export * from './core/artifacts.js';
export * from './core/catalog.js';
export * from './core/analyze.js';
export * from './core/refine.js';
export * from './core/builder.js';
export { badgeSvg, markdownReport } from './core/report.js';
export * from './core/clarify.js';
export * from './core/presentation.js';
// Planning: the native readers and the report, as the CLI, MCP and workbench use them; reader internals stay private.
export { nativeInventory, planningFor } from './core/planning-native.js';
export { compareChanges } from './core/changes.js';
export { isPlanningFile, planningBlocks, planningReport, planningText } from './core/planning.js';
export { inspectSourceSnapshot, parseSourceSnapshot, sourceExcerpt } from './core/lifecycle.js';
export type { LifecycleItemV1, SourceEvidenceV1, SourceSnapshotV1 } from './core/lifecycle.js';
export { checkSourceProfile, parseSourceProfile } from './core/lifecycle-profile.js';
export type { SourceProfileV1 } from './core/lifecycle-profile.js';
export { lifecycleImpact, type LifecycleImpactV1 } from './core/lifecycle-impact.js';
export { reviewLifecycleItem, type LifecycleReviewV1 } from './core/lifecycle-review.js';
export { PROJECTION_VERSION, projectLifecycle, projectPlan, type LineOrigin, type ProjectedDocument } from './core/lifecycle-projection.js';
export {
  assessLifecycle, confirmLifecyclePractice, evidenceOrigin,
  type AssessmentIdentity, type FeatureChoice, type LifecycleAssessment, type LifecycleConfirmation, type UnreadText,
} from './core/lifecycle-assessment.js';
export { defaultFeatures, defaultProfile } from './core/lifecycle-defaults.js';
export { assessmentGaps, FILE_FORM_PRACTICES, groupFindings, lifecycleReport, type ItemWithoutIds } from './core/lifecycle-report.js';
export {
  assessLifecycleDrafts, checkLifecycleDraft, createLifecycleDraft, LifecycleDraftError, parseLifecycleDraft,
  type DraftTarget, type LifecycleDraftV1,
} from './core/lifecycle-draft.js';
