export const SCHEMA: string;
export const CLASSES: string[];
export const TRUST_MODES: string[];
export const PROFILE_MODES: string[];
export const SCENARIOS: { id: string; title: string; question: string }[];
export const HOSTS: Record<string, { name: string; script: string; route: string }>;
export const COVERAGE: Record<string, Record<string, { status: 'asserted' | 'not-asserted' | 'not-applicable'; note?: string; reason?: string }>>;
export interface MatrixRow {
  id: string; host: string; platform: string; arch: string; status: 'ci-automated' | 'owner-run' | 'inaccessible' | 'unsupported';
  evidenceClass?: string; workflow?: string; job?: string; runner?: string; route?: string; reason?: string; variant?: string;
}
export const MATRIX: MatrixRow[];
export const DESKTOP_HOSTS: Record<string, { name: string; package: string; required: string[] }>;
