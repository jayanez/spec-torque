import { t } from '../core/i18n.js';
import { useState } from 'react';
import { analyze } from '../core/analyze.js';
import { addDecisions, planningReport, planningText, type StatusReportV1, type View } from '../core/planning.js';
import { nativeInventory } from '../core/planning-native.js';
import type { ArtifactSet, Language } from '../core/types.js';
import { api } from './api.js';

export function Planning({
  set,
  disk,
  feature,
  changed,
  language,
  select,
}: {
  set: ArtifactSet;
  disk: boolean;
  feature: string | null;
  changed: boolean;
  language: Language;
  select: (path: string) => void;
}) {
  const [result, setResult] = useState<{ input: ArtifactSet; report: StatusReportV1 }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const report = result?.input === set ? result.report : undefined;
  async function load(view: View) {
    setError('');
    setBusy(true);
    setResult(undefined);
    try {
      const params = new URLSearchParams({ view });
      if (feature) params.set('feature', feature);
      if (changed) params.set('changed', '1');
      let data: StatusReportV1;
      if (disk) data = await api<StatusReportV1>('planning?' + params);
      else {
        const units = nativeInventory(set.artifacts);
        addDecisions(units, (await analyze(set)).decisions);
        data = planningReport(units, view);
      }
      setResult({ input: set, report: data });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const available = new Set(set.artifacts.map((a) => a.path));
  const sources = new Set(
    report?.units
      .flatMap((u) =>
        [...u.evidence, ...u.states, ...u.tasks, ...u.links, ...u.issues, ...(u.trackers ?? []), ...(u.artifacts ?? [])].map(
          (s) => s.path,
        ),
      )
      .filter((p) => available.has(p)),
  );
  return (
    <details className="planning">
      <summary>{t(language, 'ui.planning.title')}</summary>
      <p className="fine">{t(language, disk ? 'ui.planning.disk' : 'ui.planning.memory')}</p>
      <div className="planning-actions">
        {(['status', 'roadmap', 'impact'] as const).map(
          (view) =>
            (disk || view !== 'impact') && (
              <button key={view} disabled={busy} aria-pressed={report?.view === view} onClick={() => load(view)}>
                {t(language, ('ui.planning.' + view) as 'ui.planning.status' | 'ui.planning.roadmap' | 'ui.planning.impact')}
              </button>
            ),
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div aria-live="polite">
          <pre>{planningText(report, language)}</pre>
          {[...sources].map((path) => (
            <button key={path} onClick={() => select(path)}>
              {path}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}
