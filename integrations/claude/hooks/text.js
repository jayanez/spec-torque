// Pane text. The pane runs the CLI instead of importing the engine, so it keeps its own copy of
// the shared presentation helpers (src/core/presentation.ts); tests/parity.test.ts checks both agree.
export const DISCLAIMER = 'Heuristic evidence, not a correctness certificate.';
export const ALL = 'All documents';
export const CHANGED = 'Changed on this branch';

export const titleLine = (version, name) => 'SpecTorque' + (version ? ' ' + version : '') + (name ? ' · ' + name : '');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
export const scoreText = a => a.summary.score === null ? 'Incomplete assessment' : a.summary.score + '/' + a.summary.maximum + ' (highest reachable ' + a.summary.reachable + ')';
export const summaryLine = a => [scoreText(a), count(a.findings.length, 'finding', 'findings'),
  count(a.decisions.length, 'open decision', 'open decisions'), 'engine ' + a.engineVersion].join(' · ');
export const dimensionsLine = a => a.dimensions.map(d => d.id + ' ' + (d.score === null ? '—' : d.score + '/3')).join('   ');
export function findingCard(a, index) {
  const finding = a.findings[index];
  if (!finding) return [];
  const evidence = finding.evidence[0];
  return [
    'Finding ' + (index + 1) + ' of ' + a.findings.length + ' · ' + finding.practiceId + ' · ' + finding.severity,
    ...(evidence ? [evidence.path + ':' + evidence.line] : []),
    finding.message,
    ...(evidence ? ['Evidence: «' + evidence.text + '»'] : []),
    'Fix: ' + finding.suggestion,
  ];
}
export const featureLabel = feature => (feature.layout ? '' : 'Other · ') + feature.id;
export const scopeLabel = value => !value ? 'not selected' : value.kind === 'all' ? ALL : value.kind === 'feature' ? value.id
  : value.kind === 'path' ? 'Folder · ' + value.path : CHANGED + (value.base ? ' (vs ' + value.base + ')' : '');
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
export const replacementLabel = line => 'Proposed replacement for line ' + line;
export const currentLine = (line, text) => 'Current line ' + line + ': ' + text;
// Finding filter: values 'all', 'p:<practice>', 's:<severity>' or 'f:<path>', as in presentation.ts.
export const findingFilterLabel = (shown, total) => 'Filter findings (' + shown + ' of ' + total + ')';
export function findingFilters(a) {
  const byName = (x, y) => x < y ? -1 : x > y ? 1 : 0;
  const counts = (key, order = byName) => {
    const seen = new Map();
    for (const f of a.findings) { const k = key(f); if (k !== undefined) seen.set(k, (seen.get(k) ?? 0) + 1); }
    return [...seen].sort(([x], [y]) => order(x, y));
  };
  const rank = severity => ['error', 'warning', 'info'].indexOf(severity);
  return [
    { value: 'all', label: 'All findings (' + a.findings.length + ')' },
    ...counts(f => f.practiceId).map(([practice, n]) => ({ value: 'p:' + practice, label: 'Practice ' + practice + ' (' + n + ')' })),
    ...counts(f => f.severity, (x, y) => rank(x) - rank(y)).map(([severity, n]) => ({ value: 's:' + severity, label: 'Severity ' + severity + ' (' + n + ')' })),
    ...counts(f => f.evidence[0]?.path).map(([path, n]) => ({ value: 'f:' + path, label: 'File ' + path + ' (' + n + ')' })),
  ];
}
export function findingMatches(finding, filter) {
  const value = filter.slice(2);
  return filter.startsWith('p:') ? finding.practiceId === value : filter.startsWith('s:') ? finding.severity === value
    : filter.startsWith('f:') ? finding.evidence[0]?.path === value : true;
}
export function workbenchUrl(url) {
  const parsed = new URL(url);
  if (parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') parsed.hostname = 'localhost';
  return parsed.toString();
}
export const workbenchLine = (url, opensOn) => 'Workbench: ' + workbenchUrl(url) + (opensOn ? ' — opens on ' + opensOn : '');
