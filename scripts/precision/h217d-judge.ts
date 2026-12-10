/**
 * H217d (#217, increment 3 of #172) judge, frozen with docs/precision-h217d.md before the candidate: C1.1 (behavioral product
 * specification) becomes `supported` when every normative specification line names who acts, and nothing else moves (harness:
 * h217.ts). The judge reads the units with its own code, from the documents:
 *
 *   unit   a line of a non-archived `spec` document, outside fences and fence lines, that does not start with `#` or `>` and carries a
 *          normative modal (calendar uses of `May` removed);
 *   actor  the line contains a word of the closed English or Spanish list of the pre-registration, as a whole word.
 *
 * C1.1 is `supported` only from a baseline `partial`, with at least one unit and every unit naming an actor.
 *
 *   node --import tsx scripts/precision/h217d-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]
 */
import type { Assessment, Status } from '../../src/core/types.js';
import { BASE_SUPPORTABLE } from './h217a-judge.js';
import { isMain, runCheck, type Check, type Selection } from './h217.js';

const word = (alternatives: string) => String.raw`(?<![\p{L}\p{N}\p{M}_])(?:${alternatives})(?![\p{L}\p{N}\p{M}_])`;
const modal = new RegExp(word('MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE'), 'iu');
const calendarMay = /(?<![\p{L}\p{N}\p{M}_])(?:May[ \t]+(?:\d{4}|(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?)(?=[,.]|[ \t]+(?:is|was)\b)|(?:[Ii]n|[Dd]uring|[Ss]ince|[Uu]ntil|[Oo]f)[ \t]+May(?![\p{L}\p{N}\p{M}_]))/gu;
const monthItem = (name: string) => `(?:${name}|\`${name}\`|"${name}"|'${name}'|“${name}”|‘${name}’)`;
const monthEnumerationMay = new RegExp(
  `(?<![\\p{L}\\p{N}\\p{M}_])(${monthItem('Apr(?:il)?')}[ \\t]*,[ \\t]*)${monthItem('May')}([ \\t]*,[ \\t]*${monthItem('Jun(?:e)?')})(?![\\p{L}\\p{N}\\p{M}_])`,
  'giu',
);
const actor = new RegExp(word([
  '(?:users?|visitors?|customers?|actors?|admins?|administrators?|operators?|developers?|reviewers?|maintainers?|authors?|owners?|members?|readers?|clients?|systems?|applications?|apps?|services?|servers?|apis?|clis?|tools?|platforms?|engines?|agents?)',
  '(?:usuari[oa]s?|visitantes?|clientes?|actor(?:es)?|administrador(?:a|es|as)?|operador(?:a|es|as)?|desarrollador(?:a|es|as)?|revisor(?:a|es|as)?|mantenedor(?:es)?|autor(?:a|es|as)?|propietari[oa]s?|miembros?|lectores?|lector|sistemas?|aplicaci[oó]n(?:es)?|servicios?|servidor(?:es)?|herramientas?|plataformas?|motor(?:es)?|agentes?)',
].join('|')), 'iu');
const fence = /^\s*(?:```|~~~)/;

/** The units of one specification document: its normative lines outside fences (R1). */
export function units(content: string): string[] {
  let fenced = false;
  return content.split(/\r?\n/).filter(text => {
    const run = fence.test(text);
    if (run) fenced = !fenced;
    return !fenced && !run && !/^\s*[#>]/.test(text) && modal.test(text.normalize('NFC').replace(calendarMay, ' ').replace(monthEnumerationMay, '$1 $2'));
  });
}
/** Whether a line names an actor (R2). */
export const namesActor = (text: string) => actor.test(text.normalize('NFC'));

/** C1.1 in the candidate, from the baseline engine's status and the documents of a scope. */
export function predictBehavior(_engine: Parameters<Check['predict']>[0], selection: Selection, before: Assessment): Record<string, Status> {
  const status = before.practices.find(p => p.id === 'C1.1')!.status;
  const all = selection.artifacts.filter(a => a.role === 'spec' && !a.archived).flatMap(a => units(a.content));
  return { 'C1.1': status === 'partial' && all.length > 0 && all.every(namesActor) ? 'supported' : status };
}

export const check: Check = { id: 'h217d', targets: ['C1.1'], supportable: new Set([...BASE_SUPPORTABLE, 'C1.3', 'C2.3', 'C2.2', 'I1.1', 'C1.1']), predict: predictBehavior };

if (isMain(import.meta.url)) await runCheck(check, 'Use: h217d-judge.ts --baseline <ref> [--candidate <ref>] [--roots <roots.json>] [--out <file>]');
