// Pane scope plumbing. The pane runs the CLI instead of importing the engine; its text comes from the shared
// presentation module, packaged as dist/presentation.js (#166). tests/parity.test.ts checks these helpers agree with
// src/node/host-scope.ts.

// A scope's label with a presentation's LABELS, as `scopeLabel` in host-scope.ts.
export const scopeLabel = (value, labels) => !value ? 'not selected' : value.kind === 'all' ? labels.allDocuments : value.kind === 'feature' ? value.id
  : value.kind === 'path' ? labels.folder + value.path : labels.changed + (value.base ? ' (vs ' + value.base + ')' : '');
// Select values: 'all', 'changed', 'c:<base>', 'p:<folder>' or 'f:<feature>', as in host-scope.ts.
export const scopeValue = value => !value ? undefined : value.kind === 'feature' ? 'f:' + value.id : value.kind === 'path' ? 'p:' + value.path
  : value.kind === 'changed' && value.base ? 'c:' + value.base : value.kind;
export const valueScope = value => value === 'all' ? { kind: 'all' } : value === 'changed' ? { kind: 'changed' }
  : value.startsWith('c:') ? { kind: 'changed', base: value.slice(2) } : value.startsWith('p:') ? { kind: 'path', path: value.slice(2) }
  : { kind: 'feature', id: value.slice(2) };
// CLI scope options, and the part of a scope the workbench opens on, as in host-scope.ts.
export const scopeArgs = value => value.kind === 'feature' ? ['--feature', value.id] : value.kind === 'path' ? ['--path', value.path]
  : value.kind === 'changed' ? ['--changed', ...(value.base ? ['--base', value.base] : [])] : [];
export const workbenchScope = value => value?.kind === 'feature' || value?.kind === 'changed' ? value : { kind: 'all' };
