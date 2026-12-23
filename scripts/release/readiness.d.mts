export type Check = { id: string; level: 'error' | 'warning'; ok: boolean; detail: string };
export type Pin = { file: string; sha: string; path: string; exists: boolean; current: boolean | null; removed?: boolean };
export type ReadinessInput = {
  version: string; readme: string; changelog: string; compatibility: string; today: string; released: string | null;
  versionCopies: { path: string; value: string }[];
  releasedCopies: { path: string; field: string; value: string }[];
  pins: Pin[];
  docs: { stale: { path: string; commits: string[] }[]; texts: { path: string; content: string }[] };
  captures: { stale: boolean; uiDate: string | null; captureDate: string | null };
};
export const DESCRIBED: Record<string, string[]>;
export function pinnedUrls(cwd?: string): Promise<{ file: string; sha: string; path: string }[]>;
export function evaluate(input: ReadinessInput): Check[];
export function latestToday(now?: number): string;
export function gather(options?: { base?: string; today?: string }): Promise<ReadinessInput>;
export function latestTag(cwd?: string): string | undefined;
