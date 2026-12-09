/**
 * H217a (#217, increment 3 of #172) judge, frozen with docs/precision-h217a.md before the candidate: C2.3 (tasks cite
 * requirements) and C1.3 (requirements are reached by tasks) become `supported` when every unit holds, and nothing else moves
 * (harness: h217.ts). The judge reads the units with its own code, from the baseline engine's output:
 *
 *   C2.3  the task items of the feature's tasks documents (a checkbox list item with its hard-wrapped continuation lines, outside
 *         fences) read by this file; a task is covered when a baseline `traceability` entry that resolves starts on one of its lines.
 *   C1.3  the IDs the baseline engine reports as defined in the feature's specification documents (`definitionsIn`, H189); each is
 *         reached when a baseline `traceability` entry that resolves, from a tasks document, names it (ranges are expanded there).
 *
 * Both are `supported` only from a baseline `partial` (a signal exists): a scope with several features, or without the roles, is
 * `unknown` in both arms, and a check never lifts a `missing`.
 *
 *   node --import tsx scripts/precision/h217a-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

/** The five supportable practices of #172, frozen. */
export const BASE_SUPPORTABLE = ['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2'] as const;

// ---- The judge's own reading of a task item ------------------------------------------------------------------------
const taskStart = /^\s*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+\S/;
const fence = /^\s*(?:```|~~~)/;
const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;
/** An unindented line that starts with an ID (after bold or code markup) starts its own item. */
const idLed = /^(?:\*\*|__|`)?[ \t]*(?:FR|NFR|REQ|R|RF|RNF)-\d+(?!\.\d)\b/i;

/** The task items of one document: the line numbers (1-based) each item spans. Fenced lines are never part of one. */
export function taskItems(content: string): number[][] {
  const items: number[][] = [];
  let fenced = false, continuable = false, current: number[] | undefined;
  content.split(/\r?\n/).forEach((text, index) => {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    const textLine = !fenced && !run && text.trim() !== '' && !thematicBreak.test(text);
    const continuation = continuable && textLine && !blockStart.test(text) && !(/^\S/.test(text) && idLed.test(text));
    if (continuation) current?.push(index + 1);
    else {
      current = !fenced && !run && taskStart.test(text) ? [index + 1] : undefined;
      if (current) items.push(current);
    }
    continuable = textLine && !closedBlock.test(text);
  });
  return items;
}

/** The statuses of C2.3 and C1.3 in the candidate, from the baseline engine's reading of a scope with one feature. */
export function predictTrace(engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = (id: string) => before.practices.find(p => p.id === id)!.status;
  const roleOf = new Map(selection.artifacts.map(a => [a.path, a.role]));
  const resolved = before.traceability.filter(t => t.resolved);
  const fromTasks = resolved.filter(t => roleOf.get(t.from) === 'tasks');
  // C2.3: every task item holds a resolving citation on one of its lines.
  const cited = new Set(fromTasks.map(t => `${t.from}:${t.evidence.line}`));
  const tasks = selection.artifacts.filter(a => a.role === 'tasks' && !a.archived).flatMap(a => taskItems(a.content).map(lines => ({ path: a.path, lines })));
  const everyTaskCites = tasks.length > 0 && tasks.every(task => task.lines.some(line => cited.has(`${task.path}:${line}`)));
  // C1.3: every ID defined in the specification documents is named by a resolving citation from a tasks document.
  const reached = new Set(fromTasks.map(t => t.to.toUpperCase()));
  const defined = new Set(engine.definitionsIn(selection.artifacts).map(d => d.id.toUpperCase()));
  const everyRequirementReached = defined.size > 0 && [...defined].every(id => reached.has(id));
  const lift = (id: string, holds: boolean): Status => status(id) === 'partial' && holds ? 'supported' : status(id);
  return { 'C2.3': lift('C2.3', everyTaskCites), 'C1.3': lift('C1.3', everyRequirementReached) };
}

export const check: Check = { id: 'h217a', targets: ['C1.3', 'C2.3'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3']), predict: predictTrace };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217a-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
