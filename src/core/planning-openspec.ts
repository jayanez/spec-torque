import type { Artifact } from './types.js';
import { issue, lineOf, type Unit } from './planning.js';
import { errorLine, FormatError, object, parseYaml } from './planning-format.js';

export const localSchema = /(?:^|\/)openspec\/schemas\/[\w-]+\/schema\.yaml$/;
const changeFolder = /(?:^|\/)openspec\/changes\/[^/]+\//;
/**
 * A Markdown document inside an OpenSpec change folder. The folder match is bounded by `/`, and the suffix is checked
 * without a regex, so a hostile path cannot make the test polynomial (CodeQL js/polynomial-redos).
 */
export function isChangeDocument(path: string): boolean {
  const folder = changeFolder.exec(path);
  return !!folder && path.endsWith('.md') && path.length - (folder.index + folder[0].length) > 3;
}
/** The project-local schema file a change's `.openspec.yaml` names. */
export const schemaPath = (config: string, schema: string) =>
  config.replace(/changes\/[^/]+\/\.openspec\.yaml$/, 'schemas/' + schema + '/schema.yaml');

const key = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,100}$/.test(x);
/**
 * The project-local schema a change's `.openspec.yaml` names, or undefined when the metadata cannot be read or names
 * no valid schema key; the reader reports those cases itself.
 */
export function changeSchemaPath(config: Pick<Artifact, 'path' | 'content'>) {
  try {
    const meta = parseYaml(config.content);
    return object(meta) && key(meta.schema) ? schemaPath(config.path, meta.schema) : undefined;
  } catch {
    return undefined;
  }
}
type Rule = { id: string; generates: string; requires: string[] };
const standard: Rule[] = [
  { id: 'proposal', generates: 'proposal.md', requires: [] },
  { id: 'specs', generates: 'specs/**/*.md', requires: ['proposal'] },
  { id: 'design', generates: 'design.md', requires: ['proposal'] },
  { id: 'tasks', generates: 'tasks.md', requires: ['specs', 'design'] },
];
/** The line that declares a rule's `id` in a schema, so evidence points at the rule itself. */
const ruleLine = (schema: Artifact, id: string) =>
  lineOf(schema.content, new RegExp('(?:^|[\\s{,-])id\\s*:\\s*["\']?' + id + '(?=["\'\\s,}]|$)'));

// Only match indexed paths. A schema cannot request arbitrary filesystem reads.
function rules(schema: Artifact, name: string): Rule[] {
  const data = parseYaml(schema.content);
  if (
    !object(data) ||
    data.name !== name ||
    data.version !== 1 ||
    !Array.isArray(data.artifacts) ||
    !data.artifacts.length ||
    data.artifacts.length > 100
  )
    throw new FormatError(1);
  const ids = new Set<string>();
  const entries: Rule[] = data.artifacts.map((r: unknown) => {
    if (
      !object(r) ||
      !key(r.id) ||
      ids.has(r.id) ||
      typeof r.generates !== 'string' ||
      !/^(?:[\w-]+\/)*(?:[\w.-]+\.md|(?:\*\*\/)?\*\.md)$/.test(r.generates) ||
      !Array.isArray(r.requires) ||
      r.requires.length > 100 ||
      !r.requires.every(key)
    )
      throw new FormatError(object(r) && key(r.id) ? ruleLine(schema, r.id) : 1);
    ids.add(r.id);
    return { id: r.id, generates: r.generates, requires: r.requires };
  });
  const validated = new Set<string>();
  for (let i = 0; i < entries.length; i++)
    for (const r of entries) if (r.requires.every((id) => validated.has(id))) validated.add(r.id);
  const cyclic = entries.find((r) => !validated.has(r.id));
  if (cyclic) throw new FormatError(ruleLine(schema, cyclic.id));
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
  const at = { path: config.path, line: lineOf(config.content, /^schema\s*:/) };
  // The metadata decides readiness, so a change to it is a change to the unit.
  if (!u.evidence.some((e) => e.path === config.path)) u.evidence.push({ path: config.path, line: 1 });
  if (!key(meta.schema)) {
    issue(u, 'custom-schema', at);
    return;
  }
  const path = schemaPath(config.path, meta.schema);
  const schema = files.find((a) => a.path === path);
  let entries: Rule[];
  if (schema) {
    u.evidence.push({ path, line: 1 });
    try {
      entries = rules(schema, meta.schema);
    } catch (e) {
      issue(u, 'custom-schema', { path, line: errorLine(e) });
      return;
    }
  } else if (meta.schema === 'spec-driven') entries = standard;
  else {
    issue(u, 'custom-schema', at);
    return;
  }
  const docs = files.filter((a) => a.path.startsWith(u.id + '/') && isChangeDocument(a.path));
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
    // A present document is cited as a whole; an absent one by the rule that asks for it.
    const source = found ? { path: found.path, line: 1 } : schema ? { path, line: ruleLine(schema, rule.id) } : at;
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
