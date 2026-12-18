export type State = Record<string, any> & { version: string };
export function readState(version: string): State;
export function phase(state: State): { phase: string; who: string; next: string };
export function isNotFound(error: unknown): boolean;
export function openRows(body: string | null | undefined): number;
export function directoryRows(issue: { state?: string; body?: string | null } | null | undefined): number | null;
