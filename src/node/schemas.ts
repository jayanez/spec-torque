import { z } from 'zod';
import { classifyArtifact } from '../core/artifacts.js';
export const documentSchema = z.object({ path: z.string().min(1).max(500), content: z.string().max(1_000_000) });
export const setSchema = z.object({ name: z.string().min(1).max(200), artifacts: z.array(documentSchema).max(500) });
export const builderSchema = z.object({ name: z.string().min(1).max(120), purpose: z.string().min(1).max(5000), actors: z.string().max(5000), behavior: z.union([z.string().min(1).max(20000), z.array(z.string().max(5000)).min(1).max(200)]).describe('One behavior per line or per array item; each becomes its own requirement.'), success: z.string().max(10000), exclusions: z.string().max(5000), dependencies: z.string().max(5000), failures: z.string().max(5000), privacy: z.string().max(5000), language: z.enum(['en', 'es']),
  questions: z.string().max(5000).optional().describe('The user\'s own open questions, one per line. They stay open in the draft, apart from template prompts.'),
  feature: z.string().min(1).max(4096).optional().describe('Feature ID to draft against (discover_specs index:true): the draft follows its ID families, next free numbers and NNN- folder prefix in a new sibling folder, and never overwrites files.') });
export const proposalSchema = z.object({ id: z.string().min(1), path: z.string().min(1).max(500), baseHash: z.string().regex(/^[a-f0-9]{64}$/), line: z.number().int().positive(), original: z.string().max(1_000_000), replacement: z.string().min(1).max(20000), reason: z.string().max(5000), source: z.enum(['human', 'host', 'provider', 'rule']) });
export const rewriteSchema = z.object({ document: documentSchema, line: z.number().int().positive(), context: z.string().max(12000).default(''), language: z.enum(['en', 'es']).default('en'), provider: z.object({ kind: z.enum(['ollama', 'openai']), model: z.string().min(1).max(200), apiKey: z.string().max(1000).optional() }) });
/** A set supplied as text carries no `.spectorque.json` configuration (no `decisions`): only a work-tree read applies it. */
export function parseSet(input: unknown) { const value = setSchema.parse(input); return { name: value.name, artifacts: value.artifacts.map(a => classifyArtifact(a.path, a.content)) }; }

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
