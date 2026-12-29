import { useLayoutEffect, useRef, useState } from 'react';
import { buildArtifacts } from '../core/builder.js';
import { api } from './api.js';
import { t, type MessageKey } from '../core/i18n.js';
import type { Artifact, ArtifactSet, BuilderAnswers, Language } from '../core/types.js';
import { errorMessage, errorText, type ErrorMessage } from './errors.js';
import { LimitHint } from './LimitHint.js';
import { featureName } from './document-model.js';

function emptyAnswers(language: Language): BuilderAnswers {
  return { name: '', purpose: '', actors: '', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', questions: '', language };
}

type Field = Exclude<keyof BuilderAnswers, 'language' | 'feature'>;

/** `feature`: the workspace feature in focus, which the local server can draft against (#191); null without one. */
export function Builder({ language, active, feature, onCreate, onDraftChange }: {
  language: Language;
  active: boolean;
  feature: string | null;
  onCreate: (set: ArtifactSet) => boolean;
  onDraftChange: (dirty: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(() => emptyAnswers(language));
  const [error, setError] = useState<ErrorMessage>();
  // The feature the user chose to draft against: a choice never carries over to another feature, or to none.
  const [againstFeature, setAgainstFeature] = useState<string | null>(null);
  const against = feature !== null && againstFeature === feature ? feature : null;
  const stepHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { if (active) stepHeading.current?.focus(); }, [step, active]);
  const fields: [Field, MessageKey, MessageKey][][] = [
    [['name', 'ui.builder.name', 'ui.builder.namePlaceholder'], ['purpose', 'ui.builder.purpose', 'ui.builder.purposePlaceholder'], ['actors', 'ui.builder.actors', 'ui.builder.actorsPlaceholder']],
    [['behavior', 'ui.builder.behavior', 'ui.builder.behaviorPlaceholder']],
    [['exclusions', 'ui.builder.exclusions', 'ui.builder.exclusionsPlaceholder'], ['privacy', 'ui.builder.privacy', 'ui.builder.privacyPlaceholder']],
    [['success', 'ui.builder.success', 'ui.builder.successPlaceholder'], ['dependencies', 'ui.builder.dependencies', 'ui.builder.dependenciesPlaceholder'], ['failures', 'ui.builder.failures', 'ui.builder.failuresPlaceholder'], ['questions', 'ui.builder.questions', 'ui.builder.questionsPlaceholder']],
  ];
  const steps = (['ui.builder.stepPurpose', 'ui.builder.stepBehavior', 'ui.builder.stepBoundaries', 'ui.builder.stepVerification'] as const).map(key => t(language, key));
  function changeField(key: Field, value: string) {
    const next = { ...form, [key]: value };
    setForm(next);
    onDraftChange(Object.keys(next).some(field => field !== 'language' && Boolean(next[field as Field])));
  }
  async function create() {
    const answers = { ...form, language };
    try {
      // Drafting against a feature reads its sibling folders on disk, so the local server builds it (#191).
      const artifacts = against !== null ? (await api<{ artifacts: Artifact[] }>('build', { ...answers, feature: against })).artifacts : buildArtifacts(answers);
      if (onCreate({ name: form.name, artifacts })) {
        setForm(emptyAnswers(language)); setStep(0); setError(undefined); onDraftChange(false);
      }
    } catch (e) { setError(errorMessage(e)); }
  }
  const filled = (index: number) => fields[index].map(([key]) => String(form[key] ?? '').trim()).find(Boolean)?.slice(0, 160);
  return <section className="builder"><div className="section-heading"><div><h1>{t(language, 'ui.builder.title')}</h1><p>{t(language, 'ui.builder.intro')}</p></div></div>
    <ol className="connect-steps" role="list" aria-label={t(language, 'ui.builder.steps')}>{steps.map((name, index) => {
      const open = index === step;
      const answer = filled(index);
      return <li key={name} className={'connect-step ' + (open ? 'current' : answer ? 'done' : 'todo')} aria-current={open ? 'step' : undefined}>
        <span className="connect-step-mark" aria-hidden="true">{!open && answer ? '✓' : index + 1}</span>
        <div className="connect-step-body">
          {open ? <h2 ref={stepHeading} tabIndex={-1}>{name}</h2>
            : <h2><button type="button" className="step-title" aria-expanded={false} onClick={() => setStep(index)}>{name}{answer && <span className="sr-only"> ({t(language, 'lifecycle.connection.stepDone')})</span>}</button></h2>}
          {!open && answer && <p className="step-summary">{answer}</p>}
          {open && <>
            {index === 0 && feature !== null && <label className="check"><input type="checkbox" checked={against !== null} onChange={e => setAgainstFeature(e.target.checked ? feature : null)}/> {t(language, 'ui.builder.against', { feature: featureName(language, feature) })}</label>}
            {fields[index].map(([key, label, placeholder]) => <label className="field" key={key}><span>{t(language, label)}</span>{key === 'name' ? <input value={form[key] as string} placeholder={t(language, placeholder)} maxLength={120} onChange={e => changeField(key, e.target.value)}/> : <textarea value={form[key] as string} placeholder={t(language, placeholder)} rows={key === 'behavior' ? 8 : 3} maxLength={20000} onChange={e => changeField(key, e.target.value)}/>}</label>)}
            {index === 3 && /api|service|servicio|network|red\b/i.test(form.behavior + form.purpose) && <p className="callout">{t(language, 'ui.builder.timeoutHint')}</p>}
            {error && <div className="with-hint"><p role="alert" className="error">{errorText(language, error)}</p><LimitHint language={language} message={error}/></div>}
            <div className="actions">{index > 0 && <button onClick={() => setStep(index - 1)}>{t(language, 'ui.builder.back')}</button>}{index < 3 ? <button className="primary" onClick={() => setStep(index + 1)}>{t(language, 'ui.builder.continue')}</button> : <button className="primary" onClick={create}>{t(language, 'ui.builder.create')}</button>}</div>
          </>}
        </div>
      </li>;
    })}</ol>
  </section>;
}
