export type Role = 'spec' | 'plan' | 'tasks' | 'instructions' | 'context';
export type Language = 'en' | 'es';
export const FRAMEWORKS = ['spec-kit', 'spec-kitty', 'openspec', 'kiro', 'bmad', 'zeespec', 'generic'] as const;
export type Framework = (typeof FRAMEWORKS)[number];
export type Status = 'supported' | 'partial' | 'missing' | 'unknown' | 'not_applicable';
export interface Artifact { path: string; content: string; role: Role; framework: Framework; featureId: string; archived: boolean }
/** H189 (#189): where an active specification document that a scope does not read defines a requirement ID. */
export interface OutsideDefinition { id: string; path: string; line: number }
/** `outside`: the definitions of the work tree's other active specifications, when the set is a scope of it (H189). */
/** H188 (#188): project decision markers and headings from `.spectorque.json` (`specs.decisions`); both lists are trimmed and at most 20 long. */
export interface DecisionConfig { markers: string[]; headings: string[] }
/** `decisions`: the project's decision markers and headings, when the set is read from a work tree that declares them (H188). */
export interface ArtifactSet { name: string; artifacts: Artifact[]; outside?: OutsideDefinition[]; decisions?: DecisionConfig }
export interface Evidence { path: string; line: number; text: string }
/** Values interpolated into a coded message; `roles` is the only list parameter. */
export type MessageParams = Record<string, string | number | readonly Role[]>;
/**
 * `code` and `params` (98b, #98) identify the message: `message` and `suggestion` are its canonical English rendering.
 * A finding code is `<practiceId>.<slug>`; codes are a public, versioned contract (see docs/architecture.md).
 */
export interface Finding { id: string; practiceId: string; dimension: string; severity: 'error' | 'warning' | 'info'; code: string; params: MessageParams; message: string; suggestion: string; evidence: Evidence[]; source: 'rule' }
/** `reasonCode` and `reasonParams` (98b) identify `reason`; `suggestion` is the practice's `fix.<id>` text. */
export interface PracticeResult { id: string; dimension: string; title: string; status: Status; evidence: Evidence[]; reasonCode: string; reasonParams: MessageParams; reason: string; suggestion: string }
export interface DimensionResult { id: string; title: string; category: string; score: number | null; evaluated: number; applicable: number }
export interface Assessment {
  schemaVersion: '1.1'; engineVersion: string; rubricVersion: string; id: string; createdAt: string; name: string;
  artifacts: (Omit<Artifact, 'content'> & { hash: string })[];
  practices: PracticeResult[]; findings: Finding[]; dimensions: DimensionResult[];
  summary: { score: number | null; maximum: 30; reachable: number | null; assessedDimensions: number; supported: number; partial: number; missing: number; unknown: number; notApplicable: number };
  decisions: Evidence[];
  traceability: { from: string; to: string; evidence: Evidence; resolved: boolean }[];
}
export interface PatchProposal {
  id: string; path: string; baseHash: string; line: number; original: string; replacement: string; reason: string;
  source: 'human' | 'host' | 'provider' | 'rule';
}
export interface BuilderAnswers {
  /** One behavior per line, or one per array item (#191): each becomes its own requirement. */
  name: string; purpose: string; actors: string; behavior: string | readonly string[]; success: string;
  exclusions: string; dependencies: string; failures: string; privacy: string;
  language: Language;
  /** The user's own open questions, one per line (#191). */
  questions?: string;
  /** A feature ID to draft against: the draft follows its convention and goes into a new sibling folder (#191). */
  feature?: string;
}
export interface AnalyzeOptions { notApplicable?: Record<string, string> }

/** Change report (#130): a scope of the work tree compared with a base revision. See docs/architecture.md, public contracts. */
export type DefinitionChangeKind = 'added' | 'removed' | 'modified';
/** One side of a definition: where it starts and the lines it owns, the defining line first. */
export interface DefinitionSide { path: string; line: number; text: string[] }
export interface DefinitionChange { id: string; feature: string; kind: DefinitionChangeKind; base: DefinitionSide | null; head: DefinitionSide | null }
export type CitationForm = 'direct' | 'range' | 'qualified';
export interface Citation { id: string; feature: string; form: CitationForm }
/** An unchanged work-tree line that cites a changed ID: a yes/no question for a person or the host model. */
export interface ChangeCheck { path: string; line: number; text: string; cites: Citation[] }
/**
 * `all`: the whole work tree (the default when each side fits one read). `changed`: only the features changed since the
 * base (the default otherwise). `feature` and `paths`: the caller's choice. `features` lists the features read on either side.
 */
export interface ChangeScope { mode: 'all' | 'changed' | 'feature' | 'paths'; features: string[]; paths: string[] | null }
export interface ChangeReport {
  schemaVersion: '1.0';
  base: { requested: string; commit: string; assessment: string };
  head: { assessment: string; uncommitted: boolean };
  engineVersion: string; rubricVersion: string;
  scope: ChangeScope;
  definitions: DefinitionChange[];
  checks: ChangeCheck[];
  outOfScope: ChangeCheck[];
  findings: { added: Finding[]; removed: Finding[] };
  lines: { total: number; changed: number; impacted: number };
  limit: string;
}
/** What git knows about a comparison, passed to the pure core as plain data. */
export interface ChangeContext {
  base: { requested: string; commit: string };
  uncommitted: boolean;
  scope: ChangeScope;
  /** Features outside the scope with a changed document since the base (from paths only; nothing read). */
  changedOutside: string[];
  /** Features that a `paths` scope reads only in part; the limit names them. */
  partial: string[];
}

// ---- Planning report (StatusReportV1) ----
/** Which planning report: document status, the declared dependency order, or potential impact since a base. */
export const PLANNING_VIEWS = ['status', 'roadmap', 'impact'] as const;
export type PlanningView = (typeof PLANNING_VIEWS)[number];

export const isPlanningView = (value: unknown): value is PlanningView => (PLANNING_VIEWS as readonly unknown[]).includes(value);
/** Why a scope could not be read: the cause a ScopeError names, which every surface may translate. */
export type ScopeReason = 'git' | 'base' | 'limit' | 'feature' | 'config' | 'depth' | 'size' | 'path';
/** A document and 1-based line, as every planning signal and problem cites it. */
export interface PlanningSource { path: string; line: number }
/** A declared relation between planning units, or to a document a schema expects (`artifact`) or a plan covers (`covers`). */
export const PLANNING_RELATIONS = ['requires', 'replaced-by', 'replaces', 'upstream', 'downstream', 'covers', 'artifact'] as const;
export type PlanningRelation = (typeof PLANNING_RELATIONS)[number];
/** Every problem a planning report can name. Codes are a public contract, like finding codes. */
export const PLANNING_ISSUES = [
  'invalid', 'unrecognized-roadmap', 'duplicate', 'unresolved', 'ambiguous-path', 'conflict', 'open-tasks',
  'requires-cycle', 'replaces-cycle', 'inconsistent-dependency', 'review-replacement', 'decision', 'question', 'drift',
  'snapshot-only', 'missing-definition', 'legacy-bmad', 'custom-schema', 'not-observed', 'shared-artifact',
  'issue-not-observed', 'issue-open', 'issue-closed',
] as const;
export type PlanningIssue = (typeof PLANNING_ISSUES)[number];
export const PLANNING_NEXT = ['resolve-dependency', 'clarify', 'refine', 'reconcile', 'review-evidence'] as const;
export type PlanningNext = (typeof PLANNING_NEXT)[number];
export const PLANNING_REVIEW = ['blocked', 'review', 'unknown', 'prerequisites-recorded'] as const;
export type PlanningReview = (typeof PLANNING_REVIEW)[number];
export const PLANNING_ARTIFACT_STATUSES = ['done', 'ready', 'blocked', 'skipped'] as const;
export type PlanningArtifactStatus = (typeof PLANNING_ARTIFACT_STATUSES)[number];
/** One planned item (feature, work package, ticket, roadmap entry or OpenSpec change) with its cited evidence. */
export interface PlanningUnit {
  id: string;
  framework: Framework;
  title: string;
  parent?: string;
  evidence: PlanningSource[];
  states: (PlanningSource & { value: string })[];
  tasks: (PlanningSource & { checked: boolean; phase: string })[];
  links: (PlanningSource & { kind: PlanningRelation; target: string })[];
  /** The root-relative `Spec dir` a roadmap item names. */
  feature?: string;
  milestone?: string;
  order?: number;
  /** Whether a dependency field was written, even an empty one: `none` differs from an absent field. */
  explicitDependencies?: boolean;
  artifacts?: (PlanningSource & { id: string; status: PlanningArtifactStatus; requires: string[]; missing: string[] })[];
  trackers?: (PlanningSource & { number: number; state?: 'open' | 'closed'; snapshot?: PlanningSource })[];
  refined?: boolean;
  human?: boolean;
  issues: (PlanningSource & { code: PlanningIssue })[];
  next?: PlanningNext;
  review?: PlanningReview;
}
/** The planning report of CLI `--json`, MCP `spectorque_status` and the `report` of the workbench's `GET /api/planning`. */
export interface StatusReportV1 {
  schemaVersion: '1.0';
  view: PlanningView;
  units: PlanningUnit[];
  /** Document dependency levels: units whose declared prerequisites are complete or in an earlier level. */
  groups: string[][];
  affected: { id: string; via?: string; source: PlanningSource }[];
  scope?: { feature?: string; paths?: string[]; changed?: boolean; base?: string };
  changes?: ChangeReport;
}
