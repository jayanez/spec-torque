import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Clarification } from '../core/clarify.js';
import type { Artifact, Finding, PatchProposal, Language } from '../core/types.js';
import { createProposal, markVagueWords, NEGATIVE_CLAUSE_RULE } from '../core/refine.js';
import { presentation } from '../core/presentation.js';
import { t, type MessageKey } from '../core/i18n.js';
const clarificationHeading: Record<Clarification['kind'], MessageKey> = {
  question: 'ui.review.clarificationQuestion', review: 'ui.review.reviewNeeded', abstain: 'ui.review.noClarification',
};
import { api, download } from './api.js';
import { errorMessage, errorText, type ErrorMessage } from './errors.js';
import { LimitHint } from './LimitHint.js';
export function ReviewPanel({ artifact, finding, clarification, local, disk, language, active, onApply, onError, onReject, onDraftChange }: {
  artifact?: Artifact;
  finding?: Finding;
  clarification?: Clarification;
  local: boolean;
  disk: boolean;
  language: Language;
  active: boolean;
  onApply: (p: PatchProposal, disk: boolean) => Promise<void>;
  onError: (error: unknown) => void;
  onReject: () => void;
  onDraftChange: (dirty: boolean) => void;
}) {
  const messages = useMemo(() => presentation(language), [language]);
  const [replacement, setReplacement] = useState(''); const [proposal, setProposal] = useState<PatchProposal>();
  const [provider, setProvider] = useState<'host' | 'ollama' | 'openai'>('host'); const [model, setModel] = useState(''); const [key, setKey] = useState('');
  const [persist, setPersist] = useState(false); const [busy, setBusy] = useState(false);
  // A refused preview is explained beside the button the reviewer used, not in the page banner they may have scrolled past.
  const [refusal, setRefusal] = useState<ErrorMessage>();
  const epoch = useRef(0);
  const differenceHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const refusalNote = useRef<HTMLParagraphElement>(null);
  const line = finding?.evidence[0]?.line ?? 1;
  const original = artifact?.content.split(/\r?\n/)[line - 1] ?? '';
  useLayoutEffect(() => {
    epoch.current++;
    setReplacement(original); setProposal(undefined); setPersist(false); setBusy(false); setRefusal(undefined);
    onDraftChange(false);
    return () => { epoch.current++; };
  }, [artifact?.content, finding?.id, artifact?.path, original, onDraftChange]);
  useLayoutEffect(() => {
    if (active && proposal) differenceHeading.current?.focus();
  }, [active, proposal]);
  useLayoutEffect(() => { if (!active) setKey(''); }, [active]);
  useLayoutEffect(() => { if (refusal) refusalNote.current?.scrollIntoView({ block: 'nearest' }); }, [refusal]);
  function updateWording(value: string) {
    epoch.current++;
    setReplacement(value); setProposal(undefined); setPersist(false); setRefusal(undefined);
    onDraftChange(value !== original);
  }
  async function preview() {
    if (!artifact) return;
    const requestEpoch = ++epoch.current;
    try {
      const next = await createProposal(artifact.path, artifact.content, line, replacement, finding?.suggestion ?? 'User-reviewed improvement');
      if (requestEpoch === epoch.current) { setPersist(false); setRefusal(undefined); setProposal(next); }
    } catch (e) { if (requestEpoch === epoch.current) setRefusal(errorMessage(e)); }
  }
  function reject() {
    setProposal(undefined); setPersist(false); onReject(); reviewButton.current?.focus();
  }
  async function rewrite() {
    if (!artifact || provider === 'host') return;
    const requestEpoch = epoch.current;
    setBusy(true); setRefusal(undefined);
    try { const p = await api<PatchProposal>('rewrite', { document: { path: artifact.path, content: artifact.content }, line, language, provider: { kind: provider, model, ...(provider === 'openai' ? { apiKey: key } : {}) } }); if (requestEpoch === epoch.current) { setReplacement(p.replacement); setPersist(false); setProposal(p); onDraftChange(p.replacement !== original); } } catch (e) { if (requestEpoch === epoch.current) onError(e); } finally { if (requestEpoch === epoch.current) setBusy(false); }
  }
  return <section className="review-panel"><div className="section-heading"><h2>{t(language, 'ui.review.title')}</h2><span className="pill">{t(language, 'ui.review.humanReview')}</span></div>
    {!finding || !artifact ? <p>{t(language, 'ui.review.selectFinding')}</p> : <>
      <p className="fine">{artifact.path}:{line}</p><blockquote>{original}</blockquote><p>{messages.findingSuggestion(finding)}</p>
      <div aria-live="polite">{clarification && <div className="clarification">
        <h3>{t(language, clarificationHeading[clarification.kind])}</h3>
        {clarification.kind === 'question' && <p><strong>{clarification.question}</strong></p>}
        <p>{clarification.reason}</p>
        {clarification.evidence.filter(e => e.path !== artifact.path || e.line !== line).map(e =>
          <blockquote key={JSON.stringify([e.path, e.line])}><span className="fine">{e.path}:{e.line}</span><br/>{e.text}</blockquote>)}
      </div>}</div>
      <label className="field"><span>{t(language, 'ui.review.proposedReplacement')}</span><textarea disabled={busy} rows={4} value={replacement} onChange={e => updateWording(e.target.value)}/></label>
      <div className="actions"><button disabled={busy} onClick={() => updateWording(markVagueWords(original, /\b(fast|easily|scalable|etc\.?|as needed|rápid[oa]|escalable|etcétera|cuando sea necesario)\b/giu, word => '[NEEDS CLARIFICATION: ' + t(language, 'ui.review.defineWord', { word }) + ']'))}>{t(language, 'ui.review.markClarification')}</button><button ref={reviewButton} className="primary" disabled={busy || replacement === original} onClick={() => void preview()}>{t(language, 'ui.review.reviewDifference')}</button></div>
      {refusal && <div className="with-hint"><p ref={refusalNote} className="refusal" role="alert">{errorText(language, refusal)}</p><LimitHint language={language} message={refusal}/></div>}
      <details className="provider"><summary>{t(language, 'ui.review.modelAssistance')}</summary><label className="field"><span>{t(language, 'ui.review.modelRoute')}</span><select value={provider} onChange={e => setProvider(e.target.value as typeof provider)}><option value="host">{t(language, 'ui.review.currentAgent')}</option><option value="ollama">Ollama · local</option><option value="openai">OpenAI · API</option></select></label>
        {provider === 'host' ? <><p>{t(language, 'ui.review.shareContext')}</p><button onClick={() => download('spectorque-refinement-context.md', 'Improve this requirement without inventing decisions. Preserve IDs, numbers and obligations. ' + NEGATIVE_CLAUSE_RULE + ' Ask for unknown values.\n\n' + artifact.path + ':' + line + '\n' + original + '\n\nFinding: ' + finding.message + '\nSuggested direction: ' + finding.suggestion)}>{t(language, 'ui.review.exportContext')}</button></> : <><label className="field"><span>{t(language, 'ui.review.model')}</span><input value={model} placeholder={t(language, provider === 'ollama' ? 'ui.review.installedModel' : 'ui.review.modelId')} onChange={e => setModel(e.target.value)}/></label>{provider === 'openai' && <label className="field"><span>{t(language, 'ui.review.apiKeyMemory')}</span><input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)}/></label>}<p className="fine">{t(language, provider === 'openai' ? 'ui.review.openaiNotice' : 'ui.review.ollamaNotice')}</p><button disabled={!local || !model || busy || provider === 'openai' && !key} onClick={() => void rewrite()}>{t(language, busy ? 'ui.review.requesting' : 'ui.review.requestProposal')}</button></>}
      </details>
      {proposal && <div className="diff"><h3 ref={differenceHeading} tabIndex={-1}>{t(language, 'ui.review.proposedChange')}</h3><strong>{t(language, 'ui.review.originalWording')}</strong><del>{proposal.original}</del><strong>{t(language, 'ui.review.proposedReplacement')}</strong><ins>{proposal.replacement}</ins><p>{finding && proposal.reason === finding.suggestion ? messages.findingSuggestion(finding) : proposal.reason}</p>{disk && <label className="check"><input type="checkbox" checked={persist} onChange={e => setPersist(e.target.checked)}/>{t(language, 'ui.review.writeToDisk')}</label>}<div className="actions"><button disabled={busy} onClick={reject}>{t(language, 'ui.review.reject')}</button><button disabled={busy} className="primary" onClick={() => void onApply(proposal, disk && persist).then(() => setProposal(undefined)).catch(e => { onError(e); differenceHeading.current?.focus(); })}>{t(language, 'ui.review.accept')}</button></div></div>}
    </>}
  </section>;
}
