/**
 * H152 reference policy (#152), frozen with Amendment H152-1 in docs/precision-h152.md before the candidate. It is
 * not engine code: the judge and the twin test use it to check the candidate independently. It is written as a
 * direct reading of the pre-registered patterns, not for speed.
 *
 *   baselineFlagged / baselineCompound: the E2.1 line rule and status predicate of B152 (engine 0.1.23), which match
 *     the 0.1.21 regexes exactly (tests/linear-match.test.ts).
 *   candidateFlagged / candidateCompound: the same with the H152 modal set (MUST, SHALL, DEBERÁN, DEBERÁ, DEBEN,
 *     DEBE, any case, the decomposed A + U+0301 accepted as Á) between the boundaries of the engine's `modal`
 *     regex. The conjunction and the `;` cue keep their B152 flags and meaning.
 *
 *   node --import tsx scripts/precision/h152-policy.ts scan
 *     lists every line of fixtures/, tests/ and integrations/ (the H152 twins excepted) on which the two engines'
 *     rules differ (prediction 1 of H152: none, apart from the H94 control `unmatched-modal-es`).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Markers are removed before the line rule, as in the engine; the status predicate reads the line as it is. */
export const strip = (text: string) => text.replace(/\[NEEDS CLARIFICATION:[^\]]*\]/gi, '');

const conjunction = /\b(?:and|y)\b/gi;
const baselineModal = /\b(?:MUST|SHALL|DEBE)\b/gi;
const candidateModal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN|DEBE)(?![\p{L}\p{N}\p{M}_])/giu;

/**
 * `lead .+ modal` on one line: some lead match ends at least one character before some modal match starts. `.` does
 * not cross \n, \r, U+2028 or U+2029, so each segment between them is read on its own.
 */
function leadBeforeModal(text: string, lead: RegExp, modal: RegExp): boolean {
  return text.split(/[\n\r\u2028\u2029]/u).some(segment => {
    const leads = [...segment.matchAll(lead)].map(m => m.index + m[0].length);
    const modals = [...segment.matchAll(modal)].map(m => m.index);
    return leads.some(end => modals.some(start => start >= end + 1));
  });
}

export const baselineFlagged = (text: string) => leadBeforeModal(strip(text), conjunction, baselineModal);
export const baselineCompound = (text: string) => leadBeforeModal(text, /;/g, baselineModal) || leadBeforeModal(text, conjunction, baselineModal);
export const candidateFlagged = (text: string) => leadBeforeModal(strip(text), conjunction, candidateModal);
export const candidateCompound = (text: string) => leadBeforeModal(text, /;/g, candidateModal) || leadBeforeModal(text, conjunction, candidateModal);

/** The line rule or the status predicate answers differently in the two engines. */
export const differs = (text: string) => baselineFlagged(text) !== candidateFlagged(text) || baselineCompound(text) !== candidateCompound(text);
/** A line the candidate fails and B152 passes: newly flagged, or newly matched by the status predicate. */
export const newlyFailing = (text: string) => (candidateFlagged(text) && !baselineFlagged(text)) || (candidateCompound(text) && !baselineCompound(text));
/** A line B152 fails and the candidate passes (a modal next to a non-ASCII letter, digit or mark): outside the predictions. */
export const newlyPassing = (text: string) => (baselineFlagged(text) && !candidateFlagged(text)) || (baselineCompound(text) && !candidateCompound(text));

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]) && process.argv[2] === 'scan') {
  // Tracked files only, from the repository root whatever the working folder: the generated runtimes under
  // integrations/*/runtime/ are git-ignored builds of src/, and H152's own twins, sources and test are left out.
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['ls-files', '-z', '--', 'fixtures', 'tests', 'integrations'], { cwd: root, encoding: 'utf8' }).split('\0')
    .filter(f => /\.(?:json|ts|tsx|md|txt|mjs|js)$/u.test(f) && !/(?:^|\/)(?:h152-[^/]*|precision-h152\.test\.ts)$/u.test(f));
  const hits: string[] = [];
  for (const file of files) {
    // String literals hold escaped newlines, so split on both forms and trim JSON and JS quoting, as e21-policy.ts.
    for (const piece of readFileSync(join(root, file), 'utf8').split(/\\n|\n/u)) {
      const text = piece.replace(/^[\s"',[]+|[\s"',\]]+$/gu, '');
      if (differs(text)) { hits.push(file); console.log(`${file}: ${newlyFailing(text) ? 'newly failing' : 'newly passing'}: ${text.slice(0, 160)}`); }
    }
  }
  console.log(`${files.length} files scanned, ${hits.length} lines on which B152 and H152 differ`);
  // Prediction 1 as recorded in Amendment H152-1: the H94 control and a whole-marker plan line of the 98b golden file.
  const expected = ['fixtures/golden/98b.json', 'fixtures/precision/h94-pairs.json'];
  if (files.length < 250 || JSON.stringify([...hits].sort()) !== JSON.stringify(expected)) {
    console.error(`Expected exactly one line in each of ${expected.join(' and ')} among 250 or more files.`);
    process.exitCode = 1;
  }
}
