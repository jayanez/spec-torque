export type State = Record<string, any> & { version: string };
export function readState(version: string): State;
export function phase(state: State): { phase: string; who: string; next: string };
