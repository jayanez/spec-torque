export type Row = { id: string; title: string; record: string };
export type Surface = { id: string; title: string; paths: string[]; workflows: string[]; interactive: Row[] };
export type Plan = { surfaces: { id: string; title: string; files: number }[]; workflows: string[]; interactive: (Row & { surface: string })[]; unmatched: string[] };
export function globToRegExp(glob: string): RegExp;
export function loadSurfaces(path?: string): Promise<Surface[]>;
export function planFor(changed: string[], surfaces: Surface[]): Plan;
export function versionOnly(diff: string): boolean;
export function changedSince(baseRef: string, cwd?: string): string[];
export function toMarkdown(plan: Plan & { changed: number }, base: string): string;
