import { changeDocument, localSchema, schemaPath } from '../core/open-planning.js';
import { analyze } from '../core/analyze.js';
import { classifyArtifact, isSpecCandidate } from '../core/artifacts.js';
import { addDecisions, isPlanningFile, planningReport, type View } from '../core/planning.js';
import { object, parseYaml } from '../core/planning-format.js';
import { nativeInventory, tickets } from '../core/planning-native.js';
import type { Artifact, StatusReportV1 } from '../core/types.js';
import { indexWorkspace, pathsChangedSince } from './scope.js';
import { readChanges, readScope, readWorkTreeFile } from './workspace.js';

/** Planning files that are not specification documents but are indexed for planning reads. */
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

export interface PlanningOptions {
  /** Compare with the local `issues.json` export at the workspace root, even when git ignores it. */
  issues?: boolean;
  /** The comparison base: required for impact; with `changed`, the revision changes are counted from. */
  base?: string;
  feature?: string;
  paths?: string[];
  changed?: boolean;
  /** The folder a host opened, read when no feature, path or changed scope is given. */
  focus?: string | null;
}

/**
 * The status, roadmap or impact report of a work tree. CLI, MCP and the workbench server call this one function, so
 * every surface accepts the same scopes: impact with `changed` reads the features changed since the base.
 */
export async function readPlanning(root: string, view: View, options: PlanningOptions = {}) {
  if (view !== 'impact' && options.base !== undefined && !options.changed) throw Error('A base revision requires changed.');
  if (view === 'impact' && !options.base) throw Error('impact requires --base <revision>.');
  const index = await indexWorkspace(root, null, extra);
  let snapshot: Artifact | undefined;
  if (options.issues) {
    // Read by its fixed name, so an export kept out of commits by .gitignore still works.
    const content = await readWorkTreeFile(index.root, 'issues.json').catch((e: unknown) => {
      if ((e as { code?: string }).code === 'ENOENT') throw Error('Expected a local issues.json at the project root.');
      throw e;
    });
    snapshot = classifyArtifact('issues.json', content, index);
  }
  index.entries = index.entries.filter(isPlanningFile);
  const { focus, ...request } = options;
  const paths = request.feature || request.paths?.length || request.changed || !focus ? request.paths : [focus];
  // With changed, every view reads the features changed since the base; impact also compares against it.
  const scope = { feature: request.feature, paths, changed: request.changed, base: request.changed ? request.base : undefined };
  const { artifacts } = await readScope(index, { ...scope, outside: false });
  // A scoped change may reference its project-local schema outside the change folder.
  const allowed = new Set(index.entries.filter((e) => localSchema.test(e.path)).map((e) => e.path));
  const additional = new Set<string>();
  for (const a of artifacts.filter((a) => a.path.endsWith('/.openspec.yaml'))) {
    try {
      const meta = parseYaml(a.content);
      if (!object(meta) || typeof meta.schema !== 'string' || !/^[-\w]+$/.test(meta.schema)) continue;
      const path = schemaPath(a.path, meta.schema);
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
    view === 'impact'
      ? await readChanges(await indexWorkspace(root), { feature: request.feature, paths, base: request.base! })
      : undefined;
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
    // Cite the exported row when the export has one row per line; a one-line export is cited at line 1.
    const rows = snapshot.content.split('\n');
    const rowLine = (n: number) => rows.findIndex((l) => new RegExp('"number"\\s*:\\s*' + n + '(?!\\d)').test(l)) + 1 || 1;
    for (const u of units.values())
      for (const ref of u.trackers ?? []) {
        ref.snapshot = { path: snapshot.path, line: rowLine(ref.number) };
        ref.state = entries.get(ref.number);
      }
  }
  const documents = artifacts.filter((a) => isSpecCandidate(a.path, true, index));
  if (documents.length) {
    const { decisions } = await analyze({ name: index.name, artifacts: documents, decisions: index.decisions });
    addDecisions(units, decisions);
  }
  const changedPaths = changes ? new Set(await pathsChangedSince(index.root, changes.base.commit)) : undefined;
  // The report names only the scope that was chosen, whichever surface asked.
  const chosen: StatusReportV1['scope'] = {};
  if (scope.feature) chosen.feature = scope.feature;
  if (scope.paths?.length) chosen.paths = scope.paths;
  if (scope.changed) chosen.changed = true;
  if (request.base) chosen.base = request.base;
  return { ...planningReport(units, view, changes, changedPaths), scope: chosen };
}
