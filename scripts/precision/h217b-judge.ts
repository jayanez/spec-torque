/**
 * H217b (#217, increment 3 of #172) judge, frozen with docs/precision-h217b.md before the candidate: C2.2 (task organization)
 * becomes `supported` when every top-level list item of the feature's tasks documents is a checkbox task, and nothing else moves
 * (harness: h217.ts). The judge reads the list items with its own code, from the documents:
 *
 *   list item  a line of a non-archived `tasks` document that starts with `-`, `*`, `+` or `1.`/`1)` and a space, tab or the end of
 *              the line, outside fences, not a hard-wrapped continuation and not a thematic break;
 *   top level  the items whose indentation (leading whitespace, a tab counting four) is the smallest of the document's items;
 *   task       a list item whose first text is `[ ]`, `[x]` or `[X]` followed by text.
 *
 * C2.2 is `supported` only from a baseline `partial`, with at least one top-level item and every one a task.
 *
 *   node --import tsx scripts/precision/h217b-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

const fence = /^\s*(?:```|~~~)/;
const itemStart = /^(\s*)(?:[-*+]|\d+[.)])(?:[ \t]|$)/;
const taskText = /^\s*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+\S/;
const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;
/** An unindented line that starts with an ID (after bold or code markup) starts its own item. */
const idLed = /^(?:\*\*|__|`)?[ \t]*(?:FR|NFR|REQ|R|RF|RNF)-\d+(?!\.\d)\b/i;

/** The list items of one document: their indentation and whether each is a task. Fenced lines and continuations are never items. */
export function listItems(content: string): { line: number; indent: number; task: boolean }[] {
  const items: { line: number; indent: number; task: boolean }[] = [];
  let fenced = false, continuable = false;
  content.split(/\r?\n/).forEach((text, index) => {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    const textLine = !fenced && !run && text.trim() !== '' && !thematicBreak.test(text);
    const continuation = continuable && textLine && !blockStart.test(text) && !(/^\S/.test(text) && idLed.test(text));
    const start = itemStart.exec(text);
    if (!continuation && textLine && start) items.push({ line: index + 1, indent: start[1].replace(/\t/g, '    ').length, task: taskText.test(text) });
    continuable = textLine && !closedBlock.test(text);
  });
  return items;
}

/** C2.2 in the candidate, from the baseline engine's status and the documents of a scope. */
export function predictOrganization(_engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C2.2')!.status;
  const tops = selection.artifacts.filter(a => a.role === 'tasks' && !a.archived).flatMap(a => {
    const items = listItems(a.content);
    const least = Math.min(...items.map(i => i.indent));
    return items.filter(i => i.indent === least);
  });
  return { 'C2.2': status === 'partial' && tops.length > 0 && tops.every(i => i.task) ? 'supported' : status };
}

export const check: Check = { id: 'h217b', targets: ['C2.2'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2']), predict: predictOrganization };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217b-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
