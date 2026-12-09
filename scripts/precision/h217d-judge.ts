/**
 * H217d (#217, increment 3 of #172) judge, frozen with docs/precision-h217d.md before the candidate: C1.1 (behavioral product
 * specification) becomes `supported` when every specification document states required behavior from a user's perspective, and
 * nothing else moves (harness: h217.ts). The judge reads the lines with its own code, from the documents:
 *
 *   unit      a non-archived document with role `spec`;
 *   line      a line outside fenced blocks and fence lines;
 *   story     a line that is a user story: `as a <role>, I want|need|can|would like|should|must` or
 *             `como <rol>, quiero|necesito|puedo|deseo|me gustaría` (a role of one to four words);
 *   scenario  a line that starts, after indentation and an optional `-` or `*` marker, with GIVEN, WHEN, THEN, DADO, CUANDO or ENTONCES;
 *   required  a line with the whole word MUST, SHALL, SHOULD, DEBE, DEBEN, DEBERÁ, DEBERÁN, DEBERÍA or DEBERÍAN (any case; MAY and PUEDE
 *             grant permission and are not required behavior).
 *
 * A document is behavioral when it has a required line and a story or scenario line. C1.1 is `supported` only from a baseline
 * `partial`, with at least one unit and every unit behavioral.
 *
 *   node --import tsx scripts/precision/h217d-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

const fence = /^\s*(?:```|~~~)/;
const story = /\bas\s+an?\s+(?:[\p{L}-]+\s+){0,3}[\p{L}-]+\s*,\s*I\s+(?:want|need|can|would\s+like|should|must)\b|(?<!\p{L})como\s+(?:una?\s+)?(?:[\p{L}-]+\s+){0,3}[\p{L}-]+\s*,\s*(?:quiero|necesito|puedo|deseo|me\s+gustaría)(?!\p{L})/iu;
const scenario = /^\s*(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)\b/i;
const required = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE)(?![\p{L}\p{N}\p{M}_])/iu;

/** The lines of one document outside fences. */
function proseLines(content: string): string[] {
  const lines: string[] = [];
  let fenced = false;
  for (const text of content.split(/\r?\n/)) {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    else if (!fenced) lines.push(text);
  }
  return lines;
}

/** Whether a document states required behavior from a user's perspective: a required line and a story or scenario line. */
export function behavioral(content: string): boolean {
  const lines = proseLines(content);
  return lines.some(l => required.test(l.normalize('NFC'))) && lines.some(l => story.test(l) || scenario.test(l));
}

/** C1.1 in the candidate, from the baseline engine's status and the documents of a scope. */
export function predictBehavior(_engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C1.1')!.status;
  const units = selection.artifacts.filter(a => a.role === 'spec' && !a.archived);
  return { 'C1.1': status === 'partial' && units.length > 0 && units.every(a => behavioral(a.content)) ? 'supported' : status };
}

export const check: Check = { id: 'h217d', targets: ['C1.1'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2', 'I1.1', 'C1.1']), predict: predictBehavior };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217d-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
