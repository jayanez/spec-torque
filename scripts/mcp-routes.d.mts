export type McpHost = 'claude' | 'codex' | 'gemini' | 'opencode';
export type ListingStatus = 'connected' | 'pending-approval' | 'disabled' | 'failed' | 'configured' | 'absent' | 'unknown';
export const HOSTS: McpHost[];
export const SERVER_NAME: string;
export const TOOLS: string[];
export function routeFor(host: McpHost, server: { command: string; args: string[] }, scope?: 'user' | 'project'): { add: string[]; list: string[]; file: string | null };
export function isolatedEnvironment(host: McpHost, home: string, inherited?: NodeJS.ProcessEnv): Record<string, string>;
export function listingStatus(host: McpHost, output: string, name?: string): ListingStatus;
export function geminiSkills(output: string): string[];
