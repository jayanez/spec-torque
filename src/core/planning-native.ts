import type { Artifact, ArtifactSet, ChangeReport, PlanningView, StatusReportV1 } from './types.js';
import { analyze } from './analyze.js';
import { byCodePoint } from './artifacts.js';
import {
  addDecisions,
  checkScopeSize,
  invalid,
  isPlanningFile,
  issue,
  lineOf,
  linkRoadmap,
  markdownUnits,
  normalizeState,
  planningReportWithActions,
  references,
  recordRefinement,
  unit,
  workPackage,
  type ActionSources,
  type Unit,
} from './planning.js';
import { changeDocument, inspectChange, localSchema } from './planning-openspec.js';
import { errorLine, FormatError, frontMatter, frontMatterKeys, jsonLines, object, parseJson, parseToml, parseYaml } from './planning-format.js';

/** Native planning formats read beside Markdown: BMAD tickets, Spec Kitty events and snapshots, OpenSpec metadata. */
const tickets = /(?:^|\/)(?:program|initiative|epic)-[^/]+\/tickets\/tickets\.toml$/;
const story = /\/tickets\/(?:story|bug|spike)-[^/]+\.md$/;
/** Planning files that are not specification documents but are indexed for planning reads. */
export function isPlanningExtraPath(p: string) {
  return (
    tickets.test(p) ||
    localSchema.test(p) ||
    changeDocument.test(p) ||
    /(?:^|\/)(?:roadmap\.md|\.spec\/(?:upstream|downstream)\.md|kitty-specs\/[^/]+\/status\.(?:events\.jsonl|json)|openspec\/changes\/[^/]+\/\.openspec\.yaml|_bmad-output\/implementation-artifacts\/sprint-status\.yaml|\.kiro\/specs\/[^/]+\/(?:bugfix|behavior)\.md)$/i.test(
      p,
    ) ||
    story.test(p)
  );
}

type Units = Map<string, Unit>;

/** BMAD `after` values name entries of the same epic, other epics (`epic-x`) or cross-epic tickets (`1.2`). */
const afterTarget = (parent: string, key: string, ids?: Map<string, string>) =>
  ids?.get(key) ?? (key.startsWith('epic-') ? parent.replace(/\/epic-[^/]+$/, '') + '/' + key : parent + '#' + key);
/**
 * The lines of each TOML array-of-tables header (`[[entry]]`, `[[ "entry" ]]`), outside multi-line strings, so the
 * evidence of each row is its own header.
 */
function headerLines(content: string) {
  const found = new Map<string, number[]>();
  let open: string | null = null;
  for (const [i, line] of content.split('\n').entries()) {
    const kind = open ? null : /^[ \t]*\[\[[ \t]*(["']?)(entry|initiative|epic)\1[ \t]*\]\]/.exec(line)?.[2];
    if (kind) found.set(kind, [...(found.get(kind) ?? []), i + 1]);
    for (const quote of line.match(/"""|'''/g) ?? []) open = open === null ? quote : open === quote ? null : open;
  }
  return found;
}

function ticketTree(a: Artifact, map: Units, aliases: Map<string, string>) {
  const path = a.path;
  const data = parseToml(a.content);
  const parent = path.slice(0, -'/tickets/tickets.toml'.length);
  if (data.schema !== undefined && data.schema !== 1) throw new FormatError(lineOf(a.content, /^\s*schema\s*=/));
  const headers = headerLines(a.content);
  if (!headers.size) throw new FormatError(1);
  const staged: Unit[] = [];
  for (const kind of ['initiative', 'epic', 'entry']) {
    const rows = data[kind] ?? [];
    if (!Array.isArray(rows)) throw new FormatError(1);
    const lines = headers.get(kind) ?? [];
    if (lines.length !== rows.length) throw new FormatError(lines[rows.length] ?? 1);
    const ids = new Map<string, string>();
    for (const [i, row] of rows.entries()) {
      if (!object(row) || !Number.isSafeInteger(row.id) || ids.has(String(row.id))) throw new FormatError(lines[i]);
      const slug = String(row.slug);
      if (kind !== 'entry' && (!slug.startsWith(kind + '-') || slug.includes('/'))) throw new FormatError(lines[i]);
      ids.set(String(row.id), kind === 'entry' ? parent + '#' + row.id : parent + '/tickets/' + slug);
    }
    for (const [i, row] of rows.entries()) {
      if (!object(row)) throw new FormatError(lines[i]);
      const s = { path, line: lines[i] };
      const u = unit(ids.get(String(row.id))!, 'bmad', s);
      if (kind === 'epic') aliases.set(parent + '#' + row.id, u.id);
      u.parent = parent;
      u.order = i + 1;
      u.title = String(row.title ?? u.id);
      u.human = row.hitl === true || row.plan_checkpoint === true || row.done_checkpoint === true;
      if (row.unknown) issue(u, 'question', s);
      if (typeof row.status === 'string') u.states.push({ ...s, value: row.status });
      if (row.after !== undefined && !Array.isArray(row.after)) throw new FormatError(lines[i]);
      u.explicitDependencies = Array.isArray(row.after);
      for (const ref of row.after ?? [])
        u.links.push({ ...s, kind: 'requires', target: afterTarget(parent, String(object(ref) ? ref[kind] : ref), ids) });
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
      // Without the log no lane is known: every work package of the feature carries the problem, not only the log.
      invalid(map, a, 'invalid', i + 1);
      for (const u of map.values())
        if (u.parent === a.featureId && u.id.startsWith(a.featureId + '#')) issue(u, 'invalid', { path: a.path, line: i + 1 });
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

function workPackageFrontMatter(a: Artifact, map: Units, wp: string) {
  const fm = frontMatter(a.content);
  const u = map.get(a.featureId + '#' + wp);
  if (!u || !object(fm)) throw new FormatError(1);
  const keyLine = frontMatterKeys(a.content);
  if (fm.work_package_id && String(fm.work_package_id).toUpperCase() !== wp)
    issue(u, 'drift', { path: a.path, line: keyLine('work_package_id') });
  if (typeof fm.title === 'string') u.title = fm.title;
  if (Array.isArray(fm.dependencies)) {
    u.explicitDependencies = true;
    u.links = u.links.filter((l) => l.kind !== 'requires');
    const line = keyLine('dependencies');
    for (const ref of references(fm.dependencies))
      u.links.push({
        path: a.path,
        line,
        kind: 'requires',
        target: a.featureId + '#' + (/^WP\d+$/i.test(ref) ? ref.toUpperCase() : ref),
      });
  }
}

function snapshot(a: Artifact, map: Units) {
  const data = parseJson(a.content);
  const lines = jsonLines(a.content);
  if (!object(data) || !object(data.work_packages)) throw new FormatError(lines.get('work_packages') ?? 1);
  for (const [id, value] of Object.entries(data.work_packages)) {
    const u = map.get(a.featureId + '#' + id);
    const lane = object(value) ? value.lane : value;
    const line = lines.get('work_packages/' + id) ?? 1;
    if (!u?.states.length) invalid(map, a, 'snapshot-only', line);
    else if (normalizeState(u.states[0].value) !== normalizeState(String(lane))) issue(u, 'drift', { path: a.path, line });
  }
}

function storyFrontMatter(a: Artifact, map: Units, at: number, stories: Set<string>) {
  const fm = frontMatter(a.content);
  if (!object(fm) || fm.id === undefined) throw new FormatError(1);
  const id = a.path.slice(0, at) + '#' + fm.id;
  const u = map.get(id);
  const keyLine = frontMatterKeys(a.content);
  if (!u) {
    invalid(map, a, 'unresolved', keyLine('id'));
    return;
  }
  const line = (key: string) => ({ path: a.path, line: keyLine(key) });
  // One story per ticket: a second file is named, never merged, so the result does not depend on file order.
  if (stories.has(id)) {
    issue(u, 'duplicate', line('id'));
    return;
  }
  stories.add(id);
  u.evidence.push({ path: a.path, line: 1 });
  if (typeof fm.status === 'string') u.states.push({ ...line('status'), value: fm.status });
  if (typeof fm.hitl === 'boolean' && fm.hitl !== u.human && u.human === false) issue(u, 'drift', line('hitl'));
  if (typeof fm.refined === 'boolean') recordRefinement(u, fm.refined, line('refined'));
  if (fm.hitl === true) u.human = true;
  if (fm.unknown) issue(u, 'question', line('unknown'));
  if (fm.after !== undefined) {
    // Compare with the index as the index resolved it, so `after: [epic-z]` is no false drift.
    const expected = references(fm.after)
      .map((v) => afterTarget(u.parent ?? '', v))
      .sort();
    const listed = u.links
      .filter((e) => e.kind === 'requires')
      .map((e) => e.target)
      .sort();
    if (JSON.stringify(expected) !== JSON.stringify(listed)) issue(u, 'drift', line('after'));
  }
}

/** Every planning unit of a scope, from Markdown and the native formats, with the same rules in every host. */
export function nativeInventory(files: Artifact[]) {
  checkScopeSize(files);
  // A byte order mark is invisible and occupies no line: dropping it keeps every line number.
  const active = files
    .filter(isPlanningFile)
    .map((a) => (a.content.charCodeAt(0) === 0xfeff ? { ...a, content: a.content.slice(1) } : a));
  const { units: map, roadmapRelative } = markdownUnits(active.filter((a) => !story.test(a.path)));
  const aliases = new Map<string, string>();
  active.sort((a, b) => Number(a.path.endsWith('/status.json')) - Number(b.path.endsWith('/status.json')));
  for (const a of active) {
    const wp = a.framework === 'spec-kitty' && workPackage(a.path);
    try {
      if (tickets.test(a.path)) ticketTree(a, map, aliases);
      else if (wp && a.content.startsWith('---')) workPackageFrontMatter(a, map, wp);
      else if (a.path.endsWith('/status.events.jsonl')) events(a, map);
      else if (a.path.endsWith('sprint-status.yaml')) invalid(map, a, 'legacy-bmad');
      else if (a.path.endsWith('/status.json')) snapshot(a, map);
      else if (a.path.endsWith('/.openspec.yaml')) {
        const meta = parseYaml(a.content);
        if (!object(meta)) throw new FormatError(1);
        const u = map.get(a.featureId) ?? unit(a.featureId, 'openspec', { path: a.path, line: 1 });
        map.set(u.id, u);
        inspectChange(u, meta, a, active);
      }
    } catch (e) {
      // A definition that cannot be read leaves its own unit unverified: its dependencies are unknown, not absent.
      const owner = wp ? map.get(a.featureId + '#' + wp) : a.path.endsWith('/.openspec.yaml') ? map.get(a.featureId) : undefined;
      if (owner) issue(owner, 'invalid', { path: a.path, line: errorLine(e) });
      else invalid(map, a, 'invalid', errorLine(e));
    }
  }
  const stories = new Set<string>();
  for (const a of [...active].sort((x, y) => byCodePoint(x.path, y.path))) {
    const match = story.exec(a.path);
    if (!match || !a.content.startsWith('---')) continue;
    try {
      storyFrontMatter(a, map, match.index, stories);
    } catch (e) {
      invalid(map, a, 'invalid', errorLine(e));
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
  // Roadmap items take over their features last, with everything every reader recorded about them.
  return linkRoadmap(map, roadmapRelative);
}

/**
 * Applies a local issue export (`issues.json`, a JSON array of `{ number, state }` rows) to every tracker reference:
 * each cites the line where its row starts, and an absent row is cited at line 1 with an unknown state. The export may
 * be private, so no error repeats its text.
 */
export function applyIssueSnapshot(units: Map<string, Unit>, snapshot: Pick<Artifact, 'path' | 'content'>) {
  let data: unknown;
  try {
    data = JSON.parse(snapshot.content);
  } catch {
    throw Error('Expected a JSON array of issues.');
  }
  if (!Array.isArray(data)) throw Error('Expected a JSON array of issues.');
  const rows = new Map<number, { state: 'open' | 'closed'; line: number }>();
  const lines = jsonLines(snapshot.content);
  for (const [i, row] of data.entries()) {
    if (
      !object(row) ||
      typeof row.number !== 'number' ||
      !Number.isSafeInteger(row.number) ||
      row.number < 1 ||
      rows.has(row.number) ||
      typeof row.state !== 'string' ||
      !/^(open|closed)$/i.test(row.state)
    )
      throw Error('Expected unique issue numbers and open/closed states.');
    rows.set(row.number, { state: row.state.toLowerCase() === 'open' ? 'open' : 'closed', line: lines.get('#' + i) ?? 1 });
  }
  for (const u of units.values())
    for (const ref of u.trackers ?? []) {
      const row = rows.get(ref.number);
      ref.snapshot = { path: snapshot.path, line: row?.line ?? 1 };
      ref.state = row?.state;
    }
}

/** What one planning read needs beyond its files; every surface fills it the same way. */
export interface PlanningInput {
  /** The set's name and decision configuration, for the decision lines the analysis finds. */
  set: Pick<ArtifactSet, 'name' | 'decisions'>;
  /** The specification documents among the files: decisions are read from these only. */
  isDocument: (a: Artifact) => boolean;
  /** A local issue export to compare tracker references with. */
  snapshot?: Pick<Artifact, 'path' | 'content'>;
  /** For impact: the change report and the paths changed since its base. */
  changes?: ChangeReport;
  changedPaths?: ReadonlySet<string>;
}

/**
 * The one planning pipeline the CLI, MCP, the workbench server and the in-browser workbench run: native readers, the
 * issue export, decision lines, then the report with the sources of each next step.
 */
export async function planningFor(files: Artifact[], view: PlanningView, input: PlanningInput): Promise<{ report: StatusReportV1; actionSources: ActionSources }> {
  const units = nativeInventory(files);
  if (input.snapshot) applyIssueSnapshot(units, input.snapshot);
  const documents = files.filter(input.isDocument);
  if (documents.length) addDecisions(units, (await analyze({ ...input.set, artifacts: documents })).decisions);
  return planningReportWithActions(units, view, input.changes, input.changedPaths);
}
