// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OwnerEntry = any;
export const OWNER_SCHEMA: string;
export const DEFAULT_RECORD: string;
export function template(rowId: string): OwnerEntry;
export function checklist(rowId: string): string;
export function validateOwnerEvidence(entry: unknown, options?: { now?: Date }): string[];
export function verifyRecord(path: string): Promise<string[]>;
export function fileEvidence(path: string, entry: unknown, options?: { now?: string }): Promise<OwnerEntry>;
export function decodeText(bytes: Uint8Array): string;
