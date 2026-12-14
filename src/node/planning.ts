import { changeSchemaPath, localSchema } from '../core/planning-openspec.js';
import { contentHash, isSpecCandidate, READ_LIMIT } from '../core/artifacts.js';
import { isPlanningFile, PlanningScopeError, type ActionSources } from '../core/planning.js';
import { isPlanningExtraPath, planningFor } from '../core/planning-native.js';
import type { PlanningView, StatusReportV1 } from '../core/types.js';
import { indexWorkspace, pathsChangedSince } from './scope.js';
import { checkScopeRequest, readChanges, readScope, readWorkTreeFile } from './workspace.js';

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

/** A report with what the workbench shows beside it: the sources of each next step and the hash of each file read. */
export interface PlanningEvidence {
  report: StatusReportV1;
  actionSources: ActionSources;
  artifactHashes: Map<string, string>;
}

/**
 * The status, roadmap or impact report of a work tree. CLI, MCP and the workbench server call this one function, so
 * every surface accepts the same scopes. Impact with `changed` starts from the changes since the base and lists the
 * changed and affected units, dependants in other features included.
 */
export async function readPlanning(root: string, view: PlanningView, options: PlanningOptions = {}): Promise<StatusReportV1> {
  return (await read(root, view, options)).report;
}

/** readPlanning with the evidence the workbench needs to open citations only at the revision they were read from. */
export async function readPlanningEvidence(root: string, view: PlanningView, options: PlanningOptions = {}): Promise<PlanningEvidence> {
  const { report, actionSources, artifacts } = await read(root, view, options);
  // Hash the same bytes whose citations were calculated, even if a file changes after the read.
  const artifactHashes = new Map<string, string>();
  for (const artifact of artifacts) artifactHashes.set(artifact.path, await contentHash(artifact.content));
  return { report, actionSources, artifactHashes };
}

async function read(root: string, view: PlanningView, options: PlanningOptions) {
  // One scope at a time on every surface. Impact always names a base, so only the other views tie it to changed.
  checkScopeRequest({ ...options, base: view === 'impact' && !options.changed ? undefined : options.base });
  if (view === 'impact' && !options.base) throw Error('impact requires --base <revision>.');
  const index = await indexWorkspace(root, null, isPlanningExtraPath);
  // Read by its fixed name, so an export kept out of commits by .gitignore still works.
  const snapshot = options.issues
    ? {
        path: 'issues.json',
        content: await readWorkTreeFile(index.root, 'issues.json').catch((e: unknown) => {
          if ((e as { code?: string }).code === 'ENOENT') throw Error('Expected a local issues.json at the project root.');
          throw e;
        }),
      }
    : undefined;
  index.entries = index.entries.filter(isPlanningFile);
  const { focus, ...request } = options;
  const paths = request.feature || request.paths?.length || request.changed || !focus ? request.paths : [focus];
  // With changed, status and roadmap read the features changed since the base. Impact reads the whole tree, so that
  // dependants outside the changed features are found, and then lists only the changed and affected units.
  const impactOfChanges = view === 'impact' && Boolean(request.changed);
  const scope = { feature: request.feature, paths, changed: request.changed, base: request.changed ? request.base : undefined };
  const { artifacts } = await readScope(index, { ...(impactOfChanges ? {} : scope), outside: false });
  // A scoped change may reference its project-local schema outside the change folder.
  const allowed = new Set(index.entries.filter((e) => localSchema.test(e.path)).map((e) => e.path));
  const additional = new Set<string>();
  for (const config of artifacts.filter((a) => a.path.endsWith('/.openspec.yaml'))) {
    const path = changeSchemaPath(config);
    if (path && allowed.has(path) && !artifacts.some((f) => f.path === path)) additional.add(path);
  }
  if (additional.size) {
    if (additional.size + artifacts.length > READ_LIMIT) throw new PlanningScopeError();
    artifacts.push(...(await readScope(index, { paths: [...additional], outside: false })).artifacts);
  }
  const changes =
    view === 'impact'
      ? await readChanges(await indexWorkspace(root), { feature: request.feature, paths, base: request.base! })
      : undefined;
  const changedPaths = changes ? new Set(await pathsChangedSince(index.root, changes.base.commit)) : undefined;
  const { report, actionSources } = await planningFor(artifacts, view, {
    set: { name: index.name, decisions: index.decisions },
    isDocument: (a) => isSpecCandidate(a.path, true, index),
    snapshot,
    changes,
    changedPaths,
  });
  // The report names only the scope that was chosen, whichever surface asked.
  const chosen: StatusReportV1['scope'] = {};
  if (scope.feature) chosen.feature = scope.feature;
  if (scope.paths?.length) chosen.paths = scope.paths;
  if (scope.changed) chosen.changed = true;
  if (request.base) chosen.base = request.base;
  if (impactOfChanges) {
    const shown = new Set(report.affected.map((a) => a.id));
    report.units = report.units.filter((u) => shown.has(u.id));
  }
  return { report: { ...report, scope: chosen }, actionSources, artifacts };
}
