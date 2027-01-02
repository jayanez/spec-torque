// How an assessment is shown: its score with the radar and the dimensions, its findings and its practices. The local
// view and the assessment of a capture (#488) use the same ones.
import type { ReactNode } from 'react';
import type { Credit } from '../core/confirmation.js';
import { label, t } from '../core/i18n.js';
import { dimensionSegments, hasConfirmations, presentation } from '../core/presentation.js';
import type { Assessment, Finding, Language, PracticeResult } from '../core/types.js';
import { Radar } from './Radar.js';

export function ScoreOverview({ assessment, language, credit, why, note }: {
  assessment: Assessment; language: Language; credit?: Credit;
  /** Why a dimension has no number, beside the word that says so. */
  why?: (dimension: string) => ReactNode;
  /** What is said once of the dimensions, after them. */
  note?: ReactNode;
}) {
  const messages = presentation(language);
  return <section className="overview" aria-label={t(language, 'ui.app.overview')}><div className="score"><span className="score-label">{t(language, 'ui.app.epicAssessment')}</span>{assessment.summary.score === null ? <div className="score-value incomplete">{t(language, 'ui.app.incomplete')}</div> : <div className="score-value">{hasConfirmations(credit) && credit.total !== null ? credit.total : assessment.summary.score}<span>/{assessment.summary.maximum}</span></div>}<span className="pill">{t(language, assessment.summary.score === null ? 'ui.app.partialAssessment' : 'ui.app.heuristicRubric')}</span><p>{t(language, 'ui.app.dimensionsAssessed', { assessed: assessment.summary.assessedDimensions })}</p>{hasConfirmations(credit) && assessment.summary.score !== null && <p>{t(language, 'ui.app.creditSplit', { automatic: assessment.summary.score.toFixed(1), confirmed: credit.confirmed.toFixed(1) })}</p>}{assessment.summary.score !== null && <p>{t(language, 'ui.app.reachable', { value: assessment.summary.reachable ?? '' })}</p>}<small>{t(language, 'ui.app.unknownsVisible')}</small></div><Radar assessment={assessment} language={language}/><div className="dimension-bars">{assessment.dimensions.map(d => { const share = messages.dimensionShare(d, credit); return <div key={d.id}><span><strong>{d.id}</strong> <span>{label(language, 'dimension', d.id)}</span></span><b>{d.score == null ? <>{t(language, 'ui.app.unknown')}{why?.(d.id)}</> : <>{share.score}<small>/3</small></>}</b><SegmentedTrack score={d.score} confirmed={share.confirmed} messages={messages}/></div>; })}<p className="bar-legend">{(hasConfirmations(credit) ? ['signal', 'verified', 'confirmed', 'missing'] as const : ['signal', 'verified', 'missing'] as const).map(part => <span key={part}><i className={part}/>{messages.segmentNames[part]}</span>)}</p>{note}</div></section>;
}

/** #172: a dimension's bar in three segments (signal, verified, missing), named in words for assistive technology. */
function SegmentedTrack({ score, confirmed, messages }: { score: number | null; confirmed: number; messages: ReturnType<typeof presentation> }) {
  if (score == null) return <div className="track"/>;
  const { signal, verified } = dimensionSegments(score);
  // #216: `score` is the automatic score; the confirmed share a person's confirmations add is drawn after the verified one.
  return <div className="track" role="img" aria-label={messages.segmentsText(score, confirmed)}><i className="signal" style={{ width: signal / 3 * 100 + '%' }}/><i className="verified" style={{ width: verified / 3 * 100 + '%' }}/>{confirmed > 0 && <i className="confirmed" style={{ width: confirmed / 3 * 100 + '%' }}/>}</div>;
}

export function FindingRow({ severity, meta, message, suggestion, selected, disabled, onClick }: {
  severity: Finding['severity']; meta: ReactNode; message: string; suggestion: string; selected?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return <button disabled={disabled} className={'finding ' + (selected ? 'selected' : '')} onClick={onClick}><span className={'severity ' + severity}>{severity === 'error' ? '!' : '◐'}</span><div><span className="finding-meta">{meta}</span><strong>{message}</strong><p>{suggestion}</p></div><span className="open-arrow">↗</span></button>;
}

/** The 40 practices, each with its reason, its evidence and what to do next. */
export function PracticeList({ assessment, language, before, mark, tag, evidence, extra }: {
  assessment: Assessment; language: Language; before?: ReactNode;
  mark?: (practice: PracticeResult) => ReactNode;
  /** What follows the status, as text. */
  tag?: (practice: PracticeResult) => string;
  evidence: (practice: PracticeResult) => ReactNode;
  extra?: (practice: PracticeResult) => ReactNode;
}) {
  const messages = presentation(language);
  return <div className="checklist">{before}{assessment.practices.map(p => <details key={p.id}><summary><span className={'status-dot ' + p.status}/><strong>{p.id}</strong> {label(language, 'practice', p.id)}{mark?.(p)}<small>{label(language, 'status', p.status)}{tag?.(p)}</small></summary><p>{messages.reasonText(p)}</p>{evidence(p)}<p>{messages.suggestionText(p)}</p>{extra?.(p)}</details>)}</div>;
}
