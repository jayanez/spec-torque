import { useState } from 'react';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t } from '../core/i18n.js';
import {
  inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot,
  snapshotText, type SourceSnapshotV1,
} from '../core/lifecycle.js';
import type { Language } from '../core/types.js';

export function LifecycleSnapshot({ language }: { language: Language }) {
  const [snapshot, setSnapshot] = useState<SourceSnapshotV1>();
  const [selected, setSelected] = useState('');
  const [failure, setFailure] = useState<LifecycleSnapshotError>();
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setSnapshot(undefined);
    setSelected('');
    setBusy(true);
    setFailure(undefined);
    try {
      if (file.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
      setSnapshot(parseSourceSnapshot(text));
      setSelected('');
    } catch (error) {
      setFailure(error instanceof LifecycleSnapshotError ? error : new LifecycleSnapshotError('snapshot-unreadable'));
    } finally { setBusy(false); }
  }

  return <details className="lifecycle-snapshot">
    <summary>{t(language, 'lifecycle.heading')}</summary>
    <LifecycleCaptureGuide key={language} language={language} />
    <p>{t(language, 'lifecycle.localImport')}</p>
    <label>{t(language, 'lifecycle.file')} <input
      type="file" accept=".json,application/json" disabled={busy}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void load(file);
      }}
    /></label>
    {failure && <p role="alert">{t(language, failure.messageKey)}</p>}
    {snapshot && <>
      <div className="lifecycle-snapshot-actions">
        <label>{t(language, 'lifecycle.selectItem')} <select value={selected} onChange={event => setSelected(event.target.value)} disabled={busy}>
          <option value="">{t(language, 'lifecycle.summary')}</option>
          {snapshot.items.map(item => <option key={item.id} value={item.id}>{item.key ? `${item.key} · ${item.id}` : item.id}</option>)}
        </select></label>
        <button disabled={busy} onClick={() => { setSnapshot(undefined); setSelected(''); setFailure(undefined); }}>{t(language, 'lifecycle.clear')}</button>
      </div>
      <p className="sr-only" role="status">{t(language, 'lifecycle.loaded')}</p>
      <pre>{snapshotText(inspectSourceSnapshot(snapshot, selected || undefined), language)}</pre>
    </>}
  </details>;
}
