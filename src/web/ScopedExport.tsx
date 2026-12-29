import { useState } from 'react';
import { t } from '../core/i18n.js';
import type { Credit } from '../core/confirmation.js';
import type { Assessment, Language } from '../core/types.js';
import { api, connectLocal, download, downloadZip, WorkbenchUnavailableError } from './api.js';
import { errorText, InterfaceError, type ErrorMessage } from './errors.js';
import { browserLanguage, LanguageToggle } from './LanguageToggle.js';
import { handoffFailure, pasted } from './ScopedReview.js';
import { LimitHint } from './LimitHint.js';

export function ScopedExport() {
  const [source, setSource] = useState('');
  // Kept as a message key (or server text), so a message already shown follows a language change.
  const [message, setMessage] = useState<ErrorMessage>();
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState<Language>(browserLanguage);

  async function exportSelection(format: 'json' | 'zip') {
    setBusy(true);
    setMessage(undefined);
    try {
      const selection = pasted(source, 'ui.scopedExport.invalid') as { revision: string };
      if (!await connectLocal()) throw new WorkbenchUnavailableError();
      const value = await api<{ assessment?: Assessment; credit?: Credit; archive?: string }>('scoped-export', { selection, format });
      const name = 'spectorque-' + selection.revision.slice(0, 12);
      if (value.assessment) download(name + '.json', JSON.stringify(value.credit ? { ...value.assessment, credit: value.credit } : value.assessment, null, 2), 'application/json');
      else if (typeof value.archive === 'string') downloadZip(name + '.zip', value.archive);
      else {
        console.error('SpecTorque: unexpected scoped-export response', value);
        throw new InterfaceError('ui.scopedExport.unavailable');
      }
      setMessage({ key: 'ui.scopedExport.requested' });
    } catch (error) {
      setMessage(handoffFailure(error, 'ui.scopedExport.unreachable', 'ui.scopedExport.failed'));
    } finally {
      setBusy(false);
    }
  }

  return <main style={{ maxWidth: '48rem', margin: '2rem auto', padding: '0 1rem' }}>
    <LanguageToggle language={language} onChange={setLanguage}/>
    <h1>{t(language, 'ui.scopedExport.title')}</h1>
    <label className="field">
      <span>{t(language, 'ui.scopedExport.input')}</span>
      <textarea rows={4} value={source} disabled={busy} onChange={event => {
        setSource(event.target.value);
        setMessage(undefined);
      }}/>
    </label>
    <button type="button" disabled={busy || !source.trim()} onClick={() => void exportSelection('json')}>{t(language, 'ui.scopedExport.json')}</button>{' '}
    <button type="button" disabled={busy || !source.trim()} onClick={() => void exportSelection('zip')}>{t(language, 'ui.scopedExport.zip')}</button>
    <div className="with-hint"><p role="status">{message && errorText(language, message)}</p><LimitHint language={language} message={message}/></div>
  </main>;
}
