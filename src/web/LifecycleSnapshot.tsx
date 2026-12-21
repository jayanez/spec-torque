import { useState } from 'react';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t } from '../core/i18n.js';
import {
  inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot,
  snapshotText, type SourceSnapshotV1,
} from '../core/lifecycle.js';
import type { Language } from '../core/types.js';

export function LifecycleSnapshot({ language, open }: { language: Language; open?: boolean }) {
  const [snapshot, setSnapshot] = useState<SourceSnapshotV1>();
  const [failure, setFailure] = useState<LifecycleSnapshotError>();
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setSnapshot(undefined);
    setBusy(true);
    setFailure(undefined);
    try {
      if (file.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
      setSnapshot(parseSourceSnapshot(text));
    } catch (error) {
      setFailure(error instanceof LifecycleSnapshotError ? error : new LifecycleSnapshotError('snapshot-unreadable'));
    } finally { setBusy(false); }
  }

  return <details className="lifecycle-snapshot" open={open}>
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
    {snapshot && <SnapshotEvidence snapshot={snapshot} language={language}
      onClear={() => { setSnapshot(undefined); setFailure(undefined); }} />}
  </details>;
}


export function SnapshotEvidence({ snapshot, language, onClear }: {
  snapshot: SourceSnapshotV1;
  language: Language;
  onClear?: () => void;
}) {
  const [selected, setSelected] = useState('');
  return <>
    <div className="lifecycle-snapshot-actions">
      <label>{t(language, 'lifecycle.selectItem')} <select value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">{t(language, 'lifecycle.summary')}</option>
        {snapshot.items.map(item => <option key={item.id} value={item.id}>{item.key ? `${item.key} · ${item.id}` : item.id}</option>)}
      </select></label>
      {onClear && <button onClick={onClear}>{t(language, 'lifecycle.clear')}</button>}
    </div>
    <p className="sr-only" role="status">{t(language, 'lifecycle.loaded')}</p>
    <pre>{snapshotText(inspectSourceSnapshot(snapshot, selected || undefined), language, Boolean(onClear))}</pre>
  </>;
}
