import { inspectChange, localSchema, changeDocument } from './open-planning.js';
import { analyze } from '../core/analyze.js';
import { isSpecCandidate } from '../core/artifacts.js';
import { parse as yaml } from 'yaml';
import { parse as toml } from 'smol-toml';
import { addDecisions, inventory, issue, planningReport, references, unit, type Unit, type View } from '../core/planning.js';
import type { Artifact } from '../core/types.js';
import { indexWorkspace, pathsChangedSince } from './scope.js';
import { readChanges, readScope } from './workspace.js';

const tickets = /(?:^|\/)(?:program|initiative|epic)-[^/]+\/tickets\/tickets\.toml$/;
function extra(p: string) {
  return (
    tickets.test(p) ||
    localSchema.test(p) ||
    changeDocument.test(p) ||
    /(?:^|\/)(?:roadmap\.md|\.spec\/(?:upstream|downstream)\.md|kitty-specs\/[^/]+\/status\.(?:events\.jsonl|json)|openspec\/changes\/[^/]+\/\.openspec\.yaml|_bmad-output\/implementation-artifacts\/sprint-status\.yaml|\.kiro\/specs\/[^/]+\/(?:bugfix|behavior)\.md)$/i.test(
      p,
    ) ||
    /\/tickets\/(?:story|spike|bug)-[^/]+\.md$/.test(p)
  );
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const parseYaml = (s: string): unknown => yaml(s, { maxAliasCount: 0, logLevel: 'silent', prettyErrors: false });
type Units = Map<string, Unit>;
function invalid(map: Units, a: Artifact, code = 'invalid', line = 1) {
  const s = { path: a.path, line };
  const u = map.get(a.path) ?? unit(a.path, a.framework, s);
  issue(u, code, s);
  map.set(a.path, u);
}
function ticketTree(a: Artifact, map: Units, aliases: Map<string, string>) {
  const path = a.path;
  const data = toml(a.content, { maxDepth: 32 });
  const parent = path.slice(0, -'/tickets/tickets.toml'.length);
  if (data.schema !== undefined && data.schema !== 1) throw Error();
  const headers = [...a.content.matchAll(/^[ \t]*\[\[(entry|initiative|epic)\]\]/gm)];
  if (!headers.length) throw Error();
  const staged: Unit[] = [];
  for (const kind of ['initiative', 'epic', 'entry']) {
    const rows = data[kind] ?? [];
    if (!Array.isArray(rows)) throw Error();
    const lines = a.content.split('\n').flatMap((l, i) => (l.trim().startsWith('[[' + kind + ']]') ? [i + 1] : []));
    if (lines.length !== rows.length) throw Error();
    const ids = new Map<string, string>();
    for (const row of rows) {
      if (!object(row) || !Number.isSafeInteger(row.id) || ids.has(String(row.id))) throw Error();
      const slug = String(row.slug);
      if (kind !== 'entry' && (!slug.startsWith(kind + '-') || slug.includes('/'))) throw Error();
      ids.set(String(row.id), kind === 'entry' ? parent + '#' + row.id : parent + '/tickets/' + slug);
    }
    for (const [i, row] of rows.entries()) {
      if (!object(row)) throw Error();
      const s = { path, line: lines[i] };
      const u = unit(ids.get(String(row.id))!, 'bmad', s);
      if (kind === 'epic') aliases.set(parent + '#' + row.id, u.id);
      u.parent = parent;
      u.order = i + 1;
      u.title = String(row.title ?? u.id);
      u.human = row.hitl === true || row.plan_checkpoint === true || row.done_checkpoint === true;
      if (row.unknown) issue(u, 'question', s);
      if (typeof row.status === 'string') u.states.push({ ...s, value: row.status });
      if (row.after !== undefined && !Array.isArray(row.after)) throw Error();
      u.explicitDependencies = Array.isArray(row.after);
      for (const ref of row.after ?? []) {
        const key = String(object(ref) ? ref[kind] : ref);
        const target =
          ids.get(key) ?? (key.startsWith('epic-') ? parent.replace(/\/epic-[^/]+$/, '') + '/' + key : parent + '#' + key);
        u.links.push({ ...s, kind: 'requires', target });
      }
      for (const ref of references(row.covers)) u.links.push({ ...s, kind: 'covers', target: ref });
      staged.push(u);
    }
  }
  for (const u of staged) {
    if (map.has(u.id)) issue(map.get(u.id)!, 'duplicate', u.evidence[0]);
    else map.set(u.id, u);
  }
}
function events(a: Artifact, map: Units) {
  const latest = new Map<string, { time: number; event: string; lane: string; line: number }>();
  const seen = new Set<string>();
  for (const [i, line] of a.content.split('\n').entries()) {
    if (!line.trim()) continue;
    try {
      const row: unknown = JSON.parse(line);
      if (object(row) && row.kind === 'annotation' && object(row.delta)) continue;
      if (
        !object(row) ||
        typeof row.wp_id !== 'string' ||
        !/^WP\d+$/.test(row.wp_id) ||
        typeof row.at !== 'string' ||
        typeof row.event_id !== 'string' ||
        typeof row.to_lane !== 'string' ||
        !Number.isFinite(Date.parse(row.at)) ||
        seen.has(row.event_id)
      )
        throw Error();
      seen.add(row.event_id);
      const time = Date.parse(row.at),
        previous = latest.get(row.wp_id);
      if (!previous || time > previous.time || (time === previous.time && row.event_id > previous.event))
        latest.set(row.wp_id, { time, event: row.event_id, lane: row.to_lane, line: i + 1 });
    } catch {
      invalid(map, a, 'invalid', i + 1);
      return;
    }
  }
  for (const [wp, e] of latest) {
    const id = a.featureId + '#' + wp;
    const s = { path: a.path, line: e.line };
    const u = map.get(id) ?? unit(id, 'spec-kitty', s);
    if (!map.has(id)) issue(u, 'missing-definition', s);
    u.parent = a.featureId;
    u.states.push({ ...s, value: e.lane });
    map.set(id, u);
  }
}
export function nativeInventory(files: Artifact[]) {
  const active = files.filter(
    (a) => !a.archived && a.role !== 'instructions' && !/(?:^|\/)openspec\/schemas\/[^/]+\/templates\//.test(a.path),
  );
  const map = inventory(active.filter((a) => !a.path.match(/\/tickets\/(?:story|bug|spike)-[^/]+\.md$/)));
  const aliases = new Map<string, string>();
  active.sort((a, b) => Number(a.path.endsWith('/status.json')) - Number(b.path.endsWith('/status.json')));
  for (const a of active) {
    try {
      if (tickets.test(a.path)) ticketTree(a, map, aliases);
      else if (a.framework === 'spec-kitty' && /\/tasks\/WP\d+/.test(a.path) && a.content.startsWith('---')) {
        const fm = parseYaml(a.content.split(/^---\s*$/m)[1]);
        const wp = a.path.match(/\/tasks\/(WP\d+)/)?.[1];
        const u = map.get(a.featureId + '#' + wp);
        if (!u || !object(fm)) throw Error();
        if (fm.work_package_id && fm.work_package_id !== wp) issue(u, 'drift', { path: a.path, line: 1 });
        if (typeof fm.title === 'string') u.title = fm.title;
        if (Array.isArray(fm.dependencies)) {
          u.explicitDependencies = true;
          u.links = u.links.filter((l) => l.kind !== 'requires');
          const line = a.content.split('\n').findIndex((l) => l.startsWith('dependencies:')) + 1 || 1;
          for (const ref of references(fm.dependencies))
            u.links.push({ path: a.path, line, kind: 'requires', target: a.featureId + '#' + ref });
        }
      } else if (a.path.endsWith('/status.events.jsonl')) events(a, map);
      else if (a.path.endsWith('sprint-status.yaml')) invalid(map, a, 'legacy-bmad');
      else if (a.path.endsWith('/status.json')) {
        const snapshot: unknown = JSON.parse(a.content);
        if (!object(snapshot) || !object(snapshot.work_packages)) throw Error();
        for (const [id, value] of Object.entries(snapshot.work_packages)) {
          const u = map.get(a.featureId + '#' + id);
          const lane = object(value) ? value.lane : value;
          if (!u?.states.length) invalid(map, a, 'snapshot-only');
          else if (u.states[0].value !== lane) issue(u, 'drift', { path: a.path, line: 1 });
        }
      } else if (a.path.endsWith('/.openspec.yaml')) {
        const meta = parseYaml(a.content);
        if (!object(meta)) throw Error();
        const s = { path: a.path, line: 1 },
          u = map.get(a.featureId) ?? unit(a.featureId, 'openspec', s);
        map.set(u.id, u);
        inspectChange(u, meta, a, active);
      }
    } catch {
      invalid(map, a);
    }
  }
  for (const a of active) {
    const match = a.path.match(/\/tickets\/(?:story|bug|spike)-[^/]+\.md$/);
    if (!match || !a.content.startsWith('---')) continue;
    try {
      const fm = parseYaml(a.content.split(/^---\s*$/m)[1]);
      if (!object(fm) || fm.id === undefined) throw Error();
      const id = a.path.slice(0, match.index) + '#' + fm.id;
      const s = { path: a.path, line: 1 };
      const u = map.get(id);
      if (!u) {
        invalid(map, a, 'unresolved');
        continue;
      }
      u.evidence.push(s);
      if (typeof fm.status === 'string')
        u.states.push({
          path: a.path,
          line: a.content.split('\n').findIndex((line) => /^status:/.test(line)) + 1 || 1,
          value: fm.status,
        });
      if (typeof fm.hitl === 'boolean' && fm.hitl !== u.human && u.human === false) issue(u, 'drift', s);
      if (typeof fm.refined === 'boolean') u.refined = fm.refined;
      if (fm.hitl === true) u.human = true;
      if (fm.unknown) issue(u, 'question', s);
      if (fm.after !== undefined) {
        const expected = references(fm.after)
          .map((v) => u.parent + '#' + v)
          .sort();
        const listed = u.links
          .filter((e) => e.kind === 'requires')
          .map((e) => e.target)
          .sort();
        if (JSON.stringify(expected) !== JSON.stringify(listed)) issue(u, 'drift', s);
      }
    } catch {
      invalid(map, a);
    }
  }
  // Ticket numbers are local to the initiative. Resolve cross-epic references
  // only after every index has been read, regardless of filesystem ordering.
  for (const u of map.values())
    if (u.framework === 'bmad' && u.parent) {
      for (const e of u.links) {
        if (e.kind !== 'requires') continue;
        const match = e.target.match(/^(.*)\/tickets\/epic-[^/]+#(\d+)\.(\d+)$/);
        if (!match) continue;
        const sibling = aliases.get(match[1] + '#' + match[2]);
        if (sibling) e.target = sibling + '#' + match[3];
      }
    }
  return map;
}

export async function readPlanning(
  root: string,
  view: View,
  options: { issues?: boolean; base?: string; feature?: string; paths?: string[]; changed?: boolean } = {},
) {
  if (view !== 'impact' && options.base !== undefined && !options.changed) throw Error('A base revision requires changed.');
  if (view === 'impact' && (!options.base || options.changed))
    throw Error('impact requires --base <revision> without --changed.');
  const index = await indexWorkspace(root, null, (p) => extra(p) || Boolean(options.issues && p === 'issues.json'));
  let snapshot: Artifact | undefined;
  if (options.issues) {
    if (!index.entries.some((e) => e.path === 'issues.json'))
      throw Error('Expected a local, indexed issues.json at the project root.');
    snapshot = (await readScope(index, { paths: ['issues.json'], outside: false })).artifacts[0];
    index.entries = index.entries.filter((e) => e.path !== 'issues.json');
  }
  index.entries = index.entries.filter(
    (e) => !e.archived && e.role !== 'instructions' && !/(?:^|\/)openspec\/schemas\/[^/]+\/templates\//.test(e.path),
  );
  const { artifacts } = await readScope(index, {
    ...options,
    base: options.changed ? options.base : undefined,
    outside: false,
  });
  // A scoped change may reference its project-local schema outside the change folder.
  const allowed = new Set(index.entries.filter((e) => localSchema.test(e.path)).map((e) => e.path));
  const additional = new Set<string>();
  for (const a of artifacts.filter((a) => a.path.endsWith('/.openspec.yaml'))) {
    try {
      const meta = parseYaml(a.content);
      if (!object(meta) || typeof meta.schema !== 'string' || !/^[-\w]+$/.test(meta.schema)) continue;
      const path = a.path.replace(/changes\/[^/]+\/\.openspec\.yaml$/, 'schemas/' + meta.schema + '/schema.yaml');
      if (allowed.has(path) && !artifacts.some((f) => f.path === path)) additional.add(path);
    } catch {
      /* The format reader reports malformed metadata. */
    }
  }
  if (additional.size) {
    if (additional.size + artifacts.length > 500) throw Error('Planning scope too large.');
    artifacts.push(...(await readScope(index, { paths: [...additional], outside: false })).artifacts);
  }
  const changes =
    view === 'impact' ? await readChanges(await indexWorkspace(root), { ...options, base: options.base! }) : undefined;
  if (artifacts.reduce((n, a) => n + a.content.length, 0) > 16_000_000) throw Error('Planning scope too large.');
  const units = nativeInventory(artifacts);
  if (snapshot) {
    const data: unknown = JSON.parse(snapshot.content);
    const entries = new Map<number, 'open' | 'closed'>();
    if (!Array.isArray(data)) throw Error('Expected a JSON array of issues.');
    for (const row of data) {
      if (
        !object(row) ||
        typeof row.number !== 'number' ||
        !Number.isSafeInteger(row.number) ||
        row.number < 1 ||
        entries.has(row.number) ||
        typeof row.state !== 'string' ||
        !/^(open|closed)$/i.test(row.state)
      )
        throw Error('Expected unique issue numbers and open/closed states.');
      entries.set(row.number, row.state.toLowerCase() === 'open' ? 'open' : 'closed');
    }
    for (const u of units.values())
      for (const ref of u.trackers ?? []) {
        ref.snapshot = { path: snapshot.path, line: 1 };
        ref.state = entries.get(ref.number);
      }
  }
  const documents = artifacts.filter((a) => isSpecCandidate(a.path, true, index));
  if (documents.length) {
    const { decisions } = await analyze({ name: index.name, artifacts: documents, decisions: index.decisions });
    addDecisions(units, decisions);
  }
  const changedPaths = changes ? new Set(await pathsChangedSince(index.root, changes.base.commit)) : undefined;
  return { ...planningReport(units, view, changes, changedPaths), scope: options };
}
