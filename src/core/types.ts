export type Role = 'spec' | 'plan' | 'tasks' | 'instructions' | 'context';
export type Language = 'en' | 'es';
export type Framework = 'spec-kit' | 'spec-kitty' | 'openspec' | 'kiro' | 'bmad' | 'zeespec' | 'generic';
export type Status = 'supported' | 'partial' | 'missing' | 'unknown' | 'not_applicable';
export interface Artifact { path: string; content: string; role: Role; framework: Framework; featureId: string; archived: boolean }
export interface ArtifactSet { name: string; artifacts: Artifact[] }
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
  name: string; purpose: string; actors: string; behavior: string; success: string;
  exclusions: string; dependencies: string; failures: string; privacy: string;
  language: Language;
}
export interface AnalyzeOptions { notApplicable?: Record<string, string> }
