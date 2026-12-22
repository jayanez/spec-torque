import { useLayoutEffect, useRef, useState } from 'react';
import { LifecycleCaptureGuide } from './LifecycleCaptureGuide.js';
import { t } from '../core/i18n.js';
import {
  inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot,
  snapshotText, type SourceSnapshotV1,
} from '../core/lifecycle.js';
import type { Language } from '../core/types.js';

export function LifecycleSnapshot({ language, onRead }: { language: Language; onRead: (snapshot: SourceSnapshotV1) => void }) {
  const active = useRef(true);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [empty, setEmpty] = useState(false);
  const [failure, setFailure] = useState<LifecycleSnapshotError>();
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setEmpty(false);
    setBusy(true);
    setFailure(undefined);
    try {
      if (file.size > LIFECYCLE_SNAPSHOT_LIMIT) throw new LifecycleSnapshotError('snapshot-too-large');
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new LifecycleSnapshotError('snapshot-invalid'); }
      const snapshot = parseSourceSnapshot(text);
      if (!active.current) return;
      if (snapshot.items.length === 0) setEmpty(true);
      else onRead(snapshot);
    } catch (error) {
      setFailure(error instanceof LifecycleSnapshotError ? error : new LifecycleSnapshotError('snapshot-unreadable'));
    } finally { setBusy(false); }
  }

  return <div className="lifecycle-snapshot">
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
    {empty && <p role="status">{t(language, 'lifecycle.connection.empty')}</p>}
    <LifecycleCaptureGuide key={language} language={language} />
  </div>;
}


export function SnapshotEvidence({ snapshot, language, imported, paginationLimited, account, onChangeSource, onClose, headingRef }: {
  snapshot: SourceSnapshotV1;
  language: Language;
  imported: boolean;
  paginationLimited: boolean;
  account: string | null;
  onChangeSource: () => void;
  onClose: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [selected, setSelected] = useState('');
  return <section className="capture-workspace lifecycle-snapshot">
    <aside className="source-panel">
      <h2>{t(language, 'lifecycle.connection.captureItems')}</h2>
      <button onClick={onChangeSource}>{t(language, 'lifecycle.connection.changeSource')}</button>
      <button onClick={onClose}>{t(language, imported ? 'lifecycle.clear' : 'lifecycle.connection.resumePrevious')}</button>
      <label className="field">{t(language, 'lifecycle.selectItem')} <select value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">{t(language, 'lifecycle.summary')}</option>
        {snapshot.items.map(item => <option key={item.id} value={item.id}>{item.key ? `${item.key} · ${item.id}` : item.id}</option>)}
      </select></label>
    </aside>
    <main className="analysis">
      <h1 tabIndex={-1} ref={headingRef}>{t(language, 'lifecycle.connection.captureEvidence')}</h1>
      <p role="status">{t(language, 'lifecycle.loaded')}</p>
      {account && <p>{t(language, 'lifecycle.connection.verifiedAccount', { account })}</p>}
      {paginationLimited && <p role="status">{t(language, 'lifecycle.connection.pagination')}</p>}
      <pre>{snapshotText(inspectSourceSnapshot(snapshot), language, imported)}</pre>
    </main>
    <aside className="detail-panel">
      <h2>{t(language, 'ui.common.sourceText')}</h2>
      {selected && <pre>{snapshotText(inspectSourceSnapshot(snapshot, selected), language, imported)}</pre>}
    </aside>
  </section>;
}
