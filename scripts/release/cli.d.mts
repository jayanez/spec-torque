export function parseArgs(argv: string[], valued?: string[]): { positional: string[]; flags: Set<string>; values: Record<string, string> };
export function isMain(url: string): boolean;
export function run(command: string, args: string[], options?: Record<string, unknown>): string;
export const VERSION_PATTERN: RegExp;
export const REPOSITORY: string;
export const NPM_PACKAGES: string[];
export function escapeRegExp(text: string): string;
