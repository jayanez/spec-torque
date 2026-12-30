import type {
  Artifact,
  ChangeReport,
  Framework,
  Language,
  PlanningIssue,
  PlanningRelation,
  PlanningSource,
  PlanningUnit,
  PlanningView,
  StatusReportV1,
} from './types.js';
import { byCodePoint, kittyWorkPackage } from './artifacts.js';
import { fenceStep } from './changes.js';
import { trimTrailingSlashes } from './linear-match.js';
import { t, type MessageKey } from './i18n.js';

/** The working unit the readers fill; the report publishes it as `PlanningUnit`, without `refinedAt`. */
export type Unit = PlanningUnit & {
  /** Where `refined` was recorded, which a `refine` next step cites. */
  refinedAt?: PlanningSource;
};

/** The sources each unit's next step cites, by unit ID: workbench data kept outside the versioned report. */
export type ActionSources = Map<string, PlanningSource[]>;
export function recordRefinement(u: Unit, refined: boolean, source: PlanningSource) {
  u.refined = refined;
  u.refinedAt = source;
}

export function unit(id: string, framework: Framework, source: PlanningSource): Unit {
  return { id, title: id, framework, evidence: [source], states: [], tasks: [], links: [], issues: [] };
}
export function issue(u: Unit, code: PlanningIssue, source: PlanningSource) {
  u.issues.push({ code, path: source.path, line: source.line });
}
/** Records a problem with a whole document on the unit named after its path. */
export function invalid(
  units: Map<string, Unit>,
  a: Pick<Artifact, 'path' | 'framework'>,
  code: PlanningIssue = 'invalid',
  line = 1,
) {
  const s = { path: a.path, line };
  const u = units.get(a.path) ?? unit(a.path, a.framework, s);
  issue(u, code, s);
  units.set(a.path, u);
}
/** Documents that can carry planning data: active, not agent instructions and not OpenSpec schema templates. */
export const isPlanningFile = (a: Pick<Artifact, 'path' | 'archived' | 'role'>) =>
  !a.archived && a.role !== 'instructions' && !/(?:^|\/)openspec\/schemas\/[^/]+\/templates\//.test(a.path);

/**
 * One status vocabulary for every check, in English and Spanish. Values are compared after trimming, lowercasing and
 * treating spaces, underscores and hyphens alike, so `In progress`, `in_progress` and `in-progress` are one state.
 */
export const normalizeState = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, '-');
const vocabulary = (...words: string[]) => new Set(words.map(normalizeState));
const STATES = {
  done: vocabulary('done', 'verified', 'completed', 'hecho', 'hecha', 'verificado', 'verificada', 'completado', 'completada'),
  // Unfinished work, including the native lanes before done: Spec Kitty (claimed, doing, for_review, in_review,
  // approved) and BMAD (ready-for-dev, review).
  // Each English word has a Spanish counterpart; accented words are also accepted without the accent.
  active: vocabulary(
    'planned', 'in progress', 'pending', 'backlog', 'claimed', 'doing', 'for review', 'in review', 'review', 'approved',
    'ready for dev', 'planificado', 'planificada', 'en curso', 'en progreso', 'pendiente', 'por hacer', 'asignado',
    'asignada', 'haciendo', 'para revisión', 'para revision', 'en revisión', 'en revision', 'revisión', 'revision',
    'aprobado', 'aprobada', 'listo para desarrollo', 'lista para desarrollo',
  ),
  stopped: vocabulary('blocked', 'bloqueado', 'bloqueada'),
  inactive: vocabulary(
    'dropped', 'cancelled', 'canceled', 'parked', 'deferred', 'superseded', 'undecided', 'needs info',
    'cancelado', 'cancelada', 'aparcado', 'aparcada', 'aplazado', 'aplazada', 'descartado', 'descartada', 'sustituido',
    'sustituida', 'sin decidir', 'necesita información', 'necesita informacion',
  ),
};
type StateClass = keyof typeof STATES;
const CLASSES = Object.keys(STATES) as StateClass[];
/** The class of a recorded state (done, active, stopped, inactive), or its normalized text when no class names it. */
export const stateClass = (value: string): string => {
  const v = normalizeState(value);
  return CLASSES.find((k) => STATES[k].has(v)) ?? v;
};
const inState = (kind: StateClass, value: string) => stateClass(value) === kind;

const headingStart = /^###\s+([\w.-]+)\s+[—–-]/;
const headingStatus = /(?:status|estado):/iy;
const space = /\s/;
const isSpace = (char: string) => space.test(char);
const isTerminator = (char: string) => char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029';
/**
 * A roadmap heading `### ID — Title [status: value]` as `[line, id, title, value]`, or null. The result is the one
 * `/^###\s+([\w.-]+)\s+[—–-]\s+(.+?)\s+\[(?:status|estado):\s*([^\]]+)\]$/i` gives, found without its nested
 * backtracking, which took cubic time on a long run of spaces (pinned against the regex in tests/host-scope-args.test.ts).
 */
export function roadmapHeading(line: string): [string, string, string, string] | null {
  const head = headingStart.exec(line);
  const last = line.length - 1;
  if (!head || line[last] !== ']') return null;
  const start = head[0].length;
  let first = start; // the first character after the dash that is not whitespace
  while (first < line.length && isSpace(line[first])) first++;
  if (first === start) return null;
  // The value holds no `]`, so the status opener lies after the last `]` before the final one.
  const from = Math.max(line.lastIndexOf(']', last - 1) + 1, start);
  const found = (opener: number, titleStart: number, titleEnd: number): [string, string, string, string] | null => {
    headingStatus.lastIndex = opener + 1;
    if (!headingStatus.test(line) || headingStatus.lastIndex >= last) return null;
    const value = line.slice(headingStatus.lastIndex, last);
    let lead = 0;
    while (lead < value.length && isSpace(value[lead])) lead++;
    return [line, head[1], line.slice(titleStart, titleEnd), value.slice(lead === value.length ? -1 : lead)];
  };
  for (let opener = line.indexOf('[', Math.max(from, first + 1)); opener !== -1 && opener < last; opener = line.indexOf('[', opener + 1)) {
    if (!isSpace(line[opener - 1])) continue;
    let end = opener; // the title ends where the whitespace before the opener begins
    while (isSpace(line[end - 1])) end--;
    if (!found(opener, first, end)) continue;
    for (let i = first; i < end; i++) if (isTerminator(line[i])) return fallbackTitle();
    return found(opener, first, end);
  }
  return fallbackTitle();
  // When only whitespace lies between the dash and the opener, the title is a single character of that whitespace.
  function fallbackTitle() {
    if (line[first] !== '[' || from > first) return null;
    for (let title = first - 2; title > start; title--) if (!isTerminator(line[title])) return found(first, title, title + 1);
    return null;
  }
}
const specDirLabel = /^(?:[-*]\s+)?Spec dir:\s*/i;
const lineTerminator = /[\n\r\u2028\u2029]/;
/** The value of a `Spec dir:` line, or null. Same result as `/^(?:[-*]\s+)?Spec dir:\s*(.*)$/i`, which took quadratic time when the value held a lone `\r`. */
export function specDirLine(line: string): [string, string] | null {
  const label = specDirLabel.exec(line);
  if (!label) return null;
  const value = line.slice(label[0].length);
  return lineTerminator.test(value) ? null : [line, value];
}

/** Markdown fields, in English and Spanish. `Dependencies:` is read from front matter only, never from prose. */
const FIELDS: Record<string, 'status' | 'milestone' | 'requires' | 'replaces' | 'replaced-by' | 'upstream' | 'downstream'> = {
  status: 'status',
  estado: 'status',
  'depends on': 'requires',
  'depende de': 'requires',
  supersedes: 'replaces',
  'sustituye a': 'replaces',
  'superseded-by': 'replaced-by',
  'sustituido por': 'replaced-by',
  milestone: 'milestone',
  hito: 'milestone',
  upstream: 'upstream',
  downstream: 'downstream',
};
const fieldPattern = new RegExp('^(?:[-*]\\s+)?(' + Object.keys(FIELDS).join('|') + '):\\s*(.+)$', 'i');
/** The work package a Spec Kitty task file defines (`tasks/WP01-name.md`, `tasks/wp01.md`), by the classifier's rule. */
export const workPackage = (path: string) => kittyWorkPackage.exec(path)?.[1].toUpperCase();
/** The 1-based line of the first line matching `pattern`, or 1 when none does. */
export const lineOf = (content: string, pattern: RegExp) => content.split('\n').findIndex((l) => pattern.test(l)) + 1 || 1;
const MAX_LINE = 16384;
/** The most document text one planning read accepts, in characters; the browser folder import applies it to bytes. */
export const PLANNING_SCOPE_LIMIT = 16_000_000;
/** A planning read over one of its limits. `reason` is the scope cause every surface may translate, as a ScopeError's. */
export class PlanningScopeError extends Error {
  readonly reason = 'limit' as const;
  constructor() { super('Planning scope too large.'); }
}
export function checkScopeSize(artifacts: Pick<Artifact, 'content'>[]) {
  if (artifacts.reduce((sum, a) => sum + a.content.length, 0) > PLANNING_SCOPE_LIMIT) throw new PlanningScopeError();
}
export function references(value: unknown): string[] {
  return (Array.isArray(value) ? value : String(value ?? '').split(/[,;]/))
    .map((v) => String(v).trim())
    .filter((x) => x && !/^(none|ninguna|ninguno|—|-)$/i.test(x));
}
function markdown(a: Artifact, units: Map<string, Unit>, roadmapRelative: Map<string, string>) {
  const { path, framework, featureId } = a;
  const roadmap = /(^|\/)roadmap\.md$/i.test(path);
  const wp = framework === 'spec-kitty' && workPackage(path);
  const id = wp ? featureId + '#' + wp : featureId;
  const at = (line: number) => ({ path, line });
  let current = units.get(id);
  if (!roadmap) {
    if (!current) units.set(id, (current = unit(id, framework, at(1))));
    else current.evidence.push(at(1));
    if (wp) {
      if (current.evidence.length > 1) issue(current, 'duplicate', at(1));
      current.parent = featureId;
    }
  } else current = undefined;
  let phase = '',
    fence: string | null = null,
    comment = false,
    taskSection = false,
    order = 0;
  const lines = a.content.split(/\r?\n/);
  // An unreadable document invalidates its own unit, never the rest of the scope.
  const long = lines.findIndex((l) => l.length > MAX_LINE);
  if (long >= 0) {
    if (current) issue(current, 'invalid', at(long + 1));
    else invalid(units, a, 'invalid', long + 1);
    return;
  }
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    // An HTML comment block is hidden text, like a fence: `<!--` opens it and the line holding `-->` closes it.
    if (comment) {
      comment = !raw.includes('-->');
      continue;
    }
    // Fences inside list items are indented beyond CommonMark's three spaces, so indentation is not required.
    const step = fenceStep(fence, raw);
    fence = step.fence;
    if (step.fenced) continue;
    if (raw.startsWith('<!--')) {
      // `<!-->` and `<!--->` are complete (empty) comments, so the closer may overlap the opener.
      comment = !raw.includes('-->', 2);
      continue;
    }
    const s = at(i + 1);
    if (/^\x60.*\x60$/.test(raw)) continue;
    const line = raw.replaceAll('**', '').replaceAll('\x60', '');
    if (roadmap && /^#{1,3} /.test(line)) {
      const row = roadmapHeading(line);
      current = undefined;
      if (!row) {
        if (line.startsWith('### ')) invalid(units, a, 'unrecognized-roadmap', s.line);
        continue;
      }
      const key = path + '#' + row[1];
      current = units.get(key);
      if (current) {
        issue(current, 'duplicate', s);
        current = undefined;
        continue;
      }
      units.set(key, (current = unit(key, framework, s)));
      current.title = row[2];
      current.states.push({ ...s, value: row[3] });
      current.order = ++order;
    }
    if (roadmap && /^\|\s*\d+\s*\|/.test(line)) {
      invalid(units, a, 'unrecognized-roadmap', s.line);
      current = undefined;
    }
    if (!current) continue;
    if (/^#+ /.test(line)) {
      phase = line.replace(/^#+ /, '');
      taskSection = /^(tasks|tareas|implementation tasks|phase|fase)\b/i.test(phase);
    }
    const box = raw.match(/^(?:[-*+]|\d+\.)\s+\[([ xX~-])\]\s+/);
    if (box && (a.role === 'tasks' || taskSection)) current.tasks.push({ ...s, checked: /x/i.test(box[1]), phase });
    const dir = roadmap ? specDirLine(line) : null;
    if (dir) {
      const folder = specDir(dir[1]);
      // A malformed folder leaves its item unverified rather than silently unlinked.
      if (!folder) issue(current, 'invalid', s);
      else {
        // Every path with a slash is relative to the workspace root, as `Depends on:` paths are.
        current.feature = folder;
        const base = path.replace(/(?:\.specify\/memory\/)?roadmap\.md$/i, '');
        if (base) roadmapRelative.set(current.id, base + folder);
        current.evidence.push(s);
      }
    }
    const tracker = line.match(/^(?:[-*]\s+)?(?:issues?|incidencias?):\s*(.+)$/i);
    if (tracker)
      for (const ref of tracker[1].matchAll(/(?:^|[\s,])#([1-9]\d{0,14})\b/g)) {
        (current.trackers ??= []).push({ ...s, number: Number(ref[1]) });
      }
    const field = line.match(fieldPattern);
    if (!field) continue;
    const kind = FIELDS[field[1].toLowerCase()];
    const value = field[2];
    if (kind === 'status') {
      if (!wp) current.states.push({ ...s, value });
    } else if (kind === 'milestone') current.milestone = value;
    else {
      if (kind === 'requires') current.explicitDependencies = true;
      for (const ref of references(value.replace(/^\[|\]$/g, ''))) {
        const target =
          roadmap && !ref.includes('/')
            ? path + '#' + ref
            : wp && /^WP\d+$/i.test(ref)
              ? featureId + '#' + ref.toUpperCase()
              : ref;
        current.links.push({ ...s, kind, target });
      }
    }
  }
  if (roadmap && !units.has(path) && !order && !lines.some((l) => l.trim() === '## Planned Specs'))
    invalid(units, a, 'unrecognized-roadmap');
}
/**
 * The folder a roadmap `Spec dir:` names, root-relative with `/` separators, or undefined when it is structurally
 * malformed: empty, absolute (`/x`, `C:`), leaving the root (`..`), with an empty, `.` or space-padded segment, or with
 * control or format characters. Any folder name is otherwise accepted; one that names no feature is reported unresolved.
 */
export function specDir(value: string) {
  const folder = trimTrailingSlashes(value
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .replaceAll('\\', '/')
    .replace(/^(?:\.\/)+/, ''));
  if (!folder || /^(?:\/|[a-z]:)/i.test(folder) || /[\p{Cc}\p{Cf}]/u.test(folder)) return undefined;
  return folder.split('/').every((x) => x && x !== '.' && x !== '..' && x === x.trim()) ? folder : undefined;
}

/** Markdown planning units of active planning files, before roadmap items join the features their `Spec dir` names. Callers filter the files and bound the scope. */
export function markdownUnits(artifacts: Artifact[]) {
  const units = new Map<string, Unit>();
  const roadmapRelative = new Map<string, string>();
  for (const a of artifacts)
    if (
      /\.md$/i.test(a.path) &&
      (a.role !== 'context' || /(?:proposal|upstream|downstream|roadmap)\.md$/i.test(a.path))
    )
      markdown(a, units, roadmapRelative);
  return { units, roadmapRelative };
}

/** Markdown planning units with roadmap items joined to their features. */
export function markdownInventory(artifacts: Artifact[]) {
  checkScopeSize(artifacts);
  const { units, roadmapRelative } = markdownUnits(artifacts.filter(isPlanningFile));
  return linkRoadmap(units, roadmapRelative);
}

/**
 * Joins each roadmap item to the feature its `Spec dir` names, once every reader has filled that feature, so its
 * tasks, states, problems and native metadata all count for the item. The feature unit is replaced by the item.
 */
export function linkRoadmap(units: Map<string, Unit>, roadmapRelative: ReadonlyMap<string, string>) {
  const ids = new Map<string, string>();
  for (const u of units.values()) {
    if (!u.feature) continue;
    const target = units.get(u.feature);
    if (!target || ids.has(u.feature)) {
      const alternative = roadmapRelative.get(u.id);
      // A folder that exists only relative to the roadmap is named, not silently used: the root rule holds.
      if (!target && alternative && units.has(alternative)) issue(u, 'ambiguous-path', u.evidence[1]);
      issue(u, ids.has(u.feature) ? 'duplicate' : 'unresolved', u.evidence[1]);
      continue;
    }
    ids.set(u.feature, u.id);
    u.tasks = [...u.tasks, ...target.tasks];
    u.evidence.push(...target.evidence);
    u.states.push(...target.states);
    u.links.push(...target.links);
    u.issues.push(...target.issues);
    u.trackers = [...(u.trackers ?? []), ...(target.trackers ?? [])];
    u.explicitDependencies ||= target.explicitDependencies;
    u.milestone ??= target.milestone;
    if (u.refined === undefined && target.refined !== undefined) {
      u.refined = target.refined;
      u.refinedAt = target.refinedAt;
    }
    u.human ||= target.human;
    u.artifacts ??= target.artifacts;
    units.delete(u.feature);
  }
  for (const u of units.values()) {
    for (const e of u.links) e.target = ids.get(e.target) ?? e.target;
    if (u.parent) u.parent = ids.get(u.parent) ?? u.parent;
  }
  return units;
}

/**
 * A decision belongs to the unit whose evidence in that document starts closest above it, so a decision under one
 * roadmap item is never credited to the next. A decision above every item stays visible on the document itself.
 */
export function addDecisions(map: Map<string, Unit>, decisions: PlanningSource[]) {
  const starts = new Map<string, { line: number; u: Unit }[]>();
  for (const u of map.values())
    for (const s of u.evidence) {
      const list = starts.get(s.path) ?? [];
      list.push({ line: s.line, u });
      starts.set(s.path, list);
    }
  for (const decision of decisions) {
    const list = starts.get(decision.path);
    if (!list) continue;
    let owner: { line: number; u: Unit } | undefined;
    for (const e of list) if (e.line <= decision.line && (!owner || e.line > owner.line)) owner = e;
    if (owner) issue(owner.u, 'decision', decision);
    else invalid(map, { path: decision.path, framework: list[0].u.framework }, 'decision', decision.line);
  }
}

/** The planning report of an inventory: the versioned contract CLI and MCP print. */
export const planningReport = (map: Map<string, Unit>, view: PlanningView, changes?: ChangeReport, changedPaths?: ReadonlySet<string>) =>
  planningReportWithActions(map, view, changes, changedPaths).report;

/** Who points at a unit: dependants through `requires`, `upstream` and `replaces`, and the targets of `downstream`. */
type Reverse = Map<string, { id: string; kind: PlanningRelation; source: PlanningSource }[]>;

/**
 * The report and the sources each next step cites, which the workbench shows beside it. Each step adds the problems
 * the next one reads, so the order matters: unit checks, cycles, unfinished dependencies, then the decisions.
 */
export function planningReportWithActions(
  inventory: Map<string, Unit>,
  view: PlanningView,
  changes?: ChangeReport,
  changedPaths?: ReadonlySet<string>,
): { report: StatusReportV1; actionSources: ActionSources } {
  const { map, units } = workingCopy(inventory);
  const { reverse, complete } = checkUnits(map, units);
  findCycles(map, units, complete);
  propagateUnfinished(map, units, reverse, complete);
  const actionSources: ActionSources = new Map();
  const eligible: { u: Unit; deps: PlanningUnit['links'] }[] = [];
  for (const u of units) {
    const decided = decide(u, map, complete);
    actionSources.set(u.id, decided.sources);
    if (decided.eligible) eligible.push({ u, deps: decided.deps });
  }
  const groups = dependencyLevels(eligible, complete);
  const affected = affectedUnits(units, reverse, changes, changedPaths);
  // The refinement source is reader bookkeeping, not part of the published unit.
  const published = units.map(({ refinedAt: _, ...u }) => u);
  return { report: { schemaVersion: '1.0', view, units: published, groups, affected, changes }, actionSources };
}

/** A copy the report can annotate, with each `replaced-by` mirrored as `replaces`, in a stable order and within limits. */
function workingCopy(inventory: Map<string, Unit>) {
  const map = new Map([...inventory].map(([id, u]) => [id, { ...u, links: [...u.links], issues: [...u.issues] }]));
  for (const u of map.values())
    for (const link of u.links) {
      if (link.kind !== 'replaced-by') continue;
      map.get(link.target)?.links.push({ ...link, kind: 'replaces', target: u.id });
    }
  const units = [...map.values()].sort(
    (a, b) => byCodePoint(a.parent ?? '', b.parent ?? '') || (a.order ?? 0) - (b.order ?? 0) || byCodePoint(a.id, b.id),
  );
  if (units.length > 5000 || units.reduce((n, u) => n + u.links.length + u.tasks.length, 0) > 30000)
    throw new PlanningScopeError();
  return { map, units };
}

/**
 * The problems of each unit on its own (tracker drift, conflicting states, open tasks, unresolved references), the
 * reverse index and the units that are complete: done by every state, every task checked, no problem, not replaced.
 */
function checkUnits(map: Map<string, Unit>, units: Unit[]) {
  const reverse: Reverse = new Map();
  const complete = new Set<string>();
  for (const u of units) {
    // States conflict by class: `done` in a roadmap and `hecho` in a spec agree; `done` and `planned` do not.
    const values = new Set(u.states.map((s) => stateClass(s.value)));
    for (const tracker of u.trackers ?? [])
      if (tracker.snapshot) {
        if (!tracker.state) issue(u, 'issue-not-observed', tracker);
        else if (tracker.state === 'open' && values.has('done')) issue(u, 'issue-open', tracker);
        else if (tracker.state === 'closed' && (values.has('active') || values.has('stopped')))
          issue(u, 'issue-closed', tracker);
      }
    if (values.size > 1) issue(u, 'conflict', u.states[0]);
    if (values.size === 1 && values.has('done')) {
      const open = u.tasks.find((t) => !t.checked);
      if (open) issue(u, 'open-tasks', open);
      // Provisional: any problem found on the unit, here or below, removes it again.
      else complete.add(u.id);
    }
    for (const link of u.links) {
      if (link.kind === 'covers' || link.kind === 'artifact') continue;
      if (!map.has(link.target)) {
        // A slash path is root-relative; one that would resolve from a folder of the citing document is named as such.
        const folders = link.path.split('/').slice(0, -1);
        if (
          link.target.includes('/') &&
          folders.some((_, i) => map.has(folders.slice(0, i + 1).join('/') + '/' + link.target))
        )
          issue(u, 'ambiguous-path', link);
        issue(u, 'unresolved', link);
        // Keep reverse references to deleted definitions in the base report.
        if (link.kind !== 'requires' && link.kind !== 'upstream') continue;
      }
      if (link.kind === 'replaced-by') continue;
      const [from, to] = link.kind === 'downstream' ? [u.id, link.target] : [link.target, u.id];
      const list = reverse.get(from) ?? [];
      list.push({ id: to, kind: link.kind, source: { path: link.path, line: link.line } });
      reverse.set(from, list);
    }
  }
  for (const u of units) if (u.issues.length || u.links.some((l) => l.kind === 'replaced-by')) complete.delete(u.id);
  return { reverse, complete };
}

/** Names each `requires` and `replaces` cycle on the unit that closes it, which is then not complete. */
function findCycles(map: Map<string, Unit>, units: Unit[], complete: Set<string>) {
  // Iterative graph traversal keeps long chains off the call stack.
  for (const kind of ['requires', 'replaces'] as const) {
    const active = new Set<string>(),
      visited = new Set<string>();
    for (const root of units) {
      const stack = [{ u: root, i: 0 }];
      while (stack.length) {
        const top = stack[stack.length - 1],
          u = top.u;
        if (visited.has(u.id) || top.i === u.links.length) {
          visited.add(u.id);
          active.delete(u.id);
          stack.pop();
          continue;
        }
        active.add(u.id);
        const edge = u.links[top.i++],
          next = map.get(edge.target);
        if (!next || edge.kind !== kind) continue;
        if (active.has(next.id)) {
          issue(u, `${kind}-cycle`, edge);
          complete.delete(u.id);
        } else if (!visited.has(next.id)) stack.push({ u: next, i: 0 });
      }
    }
  }
}

/** A complete unit that requires an unfinished one is inconsistent, and so in turn is everything that requires it. */
function propagateUnfinished(map: Map<string, Unit>, units: Unit[], reverse: Reverse, complete: Set<string>) {
  const queue = units.filter((u) => !complete.has(u.id)).map((u) => u.id);
  for (const id of queue)
    for (const edge of reverse.get(id) ?? []) {
      const u = map.get(edge.id)!;
      if (complete.has(u.id) && edge.kind === 'requires') {
        complete.delete(u.id);
        queue.push(u.id);
        issue(u, 'inconsistent-dependency', edge.source);
      }
    }
}

/**
 * A unit's review state and next step, the sources that step cites, and whether it may enter the dependency levels:
 * only an active, refined, unreplaced unit with recorded prerequisites, no problem and no human checkpoint does.
 */
function decide(u: Unit, map: Map<string, Unit>, complete: Set<string>) {
  const deps = u.links.filter((e) => e.kind === 'requires');
  const blocked = deps.find((e) => !complete.has(e.target));
  if (blocked && deps.some((e) => map.get(e.target)?.links.some((l) => l.kind === 'replaced-by')))
    issue(u, 'review-replacement', blocked);
  // A reference alone does not establish that the dependency is unfinished.
  const confirmedBlocks = deps.filter((e) => {
    const target = map.get(e.target);
    return (
      target &&
      !complete.has(e.target) &&
      (target.tasks.some((t) => !t.checked) ||
        target.states.some((s) => inState('active', s.value) || inState('stopped', s.value)))
    );
  });
  const uncertain = blocked && confirmedBlocks.length === 0;
  const stopped = u.states.find((s) => inState('stopped', s.value));
  const inactive = u.states.some((s) => inState('inactive', s.value));
  u.review =
    stopped || confirmedBlocks.length > 0
      ? 'blocked'
      : uncertain || u.issues.length || u.human || u.refined === false || inactive
        ? 'review'
        : u.explicitDependencies
          ? 'prerequisites-recorded'
          : 'unknown';
  const decision = u.issues.find((i) => i.code === 'decision' || i.code === 'question');
  u.next = decision
    ? 'clarify'
    : u.issues.length
      ? 'reconcile'
      : u.review === 'blocked'
        ? 'resolve-dependency'
        : u.refined === false
          ? 'refine'
          : 'review-evidence';
  const first = u.next === 'clarify' ? decision
    : u.next === 'reconcile' ? u.issues[0]
    : u.next === 'refine' ? u.refinedAt
    : u.next === 'review-evidence' ? u.evidence[0]
    : stopped;
  const sources = [...(first ? [first] : []), ...(u.next === 'resolve-dependency' ? confirmedBlocks : [])].map(({ path, line }) => ({ path, line }));
  const eligible = !(
    inactive ||
    stopped ||
    u.refined === false ||
    u.links.some((e) => e.kind === 'replaced-by') ||
    !u.explicitDependencies ||
    u.issues.length ||
    u.human ||
    complete.has(u.id)
  );
  return { sources, eligible, deps };
}

/** Topological layers of the eligible units: each layer depends only on complete units and earlier layers. */
export function dependencyLevels(eligible: { u: { id: string }; deps: { target: string }[] }[], complete: Set<string>) {
  const pending = new Map<string, number>(),
    children = new Map<string, string[]>();
  for (const { u, deps } of eligible) {
    pending.set(u.id, 0);
    for (const e of deps)
      if (!complete.has(e.target)) {
        pending.set(u.id, pending.get(u.id)! + 1);
        const list = children.get(e.target) ?? [];
        list.push(u.id);
        children.set(e.target, list);
      }
  }
  const groups: string[][] = [];
  let layer = [...pending].filter(([, n]) => !n).map(([id]) => id);
  while (layer.length) {
    groups.push(layer);
    const next: string[] = [];
    for (const id of layer)
      for (const child of children.get(id) ?? []) {
        const n = pending.get(child)! - 1;
        pending.set(child, n);
        if (!n) next.push(child);
      }
    layer = next;
  }
  return groups;
}

/**
 * The units a change may affect: those whose definitions changed (named by their roadmap item), those citing a changed
 * file, then everything that reaches them through the reverse index, each with the path it was reached by.
 */
function affectedUnits(units: Unit[], reverse: Reverse, changes?: ChangeReport, changedPaths?: ReadonlySet<string>) {
  const affected: StatusReportV1['affected'] = [];
  const seen = new Set<string>();
  const owners = new Map(units.filter((u) => u.feature).map((u) => [u.feature, u.id]));
  for (const d of changes?.definitions ?? []) {
    const s = d.head ?? d.base;
    const id = owners.get(d.feature) ?? d.feature;
    if (!s || seen.has(id)) continue;
    seen.add(id);
    affected.push({ id, source: { path: s.path, line: s.line } });
  }
  // A changed file is a potential impact at document granularity, including
  // native event and ticket files that contain no Markdown definitions.
  if (changedPaths)
    for (const u of units) {
      if (seen.has(u.id)) continue;
      const source = [...u.evidence, ...u.states, ...u.links, ...u.tasks, ...u.issues, ...(u.artifacts ?? [])].find((s) =>
        changedPaths.has(s.path),
      );
      if (!source) continue;
      seen.add(u.id);
      affected.push({ id: u.id, source: { path: source.path, line: source.line } });
    }
  for (const { id } of affected)
    for (const e of reverse.get(id) ?? [])
      if (!seen.has(e.id)) {
        seen.add(e.id);
        affected.push({ id: e.id, via: id, source: e.source });
      }
  return affected;
}

/**
 * Untrusted text kept on one line: line breaks and tabs become spaces, and control and format characters
 * (bidirectional marks, zero-width characters) are removed, so a title or status cannot add, reorder or hide lines.
 */
export const cleanText = (text: string) =>
  text.replace(/[\t\n\v\f\r\u0085\u2028\u2029]/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '');

/** A planning report's text in English or Spanish, grouped as the workbench lists it: header, one block per unit, footer. */
interface PlanningBlocks {
  header: string[];
  /** `id` is the unit's own ID, for lookups; show `lines`, which are cleaned. */
  units: { id: string; lines: string[] }[];
  footer: string[];
}
export function planningBlocks(
  report: StatusReportV1,
  language: Language = 'en',
  { showNext = true } = {},
): PlanningBlocks {
  const text = (key: string, params?: Record<string, string | number>) =>
    t(language, ('planning.' + key) as MessageKey, params);
  const label = (code: string) => text('label.' + code);
  const location = (s: PlanningSource) => s.path + ':' + s.line;
  const header = [text('header')];
  if (report.scope?.feature || report.scope?.paths?.length || report.scope?.changed) header.push(text('partialScope'));
  if (!report.units.length) header.push(text('empty'));
  const units = report.units.map((u) => {
    const checked = u.tasks.length ? u.tasks.filter((task) => task.checked).length + '/' + u.tasks.length : '?';
    const lines = [
      (u.order ? u.order + ' · ' : '') + u.title + ' [' + u.framework + ']' + (u.milestone ? ' · ' + u.milestone : ''),
      '  ' + u.id + ' · ' + location(u.evidence[0]),
      '  ' + text('checked', { checked }) + ' · ' + label(u.review ?? 'unknown'),
    ];
    if (showNext && u.next && u.next !== 'review-evidence') lines.push('  → ' + label(u.next));
    if (u.parent) lines.push('  ↳ ' + u.parent);
    if (u.refined === false) lines.push('  ' + text('needsRefinement'));
    if (u.human) lines.push('  ' + text('human'));
    const phases = new Map<string, number[]>();
    for (const task of u.tasks)
      if (task.phase) {
        const counts = phases.get(task.phase) ?? [0, 0];
        counts[1]++;
        if (task.checked) counts[0]++;
        phases.set(task.phase, counts);
      }
    for (const [name, n] of phases) lines.push('  ' + name + ' · ' + n.join('/'));
    for (const a of u.artifacts ?? [])
      lines.push(
        '  ' + a.id + ' · ' + text('artifact.' + a.status) + (a.missing.length ? ' ← ' + a.missing.join(', ') : '') + ' · ' + location(a),
      );
    for (const ref of u.trackers ?? [])
      lines.push(
        '  #' + ref.number + ' · ' + location(ref) + (ref.snapshot ? ' · ' + (ref.state ?? '?') + ' · ' + location(ref.snapshot) : ''),
      );
    for (const s of u.states) lines.push('  ' + s.value + ' · ' + location(s));
    for (const e of u.links) lines.push('  ' + label(e.kind) + ' → ' + e.target + ' · ' + location(e));
    for (const d of u.issues) lines.push('  ! ' + label(d.code) + ' · ' + location(d));
    return { id: u.id, lines };
  });
  const footer: string[] = [];
  if (report.view === 'roadmap') {
    if (report.groups.length) footer.push(text('ordering'));
    report.groups.forEach((g, i) => footer.push(text('level', { level: i + 1, units: g.join(', ') })));
  }
  if (report.changes) {
    footer.push('', text('impactSince', { commit: report.changes.base.commit }));
    for (const a of report.affected) footer.push('  ' + a.id + (a.via ? ' ← ' + a.via : '') + ' · ' + location(a.source));
    for (const c of report.changes.checks) footer.push('  ' + location(c) + ' · ' + c.cites.map((x) => x.id).join(', '));
    if (report.changes.limit) footer.push(report.changes.limit);
  }
  const clean = (lines: string[]) => lines.map(cleanText);
  return {
    header: clean(header),
    units: units.map((b) => ({ id: b.id, lines: clean(b.lines) })),
    footer: clean(footer),
  };
}

/** A planning report as plain text in English or Spanish, with the same content in both. */
export function planningText(report: StatusReportV1, language: Language = 'en') {
  const { header, units, footer } = planningBlocks(report, language);
  return [...header, ...units.flatMap((b) => ['', ...b.lines]), ...footer].join('\n');
}
