import { z } from 'zod';
import { eventV2, gitSha, ruleId, sha256, uuid } from './feedback-schema.js';

export const language = z.enum(['en', 'es']);
export const categories = [
  'actor', 'obligation', 'exclusion', 'quantity', 'unit', 'identifier', 'open_decision',
] as const;
const category = z.enum(categories);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
export const packetSchema = z.strictObject({
  split: z.enum(['development', 'holdout']),
  set: uuid,
  documents: z.array(z.strictObject({
    lineage: slug,
    revision: uuid,
    path: z.string().regex(/^openspec\/specs\/[a-z0-9-]+\/spec\.md$/u),
    language,
    text: z.string().min(1).max(20_000),
    units: z.array(z.strictObject({
      id: uuid,
      caseId: slug,
      rule: z.literal('E1.4').optional(),
      line: z.number().int().positive(),
      contextLines: z.array(z.number().int().positive()),
    })).min(1),
  })).min(1),
});
export type Packet = z.infer<typeof packetSchema>;

export const selectionSchema = z.array(z.strictObject({
  id: sha256,
  event: eventV2,
  decision: z.strictObject({
    candidate: z.enum(['bounded-duration-phrase', 'month-enumeration']),
    rationale: z.string().min(10),
  }),
}));

export const freezeSchema = z.strictObject({
  engineSha: gitSha,
  engineSourceHash: sha256,
  developmentHash: sha256,
  selectionHash: sha256,
  developmentLabelsHash: sha256,
  replayAsOf: z.iso.datetime(),
  holdoutHash: sha256.nullable(),
  monthEnumerationEngine: z.strictObject({
    commit: gitSha,
    bundleHash: sha256,
    version: z.string().regex(/^\d+\.\d+\.\d+$/u),
  }).optional(),
});

export const labelsSchema = z.array(z.strictObject({
  caseId: slug,
  sourceHash: sha256,
  rule: ruleId,
  detector: z.enum(['issue', 'clear', 'unknown']),
  provenance: z.enum(['synthetic_development', 'independent_adjudication']),
  evidenceLines: z.array(z.number().int().positive()).min(1),
  clarification: z.array(category).nullable(),
  rationale: z.string().min(10),
}));
export type Label = z.infer<typeof labelsSchema>[number];
