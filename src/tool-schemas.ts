// Tool input schemas shared by the stdio server (src/node) and the hosted one (src/remote): zod and src/core only.
import { z } from 'zod';
import { classifyArtifact } from './core/artifacts.js';
export const documentSchema = z.object({ path: z.string().min(1).max(500), content: z.string().max(1_000_000) });
export const setSchema = z.object({ name: z.string().min(1).max(200), artifacts: z.array(documentSchema).max(500) });
const builderShape = { name: z.string().min(1).max(120), purpose: z.string().min(1).max(5000), actors: z.string().max(5000), behavior: z.union([z.string().min(1).max(20000), z.array(z.string().max(5000)).min(1).max(200)]).describe('One behavior per line or per array item; each becomes its own requirement.'), success: z.string().max(10000), exclusions: z.string().max(5000), dependencies: z.string().max(5000), failures: z.string().max(5000), privacy: z.string().max(5000), language: z.enum(['en', 'es']),
  questions: z.string().max(5000).optional().describe('The user\'s own open questions, one per line. They stay open in the draft, apart from template prompts.'),
};
/** The guided builder's answers; the stdio server adds `feature`, the hosted one has no work tree to read it from. */
export const builderAnswersSchema = z.object(builderShape);
export const builderSchema = z.object({ ...builderShape,
  feature: z.string().min(1).max(4096).optional().describe('Feature ID to draft against (discover_specs index:true): the draft follows its ID families, next free numbers and NNN- folder prefix in a new sibling folder, and never overwrites files.') });
/** A set supplied as text carries no `.spectorque.json` configuration (no `decisions`): only a work-tree read applies it. */
export function parseSet(input: unknown) { const value = setSchema.parse(input); return { name: value.name, artifacts: value.artifacts.map(a => classifyArtifact(a.path, a.content)) }; }

