import { z } from 'zod';
import { FRAMEWORKS, PLANNING_ARTIFACT_STATUSES, PLANNING_ISSUES, PLANNING_NEXT, PLANNING_RELATIONS, PLANNING_REVIEW, PLANNING_VIEWS } from '../core/types.js';
import { documentSchema } from '../tool-schemas.js';
export { documentSchema, setSchema, builderSchema, parseSet, refinementAnswer, refinementLanguage, refinementLine } from '../tool-schemas.js';
export const proposalSchema = z.object({ id: z.string().min(1), path: z.string().min(1).max(500), baseHash: z.string().regex(/^[a-f0-9]{64}$/), line: z.number().int().positive(), original: z.string().max(1_000_000), replacement: z.string().min(1).max(20000), reason: z.string().max(5000), source: z.enum(['human', 'host', 'provider', 'rule']) });
export const rewriteSchema = z.object({ document: documentSchema, line: z.number().int().positive(), language: z.enum(['en', 'es']).default('en'), provider: z.object({ kind: z.enum(['ollama', 'openai']), model: z.string().min(1).max(200), apiKey: z.string().max(1000).optional() }) });
/** The changed set and its base revision, as MCP scopes and Codex viewer packets name them. */
export const scopedSelection = { changed: z.boolean().optional(), base: z.string().max(200).optional() };
export const scopedExportSchema = z.object({
  root: z.string().min(1).max(32768),
  feature: z.string().max(4096).nullable(),
  ...scopedSelection,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.iso.datetime(),
});

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
/** A stored confirmation (#216), validated whenever the file is read: unknown keys are refused, as are malformed hashes and times. */
export const confirmationSchema = z.strictObject({
  practiceId: z.string().min(1).max(10),
  evidence: z.array(z.strictObject({ path: z.string().min(1).max(500), line: z.number().int().positive(), text: z.string().max(300) })).min(1).max(20),
  reviewer: z.string().min(1).max(100),
  confirmedAt: z.iso.datetime(),
  revision: sha256,
  artifacts: z.array(z.strictObject({ path: z.string().min(1).max(500), hash: sha256 })).min(1).max(20),
});
export const confirmationFileSchema = z.strictObject({ schemaVersion: z.literal('1.0'), confirmations: z.array(confirmationSchema).max(2000) });
/** What the workbench sends to confirm a practice: the cited lines and the hash of each cited document it displayed. */
export const confirmRequestSchema = z.object({
  practiceId: z.string().min(1).max(10),
  evidence: z.array(z.object({ path: z.string().min(1).max(500), line: z.number().int().positive() })).min(1).max(20),
  reviewer: z.string().max(400),
  revision: sha256,
  artifacts: z.array(z.object({ path: z.string().min(1).max(500), hash: sha256 })).min(1).max(20),
  approved: z.literal(true),
});

/** StatusReportV1 (`src/core/types.ts`): every planning signal and problem cites a document and a 1-based line. */
const planningSource = z.strictObject({ path: z.string().min(1), line: z.number().int().positive() });
const cited = <T extends z.ZodRawShape>(shape: T) => z.strictObject({ ...planningSource.shape, ...shape });
export const statusReportSchema = z.strictObject({
  schemaVersion: z.literal('1.0'),
  view: z.enum(PLANNING_VIEWS),
  units: z.array(z.strictObject({
    id: z.string().min(1),
    framework: z.enum(FRAMEWORKS),
    title: z.string(),
    parent: z.string().optional(),
    evidence: z.array(planningSource).min(1),
    states: z.array(cited({ value: z.string() })),
    tasks: z.array(cited({ checked: z.boolean(), phase: z.string() })),
    links: z.array(cited({ kind: z.enum(PLANNING_RELATIONS), target: z.string() })),
    feature: z.string().optional(),
    milestone: z.string().optional(),
    order: z.number().int().positive().optional(),
    explicitDependencies: z.boolean().optional(),
    artifacts: z.array(cited({ id: z.string(), status: z.enum(PLANNING_ARTIFACT_STATUSES), requires: z.array(z.string()), missing: z.array(z.string()) })).optional(),
    trackers: z.array(cited({ number: z.number().int().positive(), state: z.enum(['open', 'closed']).optional(), snapshot: planningSource.optional() })).optional(),
    refined: z.boolean().optional(),
    human: z.boolean().optional(),
    issues: z.array(cited({ code: z.enum(PLANNING_ISSUES) })),
    next: z.enum(PLANNING_NEXT).optional(),
    review: z.enum(PLANNING_REVIEW).optional(),
  })),
  groups: z.array(z.array(z.string())),
  affected: z.array(z.strictObject({ id: z.string(), via: z.string().optional(), source: planningSource })),
  scope: z.strictObject({ feature: z.string().optional(), paths: z.array(z.string()).optional(), changed: z.boolean().optional(), base: z.string().optional() }).optional(),
  // The change report has its own contract (ChangeReport, schema 1.0).
  changes: z.object({}).loose().optional(),
});
