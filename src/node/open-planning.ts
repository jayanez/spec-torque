import { parse } from 'yaml';
import type { Artifact } from '../core/types.js';
import { issue, type Unit } from '../core/planning.js';

export const localSchema = /(?:^|\/)openspec\/schemas\/[\w-]+\/schema\.yaml$/;
export const changeDocument = /(?:^|\/)openspec\/changes\/[^/]+\/.+\.md$/;

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const key = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,100}$/.test(x);
type Rule = { id: string; generates: string; requires: string[] };
const standard: Rule[] = [
  { id: 'proposal', generates: 'proposal.md', requires: [] },
  { id: 'specs', generates: 'specs/**/*.md', requires: ['proposal'] },
  { id: 'design', generates: 'design.md', requires: ['proposal'] },
  { id: 'tasks', generates: 'tasks.md', requires: ['specs', 'design'] },
];

// Only match indexed paths. A schema cannot request arbitrary filesystem reads.
function rules(schema: Artifact, name: string): Rule[] {
  const data: unknown = parse(schema.content, { maxAliasCount: 0, logLevel: 'silent', prettyErrors: false });
  if (
    !obj(data) ||
    data.name !== name ||
    data.version !== 1 ||
    !Array.isArray(data.artifacts) ||
    !data.artifacts.length ||
    data.artifacts.length > 100
  )
    throw Error();
  const ids = new Set<string>();
  const entries: Rule[] = data.artifacts.map((r: unknown) => {
    if (
      !obj(r) ||
      !key(r.id) ||
      ids.has(r.id) ||
      typeof r.generates !== 'string' ||
      !/^(?:[\w-]+\/)*(?:[\w.-]+\.md|(?:\*\*\/)?\*\.md)$/.test(r.generates) ||
      !Array.isArray(r.requires) ||
      r.requires.length > 100 ||
      !r.requires.every(key)
    )
      throw Error();
    ids.add(r.id);
    return { id: r.id, generates: r.generates, requires: r.requires };
  });
  const validated = new Set<string>();
  for (let i = 0; i < entries.length; i++)
    for (const r of entries) if (r.requires.every((id) => validated.has(id))) validated.add(r.id);
  if (validated.size !== entries.length) throw Error();
  return entries;
}
function matches(pattern: string, path: string) {
  if (!pattern.includes('*')) return pattern === path;
  const prefix = pattern.slice(0, pattern.indexOf('*'));
  return (
    path.startsWith(prefix) && path.endsWith('.md') && (pattern.includes('**/') || !path.slice(prefix.length).includes('/'))
  );
}
export function inspectChange(u: Unit, meta: Record<string, unknown>, config: Artifact, files: Artifact[]) {
  const at = { path: config.path, line: 1 };
  if (!key(meta.schema)) {
    issue(u, 'custom-schema', at);
    return;
  }
  const path = config.path.replace(/changes\/[^/]+\/\.openspec\.yaml$/, 'schemas/' + meta.schema + '/schema.yaml');
  const schema = files.find((a) => a.path === path);
  let entries: Rule[];
  if (schema) {
    u.evidence.push({ path, line: 1 });
    try {
      entries = rules(schema, meta.schema);
    } catch {
      issue(u, 'custom-schema', { path, line: 1 });
      return;
    }
  } else if (meta.schema === 'spec-driven') entries = standard;
  else {
    issue(u, 'custom-schema', at);
    return;
  }
  const docs = files.filter((a) => a.path.startsWith(u.id + '/') && changeDocument.test(a.path));
  const present = new Map<string, Artifact>();
  for (const rule of entries) {
    const found = docs.find((a) => matches(rule.generates, a.path.slice(u.id.length + 1)));
    if (found) present.set(rule.id, found);
  }
  const skipped = (id: string) => meta.skip_specs === true && id === 'specs' && meta.schema === 'spec-driven';
  const cited = new Set<string>();
  u.artifacts = entries.map((rule) => {
    const found = present.get(rule.id);
    const missing = rule.requires.filter((id) => !present.has(id) && !skipped(id));
    const status = skipped(rule.id) ? 'skipped' : found ? 'done' : missing.length ? 'blocked' : 'ready';
    const source = found ? { path: found.path, line: 1 } : schema ? { path, line: 1 } : at;
    if (found && status === 'done') {
      if (cited.has(found.path)) issue(u, 'shared-artifact', source);
      cited.add(found.path);
    }
    if (!found && status !== 'skipped') {
      u.links.push({ ...source, kind: 'artifact', target: u.id + '/' + rule.generates });
      issue(u, 'not-observed', source);
    }
    return { ...source, id: rule.id, status, requires: rule.requires, missing };
  });
}
