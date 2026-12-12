import { t, type MessageKey } from '../core/i18n.js';
import { useState } from 'react';
import { analyze } from '../core/analyze.js';
import { inFeatureScope, isSpecCandidate } from '../core/artifacts.js';
import { addDecisions, cleanText, planningBlocks, planningReport, type Source, type StatusReportV1, type View } from '../core/planning.js';
import { nativeInventory } from '../core/planning-native.js';
import { localSchema } from '../core/open-planning.js';
import type { Artifact, ArtifactSet, Language } from '../core/types.js';
import { api } from './api.js';

const VIEWS: [View, MessageKey][] = [
  ['status', 'ui.planning.status'],
  ['roadmap', 'ui.planning.roadmap'],
  ['impact', 'ui.planning.impact'],
];

export function Planning({
  set,
  extras,
  disk,
  feature,
  changed,
  language,
  select,
}: {
  set: ArtifactSet;
  extras: Artifact[];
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
        const metadata = feature ? extras.filter(a => inFeatureScope(a, feature) || localSchema.test(a.path)) : extras;
        const units = nativeInventory([...set.artifacts, ...metadata]);
        // Decisions come from specification documents only, as readPlanning reads them on the server.
        const documents = set.artifacts.filter((a) => isSpecCandidate(a.path, true));
        if (documents.length) addDecisions(units, (await analyze({ ...set, artifacts: documents })).decisions);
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
  const blocks = report && planningBlocks(report, language);
  /** Each document a unit cites once, at its first cited line, when the active set holds it. */
  const sources = (id: string) => {
    const u = report?.units.find((x) => x.id === id);
    if (!u) return [];
    const cited: Source[] = [...u.evidence, ...u.states, ...u.tasks, ...u.links, ...u.issues, ...(u.trackers ?? []), ...(u.artifacts ?? [])];
    const first = new Map<string, number>();
    for (const s of cited) if (available.has(s.path) && !first.has(s.path)) first.set(s.path, s.line);
    return [...first];
  };
  return (
    <details className="planning">
      <summary>
        <h2 className="planning-title">{t(language, 'ui.planning.title')}</h2>
      </summary>
      <p className="fine">{t(language, disk ? 'ui.planning.disk' : 'ui.planning.memory')}</p>
      <div className="planning-actions" role="group" aria-label={t(language, 'ui.planning.views')}>
        {VIEWS.map(
          ([view, name]) =>
            (disk || view !== 'impact') && (
              <button key={view} type="button" disabled={busy} aria-pressed={report?.view === view} onClick={() => load(view)}>
                {t(language, name)}
              </button>
            ),
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="planning-report" aria-live="polite" aria-busy={busy}>
        {blocks && (
          <>
            {blocks.header.map((line, i) => (
              <p key={i} className="fine">
                {line}
              </p>
            ))}
            <ul className="planning-units">
              {blocks.units.map((b) => (
                <li key={b.id}>
                  <pre>{b.lines.join('\n')}</pre>
                  {sources(b.id).map(([path, line]) => (
                    <button
                      key={path}
                      type="button"
                      className="planning-source"
                      aria-label={t(language, 'ui.planning.open', { path: cleanText(path), line })}
                      onClick={() => select(path)}
                    >
                      {cleanText(path)}:{line}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
            {blocks.footer.length > 0 && <pre>{blocks.footer.join('\n')}</pre>}
          </>
        )}
      </div>
    </details>
  );
}
