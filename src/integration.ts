import { analyze } from './core/analyze.js';
import { discoverWorkspace } from './node/workspace.js';
import { startServer } from './node/server.js';
import { scopeRequest, workbenchScope, type HostScope } from './node/host-scope.js';
import { PRODUCT_VERSION } from './version.js';
import { presentation, titleLine } from './core/presentation.js';
import { hasMessage, label } from './core/i18n.js';
import type { Assessment, Language } from './core/types.js';
export async function reviewWorkspace(root: string) { return analyze(await discoverWorkspace(root)); }
/** One bar per dimension: "E1  Explicit requirements        ●●○"; a dimension this build does not name keeps its stored title. */
export function dimensionLines(a: Assessment, language: Language = 'en'): string[] {
  const title = (d: Assessment['dimensions'][number]) => language !== 'en' && hasMessage(language, 'dimension.' + d.id) ? label(language, 'dimension', d.id) : d.title;
  // Spanish titles run longer than English ones (C2 has 34 characters), so the bars line up after the longest.
  const width = Math.max(26, ...a.dimensions.map(d => title(d).length));
  return a.dimensions.map(d => `${d.id.padEnd(3)} ${title(d).padEnd(width)} ${d.score === null ? presentation(language).notAssessed : '●'.repeat(d.score) + '○'.repeat(3 - d.score)}`);
}
/** Title, summary, dimension bars and the first findings, for terminal hosts and the CLI, in a host's language. */
export function terminalSummary(a: Assessment, language: Language = 'en'): string[] {
  const view = presentation(language);
  return [titleLine(PRODUCT_VERSION, a.name), view.summaryLine(a), '', ...dimensionLines(a, language), '',
    ...a.findings.slice(0, 12).map((f, i) => `${view.findingChoice(a, i)} · ${view.findingText(f)}`)];
}
/** Starts the common workbench on the part of a host scope it can open: a feature, the changed set, or everything. */
export async function openWorkbench(root: string, scope?: HostScope) { return startServer(root, 0, scopeRequest(workbenchScope(scope))); }
export { analyze } from './core/analyze.js';
export { contentHash, listFeatures, selectFeature } from './core/artifacts.js';
export { createProposal } from './core/refine.js';
export { applyWorkspaceProposal, discoverWorkspace, readScope, readWorkspaceArtifact } from './node/workspace.js';
export * from './node/host-scope.js';
export { systemLanguage } from './node/locale.js';
export * from './core/presentation.js';
export { PRODUCT_VERSION } from './version.js';
export type { ArtifactSet, Assessment, Evidence, Finding, Language } from './core/types.js';
export { changedFeatures, indexWorkspace, resolveImplicitRoot, type WorkspaceIndex } from './node/scope.js';
