import { hasMessage, render } from './i18n.js';
import type { Assessment, Evidence, Finding, Language, PracticeResult } from './types.js';

/**
 * Host-independent presentation text. Every host builds its title, summary, finding card,
 * scope labels and workbench line from these helpers, so the same assessment reads the same
 * everywhere. Browser-safe: no Node APIs. `presentation(locale)` (98b, #98) renders the same
 * lines in English or Spanish; the named exports are the English set.
 */

type Summarized = Pick<Assessment, 'summary' | 'findings' | 'decisions' | 'engineVersion'>;
type Coded = Pick<Finding, 'message' | 'suggestion'> & { code?: string; params?: Finding['params'] };

/** The workbench address as hosts show and copy it: always `http://localhost:PORT/`. */
export function workbenchUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') parsed.hostname = 'localhost';
  return parsed.toString();
}

/** "SpecTorque 0.2.2 · <name>": the product version, and the assessed set when there is one. */
export const titleLine = (version: string, name?: string) => `SpecTorque ${version}` + (name ? ` · ${name}` : '');

/** One-line dimension scores: "E1 2/3   E2 —   …". */
export const dimensionsLine = (a: Pick<Assessment, 'dimensions'>) => a.dimensions.map(d => d.id + ' ' + (d.score === null ? '—' : d.score + '/3')).join('   ');

export function presentation(locale: Language = 'en') {
  const text = (key: string, params: Record<string, string | number> = {}) => render(locale, `presentation.${key}`, params);
  /**
   * A coded message in this locale. A record without a code (an engine before 98b) or with a code this build does not
   * know (a later engine, pasted handoff data) keeps its stored English text.
   */
  const coded = (code: string | undefined, key: string, stored: string, params: Finding['params'] = {}) =>
    code && hasMessage('en', key) ? render(locale, key, params) : stored;

  const LABELS = {
    selectScope: text('labels.selectScope'),
    selectFinding: text('labels.selectFinding'),
    allDocuments: text('labels.allDocuments'),
    changed: text('labels.changed'),
    folder: text('labels.folder'),
    other: text('labels.other'),
    reviewChange: text('labels.reviewChange'),
    applyChange: text('labels.applyChange'),
    rejectProposal: text('labels.rejectProposal'),
  } as const;
  const findingText = (f: Coded) => coded(f.code, `finding.${f.code}.message`, f.message, f.params);
  const findingSuggestion = (f: Coded) => coded(f.code, `finding.${f.code}.suggestion`, f.suggestion, f.params);
  const scoreText = (a: Pick<Assessment, 'summary'>) => a.summary.score === null ? text('incomplete')
    : text('score', { score: a.summary.score, maximum: a.summary.maximum, reachable: String(a.summary.reachable) });

  /** A finding's card: heading, location, message, quoted evidence and fix, one entry per line. */
  function findingCard(a: { findings: readonly Finding[] }, index: number, evidence: Evidence | undefined = a.findings[index]?.evidence[0]): string[] {
    const finding = a.findings[index];
    if (!finding) return [];
    return [
      text('findingHeading', { n: index + 1, total: a.findings.length, practice: finding.practiceId, severity: finding.severity }),
      ...(evidence ? [`${evidence.path}:${evidence.line}`] : []),
      findingText(finding),
      ...(evidence ? [text('evidence', { text: evidence.text })] : []),
      text('fix', { suggestion: findingSuggestion(finding) }),
    ];
  }

  return {
    DISCLAIMER: text('disclaimer'),
    /** The fixed vocabulary every host uses for its scope, finding and proposal controls. */
    LABELS,
    replacementLabel: (line: number) => text('replacement', { line }),
    /** A feature's label in a scope selector: its ID, prefixed with "Other · " when it has no known layout. */
    featureLabel: (feature: { id: string; layout: boolean }) => (feature.layout ? '' : LABELS.other) + feature.id,
    titleLine,
    /** "20/30 (highest reachable 20)" (#125). */
    scoreText,
    /** "15/30 (highest reachable 20) · 13 findings · 0 open decisions · engine 0.1.9". */
    summaryLine: (a: Summarized) => [scoreText(a), text('findings', { count: a.findings.length }), text('decisions', { count: a.decisions.length }), text('engine', { version: a.engineVersion })].join(' · '),
    dimensionsLine,
    findingCard,
    /** A finding as one compact list entry: "Finding 2 of 13 · I1.2 · warning · specs/a/spec.md:5". */
    findingChoice(a: { findings: readonly Finding[] }, index: number): string {
      const [heading, location] = findingCard(a, index);
      const evidence = a.findings[index]?.evidence[0];
      return heading + (evidence ? ' · ' + location : '');
    },
    /** A finding's message and suggestion in this locale. */
    findingText,
    findingSuggestion,
    /** A practice's reason and suggestion in this locale; a pre-98b record keeps its stored English. */
    reasonText: (p: Pick<PracticeResult, 'reason'> & { reasonCode?: string; reasonParams?: PracticeResult['reasonParams'] }) => coded(p.reasonCode, p.reasonCode ?? '', p.reason, p.reasonParams),
    suggestionText: (p: Pick<PracticeResult, 'id' | 'suggestion'> & { reasonCode?: string }) => coded(p.reasonCode, `fix.${p.id}`, p.suggestion),
    /** The workbench card for an open decision: a finding the engine does not emit, coded `P2.5.open-decision`. */
    decisionFinding: (evidence: Evidence, index: number): Finding => ({
      id: 'decision-' + index, practiceId: 'P2.5', dimension: 'P2', severity: 'info', code: 'P2.5.open-decision', params: {},
      message: render('en', 'finding.P2.5.open-decision.message'), suggestion: render('en', 'finding.P2.5.open-decision.suggestion'), evidence: [evidence], source: 'rule',
    }),
    workbenchUrl,
    /** "Workbench: http://localhost:PORT/ — opens on <feature or changed set>". */
    workbenchLine: (url: string, opensOn?: string | null) => opensOn ? text('workbenchOpensOn', { url: workbenchUrl(url), scope: opensOn }) : text('workbench', { url: workbenchUrl(url) }),
    /** "not assessed", for a dimension without a score. */
    notAssessed: text('notAssessed'),
  };
}

// The English set: every existing import keeps working and keeps its bytes.
const english = presentation('en');
export const { DISCLAIMER, LABELS, replacementLabel, featureLabel, scoreText, summaryLine, findingCard, findingChoice, workbenchLine } = english;
