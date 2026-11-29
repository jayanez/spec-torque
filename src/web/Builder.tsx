import { useLayoutEffect, useRef, useState } from 'react';
import { buildArtifacts } from '../core/builder.js';
import { t, type MessageKey } from '../core/i18n.js';
import type { ArtifactSet, BuilderAnswers, Language } from '../core/types.js';
import { errorMessage, errorText, type ErrorMessage } from './errors.js';

/**
 * The builder's own check of the answers the engine requires (a name, a purpose and one behavior line
 * that is more than a list marker), so its message follows a language change. buildArtifacts keeps
 * the same check, in the language of the draft, for every other caller. Remove this copy once the
 * engine reports message codes (#98, part b); tests/errors.test.ts keeps the two in step until then.
 */
export function missingAnswers(answers: BuilderAnswers): boolean {
  const behavior = answers.behavior.split(/\n+/).some(line => line.replace(/^[-*]\s*/, '').trim());
  return !answers.name.trim() || !answers.purpose.trim() || !behavior;
}

function emptyAnswers(language: Language): BuilderAnswers {
  return { name: '', purpose: '', actors: '', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language };
}

export function Builder({ language, active, onCreate, onDraftChange }: {
  language: Language;
  active: boolean;
  onCreate: (set: ArtifactSet) => boolean;
  onDraftChange: (dirty: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(() => emptyAnswers(language));
  const [error, setError] = useState<ErrorMessage>();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { if (active) stepHeading.current?.focus(); }, [step, active]);
  const fields: [keyof BuilderAnswers, MessageKey, MessageKey][][] = [
    [['name', 'ui.builder.name', 'ui.builder.namePlaceholder'], ['purpose', 'ui.builder.purpose', 'ui.builder.purposePlaceholder'], ['actors', 'ui.builder.actors', 'ui.builder.actorsPlaceholder']],
    [['behavior', 'ui.builder.behavior', 'ui.builder.behaviorPlaceholder']],
    [['exclusions', 'ui.builder.exclusions', 'ui.builder.exclusionsPlaceholder'], ['privacy', 'ui.builder.privacy', 'ui.builder.privacyPlaceholder']],
    [['success', 'ui.builder.success', 'ui.builder.successPlaceholder'], ['dependencies', 'ui.builder.dependencies', 'ui.builder.dependenciesPlaceholder'], ['failures', 'ui.builder.failures', 'ui.builder.failuresPlaceholder']],
  ];
  const steps = (['ui.builder.stepPurpose', 'ui.builder.stepBehavior', 'ui.builder.stepBoundaries', 'ui.builder.stepVerification'] as const).map(key => t(language, key));
  function changeField(key: keyof BuilderAnswers, value: string) {
    const next = { ...form, [key]: value };
    setForm(next);
    onDraftChange(Object.keys(next).some(field => field !== 'language' && Boolean(next[field as keyof BuilderAnswers])));
  }
  function create() {
    const answers = { ...form, language };
    if (missingAnswers(answers)) { setError({ key: 'ui.builder.required' }); return; }
    try {
      const artifacts = buildArtifacts(answers);
      if (onCreate({ name: form.name, artifacts })) {
        setForm(emptyAnswers(language)); setStep(0); setError(undefined); onDraftChange(false);
      }
    } catch (e) { setError(errorMessage(e)); }
  }
  return <section className="builder"><div className="section-heading"><div><h2>{t(language, 'ui.builder.title')}</h2><p>{t(language, 'ui.builder.intro')}</p></div><span className="pill">{step + 1} / 4</span></div>
    <nav className="steps" aria-label={t(language, 'ui.builder.steps')}>{steps.map((s, i) => <button key={s} aria-current={step === i ? 'step' : undefined} className={step === i ? 'active' : ''} onClick={() => setStep(i)}>{i + 1}. {s}</button>)}</nav>
    <h3 ref={stepHeading} tabIndex={-1}>{steps[step]}</h3>
    {fields[step].map(([key, label, placeholder]) => <label className="field" key={key}><span>{t(language, label)}</span>{key === 'name' ? <input value={form[key]} placeholder={t(language, placeholder)} maxLength={120} onChange={e => changeField(key, e.target.value)}/> : <textarea value={form[key]} placeholder={t(language, placeholder)} rows={key === 'behavior' ? 8 : 3} maxLength={20000} onChange={e => changeField(key, e.target.value)}/>}</label>)}
    {step === 3 && /api|service|servicio|network|red\b/i.test(form.behavior + form.purpose) && <p className="callout">{t(language, 'ui.builder.timeoutHint')}</p>}
    {error && <p role="alert" className="error">{errorText(language, error)}</p>}
    <div className="actions"><button disabled={!step} onClick={() => setStep(step - 1)}>{t(language, 'ui.builder.back')}</button>{step < 3 ? <button className="primary" onClick={() => setStep(step + 1)}>{t(language, 'ui.builder.continue')}</button> : <button className="primary" onClick={create}>{t(language, 'ui.builder.create')}</button>}</div>
  </section>;
}
