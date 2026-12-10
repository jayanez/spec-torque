/**
 * H188 (#188) judge, frozen with the pre-registration (docs/precision-h188.md) and corrected three times before gate 3 ran
 * (entry guard, a run that compares nothing, code-point word boundary: Amendment H188-1): analyzes the committed Markdown of local Git
 * roots with the baseline engine and with the candidate, once without a decision configuration (prediction 3) and once with the
 * synthetic one (predictions 4 and 5), and checks every difference. The decision lines are computed here, by a reading of
 * rules R2 and R3 that shares no code with `src/core/decisions.ts`. Public roots only: the detail names paths. Nothing is
 * written to a root.
 *
 *   node --import tsx scripts/precision/h188-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]
 */
import { realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { archiveEngine, commit, type Engine } from './engines.js';
import { rootSchema, snapshot } from './sources.js';
import { invalidEvidence } from './h187-judge.js';
import { excludedPath } from '../../src/node/scope.js';

type Result = Awaited<ReturnType<Engine['analyze']>>;
type Artifact = ReturnType<Engine['classifyArtifact']>;
type Selection = { name: string; artifacts: Artifact[]; decisions?: { markers: string[]; headings: string[] } };

/** The synthetic configuration of prediction 4: both pilot shapes in both languages, and the section headings Spec Kit templates use. */
export const SYNTHETIC = {
  markers: ['OD-', 'Open for the owner', 'DP-', 'Pendiente del responsable'],
  headings: ['Open questions', 'Open for the owner', 'Preguntas abiertas', 'Decisiones pendientes'],
};
const LIMIT = 500;
/** Practices over the spec requirement lines (ratios), and the actor-context practices: they may change where decision lines leave. */
const RATIO = new Set(['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2']);
const CONTEXT = new Set(['P2.1', 'C1.1']);
const CLARIFICATION = new Set(['E1.1', 'P2.5']);
const CAP = 4;

const findingKey = (f: Result['findings'][number]) => `${f.code}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${JSON.stringify(f.params ?? {})}`;
const evidenceKey = (e: { path: string; line: number }) => `${e.path}:${e.line}`;
const traceKey = (t: Result['traceability'][number]) => `${t.from}|${t.to}|${t.evidence.line}|${t.resolved}`;
const parseFinding = (k: string) => { const [code, path, line, params] = k.split('|'); return { code, path, line: Number(line), params: JSON.parse(params) as { path?: string; line?: number } }; };
function minus(a: string[], b: string[]) {
  const m = new Map<string, number>(); for (const k of b) m.set(k, (m.get(k) ?? 0) + 1);
  return a.filter(k => { const n = m.get(k) ?? 0; if (n) { m.set(k, n - 1); return false; } return true; });
}

// ---- The judge's own reading of R2 and R3 ----

const fold = (s: string) => s.normalize('NFC').toLowerCase();
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}\p{M}_]/u.test(c);
const codePointAt = (text: string, index: number) => text.codePointAt(index) === undefined ? undefined : String.fromCodePoint(text.codePointAt(index)!);
/** The text of a list item or paragraph line after its list marker and one emphasis opener. */
function afterLead(line: string): string {
  let t = line.trimStart();
  const list = /^(?:[-*+]|\d{1,9}[.)])[ \t]/.exec(t);
  if (list) t = t.slice(list[0].length).trimStart();
  if (t.startsWith('**') || t.startsWith('__')) t = t.slice(2).trimStart();
  else if (t.startsWith('*') || t.startsWith('_')) t = t.slice(1).trimStart();
  return t;
}
function markerLine(line: string, markers: string[]): boolean {
  const t = fold(afterLead(line));
  return markers.map(fold).some(m => t.startsWith(m) && !(isWord([...m].at(-1)) && isWord(codePointAt(t, m.length))));
}
function headingOf(line: string): { level: number; text: string } | undefined {
  // A heading is a run of one to six `#` followed by a space or tab, as the engine reads it.
  const m = /^\s*(#{1,6})[ \t](.*)$/.exec(line);
  if (!m) return undefined;
  let text = m[2].trim();
  const closing = /[ \t]#+$/.exec(text);
  if (closing) text = text.slice(0, closing.index);
  else if (/^#+$/.test(text)) text = '';
  text = text.replace(/^[*_:\s]+/, '').replace(/[*_:\s]+$/, '');
  return { level: m[1].length, text };
}

/** `path:line` of every decision line of the active documents of line scope `all` (R2 and R3), computed from the text alone. */
export function decisionLines(artifacts: Artifact[], scopeOf: (path: string) => string, config = SYNTHETIC): Set<string> {
  const found = new Set<string>();
  const headings = new Set(config.headings.map(fold));
  for (const artifact of artifacts) {
    if (artifact.archived || scopeOf(artifact.path) !== 'all') continue;
    let fence = false, open = 0;
    artifact.content.split(/\r?\n/).forEach((text, index) => {
      if (/^\s*(?:```|~~~)/.test(text)) { fence = !fence; return; }
      if (fence) return;
      const heading = headingOf(text);
      if (heading) {
        if (open && heading.level <= open) open = 0;
        if (!open && headings.has(fold(heading.text))) open = heading.level;
        return;
      }
      if (!text.trim() || /^\s*(?:[-*_=][ \t]*){3,}$/.test(text)) return;
      if (open || markerLine(text, config.markers)) found.add(`${artifact.path}:${index + 1}`);
    });
  }
  return found;
}

// ---- Judging one feature ----

const stable = (r: Result) => JSON.stringify({ ...r, createdAt: undefined, engineVersion: undefined });

/** Prediction 3: without configuration the candidate's assessment is the baseline's, apart from the engine version. */
export function judgeUnconfigured(b: Result, c: Result): string[] {
  return stable(b) === stable(c) ? [] : ['3: the candidate without configuration differs from the baseline'];
}

/** Predictions 4: the candidate with the synthetic configuration against the baseline, given the judge's decision lines. */
export function judgeConfigured(b: Result, c: Result, decided: Set<string>) {
  const violations: string[] = [];
  const v = (s: string) => violations.push(s);
  const counts = { practices: {} as Record<string, number>, findingsAdded: 0, findingsRemoved: 0, decisionsAdded: 0, decisionsRemoved: 0, decisionLines: 0 };
  // 4a. Decisions: the baseline's, plus exactly the judge's decision lines.
  const db = b.decisions.map(evidenceKey), dc = c.decisions.map(evidenceKey);
  const expected = [...new Set([...db, ...decided])].sort(), actual = [...new Set(dc)].sort();
  const addedD = minus(dc, db), removedD = minus(db, dc);
  counts.decisionsAdded = addedD.length; counts.decisionsRemoved = removedD.length; counts.decisionLines = decided.size;
  if (removedD.length) v(`4a: removed decisions ${removedD.slice(0, 3).join(', ')}`);
  if (expected.join('\n') !== actual.join('\n')) v(`4a: decisions differ from the judge's reading (expected ${expected.length}, got ${actual.length})`);
  if (new Set(dc).size !== dc.length) v('4a: a decision is listed twice');
  const onDecision = (path: string, line: number) => decided.has(`${path}:${line}`);
  // 4b. Findings.
  const fb = b.findings.map(findingKey), fc = c.findings.map(findingKey);
  const addedF = minus(fc, fb), removedF = minus(fb, fc);
  counts.findingsAdded = addedF.length; counts.findingsRemoved = removedF.length;
  const removed = removedF.map(parseFinding);
  const citesDecision = (f: { params: { path?: string; line?: number } }) => f.params.path !== undefined && f.params.line !== undefined && onDecision(f.params.path, f.params.line);
  for (const k of removedF) {
    const f = parseFinding(k);
    if (!(onDecision(f.path, f.line) || (f.code === 'I2.3.opposite-obligations' && citesDecision(f)))) v(`4b: removed finding ${k}`);
  }
  for (const k of addedF) {
    const f = parseFinding(k);
    const repaired = f.code === 'I2.3.opposite-obligations' && removed.some(r => r.code === f.code && r.path === f.path && r.line === f.line && citesDecision(r));
    if (!repaired) v(`4b: added finding ${k}`);
  }
  // 4c. Practices.
  const bp = new Map(b.practices.map(p => [p.id, p]));
  const featureHasDecisions = decided.size > 0;
  const changedPractices = new Set<string>();
  for (const p of c.practices) {
    const q = bp.get(p.id);
    if (!q) { v(`4c: practice ${p.id} new in the candidate`); continue; }
    if (JSON.stringify(q) === JSON.stringify(p)) continue;
    changedPractices.add(p.id);
    if (q.status !== p.status) counts.practices[`${p.id} ${q.status}→${p.status}`] = (counts.practices[`${p.id} ${q.status}→${p.status}`] ?? 0) + 1;
    const before = q.evidence.map(evidenceKey), after = p.evidence.map(evidenceKey);
    const added = minus(after, before), dropped = minus(before, after);
    const line = (k: string) => { const i = k.lastIndexOf(':'); return onDecision(k.slice(0, i), Number(k.slice(i + 1))); };
    if (CLARIFICATION.has(p.id)) {
      const rank = { unknown: 0, missing: 1, partial: 2, supported: 3, not_applicable: 4 } as Record<string, number>;
      if (rank[p.status] < rank[q.status]) v(`4c: ${p.id} ${q.status}→${p.status}`);
      for (const k of added) if (!line(k)) v(`4c: ${p.id} new evidence off a decision line ${k}`);
      if (dropped.length && before.length < CAP) v(`4c: ${p.id} evidence dropped from a list that was not full`);
    } else if (RATIO.has(p.id) || CONTEXT.has(p.id)) {
      if (!featureHasDecisions) v(`4c: ${p.id} changed in a feature with no decision line`);
      for (const k of added) if (RATIO.has(p.id) && !line(k) && dropped.length === 0) v(`4c: ${p.id} new evidence ${k}`);
    } else {
      if (!dropped.some(line) && q.status !== p.status) v(`4c: ${p.id} ${q.status}→${p.status} with no evidence leaving a decision line`);
      for (const k of dropped) if (!line(k)) v(`4c: ${p.id} evidence ${k} dropped off a decision line`);
      if (added.length > dropped.length) v(`4c: ${p.id} gained evidence (${added.length} > ${dropped.length} dropped)`);
    }
  }
  // 4d. Traceability.
  const tb = b.traceability.map(traceKey), tc = c.traceability.map(traceKey);
  if (JSON.stringify(tb) !== JSON.stringify(tc)) v(`4d: traceability changed (+${minus(tc, tb).length} −${minus(tb, tc).length})`);
  // 4e. Dimensions change only where a practice changed.
  const dimensionOf = (id: string) => id.split('.')[0];
  const touched = new Set([...changedPractices].map(dimensionOf));
  const bd = new Map(b.dimensions.map(d => [d.id, d.score]));
  for (const d of c.dimensions) if (bd.get(d.id) !== d.score && !touched.has(d.id)) v(`4e: ${d.id} score ${bd.get(d.id)}→${d.score} with no changed practice`);
  return { violations, counts };
}

if (fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { values } = parseArgs({ options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, roots: { type: 'string' }, out: { type: 'string' } } });
  if (!values.baseline || !values.roots) throw new Error('Use: h188-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h188-'));
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'baseline')), candidate: await archiveEngine(revisions.candidate, join(temp, 'candidate')) };
  const overLimit = (set: Selection) => set.artifacts.length > LIMIT || set.artifacts.some(a => a.content.length > 1_000_000);
  const roots = rootSchema.parse(JSON.parse((await readFile(values.roots)).toString()));
  const totals = {
    roots: 0, unreadable: [] as { id: string; error: string }[], violations: 0, features: { common: 0, overLimit: [] as string[], withDecisionLines: 0, changed: 0 },
    decisionLines: 0, practices: {} as Record<string, number>, findings: { added: 0, removed: 0 }, decisions: { added: 0, removed: 0 },
    evidenceInvalid: { baseline: 0, candidate: 0 }, perRoot: [] as { id: string; features: number; decisionLines: number }[],
  };
  const detail: unknown[] = [];
  for (const root of roots) {
    if (root.restricted) throw new Error('Restricted roots are not supported: the detail names paths.');
    let snap: ReturnType<typeof snapshot>;
    try { snap = snapshot(root); } catch (error) { totals.unreadable.push({ id: root.id, error: error instanceof Error ? error.message.split('\n')[0] : String(error) }); continue; }
    const { sha, files } = snap;
    totals.roots++;
    const paths = [...files.keys()].filter(p => arms.baseline.isSpecCandidate(p, true) && !excludedPath(p));
    const sets = {
      baseline: { name: root.id, artifacts: paths.map(p => arms.baseline.classifyArtifact(p, files.get(p)!)) },
      candidate: { name: root.id, artifacts: paths.map(p => arms.candidate.classifyArtifact(p, files.get(p)!)) },
    };
    const rootViolations: string[] = [];
    const features: unknown[] = [];
    let rootLines = 0;
    for (const f of arms.baseline.listFeatures(sets.baseline.artifacts)) {
      const selected = { baseline: arms.baseline.selectFeature(sets.baseline, f.id), candidate: arms.candidate.selectFeature(sets.candidate, f.id) };
      if (overLimit(selected.baseline) || overLimit(selected.candidate)) { totals.features.overLimit.push(`${root.id}:${f.id}`); continue; }
      totals.features.common++;
      const configured: Selection = { ...selected.candidate, decisions: SYNTHETIC };
      const [b, c0, c1] = await Promise.all([arms.baseline.analyze(selected.baseline), arms.candidate.analyze(selected.candidate), arms.candidate.analyze(configured)]);
      const invalid = { baseline: invalidEvidence(b, files), candidate: invalidEvidence(c1, files) };
      totals.evidenceInvalid.baseline += invalid.baseline.length; totals.evidenceInvalid.candidate += invalid.candidate.length;
      const decided = decisionLines(selected.baseline.artifacts, arms.baseline.lineScope);
      const judged = judgeConfigured(b, c1, decided);
      const violations = [...judgeUnconfigured(b, c0), ...judged.violations, ...invalid.candidate.map(e => `5: invalid evidence ${e}`)];
      const k = judged.counts;
      rootLines += k.decisionLines;
      if (k.decisionLines) totals.features.withDecisionLines++;
      const changed = Object.keys(k.practices).length || k.findingsAdded || k.findingsRemoved || k.decisionsAdded || k.decisionsRemoved;
      if (changed) totals.features.changed++;
      for (const [key, n] of Object.entries(k.practices)) totals.practices[key] = (totals.practices[key] ?? 0) + n;
      totals.findings.added += k.findingsAdded; totals.findings.removed += k.findingsRemoved;
      totals.decisions.added += k.decisionsAdded; totals.decisions.removed += k.decisionsRemoved;
      totals.decisionLines += k.decisionLines;
      rootViolations.push(...violations.map(x => `${f.id}: ${x}`));
      if (changed || violations.length) features.push({ feature: f.id, violations, ...k });
    }
    totals.violations += rootViolations.length;
    totals.perRoot.push({ id: root.id, features: arms.baseline.listFeatures(sets.baseline.artifacts).length, decisionLines: rootLines });
    detail.push({ root: root.id, repository: root.repository, revision: sha, violations: rootViolations, features });
  }
  await rm(temp, { recursive: true, force: true });
  const report = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION }, totals };
  if (values.out) await writeFile(values.out, JSON.stringify({ ...report, detail }, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  // A root that cannot be read, or a run that reads none, fails the gate as a violation would.
  // A run that compares nothing (no feature read, or no decision line at all) is not a pass either.
  if (totals.violations || totals.unreadable.length || !totals.roots || !totals.features.common || !totals.decisionLines) process.exitCode = 1;
}
