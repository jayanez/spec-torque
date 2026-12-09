export type EvidenceEntry = { seq: number; schema: number; id: string; prev: string; filedAt: string; record: any };
export const ROWS: Record<string, { editor: string; match: RegExp; checks: string[] }>;
export function template(row: string): Record<string, any>;
export function validate(record: unknown): string[];
export function logHead(log: string): string;
export function verifyLog(log: string, options?: { head?: string }): EvidenceEntry[];
export function file(record: any, log?: string, now?: Date): EvidenceEntry;
