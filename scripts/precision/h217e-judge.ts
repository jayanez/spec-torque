/**
 * H217e (#217, increment 3 of #172) judge, frozen with docs/precision-h217e.md before the candidate: C2.1 (technical context and
 * foundations) becomes `supported` when every plan document has a technical-context section, and nothing else moves (harness:
 * h217.ts). The judge reads the plan documents with its own code, from the documents:
 *
 *   unit     a non-archived document with role `plan`;
 *   section  a heading line (one to six `#`, then a space or tab), outside fences, whose text contains a term of the closed English or
 *            Spanish list as a whole word, and whose next non-blank line is not a heading.
 *
 * C2.1 is `supported` only from a baseline `partial`, with at least one unit and every unit having a section.
 *
 *   node --import tsx scripts/precision/h217e-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

const term = new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_])(?:technical context|architecture|tech stack|contexto técnico|arquitectura|tecnologías)(?![\p{L}\p{N}\p{M}_])`, 'iu');
const heading = /^\s*#{1,6}[ \t]/;
const fence = /^\s*(?:```|~~~)/;

/** Whether one plan document has a technical-context section (R2). */
export function hasSection(content: string): boolean {
  let fenced = false;
  const rows = content.split(/\r?\n/).map(text => {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    return { text, heading: !fenced && !run && heading.test(text) };
  });
  return rows.some((row, i) => {
    if (!row.heading || !term.test(row.text.normalize('NFC'))) return false;
    const next = rows.slice(i + 1).find(r => r.text.trim() !== '');
    return Boolean(next) && !/^\s*#/.test(next!.text);
  });
}

/** C2.1 in the candidate, from the baseline engine's status and the documents of a scope. */
export function predictContext(_engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C2.1')!.status;
  const plans = selection.artifacts.filter(a => a.role === 'plan' && !a.archived);
  return { 'C2.1': status === 'partial' && plans.length > 0 && plans.every(a => hasSection(a.content)) ? 'supported' : status };
}

export const check: Check = { id: 'h217e', targets: ['C2.1'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2', 'I1.1', 'C1.1', 'C2.1']), predict: predictContext };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217e-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
