import { presentation } from './presentation.js';
import type { Language } from './types.js';
export { trimTrailingSlashes } from './linear-match.js';

// Pure host-scope helpers, with no Node: the Node hosts take them through src/node/host-scope.ts, and the Claude pane
// through its browser-safe bundle (dist/presentation.js, built from src/core/host-text.ts).

/** A scope chosen in a host: everything, one feature, a folder, or the features changed on the branch. */
export type HostScope = { kind: 'all' } | { kind: 'feature'; id: string } | { kind: 'path'; path: string } | { kind: 'changed'; base?: string };

/** CLI scope options for a host scope: `--feature`, `--path` or `--changed [--base]`; none for everything. */
export function scopeArgs(scope: HostScope): string[] {
  return scope.kind === 'feature' ? ['--feature', scope.id] : scope.kind === 'path' ? ['--path', scope.path]
    : scope.kind === 'changed' ? ['--changed', ...(scope.base ? ['--base', scope.base] : [])] : [];
}

/** The part of a host scope the workbench opens on: a feature or the changed set; folders and everything open the whole work tree. */
export function workbenchScope(scope: HostScope | undefined): HostScope {
  return scope?.kind === 'feature' || scope?.kind === 'changed' ? scope : { kind: 'all' };
}

/** A scope's label in a host's language; English by default. */
export function scopeLabel(scope: HostScope | undefined, language: Language = 'en'): string {
  if (!scope) return 'not selected';
  const { LABELS } = presentation(language);
  return scope.kind === 'all' ? LABELS.allDocuments : scope.kind === 'feature' ? scope.id
    : scope.kind === 'path' ? LABELS.folder + scope.path : LABELS.changed + (scope.base ? ` (vs ${scope.base})` : '');
}

/** Selector values: 'all', 'changed', 'c:<base>', 'p:<folder>' or 'f:<feature>'; empty for no scope. */
export function scopeValue(scope: HostScope | undefined): string {
  return !scope ? '' : scope.kind === 'feature' ? 'f:' + scope.id : scope.kind === 'path' ? 'p:' + scope.path
    : scope.kind === 'changed' && scope.base ? 'c:' + scope.base : scope.kind;
}
export function choiceScope(value: string): HostScope {
  return value === 'all' ? { kind: 'all' } : value === 'changed' ? { kind: 'changed' }
    : value.startsWith('c:') ? { kind: 'changed', base: value.slice(2) }
    : value.startsWith('p:') ? { kind: 'path', path: value.slice(2) } : { kind: 'feature', id: value.replace(/^f:/, '') };
}
