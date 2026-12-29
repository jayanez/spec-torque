import { t, type MessageKey } from '../core/i18n.js';
import { useState } from 'react';
import { contentHash, inFeatureScope, isSpecCandidate } from '../core/artifacts.js';
import { cleanText, planningBlocks, type ActionSources } from '../core/planning.js';
import { planningFor } from '../core/planning-native.js';
import { localSchema } from '../core/planning-openspec.js';
import { PLANNING_VIEWS, type Artifact, type ArtifactSet, type Language, type PlanningSource as Source, type PlanningView as View, type StatusReportV1 } from '../core/types.js';
import { api } from './api.js';
import { errorMessage, errorText, type ErrorMessage } from './errors.js';
import { LimitHint } from './LimitHint.js';

// Literal keys, so the locale check can see them; the record type makes every view name its label and purpose.
const VIEW_LABELS = {
  status: ['ui.planning.status', 'ui.planning.statusPurpose'],
  roadmap: ['ui.planning.roadmap', 'ui.planning.roadmapPurpose'],
  impact: ['ui.planning.impact', 'ui.planning.impactPurpose'],
} as const satisfies Record<View, readonly [MessageKey, MessageKey]>;
const VIEWS = PLANNING_VIEWS.map((view) => [view, ...VIEW_LABELS[view]] as const);

interface DiskPlanning {
  report: StatusReportV1;
  actionSources: [string, Source[]][];
  artifactHashes: [string, string][];
}

/** One tab of the review. It stays mounted while another tab is shown, so its report is kept. */
export function Planning({
  shown,
  set,
  extras,
  disk,
  feature,
  changed,
  language,
  select,
}: {
  shown: boolean;
  set: ArtifactSet;
  extras: Artifact[];
  disk: boolean;
  feature: string | null;
  changed: boolean;
  language: Language;
  select: (path: string, line: number) => void;
}) {
  // A report and an error both belong to the source they were read from; another import, feature or scope hides them.
  type Origin = { input: ArtifactSet; disk: boolean; feature: string | null; changed: boolean };
  const origin: Origin = { input: set, disk, feature, changed };
  const sameOrigin = (o?: Origin) => !!o && o.input === set && o.disk === disk && o.feature === feature && o.changed === changed;
  const [result, setResult] = useState<Origin & { report: StatusReportV1; actions: ActionSources; stale: Set<string> }>();
  const [failure, setFailure] = useState<Origin & { message: ErrorMessage }>();
  const [busy, setBusy] = useState(false);
  const current = sameOrigin(result) ? result : undefined;
  const error = sameOrigin(failure) ? errorText(language, failure!.message) : '';
  const report = current?.report;
  async function load(view: View) {
    if (busy) return;
    setFailure(undefined);
    setBusy(true);
    setResult(undefined);
    try {
      const params = new URLSearchParams({ view });
      if (feature) params.set('feature', feature);
      if (changed) params.set('changed', '1');
      let data: StatusReportV1;
      let actions: ActionSources;
      const stale = new Set<string>();
      if (disk) {
        const loaded = await api<DiskPlanning>('planning?' + params);
        data = loaded.report;
        actions = new Map(loaded.actionSources);
        const hashes = new Map(loaded.artifactHashes);
        for (const { path, content } of set.artifacts) {
          const hash = hashes.get(path);
          if (!hash || hash !== await contentHash(content)) stale.add(path);
        }
      } else {
        const metadata = feature ? extras.filter(a => inFeatureScope(a, feature) || localSchema.test(a.path)) : extras;
        // The same pipeline as readPlanning on the server; decisions come from the loaded specification documents.
        const documents = new Set(set.artifacts);
        ({ report: data, actionSources: actions } = await planningFor([...set.artifacts, ...metadata], view, {
          set: { name: set.name, decisions: set.decisions },
          isDocument: (a) => documents.has(a) && isSpecCandidate(a.path, true),
        }));
      }
      setResult({ ...origin, report: data, actions, stale });
    } catch (e) {
      setFailure({ ...origin, message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  const available = new Set(set.artifacts.map((a) => a.path));
  const blocks = report && planningBlocks(report, language, { showNext: false });
  const units = new Map(report?.units.map(unit => [unit.id, unit]));
  const hasDependencies = report?.units.some(unit => unit.links.some(link => link.kind === 'requires'));
  const emptyRoadmap = report?.view === 'roadmap' && report.units.length > 0
    ? !hasDependencies ? 'ui.planning.noDependencies'
      : !report.groups.length ? 'ui.planning.noOrder' : undefined
    : undefined;

  function sourceControl({ path, line }: Source) {
    const location = cleanText(path) + ':' + line;
    return available.has(path) && !current?.stale.has(path) ? (
      <button type="button" className="planning-source"
        aria-label={t(language, 'ui.planning.open', { path: cleanText(path), line })}
        onClick={() => select(path, line)}>
        {location}
      </button>
    ) : <span className="planning-citation">
      {location}{available.has(path) && current?.stale.has(path) && <> · {t(language, 'ui.planning.revisionMismatch')}</>}
    </span>;
  }

  return (
    <section className="planning" hidden={!shown} aria-label={t(language, 'ui.planning.title')}>
      {/* Not the label of the section by reference: Firefox crashes when axe resolves a name from this hidden heading. */}
      <h2 className="sr-only">{t(language, 'ui.planning.title')}</h2>
      <p className="fine">{t(language, 'ui.planning.separate')} {t(language, disk ? 'ui.planning.disk' : 'ui.planning.memory')}</p>
      <div className="planning-actions" role="group" aria-label={t(language, 'ui.planning.views')}>
        {VIEWS.map(
          ([view, name, purpose]) =>
            (disk || view !== 'impact') && (
              <div key={view} className="planning-view">
                <button type="button" aria-disabled={busy} aria-pressed={report?.view === view}
                  aria-describedby={`planning-purpose-${view}`} onClick={() => load(view)}>
                  {t(language, name)}
                </button>
                <span id={`planning-purpose-${view}`}>{t(language, purpose)}</span>
              </div>
            ),
        )}
      </div>
      {error && <div className="with-hint"><p role="alert">{error}</p><LimitHint language={language} message={failure!.message}/></div>}
      {/* A short announcement; the report itself is not a live region, so it is never read out in full. */}
      <p className="sr-only" aria-live="polite">
        {busy ? t(language, 'ui.planning.loading')
          : report ? t(language, 'ui.planning.loaded', { view: t(language, VIEWS.find(([v]) => v === report.view)![1]), count: report.units.length })
          : ''}
      </p>
      <div className="planning-report" aria-busy={busy}>
        {blocks && (
          <>
            {blocks.header.map((line, i) => (
              <p key={i} className="fine">
                {line}
              </p>
            ))}
            {emptyRoadmap && <p className="planning-order">{t(language, emptyRoadmap)}</p>}
            {report?.view === 'roadmap' && blocks.footer.length > 0 && (
              <div className="planning-order">
                <h3>{t(language, 'ui.planning.dependencyOrder')}</h3>
                {blocks.footer.map((line, i) => <p key={i}>{line}</p>)}
              </div>
            )}
            <ul className="planning-units">
              {blocks.units.map((block) => {
                const unit = units.get(block.id)!;
                const actions = current?.actions.get(unit.id) ?? [];
                // Multiple prerequisites can be cited at the same line.
                const actionLines = new Map(actions.map(source => [JSON.stringify([source.path, source.line]), source]));
                const actionPaths = new Set(actions.map(source => source.path));
                // The action cites its own line. The remaining buttons open the first citation in each document.
                const cited = [...unit.evidence, ...unit.states, ...unit.tasks, ...unit.links, ...unit.issues, ...(unit.trackers ?? []), ...(unit.artifacts ?? [])];
                const sources = new Map<string, Source>();
                for (const source of cited)
                  if (available.has(source.path) && !actionPaths.has(source.path) && !sources.has(source.path)) sources.set(source.path, source);
                return (
                  <li key={block.id}>
                    <h3>{block.lines[0]}</h3>
                    {unit.next && (
                      <div className="planning-next">
                        <strong>{t(language, 'ui.planning.next', { action: t(language, `planning.label.${unit.next}`) })}</strong>
                        {[...actionLines].map(([key, source]) => <span key={key}>{sourceControl(source)}</span>)}
                      </div>
                    )}
                    <pre>{block.lines.slice(1).join('\n')}</pre>
                    {sources.size > 0 && (
                      <div className="planning-sources">
                        {[...sources.values()].map(source => <span key={source.path}>{sourceControl(source)}</span>)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {report?.view === 'impact' && blocks.footer.length > 0 && <pre>{blocks.footer.join('\n')}</pre>}
          </>
        )}
      </div>
    </section>
  );
}
