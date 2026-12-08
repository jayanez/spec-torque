import { analyze } from './core/analyze.js';
import { discoverWorkspace } from './node/workspace.js';
import { startServer } from './node/server.js';
import { scopeRequest, workbenchScope, type HostScope } from './node/host-scope.js';
import { PRODUCT_VERSION } from './version.js';
import { presentation, titleLine } from './core/presentation.js';
import type { Assessment, Language } from './core/types.js';
export async function reviewWorkspace(root: string) { return analyze(await discoverWorkspace(root)); }
/** One bar per dimension, in a host's language (see `presentation(locale).dimensionLines`). */
export const dimensionLines = (a: Assessment, language: Language = 'en'): string[] => presentation(language).dimensionLines(a);
/** Title, summary, dimension bars and the first findings, for terminal hosts and the CLI, in a host's language. */
export function terminalSummary(a: Assessment, language: Language = 'en'): string[] {
  const view = presentation(language);
  return [titleLine(PRODUCT_VERSION, a.name), view.summaryLine(a), '', ...view.dimensionLines(a), view.barLegend, '',
    ...a.findings.slice(0, 12).map((f, i) => `${view.findingChoice(a, i)} · ${view.findingText(f)}`)];
}
/** Starts the common workbench on the part of a host scope it can open: a feature, the changed set, or everything. */
export async function openWorkbench(root: string, scope?: HostScope) { return startServer(root, 0, scopeRequest(workbenchScope(scope))); }
export { analyze, selectFeature } from './core/analyze.js';
export { contentHash, listFeatures } from './core/artifacts.js';
export { createProposal } from './core/refine.js';
export { applyWorkspaceProposal, discoverWorkspace, readScope, readWorkspaceArtifact } from './node/workspace.js';
export * from './node/host-scope.js';
export { systemLanguage } from './node/locale.js';
export * from './core/presentation.js';
export { PRODUCT_VERSION } from './version.js';
export type { ArtifactSet, Assessment, Evidence, Finding, Language } from './core/types.js';
export { changedFeatures, indexWorkspace, resolveImplicitRoot, type WorkspaceIndex } from './node/scope.js';
