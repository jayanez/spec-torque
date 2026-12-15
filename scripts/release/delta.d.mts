export type FileChange = { path: string; change: 'added' | 'removed' | 'changed'; kind: 'runtime' | 'other' };
export type ArtifactDelta = { artifact: string; status: 'added' | 'removed' | 'changed' | 'identical'; files: FileChange[] };
export type Delta = { artifacts: ArtifactDelta[]; runtimeChanged: boolean };
export function artifactKey(name: string): string;
export function isRuntimePath(path: string): boolean;
export function diffFiles(base: Map<string, Uint8Array>, head: Map<string, Uint8Array>): FileChange[];
export function delta(baseDir: string, headDir: string): Promise<Delta>;
export function toMarkdown(delta: Delta): string;
