// Tool input schemas shared by the stdio server (src/node) and the hosted one (src/remote): zod and src/core only.
import { z } from 'zod';
import { classifyArtifact } from './core/artifacts.js';
export const documentSchema = z.object({ path: z.string().min(1).max(500), content: z.string().max(1_000_000) });
export const setSchema = z.object({ name: z.string().min(1).max(200), artifacts: z.array(documentSchema).max(500) });
/** An answer the user may leave open: `draftArtifacts` turns an empty one into an open question. */
const decision = (max: number) => z.string().max(max).describe('Only what the user or the supplied documents state. Send an empty string when it is undecided: the draft then keeps it as an open question.');
/** The refinement arguments both servers share; they mirror what `checkPreservation` refuses. */
export const refinementLine = z.number().int().positive().describe('1-based line number in the document.');
/** The language of the prompt and of the rewrite it asks for. */
export const refinementLanguage = z.enum(['en', 'es']).default('en').describe('Language to write the rewrite in, normally that of the document.');
export const refinementAnswer = {
  replacement: z.string().max(20_000).describe('The whole new line, as a single line of at most 20,000 characters. Keep every identifier, quantity, label (such as SHA256) and obligation word, and copy each negative clause (not, never, without, unless...) verbatim. Adding a quantity, obligation or negative clause is refused, and so is an identifier the document does not define, except one new requirement ID that starts a line without one. Put an unknown value in [NEEDS CLARIFICATION: ...], whose text is exempt except for identifiers. The error names the token or clause.'),
  reason: z.string().describe('Why the wording changes; returned in the proposal.'),
};
const builderShape = { name: z.string().min(1).max(120).describe('Name of the feature or project: it titles the documents and names their folder.'), purpose: z.string().min(1).max(5000).describe('What the feature is for, as the user or the supplied documents state it. Required: ask the user when it is unknown.'), actors: decision(5000), behavior: z.union([z.string().min(1).max(20000), z.array(z.string().max(5000)).min(1).max(200)]).describe('One behavior per line or per array item; each becomes its own requirement.'), success: decision(10000), exclusions: decision(5000), dependencies: decision(5000), failures: decision(5000), privacy: decision(5000), language: z.enum(['en', 'es']).describe('Language of the headings and fixed text of the draft. The answers are not translated.'),
  questions: z.string().max(5000).optional().describe('The user\'s own open questions, one per line. They stay open in the draft, apart from template prompts.'),
};
/** The guided builder's answers; the stdio server adds `feature`, the hosted one has no work tree to read it from. */
export const builderAnswersSchema = z.object(builderShape);
export const builderSchema = z.object({ ...builderShape,
  feature: z.string().min(1).max(4096).optional().describe('Feature ID to draft against (discover_specs index:true): the draft follows its ID families, next free numbers and NNN- folder prefix in a new sibling folder, and never overwrites files.') });
/** A set supplied as text carries no `.spectorque.json` configuration (no `decisions`): only a work-tree read applies it. */
export function parseSet(input: unknown) { const value = setSchema.parse(input); return { name: value.name, artifacts: value.artifacts.map(a => classifyArtifact(a.path, a.content)) }; }
