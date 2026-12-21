type ManifestVersions = {
  version: string;
  packages: { version: string }[];
  plugins: { source: { version: string } }[];
};

type JsonTarget = {
  path: string;
  kind: 'json';
  get(manifest: ManifestVersions): string | undefined;
  set(manifest: ManifestVersions, value: string): void;
};

type TextTarget = {
  path: string;
  kind: 'text';
  get(text: string): string | undefined;
  set(text: string, value: string): string;
};

type VersionTarget = JsonTarget | TextTarget;

export const VERSION_TARGETS: readonly JsonTarget[];
export const RELEASED_TARGETS: readonly (VersionTarget & { field: 'version' | 'date' })[];
export function releasedVersion(): Promise<{ version: string; date: string }>;
export function productVersion(): Promise<string>;
export function readTarget(target: VersionTarget): Promise<string | undefined>;
export function writeTarget(target: VersionTarget, version: string): Promise<void>;
