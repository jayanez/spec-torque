import { createHash } from 'node:crypto';
import { z } from 'zod';

export const uuid = z.string().uuid();
export const sha256 = z.string().regex(/^[a-f0-9]{64}$/u);
export const gitSha = z.string().regex(/^[a-f0-9]{40}$/u);
export const ruleId = z.string().regex(/^[EPIC]\d+\.\d+$/u);
export const retentionMs = 30 * 24 * 60 * 60 * 1000;

const fields = {
  revision: uuid,
  unit: uuid,
  engineSha: gitSha,
  engineVersion: z.string().regex(/^\d+\.\d+\.\d+$/u),
  rule: ruleId,
  language: z.enum(['en', 'es', 'mixed', 'unknown']),
  format: z.enum(['openspec', 'spec-kit', 'spec-kitty', 'kiro', 'bmad', 'zeespec', 'generic']),
  source: z.enum(['finding', 'unflagged_review']),
  disposition: z.enum(['correct', 'false_positive', 'uncertain', 'missed']),
  createdAt: z.iso.datetime(),
};
export const eventV2 = z.strictObject({
  schemaVersion: z.literal(2),
  ...fields,
  set: uuid,
  sourceHash: sha256,
  line: z.number().int().positive(),
  provenance: z.enum(['operator', 'synthetic']),
}).refine(row => row.source === 'finding' ? row.disposition !== 'missed' :
  row.disposition === 'missed' || row.disposition === 'uncertain', 'Disposition conflicts with source');

export const feedbackEvent = z.union([
  eventV2,
  z.strictObject({ schemaVersion: z.literal(1), ...fields })
    .refine(row => (row.disposition === 'missed') === (row.source === 'unflagged_review')),
]);
export type FeedbackEvent = z.infer<typeof feedbackEvent>;

export function eventId(row: FeedbackEvent): string {
  const key = [row.revision, row.unit, row.engineSha, row.rule, row.disposition];
  if (row.schemaVersion === 2) key.push(row.set, row.sourceHash, String(row.line), row.source, row.provenance);
  return createHash('sha256').update(JSON.stringify(key)).digest('hex');
}

export function expiresAt(row: FeedbackEvent): number {
  return Date.parse(row.createdAt) + retentionMs;
}

export function exportEvent(row: FeedbackEvent) {
  return {
    schemaVersion: row.schemaVersion, engineVersion: row.engineVersion, rule: row.rule,
    language: row.language, format: row.format, source: row.source, disposition: row.disposition,
  };
}
