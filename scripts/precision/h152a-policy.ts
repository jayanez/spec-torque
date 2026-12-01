/**
 * H152a reference policy (#152), frozen with docs/precision-h152a.md before the candidate. It is not engine code: the
 * judge and the twin test use it to check the candidate independently. It is written as a direct reading of the
 * pre-registered rule, not for speed.
 *
 *   baselineFlagged / baselineCompound: the E2.1 line rule and status predicate of B152a (engine 0.1.23), taken
 *     unchanged from the frozen H152 policy (they match the 0.1.21 regexes exactly).
 *   candidateFlagged / candidateCompound: B152a's answer, or the same lead (`and`/`y`; for the status also `;`) ending at
 *     least one character before DEBEN, DEBERÁ or DEBERÁN on a line that carries two or more obligatory modals (MUST,
 *     SHALL, DEBE, DEBEN, DEBERÁ, DEBERÁN). Modals are matched in any case between the boundaries of the engine's
 *     normative `modal` regex, with the decomposed A + U+0301 accepted as Á. MUST, SHALL and DEBE keep B152a's rule.
 *
 *   node --import tsx scripts/precision/h152a-policy.ts scan
 *     lists every line of fixtures/, tests/ and integrations/ (the H152 and H152a twins excepted) on which the two
 *     engines' rules differ (prediction 1 of H152a).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baselineCompound, baselineFlagged, strip } from './h152-policy.js';

export { baselineCompound, baselineFlagged, strip };

const conjunction = /\b(?:and|y)\b/gi;
const before = '(?<![\\p{L}\\p{N}\\p{M}_])', after = '(?![\\p{L}\\p{N}\\p{M}_])';
/** The obligatory modals a line is counted for: H152's set. */
const obligatory = new RegExp(`${before}(?:MUST|SHALL|DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN|DEBE)${after}`, 'giu');
/** The Spanish forms H152a adds, only on lines with two or more obligatory modals. */
const added = new RegExp(`${before}(?:DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN)${after}`, 'giu');

/** Lines between \n, \r, U+2028 and U+2029, as `.` reads them. */
const segments = (text: string) => text.split(/[\n\r\u2028\u2029]/u);
/** On one segment: two or more obligatory modals, and some lead match ending at least one character before an added form. */
const twoModalLead = (segment: string, lead: RegExp) => {
  if ([...segment.matchAll(obligatory)].length < 2) return false;
  const ends = [...segment.matchAll(lead)].map(m => m.index + m[0].length);
  return [...segment.matchAll(added)].some(m => ends.some(end => m.index >= end + 1));
};

export const obligatoryModals = (segment: string) => [...segment.matchAll(obligatory)].length;
export const candidateFlagged = (text: string) => baselineFlagged(text) || segments(strip(text)).some(s => twoModalLead(s, conjunction));
export const candidateCompound = (text: string) => baselineCompound(text) || segments(text).some(s => twoModalLead(s, /;/g) || twoModalLead(s, conjunction));

/** The line rule or the status predicate answers differently in the two engines. */
export const differs = (text: string) => baselineFlagged(text) !== candidateFlagged(text) || baselineCompound(text) !== candidateCompound(text);
/** A line the candidate fails and B152a passes: newly flagged, or newly matched by the status predicate. */
export const newlyFailing = (text: string) => (candidateFlagged(text) && !baselineFlagged(text)) || (candidateCompound(text) && !baselineCompound(text));
/** A line B152a fails and the candidate passes: impossible by construction, kept as a check. */
export const newlyPassing = (text: string) => (baselineFlagged(text) && !candidateFlagged(text)) || (baselineCompound(text) && !candidateCompound(text));

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]) && process.argv[2] === 'scan') {
  // Tracked files only, from the repository root whatever the working folder: the generated runtimes under
  // integrations/*/runtime/ are git-ignored builds of src/; the H152 and H152a twins, sources and tests are left out.
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['ls-files', '-z', '--', 'fixtures', 'tests', 'integrations'], { cwd: root, encoding: 'utf8' }).split('\0')
    .filter(f => /\.(?:json|ts|tsx|md|txt|mjs|js)$/u.test(f) && !/(?:^|\/)(?:h152a?-[^/]*|precision-h152a?\.test\.ts)$/u.test(f));
  const hits: string[] = [];
  for (const file of files) {
    // String literals hold escaped newlines, so split on both forms and trim JSON and JS quoting, as h152-policy.ts.
    for (const piece of readFileSync(join(root, file), 'utf8').split(/\\n|\n/u)) {
      const text = piece.replace(/^[\s"',[]+|[\s"',\]]+$/gu, '');
      if (differs(text)) { hits.push(file); console.log(`${file}: ${newlyFailing(text) ? 'newly failing' : 'newly passing'}: ${text.slice(0, 160)}`); }
    }
  }
  console.log(`${files.length} files scanned, ${hits.length} lines on which B152a and H152a differ`);
}
