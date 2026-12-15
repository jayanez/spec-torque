import { canRender, hasMessage, label, render, scoped, type FindingCode } from './i18n.js';
export { languageFor, languageFrom } from './i18n.js';
import type { Assessment, Evidence, Finding, Language, MessageParams, PracticeResult } from './types.js';
import { isShown, type Credit, type ShownConfirmation } from './confirmation.js';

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

/**
 * #172: a dimension score as the bar's three segments on the 0–3 scale, one decimal each. Under `epic-heuristic-2` the
 * first 2 points are the share of practices with a signal and the third the share verified, so the split follows from
 * the score alone. A stored `epic-heuristic-1` record splits the same way, but its score never measured verification, so
 * what a bar shows for it is the new reading of an old number.
 */
export function dimensionSegments(score: number): { signal: number; verified: number; missing: number } {
  const tenths = Math.min(30, Math.max(0, Math.round(score * 10)));
  return { signal: Math.min(tenths, 20) / 10, verified: Math.max(tenths - 20, 0) / 10, missing: (30 - tenths) / 10 };
}
/** The text bar's glyphs: signal, verified (automatic), confirmed (by a person, #216) and missing. */
export const BAR = { signal: '▓', verified: '█', confirmed: '▤', missing: '░' } as const;
/** Cells per point in the text bar: 15 cells for a 0–3 dimension. */
const CELLS = 5;
/** The cells a share of `tenths` tenths of a point fills. */
const cells = (tenths: number) => Math.round(tenths * CELLS / 10);
/**
 * A dimension's text bar: "▓▓▓▓▓▓▓▓▓▓██░░░" for 2.4 (signal 2.0, verified 0.4, missing 0.6). With a confirmed share (#216), `score`
 * is the automatic score and `confirmed` the points a person's confirmations add: "▓▓▓▓▓▓▓▓▓▓██▤▤░" for 2.3 and 0.4. A confirmed
 * share too small for a whole cell still shows one, so the bar never hides a confirmation.
 */
export function dimensionBar(score: number, confirmed = 0): string {
  const { signal, verified } = dimensionSegments(score);
  const signalCells = Math.round(signal * CELLS), verifiedCells = Math.round(verified * CELLS);
  if (confirmed <= 0) return BAR.signal.repeat(signalCells) + BAR.verified.repeat(verifiedCells) + BAR.missing.repeat(3 * CELLS - signalCells - verifiedCells);
  const confirmedCells = Math.min(3 * CELLS - signalCells - verifiedCells, Math.max(1, cells(Math.round(score * 10) + Math.round(confirmed * 10)) - signalCells - verifiedCells));
  return BAR.signal.repeat(signalCells) + BAR.verified.repeat(verifiedCells) + BAR.confirmed.repeat(confirmedCells) + BAR.missing.repeat(3 * CELLS - signalCells - verifiedCells - confirmedCells);
}
/** #216: a dimension's four segments when a person's confirmations lift its automatic score to `score`. */
export function creditSegments(automatic: number, score: number): { signal: number; verified: number; confirmed: number; missing: number } {
  const { signal, verified } = dimensionSegments(automatic);
  const confirmed = (Math.round(score * 10) - Math.round(automatic * 10)) / 10;
  return { signal, verified, confirmed, missing: dimensionSegments(score).missing };
}
/** Whether a credit holds a confirmation of this scope (one that cites a document outside it belongs to another scope), so its score is drawn apart. */
export const hasConfirmations = (credit: Credit | undefined): credit is Credit => Array.isArray(credit?.records) && credit!.records.some(isShown);
/** Whether a credit has anything to show apart from the automatic one: such a confirmation, or why the stored ones could not be read. */
export const showsCredit = (credit: Credit | undefined): credit is Credit => Boolean(credit?.problem) || hasConfirmations(credit);

/** One-line dimension scores: "E1 2/3   E2 —   …". */
export const dimensionsLine = (a: Pick<Assessment, 'dimensions'>) => a.dimensions.map(d => d.id + ' ' + (d.score == null ? '—' : d.score + '/3')).join('   ');

/** The presentation text in `locale`, built once per locale: hosts and selectors ask for it on every render. */
export function presentation(locale: Language = 'en'): Presentation {
  let view = views.get(locale);
  if (!view) views.set(locale, view = build(locale));
  return view;
}

function build(locale: Language) {
  const text = scoped(locale, 'presentation');
  /**
   * Whether a coded (98b+) record renders in this locale: every one of its keys is known and has the params it needs.
   * English is the stored text, the canonical record. A record without a code (an engine before 98b), with a code this
   * build does not know (a later engine, pasted handoff data) or without the params a key needs keeps its stored English,
   * for all of its parts at once, so a record is never half translated (#11).
   */
  const renders = (keys: string[], params?: MessageParams) => locale !== 'en' && keys.every(key => canRender(key, params));
  const findingRenders = (f: Coded) => Boolean(f.code) && renders([`finding.${f.code}.message`, `finding.${f.code}.suggestion`], f.params);
  const findingPart = (f: Coded, part: 'message' | 'suggestion') => findingRenders(f) ? render(locale, `finding.${f.code}.${part}`, f.params) : f[part];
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
    filterFeatures: text('labels.filterFeatures'),
    backToFindings: text('labels.backToFindings'),
    done: text('labels.done'),
    applyToFile: text('labels.applyToFile'),
    keepUnchanged: text('labels.keepUnchanged'),
    allFindings: text('labels.allFindings'),
  } as const;
  const findingText = (f: Coded) => findingPart(f, 'message');
  const findingSuggestion = (f: Coded) => findingPart(f, 'suggestion');
  /** "20/30 (highest reachable 20)", or with confirmations "21.3/30 (automatic 20.9 · +0.4 confirmed · highest automatic reachable 21.2)" (#216). */
  const scoreText = (a: Pick<Assessment, 'summary'>, credit?: Credit) => a.summary.score === null ? text('incomplete')
    : hasConfirmations(credit) && credit.total !== null
      ? text('creditScore', { score: credit.total.toFixed(1), maximum: a.summary.maximum, automatic: a.summary.score.toFixed(1), confirmed: credit.confirmed.toFixed(1), reachable: String(a.summary.reachable) })
      : text('score', { score: a.summary.score, maximum: a.summary.maximum, reachable: String(a.summary.reachable) });
  const legend = (parts: readonly ('signal' | 'verified' | 'confirmed' | 'missing')[]) => parts.map(part => BAR[part] + ' ' + text(`segment.${part}`)).join(' · ');
  const barLegend = legend(['signal', 'verified', 'missing']), creditLegend = legend(['signal', 'verified', 'confirmed', 'missing']);
  const segmentsText = (score: number, confirmed = 0) => {
    if (confirmed <= 0) { const s = dimensionSegments(score); return text('segments', { signal: s.signal.toFixed(1), verified: s.verified.toFixed(1), missing: s.missing.toFixed(1) }); }
    const s = creditSegments(score, score + confirmed);
    return text('segmentsConfirmed', { signal: s.signal.toFixed(1), verified: s.verified.toFixed(1), confirmed: s.confirmed.toFixed(1), missing: s.missing.toFixed(1) });
  };
  /** One confirmation: "I1.1 · confirmed, credited · Ana · 2026-12-09 · revision 1a2b3c4d" (an outside one belongs to another scope and is not shown). */
  const confirmationState = (state: ShownConfirmation['state']) => text(`confirmations.state.${state}`);
  const confirmationProblem = (credit: Credit) => text('confirmations.problem', { reason: credit.problem ?? '' });
  const confirmationLine = (c: ShownConfirmation) => text('confirmations.record', { practice: c.practiceId, state: confirmationState(c.state), reviewer: c.reviewer, date: c.confirmedAt.slice(0, 10), revision: c.revision.slice(0, 8) });
  const shown = (credit: Credit) => credit.records.filter(isShown);
  /** The confirmations of this scope, or why they could not be read, one entry per line; nothing when there are none. */
  const confirmationLines = (credit?: Credit): string[] => !showsCredit(credit) ? [] : [
    text('confirmations.heading'),
    ...(credit.problem ? [confirmationProblem(credit)] : []),
    ...shown(credit).map(confirmationLine),
  ];

  /** A finding's card: heading, location, message, quoted evidence and fix, one entry per line. */
  function findingCard(a: { findings: readonly Finding[] }, index: number, evidence: Evidence | undefined = a.findings[index]?.evidence[0]): string[] {
    const finding = a.findings[index];
    if (!finding) return [];
    return [
      text('findingHeading', { n: index + 1, total: a.findings.length, practice: finding.practiceId, severity: severityName(finding.severity) }),
      ...(evidence ? [`${evidence.path}:${evidence.line}`] : []),
      findingText(finding),
      ...(evidence ? [text('evidence', { text: evidence.text })] : []),
      text('fix', { suggestion: findingSuggestion(finding) }),
    ];
  }

  /** A dimension's score with the confirmations applied (#216), and the points they added to its automatic score. */
  const dimensionShare = (d: { id: string; score: number | null }, credit?: Credit): { score: number | null; confirmed: number } => {
    const score = hasConfirmations(credit) ? credit.dimensions.find(c => c.id === d.id)?.score ?? d.score : d.score;
    return { score, confirmed: d.score === null || score === null ? 0 : (Math.round(score * 10) - Math.round(d.score * 10)) / 10 };
  };
  /** One bar per dimension: "E1  Unambiguity                ▓▓▓▓▓▓▓▓▓▓██░░░ 2.4/3"; a dimension this build does not name keeps its stored title. */
  function dimensionLines(a: Pick<Assessment, 'dimensions'>, credit?: Credit): string[] {
    const titles = a.dimensions.map(d => title('dimension', d.id, d.title));
    // Spanish titles run longer than English ones (C2 has 34 characters), so the bars line up after the longest.
    const width = Math.max(26, ...titles.map(t => t.length));
    return a.dimensions.map((d, i) => {
      const { score, confirmed } = dimensionShare(d, credit);
      return `${d.id.padEnd(3)} ${titles[i].padEnd(width)} ${d.score == null || score == null ? text('notAssessed') : `${dimensionBar(d.score, confirmed)} ${score}/3`}`;
    });
  }
  /** A severity in this locale (the report's own words for it); one this build does not name keeps its stored value. */
  const severityName = (value: string) => hasMessage(locale, `report.severity.${value}`) ? render(locale, `report.severity.${value}`) : value;
  const title = (kind: 'dimension' | 'practice', id: string, stored: string) => locale !== 'en' && hasMessage(locale, `${kind}.${id}`) ? label(locale, kind, id) : stored;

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
    /** "15/30 (highest reachable 20) · 13 findings · 0 recognized decision markers · engine 0.1.9". */
    summaryLine: (a: Summarized, credit?: Credit) => [scoreText(a, credit), text('findings', { count: a.findings.length }), text('decisions', { count: a.decisions.length }), text('engine', { version: a.engineVersion })].join(' · '),
    dimensionsLine,
    dimensionLines,
    /** "▓ signal · █ verified · ░ missing", the key under the dimension bars. */
    barLegend,
    /** The key under the dimension bars: the confirmed one only when the bars draw a person's confirmations. */
    legendFor: (credit?: Credit) => hasConfirmations(credit) ? creditLegend : barLegend,
    /** "▓ signal · █ verified · ▤ confirmed · ░ missing": the key when a person's confirmations are drawn (#216). */
    creditLegend,
    /** The segment names, for a graphical bar's legend. */
    segmentNames: { signal: text('segment.signal'), verified: text('segment.verified'), confirmed: text('segment.confirmed'), missing: text('segment.missing') },
    /** "signal 2.0 · verified 0.4 · missing 0.6", a bar's segments in words, for assistive technology and exports; with `confirmed` points a person added to the automatic `score`, "… · confirmed 0.4 · …". */
    segmentsText,
    confirmationLine,
    confirmationLines,
    confirmationState,
    confirmationProblem,
    dimensionShare,
    /** The confirmations that belong to this scope: one that cites a document outside it is not shown. */
    shownConfirmations: shown,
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
    /** Why a scope selector does not offer All documents (#190). */
    allUnavailable: (total: number, limit: number) => text('allUnavailable', { total, limit }),
    /** "3 of 90 features match «pay»", for a filtered scope selector. */
    featureMatches: (shown: number, total: number, filter: string) => text('featureMatches', { shown, total, filter }),
    /** "last: <finding choice>", so a returning findings list says where the reviewer was. */
    lastFinding: (finding: string) => text('lastFinding', { finding }),
    /** "Apply this change to specs/a/spec.md:5?", the apply-or-keep decision's title. */
    applyTo: (location: string) => text('applyTo', { location }),
    /** The full current line next to a replacement field that may be too narrow to show it. */
    currentLine: (line: number, value: string) => text('currentLine', { line, text: value }),
    /** "Filter findings (52 of 56)". */
    findingFilterLabel: (shown: number, total: number) => text('findingFilter', { shown, total }),
    /**
     * Finding filter options: all findings, then each practice, severity and file with its count.
     * Values: 'all', 'p:<practice>', 's:<severity>' or 'f:<path>'; `findingMatches` reads them.
     */
    findingFilters(a: { findings: readonly Finding[] }): { value: string; label: string }[] {
      const byName = (x: string, y: string) => x < y ? -1 : x > y ? 1 : 0;
      const counts = (key: (f: Finding) => string | undefined, order: (x: string, y: string) => number = byName) => {
        const seen = new Map<string, number>();
        for (const f of a.findings) { const k = key(f); if (k !== undefined) seen.set(k, (seen.get(k) ?? 0) + 1); }
        return [...seen].sort(([x], [y]) => order(x, y));
      };
      const rank = (severity: string) => ['error', 'warning', 'info'].indexOf(severity);
      return [
        { value: 'all', label: `${LABELS.allFindings} (${a.findings.length})` },
        ...counts(f => f.practiceId).map(([practice, count]) => ({ value: 'p:' + practice, label: text('byPractice', { practice, count }) })),
        ...counts(f => f.severity, (x, y) => rank(x) - rank(y)).map(([severity, count]) => ({ value: 's:' + severity, label: text('bySeverity', { severity: severityName(severity), count }) })),
        ...counts(f => f.evidence[0]?.path).map(([path, count]) => ({ value: 'f:' + path, label: text('byFile', { path, count }) })),
      ];
    },
    /** "not assessed", for a dimension without a score. */
    notAssessed: text('notAssessed'),
    /** A dimension or practice title: English keeps the stored one; another language names an ID it knows. */
    title,
  };
}

type Presentation = ReturnType<typeof build>;
const views = new Map<Language, Presentation>();

// The English set: every existing import keeps working and keeps its bytes.
const english = presentation('en');
export const { DISCLAIMER, LABELS, featureLabel, scoreText, summaryLine, findingCard, findingChoice, workbenchLine, findingFilters } = english;

/** Whether a finding passes a `findingFilters` value: 'all', 'p:<practice>', 's:<severity>' or 'f:<path>'. */
export function findingMatches(finding: Pick<Finding, 'practiceId' | 'severity' | 'evidence'>, filter: string): boolean {
  const value = filter.slice(2);
  return filter.startsWith('p:') ? finding.practiceId === value : filter.startsWith('s:') ? finding.severity === value
    : filter.startsWith('f:') ? finding.evidence[0]?.path === value : true;
}
