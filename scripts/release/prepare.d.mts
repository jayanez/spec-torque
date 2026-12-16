import type { Plan } from './qualification-plan.mjs';
export function dateChangelog(text: string, version: string, date: string): string;
export function issueBody(version: string, plan: Plan & { base: string; changed: number }, base: string): string;
export function isDate(text: string): boolean;
