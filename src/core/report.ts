import { scoped } from './i18n.js';
import { dimensionBar, hasConfirmations, presentation, showsCredit } from './presentation.js';
import type { Credit } from './confirmation.js';
import type { Assessment, Finding, Language, PracticeResult } from './types.js';
/** Drops the spaces and tabs that end a line, in linear time (a backtracking regex is quadratic on long space runs). */
function trimLineEnd(line: string): string {
  let end = line.length;
  while (end > 0 && (line[end - 1] === ' ' || line[end - 1] === '\t')) end--;
  return line.slice(0, end);
}
/**
 * The Markdown report (#126: no line ends in spaces or tabs; evidence text in the assessment is unchanged). English by
 * default; `locale` (98b, #98) renders the fixed text and coded messages in Spanish, while evidence, paths, names and
 * caller-supplied text stay verbatim. The JSON assessment, in English, stays the canonical record.
 * `credit` (#216) adds the confirmations of a work tree: automatic and confirmed credit apart, and a section that names each
 * confirmation. Without one the report is the automatic one, byte for byte.
 */
export function markdownReport(a: Assessment, locale: Language = 'en', credit?: Credit): string {
  const r = scoped(locale, 'report');
  const view = presentation(locale);
  const { title } = view;
  const split = hasConfirmations(credit) ? credit : undefined;
  const section = showsCredit(credit) ? credit : undefined;
  const score = a.summary.score === null ? r('scoreIncomplete', { assessed: a.summary.assessedDimensions })
    : split && split.total !== null ? r('scoreCredit', { score: split.total.toFixed(1), maximum: a.summary.maximum, automatic: a.summary.score.toFixed(1), confirmed: split.confirmed.toFixed(1), reachable: String(a.summary.reachable) })
    : r('score', { score: a.summary.score, maximum: a.summary.maximum, reachable: String(a.summary.reachable) });
  const dimension = (d: Assessment['dimensions'][number]) => {
    const credited = split?.dimensions.find(c => c.id === d.id)?.score ?? d.score;
    if (d.score == null || credited == null) return r('notAssessed');
    const confirmed = credited - d.score;
    return `${credited}/3 \`${dimensionBar(d.score, confirmed)}\` (${view.segmentsText(d.score, confirmed)})`;
  };
  const confirmation = (c: ReturnType<typeof view.shownConfirmations>[number]) => [
    `- **${c.practiceId}** · ${view.confirmationState(c.state)} · ${c.reviewer} · ${c.confirmedAt.slice(0, 10)} · ${r('revisionOf', { id: c.revision.slice(0, 8) })}`,
    ...c.evidence.map(e => `  - ${e.path}:${e.line}: ${e.text}`),
  ].join('\n');
  const practice = (p: PracticeResult) => [
    `### ${p.id} ${title('practice', p.id, p.title)} — ${r(`status.${p.status}`)}`,
    view.reasonText(p),
    p.evidence.map(e => `- ${e.path}:${e.line}: ${e.text}`).join('\n'),
    r('next', { suggestion: view.suggestionText(p) }),
  ].join('\n');
  const finding = (f: Finding) => `- **${r(`severity.${f.severity}`)}** ${view.findingText(f)} (${f.evidence[0]?.path}:${f.evidence[0]?.line})\n  ${view.findingSuggestion(f)}`;
  const lines = [
    `# ${r('title', { name: a.name })}`, '',
    r('revision', { id: a.id }), r('versions', { engine: a.engineVersion, rubric: a.rubricVersion }), ...(locale === 'en' ? [] : [r('translated')]), '',
    score, '', r('disclaimer', { maximum: a.summary.maximum }), '',
    `## ${r('dimensions')}`, '', a.dimensions.map(d => `- ${d.id} ${title('dimension', d.id, d.title)}: ${dimension(d)}`).join('\n'), '', view.legendFor(credit), '',
    ...(section ? [`## ${r('confirmations')}`, '', ...(split ? [r('confirmationsIntro'), ''] : []), ...(section.problem ? [view.confirmationProblem(section), ''] : []), ...view.shownConfirmations(section).map(confirmation), ''] : []),
    `## ${r('practices')}`, '', a.practices.map(practice).join('\n\n'), '',
    `## ${r('findings')}`, '', a.findings.map(finding).join('\n'), '',
    `## ${r('decisions')}`, '', a.decisions.map(e => `- ${e.path}:${e.line}: ${e.text}`).join('\n') || r('noDecisions'), '',
  ];
  return lines.join('\n').split('\n').map(trimLineEnd).join('\n');
}
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
export function badgeSvg(a: Assessment): string {
  const label = a.summary.score === null ? 'incomplete' : `${a.summary.score}/30`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="198" height="24" role="img" aria-label="SpecTorque: ${escape(label)}"><title>Revision ${escape(a.id)}</title><rect width="198" height="24" rx="4" fill="#173f4f"/><rect x="100" width="98" height="24" fill="#ac6414"/><g fill="white" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle"><text x="50" y="16">SpecTorque</text><text x="149" y="16">${escape(label)}</text></g></svg>`;
}
