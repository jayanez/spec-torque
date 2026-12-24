import { useId, useMemo, useState } from 'react';
import type { Assessment, Language, PracticeResult } from '../core/types.js';
import { isShown, MAX_REVIEWER, type ConfirmationView, type ShownConfirmation } from '../core/confirmation.js';
import { t, type MessageKey } from '../core/i18n.js';
import { api } from './api.js';
import { errorMessage, errorText, type ErrorMessage } from './errors.js';
import { LimitHint } from './LimitHint.js';

// The sentence for each state a confirmation of this scope can be in (the interface names them, as the reports do).
const STATE_KEYS: Record<ShownConfirmation['state'], MessageKey> = {
  credited: 'ui.confirm.credited', pending: 'ui.confirm.pending', stale: 'ui.confirm.stale',
};

/**
 * #216: a practice's confirmations and, for a practice with a signal that no check verifies, the form that records a
 * person's confirmation: the lines they reviewed (the citation picker), their name, and one explicit action. The
 * server reads the cited text and hashes from the work tree; this form only names what the reviewer saw.
 */
export function PracticeConfirm({ practice, assessment, records, reviewer, language, disk, dirty, onReviewer, onConfirmed }: {
  practice: PracticeResult; assessment: Assessment; records: readonly ConfirmationView[]; reviewer: string; language: Language;
  /** The set was read from a work tree: only then can a confirmation be stored. */
  disk: boolean;
  /** Unsaved edits: what the reviewer sees is not what the disk holds. */
  dirty: boolean;
  onReviewer: (name: string) => void;
  onConfirmed: () => Promise<void>;
}) {
  const id = useId();
  const mine = useMemo(() => records.filter(isShown).filter(r => r.practiceId === practice.id), [records, practice.id]);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<ErrorMessage>();
  const [done, setDone] = useState(false);
  const stale = mine.some(r => r.state === 'stale') && !mine.some(r => r.state !== 'stale');
  const offered = disk && practice.status === 'partial' && practice.evidence.length > 0;
  const named = reviewer.trim().length > 0;
  async function confirm() {
    const cited = practice.evidence.filter((_, i) => picked.has(i));
    setBusy(true); setRefusal(undefined); setDone(false);
    try {
      const artifacts = [...new Set(cited.map(e => e.path))].map(path => ({ path, hash: assessment.artifacts.find(a => a.path === path)?.hash ?? '' }));
      await api('confirm', { practiceId: practice.id, evidence: cited.map(({ path, line }) => ({ path, line })), reviewer, revision: assessment.id, artifacts, approved: true });
      setPicked(new Set()); setDone(true);
      await onConfirmed();
    } catch (e) { setRefusal(errorMessage(e)); } finally { setBusy(false); }
  }
  if (!mine.length && !offered) return null;
  return <div className="confirm" role="group" aria-labelledby={id + 'h'}>
    <h4 id={id + 'h'}>{t(language, 'ui.confirm.heading')}</h4>
    {mine.map(r => {
      const params = { reviewer: r.reviewer, date: r.confirmedAt.slice(0, 10) };
      return <p key={r.confirmedAt + r.reviewer} className={'confirm-state ' + r.state}>{t(language, STATE_KEYS[r.state], params)}</p>;
    })}
    {offered && <form onSubmit={e => { e.preventDefault(); void confirm(); }}>
      <p id={id + 'e'}>{t(language, 'ui.confirm.explain')}</p>
      <fieldset aria-describedby={id + 'e'}>
        <legend>{t(language, 'ui.confirm.evidence', { practice: practice.id })}</legend>
        {practice.evidence.map((e, i) => <label key={e.path + e.line} className="cite">
          <input type="checkbox" checked={picked.has(i)} onChange={event => setPicked(current => { const next = new Set(current); if (event.target.checked) next.add(i); else next.delete(i); return next; })}/>
          <span><code>{e.path}:{e.line}</code> <q>{e.text}</q></span>
        </label>)}
      </fieldset>
      <label className="reviewer">{t(language, 'ui.confirm.reviewer')}
        <input type="text" value={reviewer} maxLength={MAX_REVIEWER} autoComplete="name" onChange={e => onReviewer(e.target.value)}/>
      </label>
      {dirty && <p id={id + 'u'} className="fine">{t(language, 'ui.confirm.unsaved')}</p>}
      <button type="submit" disabled={busy || dirty || !picked.size || !named} aria-describedby={dirty ? id + 'u' : undefined}>
        {busy ? t(language, 'ui.confirm.busy') : t(language, stale ? 'ui.confirm.submitAgain' : 'ui.confirm.submit', { practice: practice.id })}
      </button>
      {refusal && <div className="with-hint"><p role="alert" className="refusal">{errorText(language, refusal)}</p><LimitHint language={language} message={refusal}/></div>}
      {done && <p role="status">{t(language, 'ui.confirm.done', { practice: practice.id })}</p>}
    </form>}
  </div>;
}
