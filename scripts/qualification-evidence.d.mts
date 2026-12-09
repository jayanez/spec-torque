export { SCHEMA } from './qualification-data.mjs';
// Records are plain JSON documents; the tests and workflows read them by field name.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type EvidenceRecord = any;
export function sha256File(path: string): Promise<string>;
export function fixtureDigest(root: string, names: string[]): Promise<{ name: string; sha256: string; files: number }[]>;
export function fromNative(host: string, native: unknown): EvidenceRecord;
export function buildRecord(input: { host: string; variant: string; native?: unknown; facts: unknown; fixtures: unknown[]; packageSha256?: string; packageName?: string; route?: string; evidenceClass?: string; client?: { name?: string; version?: string } }): EvidenceRecord;
export function validateRecord(record: EvidenceRecord): string[];
export function renderMarkdown(record: EvidenceRecord): string;
export function renderMatrixMarkdown(): string;
export function factsFromEnvironment(environment: NodeJS.ProcessEnv, extra?: { runner?: string }): unknown;
