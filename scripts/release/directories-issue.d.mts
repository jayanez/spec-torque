import type { Result } from './directory-artifacts.mjs';
export const LABEL: string;
export function directoriesTitle(version: string): string;
export function directoriesIssue(result: Pick<Result, 'version' | 'claude' | 'codexSkills'>): { title: string; body: string };
