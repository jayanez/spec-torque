import { useRef, useState } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language, PatchProposal } from '../core/types.js';
import { api, connectLocal, WorkbenchUnavailableError } from './api.js';
import { errorMessage, errorText, InterfaceError, type ErrorMessage } from './errors.js';
import { browserLanguage, LanguageToggle } from './LanguageToggle.js';
import { LimitHint } from './LimitHint.js';

interface Review {
  root: string;
  feature: string | null;
  revision: string;
  findingId: string;
  proposal: PatchProposal;
}

/** The pasted handoff data; text that is not JSON fails with `invalid`, not the parser's English message. */
export function pasted(source: string, invalid: MessageKey): unknown {
  try { return JSON.parse(source); } catch { throw new InterfaceError(invalid); }
}

/** A handoff page's failure: an unreachable workbench in the page's own wording, `fallback` when nothing else names it. */
export function handoffFailure(error: unknown, unreachable: MessageKey, fallback: MessageKey): ErrorMessage {
  return error instanceof WorkbenchUnavailableError ? { key: unreachable } : errorMessage(error, fallback);
}

export function ScopedReview() {
  const [source, setSource] = useState('');
  const [review, setReview] = useState<Review>();
  // Kept as a message key (or server text), so a message already shown follows a language change.
  const [message, setMessage] = useState<ErrorMessage>();
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState<Language>(browserLanguage);
  const input = useRef<HTMLTextAreaElement>(null);
  const failure = (error: unknown, fallback: MessageKey) => handoffFailure(error, 'ui.scopedReview.unreachable', fallback);

  function reject() {
    setSource('');
    setReview(undefined);
    setMessage({ key: 'ui.scopedReview.rejected' });
    input.current?.focus();
  }

  async function verify() {
    setReview(undefined);
    setBusy(true);
    setMessage(undefined);
    try {
      if (!await connectLocal()) throw new WorkbenchUnavailableError();
      setReview(await api<Review>('scoped-review', pasted(source, 'ui.scopedReview.invalid')));
    } catch (error) {
      setMessage(failure(error, 'ui.scopedReview.reviewFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!review) return;
    setBusy(true);
    setReview(undefined);
    setMessage(undefined);
    try {
      await api('scoped-apply', { review, approved: true });
      setSource('');
      setMessage({ key: 'ui.scopedReview.saved' });
    } catch (error) {
      setMessage(failure(error, 'ui.scopedReview.saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  return <main style={{ maxWidth: '48rem', margin: '2rem auto', padding: '0 1rem' }}>
    <LanguageToggle language={language} onChange={setLanguage}/>
    <h1>{t(language, 'ui.scopedReview.title')}</h1>
    <label className="field">
      <span>{t(language, 'ui.scopedReview.input')}</span>
      <textarea ref={input} rows={4} value={source} disabled={busy} onChange={event => {
        setSource(event.target.value); setReview(undefined); setMessage(undefined);
      }}/>
    </label>
    <button type="button" disabled={busy || !source.trim()} onClick={() => void verify()}>{t(language, 'ui.scopedReview.verify')}</button>
    {review && <section aria-label={t(language, 'ui.scopedReview.verified')}>
      <p>{review.root} · {review.feature ?? t(language, 'ui.common.allDocuments')}</p>
      <p><code>{review.revision}</code></p>
      <p>{review.proposal.path}:{review.proposal.line}</p>
      <strong>{t(language, 'ui.scopedReview.before')}</strong><pre style={{ whiteSpace: 'pre-wrap' }}>{review.proposal.original}</pre>
      <strong>{t(language, 'ui.scopedReview.after')}</strong><pre style={{ whiteSpace: 'pre-wrap' }}>{review.proposal.replacement}</pre>
      <button type="button" disabled={busy} onClick={reject}>{t(language, 'ui.scopedReview.reject')}</button>{' '}
      <button type="button" disabled={busy} onClick={() => void apply()}>{t(language, 'ui.scopedReview.approve')}</button>
    </section>}
    <div className="with-hint"><p role="status">{message && errorText(language, message)}</p><LimitHint language={language} message={message}/></div>
  </main>;
}
