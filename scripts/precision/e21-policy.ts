/**
 * H94 reference policy (#94), frozen with the pre-registration in docs/precision-h94.md. It is not
 * engine code: the replay judge and the twin test use it to check the candidate independently.
 *
 *   exempt(text): rules 1-6 of the policy, on the line text alone. Rule 7 (not a hard-wrapped
 *                 continuation) needs the line's context, so callers check it themselves.
 *   flagged(text): the baseline E2.1 line rule (engine 0.1.21).
 *
 *   node --import tsx scripts/precision/e21-policy.ts scan
 *     lists every line of fixtures/, tests/ and integrations/ (the H94 twins excepted) that the
 *     baseline flags and the policy exempts (prediction 1 of H94: none).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const strip = (text: string) => text.replace(/\[NEEDS CLARIFICATION:[^\]]*\]/gi, '');
/** The baseline line rule: an `and` or `y` before MUST, SHALL or DEBE, in any case. */
export const flagged = (text: string) => /\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i.test(strip(text));
// Rule 2: the engine's normative modal set (src/core/analyze.ts), every occurrence, in any case.
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/giu;
// Rule 4: the statement starts after quote and list markers, a checkbox, an opening ** or __, and an
// optional requirement ID with an optional closing ** or __ and one optional :, ., em dash, en dash or
// hyphen on either side of it (`**REQ-001:**`, `**FR-001**:`, `REQ-001 —`).
const prefix = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[[ xX]\]\s+)?(?:\*\*|__)?\s*(?:(?:FR|NFR|REQ|R)-\d+(?!\.\d)\b\s*(?:[:.—–-]\s*(?:\*\*|__)?|(?:\*\*|__)\s*[:.—–-]?|)\s*)?/iu;
const determiner = String.raw`(?:the|a|an|any|all|every|each|no|our|its|their|el|la|los|las|un|una|unos|unas|cada|todo|toda|todos|todas|cualquier|ningún|ninguna|su|sus)`;
const word = String.raw`(?:[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*|\x60[^\x60\s]+\x60)`;
const item = String.raw`(?:${determiner}\s+)?${word}(?:\s+${word}){0,2}`;
const separator = String.raw`(?:\s*,\s*(?:(?:and|or|y|o|e|u)\s+)?|\s+(?:and|or|y|o|e|u)\s+)`;
const nounList = new RegExp(String.raw`^${item}(?:${separator}${item})+$`, 'iu');
// Rule 5: words that make an item a clause, a pronoun or a connective rather than a noun phrase.
const clause = /^(?:and|or|nor|y|o|e|u|ni|when|if|while|after|before|unless|once|until|then|where|which|that|who|whose|given|it|they|them|we|you|he|she|this|these|those|there|here|is|are|was|were|has|have|be|been|esto|eso|ello|él|ella|ellos|ellas|nosotros|se|cuando|si|mientras|después|antes|salvo|hasta|entonces|donde|que|quien|cuyo|cuya|dado|es|son|está|están|fue|ha|han)$/iu;
// Rule 6: responsible parties (actors and components). A list that names one keeps its finding.
const party = /^(?:users?|visitors?|actors?|customers?|clients?|servers?|services?|systems?|applications?|backends?|frontends?|workers?|gateways?|modules?|components?|operators?|administrators?|admins?|developers?|maintainers?|reviewers?|owners?|engineers?|authors?|contributors?|approvers?|auditors?|analysts?|teams?|usuari[oa]s?|visitantes?|actor(?:es)?|clientes?|servidor(?:es)?|servicios?|sistemas?|aplicaci(?:ón|ones)|módulos?|componentes?|operador(?:a|es|as)?|administrador(?:a|es|as)?|desarrollador(?:a|es|as)?|mantenedor(?:a|es|as)?|revisor(?:a|es|as)?|propietari[oa]s?|dueñ[oa]s?|ingenier[oa]s?|autor(?:a|es|as)?|colaborador(?:a|es|as)?|aprobador(?:a|es|as)?|auditor(?:a|es|as)?|analistas?|equipos?)$/iu;

/** Rules 1-6 of the H94 policy: a coordinated noun-list subject with one modal and one predicate. */
export function exempt(text: string): boolean {
  const line = strip(text);
  if (line.includes(';')) return false; // rule 1
  const modals = [...line.matchAll(modal)];
  if (modals.length !== 1) return false; // rule 2
  const at = modals[0].index!;
  if (/\b(?:and|y)\b/i.test(line.slice(at + modals[0][0].length))) return false; // rule 3
  const subject = line.slice(0, at).replace(prefix, '').trim().replace(/\s+(?:no|nunca)$/iu, '').trim(); // rule 4
  if (!nounList.test(subject)) return false;
  const items = subject.split(new RegExp(separator, 'iu')).filter(Boolean);
  if (items.length === 2 && subject.includes(',')) return false; // rule 4: "A, and B" joins clauses, not a list
  const words = items.flatMap(i => i.trim().split(/\s+/u));
  return !words.some(w => clause.test(w) || party.test(w.replace(/\x60/gu, ''))); // rules 5 and 6
}

if (process.argv[2] === 'scan') {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'node_modules' || f === 'dist' ? [] : walk(p)) : [p]; });
  const files = ['fixtures', 'tests', 'integrations'].flatMap(walk).filter(f => /\.(?:json|ts|tsx|md|txt|mjs|js)$/u.test(f) && !f.endsWith('h94-pairs.json'));
  let hits = 0;
  for (const file of files) {
    // String literals hold escaped newlines, so split on both forms and trim JSON and JS quoting.
    // Backticks are kept: a line may start or end with a code span.
    for (const piece of readFileSync(file, 'utf8').split(/\\n|\n/u)) {
      const text = piece.replace(/^[\s"',[]+|[\s"',\]]+$/gu, '');
      if (flagged(text) && exempt(text)) { hits++; console.log(`${file}: ${text.slice(0, 160)}`); }
    }
  }
  console.log(`${files.length} files scanned, ${hits} lines the baseline flags and H94 exempts`);
}
