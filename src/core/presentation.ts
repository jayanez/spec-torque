import { canRender, render, scoped, type FindingCode } from './i18n.js';
import type { Assessment, Evidence, Finding, Language, MessageParams, PracticeResult } from './types.js';

/**
 * Host-independent presentation text. Every host builds its title, summary, finding card,
 * scope labels and workbench line from these helpers, so the same assessment reads the same
 * everywhere. Browser-safe: no Node APIs. `presentation(locale)` (98b, #98) renders the same
 * lines in English or Spanish; the named exports are the English set.
 */

/** The workbench's open-decision card code; typed so a misspelling fails to compile instead of falling back to English. */
const OPEN_DECISION: FindingCode = 'P2.5.open-decision';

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
  const text = scoped(locale, 'presentation');
  /**
   * Whether a coded (98b+) record renders in this locale: every one of its keys is known and has the params it needs.
   * English is the stored text, the canonical record. A record without a code (an engine before 98b), with a code this
   * build does not know (a later engine, pasted handoff data) or without the params a key needs keeps its stored English,
   * for all of its parts at once, so a record is never half translated (#11).
   */
  const renders = (keys: string[], params?: MessageParams) => locale !== 'en' && keys.every(key => canRender(key, params ?? {}));
  const findingKeys = (f: Coded) => (f.code ? [`finding.${f.code}.message`, `finding.${f.code}.suggestion`] : []);
  const findingPart = (f: Coded, part: 'message' | 'suggestion') => {
    const keys = findingKeys(f);
    return keys.length && renders(keys, f.params) ? render(locale, `finding.${f.code}.${part}`, f.params) : f[part];
  };
  /** A practice's reason (`reason.<slug>`) and suggestion (`fix.<id>`) render together or not at all. */
  type Practice = Pick<PracticeResult, 'id' | 'reason' | 'suggestion'> & { reasonCode?: string; reasonParams?: MessageParams };
  const practiceRenders = (p: Pick<Practice, 'id' | 'reasonCode' | 'reasonParams'>) =>
    Boolean(p.reasonCode?.startsWith('reason.')) && renders([p.reasonCode!], p.reasonParams) && renders([`fix.${p.id}`]);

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
  const findingText = (f: Coded) => findingPart(f, 'message');
  const findingSuggestion = (f: Coded) => findingPart(f, 'suggestion');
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
    reasonText: (p: Omit<Practice, 'suggestion'>) => practiceRenders(p) ? render(locale, p.reasonCode!, p.reasonParams) : p.reason,
    // A practice suggestion has no code of its own: `fix.<id>` is used only for records whose reason code renders (98b+).
    suggestionText: (p: Omit<Practice, 'reason'>) => practiceRenders(p) ? render(locale, `fix.${p.id}`) : p.suggestion,
    /** The workbench card for an open decision: a finding the engine does not emit, coded `P2.5.open-decision`. */
    decisionFinding: (evidence: Evidence, index: number): Finding => ({
      id: 'decision-' + index, practiceId: 'P2.5', dimension: 'P2', severity: 'info', code: OPEN_DECISION, params: {},
      message: render('en', `finding.${OPEN_DECISION}.message`), suggestion: render('en', `finding.${OPEN_DECISION}.suggestion`), evidence: [evidence], source: 'rule',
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
export const { DISCLAIMER, LABELS, replacementLabel, featureLabel, scoreText, summaryLine, findingCard, findingChoice, workbenchLine, notAssessed } = english;
