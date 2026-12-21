import { hasFeature, indexWorkspace, resolveImplicitRoot, type WorkspaceIndex } from './scope.js';
import type { ScopeRequest } from './workspace.js';
import { presentation } from '../core/presentation.js';
import type { Language } from '../core/types.js';
import { fitsReadLimit, holdsDocuments } from '../core/artifacts.js';
import { scopeLabel, scopeValue, trimTrailingSlashes, type HostScope } from '../core/host-scope.js';
export { READ_LIMIT, fitsReadLimit } from '../core/artifacts.js';
export { choiceScope, scopeArgs, scopeLabel, scopeValue, workbenchScope, type HostScope } from '../core/host-scope.js';

/** Indexes the work tree that contains a host's working directory, focused on it when it is a subfolder. */
export async function hostIndex(directory: string): Promise<WorkspaceIndex> {
  const { root, focus } = await resolveImplicitRoot(directory);
  return indexWorkspace(root, focus);
}


/** Command arguments: a feature ID, a folder, or `--changed [base]`. Empty text selects nothing. */
export function parseScopeArgs(text: string | undefined, index: WorkspaceIndex): HostScope | undefined {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  if (words[0] === '--changed') return { kind: 'changed', ...(words[1] ? { base: words[1] } : {}) };
  const target = trimTrailingSlashes(words.join(' '));
  return hasFeature(index.features, target) ? { kind: 'feature', id: target } : { kind: 'path', path: target };
}

/** A still-valid remembered scope, else the focus folder, everything when it fits, or a single feature. */
export function defaultScope(index: WorkspaceIndex, remembered?: HostScope): HostScope | undefined {
  if (remembered?.kind === 'feature' && hasFeature(index.features, remembered.id)) return remembered;
  if (remembered?.kind === 'changed') return remembered;
  // H187: a remembered folder that no longer holds an indexed document would fail each time; fall back instead.
  if (remembered?.kind === 'path' && holdsDocuments(index.entries, remembered.path)) return remembered;
  if (remembered?.kind === 'all' && fitsReadLimit(index)) return remembered;
  if (index.focus) return { kind: 'path', path: index.focus };
  if (fitsReadLimit(index)) return { kind: 'all' };
  return index.features.length === 1 ? { kind: 'feature', id: index.features[0].id } : undefined;
}

export function scopeRequest(scope: HostScope): ScopeRequest {
  return scope.kind === 'feature' ? { feature: scope.id } : scope.kind === 'path' ? { paths: [scope.path] }
    : scope.kind === 'changed' ? { changed: true, ...(scope.base ? { base: scope.base } : {}) } : {};
}

export interface ScopeChoice { title: string; value: string; category: string }
/** Accepts a work-tree index, or a host's `features --json` listing with its document total. */
export type ScopeSource = { features: readonly { id: string; layout: boolean }[] } & Parameters<typeof fitsReadLimit>[0];
/** Features whose ID contains the filter text, ignoring case and surrounding spaces; an empty filter keeps all. */
export function matchFeatures<T extends { id: string }>(features: readonly T[], filter = ''): T[] {
  const needle = filter.trim().toLowerCase();
  return features.filter(f => f.id.toLowerCase().includes(needle));
}
/**
 * Selector entries: everything when it fits, the branch's changes, then the features matching
 * `filter`. A current folder or based branch scope is listed too, so a selector can always
 * show the scope in use.
 */
export function scopeChoices(index: ScopeSource, current?: HostScope, filter?: string, language: Language = 'en'): ScopeChoice[] {
  const { LABELS, featureLabel } = presentation(language);
  return [
    ...(current?.kind === 'path' ? [{ title: scopeLabel(current, language), value: scopeValue(current), category: 'Scope' }] : []),
    ...(fitsReadLimit(index) ? [{ title: LABELS.allDocuments, value: 'all', category: 'Scope' }] : []),
    { title: LABELS.changed, value: 'changed', category: 'Scope' },
    ...(current?.kind === 'changed' && current.base ? [{ title: scopeLabel(current, language), value: scopeValue(current), category: 'Scope' }] : []),
    ...matchFeatures(index.features, filter).map(f => ({ title: featureLabel(f), value: 'f:' + f.id, category: f.layout ? 'Features' : 'Other documents' })),
  ];
}
