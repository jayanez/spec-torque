import type { Artifact, DecisionConfig, Framework, Role } from './types.js';
import { trimTrailingSlashes } from './linear-match.js';

const kittyMission = /(?:^|\/)kitty-specs\/[^/]+\//i;
/** A Spec Kitty work package file; the group is its ID. Planning reads work packages by the same rule. */
export const kittyWorkPackage = /(?:^|\/)kitty-specs\/[^/]+\/tasks\/(WP\d+)(?:-[^/]+)?\.md$/i;
const openSpecArchive = /(?:^|\/)openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-[^/]+\//i;
const openSpecProposal = /(?:^|\/)openspec\/changes\/(?:archive\/)?[^/]+\/proposal\.md$/i;
const bmadTask = /(?:^|\/)_(?:bmad|bmad-output)\/(?:planning-artifacts\/(?:[^/]+\/)*epics\.md|implementation-artifacts\/\d+-\d+-[^/]+\.md|initiatives\/(?:[^/]+\/)+(?:epics\.md|story-[^/]+\/story\.md))$/i;
const zeeContext = /(?:^|\/)\.spec\/(?:who|where|when|why|upstream|downstream)\.md$/i;
const zeePlan = /(?:^|\/)\.spec\/how\.md$/i;
const specKitDataModel = /(?:^|\/)specs\/\d{3}-[^/]+\/data-model\.md$/i;
// H6 (#88): the Spec Kit quickstart holds the feature's run and test commands.
const specKitQuickstart = /(?:^|\/)specs\/\d{3}-[^/]+\/quickstart\.md$/i;
// H7 (#79): a Spec Kit checklist reviews the feature's specification and cites its IDs.
const specKitChecklist = /(?:^|\/)specs\/\d{3}-[^/]+\/checklists\/[^/]+\.md$/i;
// H187 (#187): the plan's Phase 1 interface contracts (any depth under `contracts/`) and its Phase 0 research.
const specKitContract = /(?:^|\/)specs\/\d{3}-[^/]+\/contracts\/(?:[^/]+\/)*[^/]+\.md$/i;
const specKitResearch = /(?:^|\/)specs\/\d{3}-[^/]+\/research\.md$/i;
// H176 (#176): an agent instruction file, unless it is a Spec Kit contract (a plan document by path, H187).
const instructionName = /(?:^|\/)(?:agents|claude|gemini|copilot-instructions)\.md$/i;
const isInstructionFile = (path: string) => instructionName.test(path) && !specKitContract.test(path);
const reviewOrResearch = (path: string) => specKitChecklist.test(path) || specKitResearch.test(path);
/**
 * H7a (#79), H187 (#187), H176 (#176): documents whose lines are context evidence only, never requirements text or open
 * decisions: a Spec Kit checklist reviews the specification, research records decisions already taken and the
 * clarifications it resolves, and an instruction file states the agent's own rules, not the specification.
 */
const contextOnly = (path: string) => reviewOrResearch(path) || isInstructionFile(path);
const byName = /spec|requirement|prd|plan|design|task|todo|agents|claude|gemini|constitution|architecture|what|where|when|who|why|how/i;
// H92 (#92): the template folders that Spec Kit (`.specify/`, with presets and extensions) and Spec Kitty (`.kittify/`,
// with missions and their overrides) install, at any depth of the repository. Only these layouts: a `templates` folder
// elsewhere, including one inside a feature kept under `.specify/specs/` or `.kittify/specs/`, is project content.
const frameworkTemplate = /(?:^|\/)(?:\.specify\/(?:(?:presets|extensions)\/[^/]+\/)?templates|\.kittify\/(?:templates|(?:overrides\/)?missions\/[^/]+\/(?:command-)?templates))\//i;

// H153 (#153): the agent command prompts Spec Kit writes into each agent's folder and ships in presets and extensions
// (`speckit.<command>.md`, `.prompt.md`, `.agent.md`), wherever they are copied. The name decides: `speckit.md`,
// `speckit-plan.md` and a feature folder named `014-speckit.plan` stay.
const frameworkCommand = /(?:^|\/)speckit\.[^/]+\.md$/i;
// H176 (#176), the H153 follow-up: a Spec Kit preset or extension ships its command files under `commands/`, whatever their names.
const presetCommands = /(?:^|\/)\.specify\/(?:presets|extensions)\/[^/]+\/commands\//i;

// H176 (#176): the Spec Kit layout behind the `spec-kit` label (a numbered feature folder, or `.specify/`), and a generic
// specification folder: a `specs` segment outside every known layout. A folder guide below it is context.
const specKitFeature = /(?:^|\/)specs\/\d{3,}-[^/]+\//;
const specsSegment = /(?:^|\/)specs\//;
const folderGuide = /^(?:readme|index)\.md$/;
/** H176 (#176): discovery settings from `.spectorque.json`: folders declared to hold specifications, in index form. */
export interface DiscoveryOptions { specFolders?: readonly string[]; /** H188 (#188): decision markers and headings; read by analysis, never by classification. */ decisions?: DecisionConfig }
/** The longest declared specification folder that holds `path`. */
const declaredFolder = (path: string, options: DiscoveryOptions) =>
  options.specFolders?.filter(folder => path.startsWith(folder + '/')).sort((a, b) => b.length - a.length)[0];

/** Path-derived classification. Content can only refine the framework label (Spec Kitty banner). */
export interface PathClassification { path: string; role: Role; framework: Framework; featureId: string; archived: boolean }

// The framework a path's layout implies. A Spec Kitty banner in the content only refines the label (`classifyPath`).
const pathFramework = (lower: string, mission: boolean): Framework => /(?:^|\/)\.kiro\/specs\//.test(lower) ? 'kiro'
  : /(?:^|\/)openspec\//.test(lower) ? 'openspec'
  : /(?:^|\/)\.spec\//.test(lower) ? 'zeespec'
  : /(?:^|\/)(?:_bmad|_bmad-output)\//.test(lower) ? 'bmad'
  : mission || /(?:^|\/)\.kittify\//.test(lower) ? 'spec-kitty'
  : specKitFeature.test(lower) || lower.includes('.specify/') ? 'spec-kit' : 'generic';
/**
 * H176 (#176): the generic specification folder that holds a path, decided by the path alone: the longest declared folder,
 * else the path up to its first `specs` segment. Only outside known layouts.
 */
function genericFolder(p: string, lower: string, framework: Framework, options: DiscoveryOptions): string | undefined {
  if (framework !== 'generic') return undefined;
  const declared = declaredFolder(p, options);
  if (declared !== undefined) return declared;
  const segment = specsSegment.exec(lower);
  return segment ? p.slice(0, segment.index + segment[0].length - 1) : undefined;
}

export function classifyPath(path: string, content = '', options: DiscoveryOptions = {}): PathClassification {
  const p = path.replaceAll('\\', '/');
  const lower = p.toLowerCase();
  const base = lower.split('/').at(-1) ?? '';
  const mission = kittyMission.exec(p);
  const layout = pathFramework(lower, Boolean(mission));
  // The folder is decided by the path alone, as discovery decides it: a Spec Kitty banner only changes the label.
  const generic = genericFolder(p, lower, layout, options);
  const framework: Framework = (layout === 'generic' || layout === 'spec-kit') && /spec[- ]kitty/i.test(content.slice(0, 500)) ? 'spec-kitty' : layout;
  // Path rules first: a Spec Kit checklist or research file is context, a contract a plan document, whatever its name.
  // H176: below a generic specification folder, a file that no name rule claims is a spec, and a folder guide context.
  const role: Role = reviewOrResearch(p) ? 'context'
    : specKitContract.test(p) ? 'plan'
    : isInstructionFile(p) ? 'instructions'
    : (framework === 'spec-kitty' && kittyWorkPackage.test(p)) || (framework === 'bmad' && bmadTask.test(p)) ||
      /task|todo|work.?package/i.test(base) ? 'tasks'
    : (framework === 'zeespec' && zeePlan.test(p)) || /plan|design|architecture/i.test(base) ? 'plan'
    : (framework === 'zeespec' && zeeContext.test(p)) || (framework === 'openspec' && openSpecProposal.test(p)) ? 'context'
    : /spec|requirement|prd|proposal|what|who|when|where|why|how/i.test(base) ? 'spec'
    : generic !== undefined && !folderGuide.test(base) ? 'spec' : 'context';
  const scopedPath = framework === 'spec-kitty' ? mission : framework === 'openspec' ? openSpecArchive.exec(p) : null;
  const marker = framework === 'kiro' ? '.kiro/specs/' : framework === 'openspec' ? 'openspec/changes/' : 'specs/';
  const markerAt = lower.indexOf(marker);
  // H176: a generic specification folder (declared, or the first `specs` segment) names its features from the first entry below it.
  const featureId = scopedPath ? p.slice(0, scopedPath.index + scopedPath[0].length - 1)
    : generic !== undefined ? generic + '/' + p.slice(generic.length + 1).split('/')[0]
    : markerAt >= 0 ? p.slice(0, markerAt + marker.length) + p.slice(markerAt + marker.length).split('/')[0]
    : p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '(root)';
  return { path: p, role, framework, featureId, archived: /(?:^|\/)(archive|archives|archived)(?:\/|$)/i.test(p) };
}

export function classifyArtifact(path: string, content: string, options: DiscoveryOptions = {}): Artifact {
  const { path: p, role, framework, featureId, archived } = classifyPath(path, content, options);
  return { path: p, content, role, framework, featureId, archived };
}

/** H6a (#88): the Spec Kit quickstart is validation-method evidence only, never requirements text. */
export const isValidationGuide = (path: string) => specKitQuickstart.test(path.replaceAll('\\', '/'));
/**
 * H7a (#79): a Spec Kit checklist reviews the specification. Its lines are context evidence, never requirements
 * text or open decisions. Path-only, like the quickstart rule: any `specs/<NNN-name>/checklists/` folder.
 */
export const isReviewChecklist = (path: string) => specKitChecklist.test(path.replaceAll('\\', '/'));
/** What a document's lines may count for: requirements text, validation methods only, or context evidence only. */
export type LineScope = 'all' | 'validation' | 'context';
export const lineScope = (path: string): LineScope => contextOnly(path.replaceAll('\\', '/')) ? 'context' : isValidationGuide(path) ? 'validation' : 'all';

/**
 * H92 (#92), H153 (#153): whether a path is framework scaffolding, never discovered: a file or folder in a framework
 * template folder, or a Spec Kit command prompt.
 */
export const isFrameworkTemplate = (path: string) => isFrameworkCommand(path) || inFolder(frameworkTemplate, path);
const inFolder = (pattern: RegExp, path: string) => { const p = path.replaceAll('\\', '/'); return pattern.test(p.endsWith('/') ? p : p + '/'); };
// A trailing slash on an explicit scope (`--path …/speckit.plan.md/`) still names the file. H176: so does a preset or
// extension command folder, and any path in one.
const isFrameworkCommand = (path: string) => frameworkCommand.test(trimTrailingSlashes(path.replaceAll('\\', '/'))) || inFolder(presetCommands, path);
/** The reason shown when an explicit choice names only framework templates. */
export const TEMPLATES_NOT_ANALYZED = 'Spec Kit and Spec Kitty templates are not analyzed.';
/** The reason shown when an explicit choice names framework scaffolding. */
export const notAnalyzedReason = (path: string) => isFrameworkCommand(path)
  ? `${path} is a Spec Kit command ${inFolder(presetCommands, path) && !/\.md\/*$/i.test(path) ? 'folder' : 'file'}. Spec Kit command files are not analyzed.`
  : `${path} is a template folder. ${TEMPLATES_NOT_ANALYZED}`;

/** Directory names never read as project input, in git and walk mode alike. */
export const excludedNames = new Set(['.git', 'node_modules', 'dist', 'web-dist', 'coverage', '.venv', 'vendor', '.spec-torque', '.spectorque']);
export const excludedPath = (path: string) => path.split('/').some(segment => excludedNames.has(segment) || segment.startsWith('.env'));
/** A listed path that may be read at all: `/`-separated, not excluded and not framework scaffolding. */
export const isReadablePath = (path: string) => !path.includes('\\') && !excludedPath(path) && !isFrameworkTemplate(path);

export function isSpecCandidate(path: string, basenameOnly = false, options: DiscoveryOptions = {}): boolean {
  const normalized = path.replaceAll('\\', '/');
  const legacyPath = basenameOnly ? normalized.slice(normalized.lastIndexOf('/') + 1) : normalized;
  const lower = normalized.toLowerCase();
  // H176 (#176): every Markdown file below a generic specification folder (path only: a framework banner is never read here).
  const generic = () => (specsSegment.test(lower) || Boolean(options.specFolders?.length)) &&
    genericFolder(normalized, lower, pathFramework(lower, kittyMission.test(normalized)), options) !== undefined;
  return /\.md$/i.test(normalized) && !isFrameworkTemplate(normalized) && (byName.test(legacyPath) || generic() || kittyWorkPackage.test(normalized) ||
    openSpecProposal.test(normalized) || bmadTask.test(normalized) || zeeContext.test(normalized) ||
    specKitDataModel.test(normalized) || specKitQuickstart.test(normalized) || specKitContract.test(normalized) || specKitResearch.test(normalized));
}
export async function contentHash(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

/** Code-point order, the same in every locale and runtime. */
export const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Scoped = Pick<PathClassification, 'path' | 'role' | 'featureId' | 'archived'>;
/** The folder of a path, with its trailing slash (`specs/` for `specs/001-a`). */
export const directoryOf = (path: string) => { const p = path.replaceAll('\\', '/'); return p.slice(0, p.lastIndexOf('/') + 1); };

/** Whether an artifact belongs to a feature scope: the feature's own artifacts plus active ancestor instructions. */
export function inFeatureScope(artifact: Scoped, feature: string): boolean {
  if (artifact.role !== 'instructions') return artifact.featureId === feature;
  if (artifact.archived) return false;
  return (feature.replaceAll('\\', '/') + '/').startsWith(directoryOf(artifact.path));
}

/**
 * A requested scope path in index form: `/`-separated, without `.` segments or empty, repeated or trailing slashes, so
 * `./specs/`, `specs//001-x` and `specs\\001-x` name `specs/…` and `.` names the root (''). Callers reject `..` and absolute paths.
 */
export const scopePath = (path: string) => path.replaceAll('\\', '/').split('/').filter(segment => segment !== '' && segment !== '.').join('/');
/** Whether a requested path names an indexed document, or a folder holding one; the root ('') always does. */
export const holdsDocuments = (entries: readonly { path: string }[], path: string) => {
  const p = scopePath(path);
  return p === '' || entries.some(entry => entry.path === p || entry.path.startsWith(p + '/'));
};

/** Whether an artifact lies under one of the path prefixes, or is an active instruction file above one of them. */
export function inPathScope(artifact: Scoped, prefixes: string[]): boolean {
  const path = artifact.path.replaceAll('\\', '/');
  return prefixes.some(prefix => {
    const p = scopePath(prefix);
    if (p === '' || path === p || path.startsWith(p + '/')) return true;
    return artifact.role === 'instructions' && !artifact.archived && (p + '/').startsWith(directoryOf(path));
  });
}

/** Whether two artifact lists (sets or assessments) name the same documents in the same order. */
export const samePaths = (a: { artifacts: readonly { path: string }[] }, b: { artifacts: readonly { path: string }[] }) =>
  a.artifacts.length === b.artifacts.length && a.artifacts.every((item, i) => item.path === b.artifacts[i].path);

/** Documents read at once. Larger work trees are read one feature (or folder) at a time. */
export const READ_LIMIT = 500;
/** The largest document read, in bytes. */
export const SIZE_LIMIT = 1_000_000;
/** Whether a whole work tree fits one read: an index with its entries, or a host's document total. */
export const fitsReadLimit = (index: { entries: readonly unknown[] } | { total: number }) => ('total' in index ? index.total : index.entries.length) <= READ_LIMIT;

export interface FeatureSummary { id: string; framework: Framework; layout: boolean; artifacts: number }

/** The selectable features: non-archived spec-role feature IDs. Known layouts first, then generic groups, each by ID. */
export function listFeatures(artifacts: readonly Pick<PathClassification, 'role' | 'framework' | 'featureId' | 'archived'>[]): FeatureSummary[] {
  const byId = new Map<string, FeatureSummary>();
  for (const a of artifacts) if (!a.archived && a.role === 'spec' && !byId.has(a.featureId)) byId.set(a.featureId, { id: a.featureId, framework: a.framework, layout: a.framework !== 'generic', artifacts: 0 });
  for (const a of artifacts) { const f = byId.get(a.featureId); if (f && a.role !== 'instructions') f.artifacts++; }
  return [...byId.values()].sort((a, b) => Number(b.layout) - Number(a.layout) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** What a feature adds up to, in order. The other roles do not say how complete it is. */
const UNIT_ROLES = ['spec', 'plan', 'tasks'] as const satisfies Role[];
export interface DocumentUnit extends FeatureSummary { roles: Role[] }
/** The selectable features with the roles they hold, decided by path, so an index that never read a document has them too. */
export function documentUnits(artifacts: readonly Pick<PathClassification, 'role' | 'framework' | 'featureId' | 'archived'>[]): DocumentUnit[] {
  const roles = new Map<string, Set<Role>>();
  for (const { archived, featureId, role } of artifacts) {
    if (archived) continue;
    if (!roles.has(featureId)) roles.set(featureId, new Set());
    roles.get(featureId)!.add(role);
  }
  return listFeatures(artifacts).map(feature => ({ ...feature, roles: UNIT_ROLES.filter(role => roles.get(feature.id)!.has(role)) }));
}
