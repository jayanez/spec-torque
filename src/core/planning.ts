import type { Artifact, ChangeReport, Framework } from './types.js';
import { byCodePoint, kittyWorkPackage } from './artifacts.js';
import { fenceStep } from './changes.js';

export type View = 'status' | 'roadmap' | 'impact';
export type Source = { path: string; line: number };
type Relation = 'requires' | 'replaced-by' | 'replaces' | 'upstream' | 'downstream' | 'covers' | 'artifact';
export interface Unit {
  id: string;
  framework: Framework;
  title: string;
  parent?: string;
  evidence: Source[];
  states: (Source & { value: string })[];
  tasks: (Source & { checked: boolean; phase: string })[];
  links: (Source & { kind: Relation; target: string })[];
  feature?: string;
  milestone?: string;
  order?: number;
  explicitDependencies?: boolean;
  artifacts?: (Source & {
    id: string;
    status: 'done' | 'ready' | 'blocked' | 'skipped';
    requires: string[];
    missing: string[];
  })[];
  trackers?: (Source & { number: number; state?: 'open' | 'closed'; snapshot?: Source })[];
  refined?: boolean;
  human?: boolean;
  issues: (Source & { code: string })[];
  next?: 'resolve-dependency' | 'clarify' | 'refine' | 'reconcile' | 'review-evidence';
  review?: 'blocked' | 'review' | 'unknown' | 'prerequisites-recorded';
}
export interface StatusReportV1 {
  schemaVersion: '1.0';
  view: View;
  units: Unit[];
  groups: string[][];
  affected: { id: string; via?: string; source: Source }[];
  scope?: { feature?: string; paths?: string[]; changed?: boolean; base?: string };
  changes?: ChangeReport;
}
export function unit(id: string, framework: Framework, source: Source): Unit {
  return { id, title: id, framework, evidence: [source], states: [], tasks: [], links: [], issues: [] };
}
export function issue(u: Unit, code: string, source: Source) {
  u.issues.push({ code, path: source.path, line: source.line });
}
/** Records a problem with a whole document on the unit named after its path. */
export function invalid(units: Map<string, Unit>, a: Pick<Artifact, 'path' | 'framework'>, code = 'invalid', line = 1) {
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
export const STATES = {
  done: vocabulary('done', 'verified', 'completed', 'hecho', 'hecha', 'verificado', 'verificada', 'completado', 'completada'),
  active: vocabulary('planned', 'in progress', 'pending', 'backlog', 'planificado', 'planificada', 'en curso', 'en progreso', 'pendiente'),
  stopped: vocabulary('blocked', 'bloqueado', 'bloqueada'),
  inactive: vocabulary(
    'dropped', 'cancelled', 'canceled', 'parked', 'deferred', 'superseded', 'undecided', 'needs-info',
    'cancelado', 'cancelada', 'aplazado', 'aplazada', 'descartado', 'descartada', 'sustituido', 'sustituida',
  ),
};
const inState = (kind: keyof typeof STATES, value: string) => STATES[kind].has(normalizeState(value));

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
const MAX_SCOPE = 16_000_000;
export function checkScopeSize(artifacts: Pick<Artifact, 'content'>[]) {
  if (artifacts.reduce((sum, a) => sum + a.content.length, 0) > MAX_SCOPE) throw Error('Planning scope too large.');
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
    const step = fenceStep(fence, lines[i]);
    fence = step.fence;
    if (step.fenced) continue;
    const s = at(i + 1);
    if (/^\x60.*\x60$/.test(raw)) continue;
    const line = raw.replaceAll('**', '').replaceAll('\x60', '');
    if (roadmap && /^#{1,3} /.test(line)) {
      const row = line.match(/^###\s+([\w.-]+)\s+[—–-]\s+(.+?)\s+\[(?:status|estado):\s*([^\]]+)\]$/i);
      current = undefined;
      if (!row) {
        if (line.startsWith('### ')) invalid(units, a, 'unrecognized-roadmap', s.line);
        continue;
      }
      if (order >= 5000) {
        invalid(units, a, 'invalid', s.line);
        break;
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
    const dir = roadmap && line.match(/^(?:[-*]\s+)?Spec dir:\s*(?:\.\/)?(specs\/[\w.-]+)\/?$/i);
    if (dir) {
      // Every path with a slash is relative to the workspace root, as `Depends on:` paths are.
      current.feature = dir[1];
      const folder = path.replace(/(?:\.specify\/memory\/)?roadmap\.md$/i, '');
      if (folder) roadmapRelative.set(current.id, folder + dir[1]);
      current.evidence.push(s);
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
export function inventory(artifacts: Artifact[]) {
  const units = new Map<string, Unit>();
  const roadmapRelative = new Map<string, string>();
  checkScopeSize(artifacts);
  for (const a of artifacts)
    if (
      isPlanningFile(a) &&
      /\.md$/i.test(a.path) &&
      (a.role !== 'context' || /(?:proposal|upstream|downstream|roadmap)\.md$/i.test(a.path))
    )
      markdown(a, units, roadmapRelative);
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
    u.tasks = target.tasks;
    u.evidence.push(...target.evidence);
    u.states.push(...target.states);
    u.links.push(...target.links);
    u.issues.push(...target.issues);
    u.trackers = [...(u.trackers ?? []), ...(target.trackers ?? [])];
    u.explicitDependencies ||= target.explicitDependencies;
    u.milestone ??= target.milestone;
    u.refined ??= target.refined;
    u.human ||= target.human;
    u.artifacts ??= target.artifacts;
    units.delete(u.feature);
  }
  for (const u of units.values()) for (const e of u.links) e.target = ids.get(e.target) ?? e.target;
  return units;
}

/**
 * A decision belongs to the unit whose evidence in that document starts closest above it, so a decision under one
 * roadmap item is never credited to the next. A decision above every item stays visible on the document itself.
 */
export function addDecisions(map: Map<string, Unit>, decisions: Source[]) {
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

export function planningReport(
  map: Map<string, Unit>,
  view: View,
  changes?: ChangeReport,
  changedPaths?: ReadonlySet<string>,
): StatusReportV1 {
  map = new Map([...map].map(([id, u]) => [id, { ...u, links: [...u.links], issues: [...u.issues] }]));
  for (const u of map.values())
    for (const link of u.links) {
      if (link.kind !== 'replaced-by') continue;
      map.get(link.target)?.links.push({ ...link, kind: 'replaces', target: u.id });
    }
  const units = [...map.values()].sort(
    (a, b) => byCodePoint(a.parent ?? '', b.parent ?? '') || (a.order ?? 0) - (b.order ?? 0) || byCodePoint(a.id, b.id),
  );
  if (units.length > 5000 || units.reduce((n, u) => n + u.links.length + u.tasks.length, 0) > 30000)
    throw Error('Planning scope too large.');
  const reverse = new Map<string, { id: string; kind: Relation; source: Source }[]>();
  const complete = new Set<string>();
  for (const u of units) {
    const values = new Set(u.states.map((s) => normalizeState(s.value)));
    const some = (...kinds: (keyof typeof STATES)[]) => [...values].some((v) => kinds.some((k) => STATES[k].has(v)));
    for (const tracker of u.trackers ?? [])
      if (tracker.snapshot) {
        if (!tracker.state) issue(u, 'issue-not-observed', tracker);
        else if (tracker.state === 'open' && some('done')) issue(u, 'issue-open', tracker);
        else if (tracker.state === 'closed' && some('active', 'stopped')) issue(u, 'issue-closed', tracker);
      }
    if (values.size > 1) issue(u, 'conflict', u.states[0]);
    if (values.size === 1 && some('done')) {
      const open = u.tasks.find((t) => !t.checked);
      if (open) issue(u, 'open-tasks', open);
      else if (!u.issues.length) complete.add(u.id);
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
          issue(u, kind + '-cycle', edge);
          complete.delete(u.id);
        } else if (!visited.has(next.id)) stack.push({ u: next, i: 0 });
      }
    }
  }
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
  const pending = new Map<string, number>(),
    children = new Map<string, string[]>();
  const groups: string[][] = [];
  for (const u of units) {
    const deps = u.links.filter((e) => e.kind === 'requires');
    const blocked = deps.find((e) => !complete.has(e.target));
    if (blocked && deps.some((e) => map.get(e.target)?.links.some((l) => l.kind === 'replaced-by')))
      issue(u, 'review-replacement', blocked);
    // A reference alone does not establish that the dependency is unfinished.
    const confirmedBlock = deps.find((e) => {
      const target = map.get(e.target);
      return (
        target &&
        !complete.has(e.target) &&
        (target.tasks.some((t) => !t.checked) ||
          target.states.some((s) => inState('active', s.value) || inState('stopped', s.value)))
      );
    });
    const uncertain = blocked && !confirmedBlock;
    const stopped = u.states.some((s) => inState('stopped', s.value));
    const inactive = u.states.some((s) => inState('inactive', s.value));
    u.review =
      stopped || confirmedBlock
        ? 'blocked'
        : uncertain || u.issues.length || u.human || u.refined === false || inactive
          ? 'review'
          : u.explicitDependencies
            ? 'prerequisites-recorded'
            : 'unknown';
    u.next = u.issues.some((i) => i.code === 'decision' || i.code === 'question')
      ? 'clarify'
      : u.issues.length
        ? 'reconcile'
        : u.review === 'blocked'
          ? 'resolve-dependency'
          : u.refined === false
            ? 'refine'
            : 'review-evidence';
    if (
      inactive ||
      stopped ||
      u.refined === false ||
      u.links.some((e) => e.kind === 'replaced-by') ||
      !u.explicitDependencies ||
      u.issues.length ||
      u.human ||
      complete.has(u.id)
    )
      continue;
    pending.set(u.id, 0);
    for (const e of deps)
      if (!complete.has(e.target)) {
        pending.set(u.id, pending.get(u.id)! + 1);
        const list = children.get(e.target) ?? [];
        list.push(u.id);
        children.set(e.target, list);
      }
  }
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
      const source = [...u.evidence, ...u.states, ...u.links].find((s) => changedPaths.has(s.path));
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
  return { schemaVersion: '1.0', view, units, groups, affected, changes };
}

export function planningText(report: StatusReportV1, language: 'en' | 'es' = 'en') {
  const es = language === 'es';
  const lines = [
    es
      ? 'Estado documental · Las casillas no acreditan implementación.'
      : 'Document status · Checkboxes do not verify implementation.',
  ];
  const location = (s: Source) => s.path + ':' + s.line;
  const labels: Record<string, string> = es
    ? {
        'resolve-dependency': 'revisar dependencias',
        clarify: 'aclarar la decisión',
        refine: 'refinar la definición',
        reconcile: 'contrastar las fuentes',
        'review-evidence': 'revisar evidencias',
        blocked: 'bloqueado',
        review: 'revisar',
        unknown: 'sin determinar',
        'prerequisites-recorded': 'prerrequisitos registrados',
        'replaced-by': 'sustituido por',
        'review-replacement': 'revisar sustitución',
        decision: 'decisión pendiente',
        requires: 'depende de',
        replaces: 'sustituye a',
        artifact: 'artefacto',
        covers: 'cubre',
        upstream: 'entrada',
        downstream: 'salida',
        'issue-not-observed': 'incidencia sin observar',
        'issue-open': 'incidencia abierta',
        'issue-closed': 'incidencia cerrada',
        'open-tasks': 'estado final con tareas abiertas',
        conflict: 'estados contradictorios',
        duplicate: 'identificador duplicado',
        'requires-cycle': 'ciclo de dependencias',
        'replaces-cycle': 'ciclo de sustituciones',
        unresolved: 'referencia sin resolver en el alcance',
        'ambiguous-path': 'ruta ambigua: se lee desde la raíz',
        'unrecognized-roadmap': 'formato de hoja de ruta desconocido',
        invalid: 'formato no válido',
        drift: 'fuentes discrepantes',
        'snapshot-only': 'sin eventos observados',
        'missing-definition': 'sin definición',
        question: 'pregunta pendiente',
        'shared-artifact': 'un documento satisface varias reglas',
        'custom-schema': 'esquema sin validar',
        'not-observed': 'artefacto sin observar',
        'legacy-bmad': 'BMAD anterior, solo Markdown',
        'inconsistent-dependency': 'prerrequisito pendiente',
      }
    : {};
  const label = (key: string) => labels[key] ?? (key === 'shared-artifact' ? 'one document matches several rules' : key.replaceAll('-', ' '));
  if (report.scope?.feature || report.scope?.paths?.length || report.scope?.changed)
    lines.push(
      es
        ? 'Alcance parcial. Pueden faltar referencias externas.'
        : 'Partial scope. References outside it may be unavailable.',
    );
  if (!report.units.length) lines.push(es ? 'Sin elementos en el alcance.' : 'No items in scope.');
  for (const u of report.units) {
    const count = u.tasks.length ? u.tasks.filter((t) => t.checked).length + '/' + u.tasks.length : '?';
    lines.push(
      '',
      (u.order ? u.order + ' · ' : '') + u.title + ' [' + u.framework + ']' + (u.milestone ? ' · ' + u.milestone : ''),
      '  ' + u.id + ' · ' + location(u.evidence[0]),
      '  ' + (es ? 'Casillas marcadas' : 'Checked') + ' ' + count + ' · ' + label(u.review ?? 'unknown'),
    );
    if (u.next && u.next !== 'review-evidence') lines.push('  → ' + label(u.next));
    if (u.parent) lines.push('  ↳ ' + u.parent);
    if (u.refined === false) lines.push(es ? '  Pendiente de refinamiento' : '  Needs refinement');
    if (u.human) lines.push(es ? '  Requiere intervención humana' : '  Human intervention requested');
    const phases = new Map<string, number[]>();
    for (const task of u.tasks)
      if (task.phase) {
        const counts = phases.get(task.phase) ?? [0, 0];
        counts[1]++;
        if (task.checked) counts[0]++;
        phases.set(task.phase, counts);
      }
    for (const [name, n] of phases) lines.push('  ' + name + ' · ' + n.join('/'));
    for (const a of u.artifacts ?? []) {
      const state = es
        ? { done: 'presente', ready: 'pendiente', blocked: 'bloqueado', skipped: 'omitido' }[a.status]
        : { done: 'present', ready: 'pending', blocked: 'blocked', skipped: 'skipped' }[a.status];
      lines.push('  ' + a.id + ' · ' + state + (a.missing.length ? ' ← ' + a.missing.join(', ') : '') + ' · ' + location(a));
    }
    for (const ref of u.trackers ?? [])
      lines.push(
        '  #' +
          ref.number +
          ' · ' +
          location(ref) +
          (ref.snapshot ? ' · ' + (ref.state ?? '?') + ' · ' + location(ref.snapshot) : ''),
      );
    for (const s of u.states) lines.push('  ' + s.value + ' · ' + location(s));
    for (const e of u.links) lines.push('  ' + label(e.kind) + ' → ' + e.target + ' · ' + location(e));
    for (const d of u.issues) lines.push('  ! ' + label(d.code) + ' · ' + location(d));
  }
  if (report.view === 'roadmap' && report.groups.length)
    lines.push(
      es
        ? 'El orden refleja relaciones declaradas. El paralelismo requiere revisión humana.'
        : 'Ordering reflects declared links. Parallel work requires human review.',
    );
  if (report.view === 'roadmap')
    report.groups.forEach((g, i) =>
      lines.push((es ? 'Nivel de dependencia documental ' : 'Document dependency level ') + (i + 1) + ' · ' + g.join(', ')),
    );
  if (report.changes) {
    lines.push('', (es ? 'Impacto potencial desde ' : 'Potential impact since ') + report.changes.base.commit);
    for (const a of report.affected) lines.push('  ' + a.id + (a.via ? ' ← ' + a.via : '') + ' · ' + location(a.source));
    for (const c of report.changes.checks) lines.push('  ' + location(c) + ' · ' + c.cites.map((x) => x.id).join(', '));
    if (report.changes.limit) lines.push(report.changes.limit);
  }
  return lines.join('\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
}
