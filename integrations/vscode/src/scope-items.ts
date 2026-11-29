import { scopeChoices, type ScopeSource } from '../../../src/node/host-scope.js';

export interface ScopeItem { label: string; value: string; category: string; description?: string }

/**
 * QuickPick entries from the shared scope choices. A single-select QuickPick ignores `picked`, so
 * the remembered choice value (`all`, `changed` or `f:<feature>`) is listed first and marked.
 */
export function scopeItems(index: ScopeSource, remembered: string | undefined): ScopeItem[] {
  const choices = scopeChoices(index);
  const current = choices.find(choice => choice.value === remembered);
  return [...(current ? [current] : []), ...choices.filter(choice => choice !== current)].map(choice => ({
    label: choice.title, value: choice.value, category: choice.category,
    description: choice === current ? 'current' : choice.value === 'changed' ? 'Features changed since the default branch' : undefined,
  }));
}

/** `serve` arguments that open the workbench on a choice value: everything, one feature, or the changed set. */
export function serveArgs(root: string, value: string): string[] {
  return ['serve', '--root', root, '--port', '0', ...value === 'changed' ? ['--changed'] : value.startsWith('f:') ? ['--feature', value.slice(2)] : []];
}
