/**
 * H217c (#217, increment 3 of #172) judge, frozen with docs/precision-h217c.md before the candidate: I1.1 (standardized document
 * structure) becomes `supported` when every work document opens with a title, has sections and keeps its headings in order, and
 * nothing else moves (harness: h217.ts). The judge reads the headings with its own code, from the documents:
 *
 *   unit      a non-archived document with role `spec`, `plan` or `tasks`;
 *   heading   a line outside fences that starts with one to six `#` and a space or a tab; its level is the number of `#`;
 *   title     the first non-blank line is a level-1 heading with text;
 *   sections  at least one level-2 or level-3 heading;
 *   in order  no heading is more than one level deeper than the one before it.
 *
 * I1.1 is `supported` only from a baseline `partial`, with at least one unit and every unit regular.
 *
 *   node --import tsx scripts/precision/h217c-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

const fence = /^\s*(?:```|~~~)/;
const headingStart = /^\s*(#{1,6})[ \t]/;
const titleLine = /^\s*#[ \t]+\S/;

/** The headings of one document (levels, in order) and whether its first non-blank line is a titled level-1 heading. */
export function readHeadings(content: string): { levels: number[]; titled: boolean } {
  const levels: number[] = [];
  let fenced = false, first: string | undefined;
  for (const text of content.split(/\r?\n/)) {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    if (first === undefined && text.trim() !== '') first = text;
    if (!fenced && !run) { const level = headingStart.exec(text)?.[1].length; if (level) levels.push(level); }
  }
  return { levels, titled: first !== undefined && titleLine.test(first) };
}

/** Whether a document has a title, sections, and headings in order. */
export const regular = (content: string) => {
  const { levels, titled } = readHeadings(content);
  return titled && levels.some(l => l === 2 || l === 3) && levels.every((l, i) => l <= (i ? levels[i - 1] : 0) + 1);
};

/** I1.1 in the candidate, from the baseline engine's status and the documents of a scope. */
export function predictStructure(_engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'I1.1')!.status;
  const units = selection.artifacts.filter(a => ['spec', 'plan', 'tasks'].includes(a.role) && !a.archived);
  return { 'I1.1': status === 'partial' && units.length > 0 && units.every(a => regular(a.content)) ? 'supported' : status };
}

export const check: Check = { id: 'h217c', targets: ['I1.1'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2', 'I1.1']), predict: predictStructure };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217c-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
