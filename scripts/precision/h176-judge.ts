/**
 * H176 (#176) judge, frozen with the pre-registration (docs/precision-h176.md): compares what two engine revisions discover and
 * assess per feature, in work-tree mode, on the committed Markdown of local Git roots, and checks every difference against
 * predictions 3 to 7. Public roots only: the detail names paths. Nothing is written to a root.
 *
 *   node --import tsx scripts/precision/h176-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { archiveEngine, commit, type Engine } from './engines.js';
import { rootSchema, snapshot } from './sources.js';
import { invalidEvidence } from './h187-judge.js';
import { excludedPath } from '../../src/node/scope.js';

type Result = Awaited<ReturnType<Engine['analyze']>>;
type Artifact = ReturnType<Engine['classifyArtifact']>;
type Selection = { name: string; artifacts: Artifact[] };

/** R1 (judge's own reading): a path below a `specs` segment outside every known framework layout. */
const knownLayout = /(?:^|\/)specs\/\d{3,}-|(?:^|\/)\.specify\/|(?:^|\/)\.kiro\/specs\/|(?:^|\/)openspec\/|(?:^|\/)kitty-specs\/|(?:^|\/)\.kittify\/|(?:^|\/)_bmad(?:-output)?\/|(?:^|\/)\.spec\//i;
export const genericSpecsPath = (p: string) => /(?:^|\/)specs\//i.test(p) && !knownLayout.test(p);
/** R4: a preset or extension command folder. */
export const presetCommand = (p: string) => /(?:^|\/)\.specify\/(?:presets|extensions)\/[^/]+\/commands\//i.test(p);
/** R3: an instruction file. */
export const instructionFile = (p: string) => /(?:^|\/)(?:agents|claude|gemini|copilot-instructions)\.md$/i.test(p);
/** R2: a feature ID the `spec-kit` label still holds. */
const specKitFeature = (id: string) => /(?:^|\/)specs\/\d{3,}-[^/]+$/i.test(id) || /(?:^|\/)\.specify\//i.test(id);
const LIMIT = 500;
const ACTOR_PRACTICES = new Set(['P2.1', 'C1.1']);

const findingKey = (f: Result['findings'][number]) => `${f.code}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${JSON.stringify(f.params ?? {})}`;
const evidenceKey = (e: { path: string; line: number }) => `${e.path}:${e.line}`;
const traceKey = (t: Result['traceability'][number]) => `${t.from}|${t.to}|${t.evidence.line}|${t.resolved}`;
function minus(a: string[], b: string[]) {
  const m = new Map<string, number>(); for (const k of b) m.set(k, (m.get(k) ?? 0) + 1);
  return a.filter(k => { const n = m.get(k) ?? 0; if (n) { m.set(k, n - 1); return false; } return true; });
}
const parseFinding = (k: string) => { const [code, path, line, params] = k.split('|'); return { code, path, line, params: JSON.parse(params) as Record<string, unknown> }; };

/** Judges one common feature (predictions 4 to 6). `touched`: R1 or R4 documents were added or removed. */
export function judgeFeature(selected: { baseline: Selection; candidate: Selection }, b: Result, c: Result) {
  const violations: string[] = [];
  const v = (s: string) => violations.push(s);
  const before = new Map(selected.baseline.artifacts.map(a => [a.path, a]));
  const after = new Map(selected.candidate.artifacts.map(a => [a.path, a]));
  // Prediction 4.
  const removed = [...before.keys()].filter(p => !after.has(p));
  const added = [...after.keys()].filter(p => !before.has(p));
  for (const p of removed) if (!presetCommand(p)) v(`4: removed document ${p}`);
  for (const p of added) if (!genericSpecsPath(p)) v(`4: added document ${p}`);
  for (const [path, a] of after) {
    const q = before.get(path);
    if (!q) continue;
    if (q.role !== a.role && !(genericSpecsPath(path) && q.role === 'context' && a.role === 'spec')) v(`4: ${path} role ${q.role} → ${a.role}`);
    if (q.featureId !== a.featureId) v(`4: ${path} feature ${q.featureId} → ${a.featureId}`);
  }
  const touched = removed.length > 0 || added.length > 0 || [...after].some(([p, a]) => before.get(p)?.role !== a.role);
  const readsInstructions = selected.candidate.artifacts.some(a => instructionFile(a.path) && !a.archived);
  const counts = { practices: {} as Record<string, number>, findingsAdded: 0, findingsRemoved: 0, decisionsAdded: 0, decisionsRemoved: 0, traceAdded: 0, traceRemoved: 0, scoreUp: 0, scoreDown: 0 };

  // Practices.
  const bp = new Map(b.practices.map(p => [p.id, p]));
  const cp = new Set(c.practices.map(p => p.id));
  for (const id of bp.keys()) if (!cp.has(id)) v(`5: practice ${id} missing from the candidate`);
  for (const p of c.practices) {
    const q = bp.get(p.id);
    if (!q) { v(`5: practice ${p.id} new in the candidate`); continue; }
    if (q.status !== p.status) counts.practices[`${p.id} ${q.status}→${p.status}`] = (counts.practices[`${p.id} ${q.status}→${p.status}`] ?? 0) + 1;
    if (touched || JSON.stringify(q) === JSON.stringify(p)) continue;
    if (!ACTOR_PRACTICES.has(p.id)) v(`5b: ${p.id} changed (${q.status}→${p.status})`);
    else if (!(q.status === 'missing' && p.status === 'partial' && readsInstructions)) v(`5b: ${p.id} ${q.status}→${p.status}`);
  }
  // Findings.
  const fb = b.findings.map(findingKey), fc = c.findings.map(findingKey);
  const addedF = minus(fc, fb), removedF = minus(fb, fc);
  counts.findingsAdded = addedF.length; counts.findingsRemoved = removedF.length;
  const onTouched = (path: string) => instructionFile(path) || genericSpecsPath(path) || presetCommand(path);
  for (const k of addedF) {
    const f = parseFinding(k);
    if (touched) { if (!(onTouched(f.path) || f.code.startsWith('I2.3.'))) v(`6: added finding ${k}`); continue; }
    const repaired = f.code === 'I2.3.opposite-obligations' && removedF.map(parseFinding).some(r => r.code === f.code && r.path === f.path && r.line === f.line);
    if (!repaired) v(`5c: added finding ${k}`);
  }
  for (const k of removedF) {
    const f = parseFinding(k);
    if (touched) { if (!(onTouched(f.path) || f.code.startsWith('I2.3.'))) v(`6: removed finding ${k}`); continue; }
    if (!(instructionFile(f.path) || (f.code === 'I2.3.opposite-obligations' && instructionFile(String(f.params.path ?? ''))))) v(`5c: removed finding ${k}`);
  }
  // Decisions.
  const db = b.decisions.map(evidenceKey), dc = c.decisions.map(evidenceKey);
  const addedD = minus(dc, db), removedD = minus(db, dc);
  counts.decisionsAdded = addedD.length; counts.decisionsRemoved = removedD.length;
  const pathOf = (k: string) => k.slice(0, k.lastIndexOf(':'));
  for (const k of addedD) if (!touched || !onTouched(pathOf(k))) v(`${touched ? '6' : '5d'}: added decision ${k}`);
  for (const k of removedD) if (!(touched ? onTouched(pathOf(k)) : instructionFile(pathOf(k)))) v(`${touched ? '6' : '5d'}: removed decision ${k}`);
  // Traceability.
  const tb = b.traceability.map(traceKey), tc = c.traceability.map(traceKey);
  const addedT = minus(tc, tb), removedT = minus(tb, tc);
  counts.traceAdded = addedT.length; counts.traceRemoved = removedT.length;
  if (!touched && (addedT.length || removedT.length)) v(`5e: traceability changed (+${addedT.length} −${removedT.length})`);
  // A touched feature: a traceability change must start on a changed document or be a resolution change (I2.3 class).
  if (touched) {
    const site = (k: string) => k.split('|').slice(0, 3).join('|');
    const removedSites = new Set(removedT.map(site));
    const resolution = new Set(addedT.map(site).filter(s => removedSites.has(s)));
    for (const k of [...addedT, ...removedT]) if (!onTouched(k.split('|')[0]) && !resolution.has(site(k))) v(`6: traceability ${k}`);
  }
  // Scores (5f).
  const bd = new Map(b.dimensions.map(d => [d.id, d.score]));
  if (b.dimensions.length !== c.dimensions.length) v('5f: dimension list changed');
  for (const d of c.dimensions) {
    const s = bd.get(d.id);
    if (s !== null && s !== undefined && (d.score === null || d.score < s)) { counts.scoreDown++; if (!touched) v(`5f: ${d.id} score ${s}→${d.score}`); }
  }
  const total = [b.summary.score, c.summary.score];
  if (total[0] !== null && (total[1] === null || total[1] < total[0])) { if (!touched) v(`5f: total ${total[0]}→${total[1]}`); }
  else if ((total[1] ?? -1) > (total[0] ?? -1)) counts.scoreUp++;
  return { touched, violations, counts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, roots: { type: 'string' }, out: { type: 'string' } } });
  if (!values.baseline || !values.roots) throw new Error('Use: h176-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h176-'));
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'baseline')), candidate: await archiveEngine(revisions.candidate, join(temp, 'candidate')) };
  const overLimit = (set: Selection) => set.artifacts.length > LIMIT || set.artifacts.some(a => a.content.length > 1_000_000);
  const roots = rootSchema.parse(JSON.parse((await readFile(values.roots)).toString()));
  const totals = {
    roots: 0, unreadable: [] as { id: string; error: string }[], violations: 0,
    documents: { baseline: 0, candidate: 0, addedR1: 0, removedR4: 0 },
    features: { baseline: 0, candidate: 0, removed: 0, added: 0, relabelled: 0, common: 0, touched: 0, untouched: 0, overLimit: [] as string[], changed: 0 },
    practices: {} as Record<string, number>, findings: { added: 0, removed: 0 }, decisions: { added: 0, removed: 0 },
    traceability: { added: 0, removed: 0 }, totalUp: 0, scoreDown: 0, evidenceInvalid: { baseline: 0, candidate: 0 },
  };
  const detail: unknown[] = [];
  for (const root of roots) {
    if (root.restricted) throw new Error('Restricted roots are not supported: the detail names paths.');
    let snap: ReturnType<typeof snapshot>;
    try { snap = snapshot(root); } catch (error) { totals.unreadable.push({ id: root.id, error: error instanceof Error ? error.message.split('\n')[0] : String(error) }); continue; }
    const { sha, files } = snap;
    totals.roots++;
    const md = [...files.keys()];
    const discover = (engine: Engine) => md.filter(p => engine.isSpecCandidate(p, true) && !excludedPath(p));
    const paths = { baseline: discover(arms.baseline), candidate: discover(arms.candidate) };
    const baselinePaths = new Set(paths.baseline), candidatePaths = new Set(paths.candidate);
    totals.documents.baseline += paths.baseline.length; totals.documents.candidate += paths.candidate.length;
    const rootViolations: string[] = [];
    for (const p of paths.baseline) if (!candidatePaths.has(p)) { if (presetCommand(p)) totals.documents.removedR4++; else rootViolations.push(`4: ${p} no longer discovered`); }
    for (const p of paths.candidate) if (!baselinePaths.has(p)) { if (genericSpecsPath(p)) totals.documents.addedR1++; else rootViolations.push(`4: ${p} newly discovered outside a generic specs folder`); }
    const sets = {
      baseline: { name: root.id, artifacts: paths.baseline.map(p => arms.baseline.classifyArtifact(p, files.get(p)!)) },
      candidate: { name: root.id, artifacts: paths.candidate.map(p => arms.candidate.classifyArtifact(p, files.get(p)!)) },
    };
    const lists = { baseline: arms.baseline.listFeatures(sets.baseline.artifacts), candidate: arms.candidate.listFeatures(sets.candidate.artifacts) };
    const beforeList = new Map(lists.baseline.map(f => [f.id, f]));
    const afterList = new Map(lists.candidate.map(f => [f.id, f]));
    totals.features.baseline += lists.baseline.length; totals.features.candidate += lists.candidate.length;
    // Prediction 3.
    for (const f of lists.candidate) if (!beforeList.has(f.id)) { totals.features.added++; if (!genericSpecsPath(f.id + '/')) rootViolations.push(`3: feature added ${f.id}`); }
    for (const f of lists.baseline) if (!afterList.has(f.id)) {
      totals.features.removed++;
      const specs = sets.baseline.artifacts.filter(a => a.featureId === f.id && a.role === 'spec' && !a.archived);
      if (!specs.every(a => presetCommand(a.path))) rootViolations.push(`3: feature removed ${f.id}`);
    }
    for (const f of lists.candidate) {
      const g = beforeList.get(f.id);
      if (!g) continue;
      if (g.framework !== f.framework) {
        totals.features.relabelled++;
        if (!(g.framework === 'spec-kit' && f.framework === 'generic' && !specKitFeature(f.id))) rootViolations.push(`3: ${f.id} label ${g.framework} → ${f.framework}`);
      }
      const delta = sets.candidate.artifacts.filter(a => a.featureId === f.id && a.role !== 'instructions' && !baselinePaths.has(a.path)).length
        - sets.baseline.artifacts.filter(a => a.featureId === f.id && a.role !== 'instructions' && !candidatePaths.has(a.path)).length;
      if (f.artifacts !== g.artifacts + delta) rootViolations.push(`3: ${f.id} count ${g.artifacts} → ${f.artifacts}, expected delta ${delta}`);
    }
    const features: unknown[] = [];
    for (const f of lists.candidate.filter(x => beforeList.has(x.id))) {
      const selected = { baseline: arms.baseline.selectFeature(sets.baseline, f.id), candidate: arms.candidate.selectFeature(sets.candidate, f.id) };
      if (overLimit(selected.baseline) || overLimit(selected.candidate)) { totals.features.overLimit.push(`${root.id}:${f.id}`); continue; }
      totals.features.common++;
      const [b, c] = await Promise.all([arms.baseline.analyze(selected.baseline), arms.candidate.analyze(selected.candidate)]);
      const invalid = { baseline: invalidEvidence(b, files), candidate: invalidEvidence(c, files) };
      totals.evidenceInvalid.baseline += invalid.baseline.length; totals.evidenceInvalid.candidate += invalid.candidate.length;
      const judged = judgeFeature(selected, b, c);
      for (const e of invalid.candidate) judged.violations.push(`7: invalid evidence ${e}`);
      if (judged.touched) totals.features.touched++; else totals.features.untouched++;
      const k = judged.counts;
      const changed = Object.keys(k.practices).length || k.findingsAdded || k.findingsRemoved || k.decisionsAdded || k.decisionsRemoved || k.traceAdded || k.traceRemoved || selected.baseline.artifacts.length !== selected.candidate.artifacts.length;
      if (changed) totals.features.changed++;
      for (const [key, n] of Object.entries(k.practices)) totals.practices[key] = (totals.practices[key] ?? 0) + n;
      totals.findings.added += k.findingsAdded; totals.findings.removed += k.findingsRemoved;
      totals.decisions.added += k.decisionsAdded; totals.decisions.removed += k.decisionsRemoved;
      totals.traceability.added += k.traceAdded; totals.traceability.removed += k.traceRemoved;
      totals.totalUp += k.scoreUp; totals.scoreDown += k.scoreDown;
      rootViolations.push(...judged.violations.map(x => `${f.id}: ${x}`));
      if (changed || judged.violations.length) features.push({ feature: f.id, touched: judged.touched, violations: judged.violations, ...k });
    }
    totals.violations += rootViolations.length;
    detail.push({ root: root.id, repository: root.repository, revision: sha, violations: rootViolations, features });
  }
  await rm(temp, { recursive: true, force: true });
  const report = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION }, totals };
  if (values.out) await writeFile(values.out, JSON.stringify({ ...report, detail }, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  // A root that cannot be read, or a run that reads none, fails the gate as a violation would.
  if (totals.violations || totals.unreadable.length || !totals.roots) process.exitCode = 1;
}
