import { readFile } from 'node:fs/promises';
import { analyze, applyProposal, classifyArtifact, createProposal, markdownReport, presentation, type Evidence } from '../src/core.js';
import { repository, type SiteLanguage } from './config.js';

const sourcePath = 'specs/booking/spec.md';
const buildCommit = process.env.GITHUB_SHA ?? '';
const sourceRef = /^[0-9a-f]{40}$/i.test(buildCommit) ? buildCommit : 'main';
const bookingRequirement = (evidence: Evidence) =>
  evidence.path === sourcePath && evidence.text.startsWith('FR-001:');
const fixture = {
  en: {
    name: 'Room booking',
    replacement: 'FR-001: The system MUST be [NEEDS CLARIFICATION: define the response-time limit and measurement conditions].',
    reason: 'Record which response time and measurement conditions the team needs to decide.',
  },
  es: {
    name: 'Reserva de salas',
    replacement: 'FR-001: El sistema DEBE ser [PENDIENTE DE ACLARAR: definir el límite de tiempo de respuesta y las condiciones de medición].',
    reason: 'Registrar el tiempo de respuesta y las condiciones de medición que el equipo debe decidir.',
  },
};

export async function buildDemo(language: SiteLanguage) {
  const example = fixture[language];
  const file = 'fixtures/' + language + '-draft/' + sourcePath;
  const content = await readFile(new URL('../' + file, import.meta.url), 'utf8');
  const assessment = await analyze({
    name: example.name,
    artifacts: [classifyArtifact(sourcePath, content)],
  });
  const finding = assessment.findings.find(item =>
    item.code === 'E1.2.unbounded-wording' && item.evidence.some(bookingRequirement));
  const evidence = finding?.evidence.find(bookingRequirement);
  if (!finding || !evidence) throw new Error('Review the Pages demo: the ' + language + ' booking fixture no longer produces the FR-001 finding.');

  const proposal = await createProposal(sourcePath, content, evidence.line, example.replacement, example.reason);
  const revised = await applyProposal(content, proposal);
  const report = await analyze({
    name: example.name,
    artifacts: [classifyArtifact(sourcePath, revised)],
  });
  const decision = report.decisions.find(item => item.path === sourcePath && item.line === evidence.line);
  if (!decision) throw new Error('Review the Pages demo: the ' + language + ' replacement no longer records a pending decision.');

  const firstLine = Math.max(1, evidence.line - 2);
  const sourceLines = content.split(/\r?\n/).slice(firstLine - 1, evidence.line + 1)
    .map((text, index) => ({ number: firstLine + index, text }));
  const view = presentation(language);
  return {
    practiceCount: assessment.practices.length,
    dimensionCount: assessment.dimensions.length,
    report,
    markdown: markdownReport(report, language),
    sourceLines,
    sourceUrl: repository + '/blob/' + sourceRef + '/' + file + '#L' + evidence.line,
    evidence,
    decision,
    practice: finding.practiceId,
    findingText: view.findingText(finding),
    suggestion: view.findingSuggestion(finding),
    proposal,
  };
}

export type Demo = Awaited<ReturnType<typeof buildDemo>>;
