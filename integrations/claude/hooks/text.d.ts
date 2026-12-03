// Types for the pane's scope module, so tests can compare it with src/node/host-scope.ts.
type Scope = { kind: 'all' } | { kind: 'feature'; id: string } | { kind: 'path'; path: string } | { kind: 'changed'; base?: string };
type Labels = { allDocuments: string; changed: string; folder: string };
export function scopeLabel(scope: Scope | undefined, labels: Labels): string;
export function scopeValue(scope: Scope | undefined): string | undefined;
export function valueScope(value: string): Scope;
export function scopeArgs(scope: Scope): string[];
export function workbenchScope(scope: Scope | undefined): Scope;
