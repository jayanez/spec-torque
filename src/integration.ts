import { analyze } from './core/analyze.js';
import { discoverWorkspace } from './node/workspace.js';
import { startServer } from './node/server.js';
import { scopeRequest, workbenchScope, type HostScope } from './node/host-scope.js';
import { PRODUCT_VERSION } from './version.js';
import { presentation, titleLine } from './core/presentation.js';
import type { Credit } from './core/confirmation.js';
import type { Assessment, Language } from './core/types.js';
export async function reviewWorkspace(root: string) { return analyze(await discoverWorkspace(root)); }
/** One bar per dimension, in a host's language (see `presentation(locale).dimensionLines`). */
export const dimensionLines = (a: Assessment, language: Language = 'en', credit?: Credit): string[] => presentation(language).dimensionLines(a, credit);
/**
 * Title, summary, dimension bars and the first findings, for terminal hosts and the CLI, in a host's language. With the
 * work tree's `credit` (#216) the score and bars show automatic and confirmed credit apart, and each confirmation is named.
 */
export function terminalSummary(a: Assessment, language: Language = 'en', credit?: Credit): string[] {
  const view = presentation(language);
  const confirmations = view.confirmationLines(credit);
  return [titleLine(PRODUCT_VERSION, a.name), view.summaryLine(a, credit), '', ...view.dimensionLines(a, credit), view.legendFor(credit), '',
    ...(confirmations.length ? [...confirmations, ''] : []),
    ...a.findings.slice(0, 12).map((f, i) => `${view.findingChoice(a, i)} · ${view.findingText(f)}`)];
}
/** Starts the common workbench on the part of a host scope it can open: a feature, the changed set, or everything. */
export async function openWorkbench(root: string, scope?: HostScope) { return startServer(root, 0, scopeRequest(workbenchScope(scope))); }
export { analyze, selectFeature } from './core/analyze.js';
export { contentHash, listFeatures } from './core/artifacts.js';
export { loadCredit } from './node/confirmations.js';
export { createProposal } from './core/refine.js';
export { applyWorkspaceProposal, discoverWorkspace, readScope, readWorkspaceArtifact } from './node/workspace.js';
export * from './node/host-scope.js';
export { systemLanguage } from './node/locale.js';
export * from './core/presentation.js';
export { PRODUCT_VERSION } from './version.js';
export type { ArtifactSet, Assessment, Evidence, Finding, Language } from './core/types.js';
export type { Credit } from './core/confirmation.js';
export { changedFeatures, indexWorkspace, resolveImplicitRoot, type WorkspaceIndex } from './node/scope.js';
export { readPlanning } from './node/planning.js';
export { planningText } from './core/planning.js';
export type { StatusReportV1 } from './core/types.js';
