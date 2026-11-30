import { hasMessage, label, render } from './i18n.js';
import { presentation } from './presentation.js';
import type { Assessment, Language } from './types.js';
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
 */
export function markdownReport(a: Assessment, locale: Language = 'en'): string {
  const r = (key: string, params: Record<string, string | number> = {}) => render(locale, `report.${key}`, params);
  const view = presentation(locale);
  const score = a.summary.score === null ? r('scoreIncomplete', { assessed: a.summary.assessedDimensions })
    : r('score', { score: a.summary.score, maximum: a.summary.maximum, reachable: String(a.summary.reachable) });
  const dimensionTitle = (id: string, title: string) => hasMessage(locale, `dimension.${id}`) ? label(locale, 'dimension', id) : title;
  const practiceTitle = (id: string, title: string) => hasMessage(locale, `practice.${id}`) ? label(locale, 'practice', id) : title;
  const report = `# ${r('title', { name: a.name })}\n\n${r('revision', { id: a.id })}\n${r('versions', { engine: a.engineVersion, rubric: a.rubricVersion })}\n${locale === 'en' ? '' : r('translated') + '\n'}\n${score}\n\n${r('disclaimer', { maximum: a.summary.maximum })}\n\n## ${r('dimensions')}\n\n${a.dimensions.map(d => `- ${d.id} ${dimensionTitle(d.id, d.title)}: ${d.score ?? r('notAssessed')}`).join('\n')}\n\n## ${r('practices')}\n\n${a.practices.map(p => `### ${p.id} ${practiceTitle(p.id, p.title)} — ${r(`status.${p.status}`)}\n${view.reasonText(p)}\n${p.evidence.map(e => `- ${e.path}:${e.line}: ${e.text}`).join('\n')}\n${r('next', { suggestion: view.suggestionText(p) })}`).join('\n\n')}\n\n## ${r('findings')}\n\n${a.findings.map(f => `- **${r(`severity.${f.severity}`)}** ${view.findingText(f)} (${f.evidence[0]?.path}:${f.evidence[0]?.line})\n  ${view.findingSuggestion(f)}`).join('\n')}\n\n## ${r('decisions')}\n\n${a.decisions.map(e => `- ${e.path}:${e.line}: ${e.text}`).join('\n') || r('noDecisions')}\n`;
  return report.split('\n').map(trimLineEnd).join('\n');
}
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
export function badgeSvg(a: Assessment): string {
  const label = a.summary.score === null ? 'incomplete' : `${a.summary.score}/30`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="198" height="24" role="img" aria-label="SpecTorque: ${escape(label)}"><title>Revision ${escape(a.id)}</title><rect width="198" height="24" rx="4" fill="#173f4f"/><rect x="100" width="98" height="24" fill="#ac6414"/><g fill="white" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle"><text x="50" y="16">SpecTorque</text><text x="149" y="16">${escape(label)}</text></g></svg>`;
}
