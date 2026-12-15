export function readArtifact(path: string): Promise<Map<string, Uint8Array>>;
export function readTar(bytes: Uint8Array): Map<string, Uint8Array>;
