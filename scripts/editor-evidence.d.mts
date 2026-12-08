export const DEFAULT_LOG: string;
export const RESULTS: string[];
export const BASELINE: string[];
export const MODEL_CHECKS: string[];
export const ROWS: Record<string, { editor: string; checks: string[] }>;
export function template(row: string): Record<string, any>;
export function validate(record: unknown): string[];
export function verifyLog(log: string): { seq: number; id: string; prev: string; filedAt: string; record: any }[];
export function file(record: any, log?: string, now?: Date): { seq: number; id: string; prev: string; filedAt: string; record: any };
