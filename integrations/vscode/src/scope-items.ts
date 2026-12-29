import { choiceScope, scopeArgs, scopeChoices, type ScopeSource } from '../../../src/node/host-scope.js';
import type { Language } from '../../../src/core/types.js';

export interface ScopeItem { label: string; value: string; category: string; description?: string }

/** The choice value that asks for a base; the answer becomes `scopeValue({ kind: 'changed', base })`. */
export const OTHER_BASE = 'c:';

/**
 * QuickPick entries from the shared scope choices, plus one that asks for a base branch, as
 * `--changed <base>` does in the other hosts. A single-select QuickPick ignores `picked`, so the
 * remembered choice value (`all`, `changed`, `c:<base>` or `f:<feature>`) is listed first and marked. Labels follow the
 * editor's display language (#166).
 */
export function scopeItems(index: ScopeSource, remembered: string | undefined, language: Language = 'en'): ScopeItem[] {
  const choices = scopeChoices(index, remembered ? choiceScope(remembered) : undefined, undefined, language);
  const at = choices.findIndex(choice => choice.value === 'changed') + 1;
  choices.splice(at, 0, { title: 'Changed on this branch, against another base…', value: OTHER_BASE, category: 'Scope' });
  const current = choices.find(choice => choice.value === remembered);
  return [...(current ? [current] : []), ...choices.filter(choice => choice !== current)].map(choice => ({
    label: choice.title, value: choice.value, category: choice.category,
    description: choice === current ? 'current' : choice.value === 'changed' ? 'Features changed since the default branch'
      : choice.value === OTHER_BASE ? 'Name the base branch, as --changed <base> does' : undefined,
  }));
}

/** `features --json` arguments for a choice value: a changed set lists only its features, against its base. */
export function featureArgs(root: string, value?: string): string[] {
  const scope = value ? choiceScope(value) : undefined;
  return ['features', root, '--json', ...(scope?.kind === 'changed' ? scopeArgs(scope) : [])];
}

/** `serve` arguments that open the workbench on a choice value: everything, one feature, or the changed set. */
export function serveArgs(root: string, value: string): string[] {
  return ['serve', '--embedded', '--root', root, '--port', '0', ...scopeArgs(choiceScope(value))];
}
