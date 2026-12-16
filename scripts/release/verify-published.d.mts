export type Check = { id: string; ok: boolean; detail: string; publishedAt?: string };
export type Result = { version: string; ok: boolean; checks: Check[] };
export const MEASUREMENTS: string;
export function parseSums(text: string): Map<string, string>;
export function verify(version: string, options?: { fetch?: typeof fetch; token?: string }): Promise<Result>;
export function formatTime(iso: string): string;
export function addDays(iso: string, days: number): string;
export function measurementRows(result: Result): { surface: string; cells: string[] }[];
export function writeRows(markdown: string, rows: { surface: string; cells: string[] }[], version: string): string;
