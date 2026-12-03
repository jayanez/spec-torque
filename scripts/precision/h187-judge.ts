/**
 * H187 (#187) judge, frozen with the pre-registration (docs/precision-h187.md): compares what two engine revisions discover
 * and assess per feature, in work-tree mode, on the committed Markdown of local Git roots, and checks every difference against
 * predictions 3 to 7. Public roots only: the detail names paths. Nothing is written to a root.
 *
 *   node --import tsx scripts/precision/h187-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { archiveEngine, commit, type Engine } from './engines.js';
import { rootSchema, snapshot } from './sources.js';
import { excludedPath } from '../../src/node/scope.js';
import { PRACTICES } from '../../src/core/catalog.js';

type Result = Awaited<ReturnType<Engine['analyze']>>;
type Artifact = ReturnType<Engine['classifyArtifact']>;
type Selection = { name: string; artifacts: Artifact[] };
type Evidence = { path: string; line: number; text: string };

/** A companion (R1): a Spec Kit feature's research.md or any Markdown file under its contracts/ folder. */
export const companion = /(?:^|\/)specs\/\d{3}-[^/]+\/(?:research\.md|contracts\/(?:[^/]+\/)*[^/]+\.md)$/i;
export const contract = /(?:^|\/)specs\/\d{3}-[^/]+\/contracts\/(?:[^/]+\/)*[^/]+\.md$/i;
/** An obligation modal or a requirement ID, as the engine reads them (approximate, for prediction 6's exception). */
const modalOrId = /(?<![\p{L}\p{N}_])(?:MUST|SHALL|SHOULD|DEBE|DEBEN|DEBERÁ|DEBERÁN|DEBERÍA|DEBERÍAN)(?![\p{L}\p{N}_])|\b(?:FR|NFR|REQ|R|RF|RNF)-\d+\b/iu;
const SPEC_ONLY = new Set(PRACTICES.filter(p => p.roles.length === 1 && p.roles[0] === 'spec').map(p => p.id));
const PLAN_OR_COMPANION = new Set(PRACTICES.filter(p => p.roles.includes('plan')).map(p => p.id));
const LIMIT = 500;

const findingKey = (f: Result['findings'][number]) => `${f.code}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${JSON.stringify(f.params ?? {})}`;
const evidenceKey = (e: Evidence) => `${e.path}:${e.line}`;
const traceKey = (t: Result['traceability'][number]) => `${t.from}|${t.to}|${t.evidence.line}`;

function multiset(keys: string[]) { const m = new Map<string, number>(); for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1); return m; }
/** Keys of `a` not matched by `b`, with multiplicity. */
function minus(a: string[], b: string[]) { const m = multiset(b); return a.filter(k => { const n = m.get(k) ?? 0; if (n) { m.set(k, n - 1); return false; } return true; }); }

/** Evidence is valid when its line exists at its path and starts with the cited text. */
export function invalidEvidence(result: Result, files: Map<string, string>): string[] {
  const all = [...result.findings.flatMap(f => f.evidence), ...result.decisions, ...result.practices.flatMap(p => p.evidence), ...result.traceability.map(t => t.evidence)];
  return all.filter(e => {
    const line = (files.get(e.path) ?? '').replace(/^﻿/, '').split(/\r?\n/)[e.line - 1];
    return line === undefined || !e.text.trim() || !line.trim().startsWith(e.text.trim().slice(0, 200));
  }).map(evidenceKey);
}

/**
 * Judges one common feature (predictions 4 to 6). `nameFree`: no companion of the feature was a candidate in the baseline.
 * Returns the violations and the counted changes.
 */
export function judgeFeature(selected: { baseline: Selection; candidate: Selection }, b: Result, c: Result, isTemplate: (p: string) => boolean, candidatePaths: Set<string>, feature: string) {
  const violations: string[] = [];
  const v = (s: string) => violations.push(s);
  const before = new Map(selected.baseline.artifacts.map(a => [a.path, a]));
  const after = new Map(selected.candidate.artifacts.map(a => [a.path, a]));
  const nameFree = !selected.baseline.artifacts.some(a => companion.test(a.path));
  // Prediction 4: artifacts.
  for (const path of before.keys()) if (!after.has(path)) v(`4: removed document ${path}`);
  const featureOf = (p: string) => /^(.*?(?:^|\/)specs\/\d{3}-[^/]+)\//i.exec(p)?.[1];
  const expectedNew = [...candidatePaths].filter(p => companion.test(p) && !isTemplate(p) && !before.has(p) && featureOf(p) === feature);
  const added = [...after.keys()].filter(p => !before.has(p));
  if (JSON.stringify(added.sort()) !== JSON.stringify(expectedNew.sort())) v(`4: added documents ${JSON.stringify(added)} ≠ new companions ${JSON.stringify(expectedNew)}`);
  for (const [path, a] of after) {
    if (companion.test(path)) { const role = contract.test(path) ? 'plan' : 'context'; if (a.role !== role) v(`4: ${path} role ${a.role}, expected ${role}`); }
    else if (before.has(path) && before.get(path)!.role !== a.role) v(`4: ${path} role changed ${before.get(path)!.role} → ${a.role}`);
  }
  const companionHolds = selected.candidate.artifacts.some(a => companion.test(a.path) && modalOrId.test(a.content));
  const counts = { practices: {} as Record<string, number>, findingsAdded: 0, findingsRemoved: 0, decisionsAdded: 0, decisionsRemoved: 0, traceAdded: 0, traceRemoved: 0, traceResolution: 0, c24: [] as Evidence[], scoreUp: 0, scoreDown: 0 };

  // Practices.
  const bp = new Map(b.practices.map(p => [p.id, p]));
  const cp = new Set(c.practices.map(p => p.id));
  for (const id of bp.keys()) if (!cp.has(id)) v(`5: practice ${id} missing from the candidate`);
  for (const p of c.practices) {
    const q = bp.get(p.id);
    if (!q) { v(`5: practice ${p.id} new in the candidate`); continue; }
    if (q.status !== p.status) counts.practices[`${p.id} ${q.status}→${p.status}`] = (counts.practices[`${p.id} ${q.status}→${p.status}`] ?? 0) + 1;
    if (p.id === 'C2.4') counts.c24.push(...p.evidence.filter(e => !q.evidence.some(x => evidenceKey(x) === evidenceKey(e))));
    if (!nameFree) continue;
    if (SPEC_ONLY.has(p.id) && JSON.stringify(q) !== JSON.stringify(p)) v(`5a: spec-only practice ${p.id} changed`);
    if (q.status !== p.status) {
      const gain = q.status === 'missing' && p.status === 'partial';
      const unlocked = q.status === 'unknown' && ['missing', 'partial'].includes(p.status) && PLAN_OR_COMPANION.has(p.id) && !selected.baseline.artifacts.some(a => a.role === 'plan' && !a.archived);
      if (!gain && !unlocked) v(`5b: ${p.id} ${q.status}→${p.status}`);
    }
    for (const e of p.evidence) if (!q.evidence.some(x => evidenceKey(x) === evidenceKey(e)) && !companion.test(e.path)) v(`5b: ${p.id} new evidence off a companion ${evidenceKey(e)}`);
  }
  // Findings.
  const fb = b.findings.map(findingKey), fc = c.findings.map(findingKey);
  const addedF = minus(fc, fb), removedF = minus(fb, fc);
  counts.findingsAdded = addedF.length; counts.findingsRemoved = removedF.length;
  const parse = (k: string) => { const [code, path, line, params] = k.split('|'); return { code, path, line, params: JSON.parse(params) as Record<string, unknown> }; };
  const citesContract = (f: ReturnType<typeof parse>) => f.code === 'I2.3.opposite-obligations' && contract.test(String(f.params.path ?? ''));
  for (const k of addedF) {
    const f = parse(k);
    if (nameFree ? !(contract.test(f.path) || citesContract(f)) : !(companion.test(f.path) || citesContract(f) || (['I2.3.opposite-obligations', 'I2.3.undefined-reference'].includes(f.code) && companionHolds))) v(`${nameFree ? '5c' : '6'}: added finding ${k}`);
  }
  for (const k of removedF) {
    const f = parse(k);
    const repaired = f.code === 'I2.3.opposite-obligations' && addedF.map(parse).some(a => a.code === f.code && a.path === f.path && a.line === f.line && citesContract(a));
    if (nameFree ? !repaired : !(companion.test(f.path) || repaired || (['I2.3.opposite-obligations', 'I2.3.undefined-reference'].includes(f.code) && companionHolds))) v(`${nameFree ? '5c' : '6'}: removed finding ${k}`);
  }
  // Decisions.
  const db = b.decisions.map(evidenceKey), dc = c.decisions.map(evidenceKey);
  const addedD = minus(dc, db), removedD = minus(db, dc);
  counts.decisionsAdded = addedD.length; counts.decisionsRemoved = removedD.length;
  for (const k of addedD) if (!(nameFree ? contract : companion).test(k.slice(0, k.lastIndexOf(':')))) v(`${nameFree ? '5d' : '6'}: added decision ${k}`);
  for (const k of removedD) if (nameFree || !companion.test(k.slice(0, k.lastIndexOf(':')))) v(`${nameFree ? '5d' : '6'}: removed decision ${k}`);
  // Traceability.
  const tb = b.traceability.map(traceKey), tc = c.traceability.map(traceKey);
  const addedT = minus(tc, tb), removedT = minus(tb, tc);
  counts.traceAdded = addedT.length; counts.traceRemoved = removedT.length;
  for (const k of addedT) if (!(nameFree ? contract : companion).test(k.split('|')[0])) v(`${nameFree ? '5e' : '6'}: added traceability ${k}`);
  for (const k of removedT) if (nameFree || !companion.test(k.split('|')[0])) v(`${nameFree ? '5e' : '6'}: removed traceability ${k}`);
  const resolved = new Map(b.traceability.map(t => [traceKey(t), t.resolved]));
  const changedResolution = c.traceability.filter(t => resolved.has(traceKey(t)) && resolved.get(traceKey(t)) !== t.resolved);
  counts.traceResolution = changedResolution.length;
  if (changedResolution.length && (nameFree || !companionHolds)) v(`${nameFree ? '5e' : '6'}: ${changedResolution.length} traceability resolutions changed`);
  // Scores (5f).
  const bd = new Map(b.dimensions.map(d => [d.id, d.score]));
  if (b.dimensions.length !== c.dimensions.length) v('5f: dimension list changed');
  for (const d of c.dimensions) {
    const s = bd.get(d.id);
    if (s !== null && s !== undefined && (d.score === null || d.score < s)) { counts.scoreDown++; if (nameFree) v(`5f: ${d.id} score ${s}→${d.score}`); }
  }
  const total = [b.summary.score, c.summary.score];
  if (total[0] !== null && (total[1] === null || total[1] < total[0])) { if (nameFree) v(`5f: total ${total[0]}→${total[1]}`); }
  else if ((total[1] ?? -1) > (total[0] ?? -1)) counts.scoreUp++;
  return { nameFree, violations, counts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, roots: { type: 'string' }, out: { type: 'string' } } });
  if (!values.baseline || !values.roots) throw new Error('Use: h187-judge.ts --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h187-'));
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'baseline')), candidate: await archiveEngine(revisions.candidate, join(temp, 'candidate')) };
  const isTemplate = arms.candidate.isFrameworkTemplate;
  const overLimit = (set: Selection) => set.artifacts.length > LIMIT || set.artifacts.some(a => a.content.length > 1_000_000);
  const roots = rootSchema.parse(JSON.parse((await readFile(values.roots)).toString()));
  const totals = {
    roots: 0, unreadable: [] as { id: string; error: string }[], violations: 0,
    documents: { baseline: 0, candidate: 0, newCompanions: 0, contracts: 0, research: 0 },
    features: { baseline: 0, candidate: 0, removed: 0, added: 0, common: 0, nameFree: 0, renamed: 0, overLimit: [] as string[], changed: 0, changedNameFree: 0, changedRenamed: 0 },
    practices: {} as Record<string, number>, findings: { added: 0, removed: 0 }, decisions: { added: 0, removed: 0 },
    traceability: { added: 0, removed: 0, resolution: 0 }, totalUp: 0, scoreDown: 0, c24NewEvidence: 0, evidenceInvalid: { baseline: 0, candidate: 0 },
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
    const candidatePaths = new Set(paths.candidate);
    const baselinePaths = new Set(paths.baseline);
    totals.documents.baseline += paths.baseline.length; totals.documents.candidate += paths.candidate.length;
    const rootViolations: string[] = [];
    for (const p of paths.baseline) if (!candidatePaths.has(p)) rootViolations.push(`4: ${p} no longer discovered`);
    for (const p of paths.candidate) if (!baselinePaths.has(p)) {
      if (!companion.test(p)) rootViolations.push(`4: non-companion ${p} newly discovered`);
      else { totals.documents.newCompanions++; if (contract.test(p)) totals.documents.contracts++; else totals.documents.research++; }
    }
    const sets = {
      baseline: { name: root.id, artifacts: paths.baseline.map(p => arms.baseline.classifyArtifact(p, files.get(p)!)) },
      candidate: { name: root.id, artifacts: paths.candidate.map(p => arms.candidate.classifyArtifact(p, files.get(p)!)) },
    };
    const lists = { baseline: arms.baseline.listFeatures(sets.baseline.artifacts), candidate: arms.candidate.listFeatures(sets.candidate.artifacts) };
    const beforeList = new Map(lists.baseline.map(f => [f.id, f]));
    const afterList = new Map(lists.candidate.map(f => [f.id, f]));
    totals.features.baseline += lists.baseline.length; totals.features.candidate += lists.candidate.length;
    // Prediction 3.
    for (const f of lists.candidate) if (!beforeList.has(f.id)) { totals.features.added++; rootViolations.push(`3: feature added ${f.id}`); }
    for (const f of lists.baseline) if (!afterList.has(f.id)) {
      totals.features.removed++;
      const specs = sets.baseline.artifacts.filter(a => a.featureId === f.id && a.role === 'spec' && !a.archived);
      if (!specs.every(a => companion.test(a.path))) rootViolations.push(`3: feature removed ${f.id} with a non-companion spec`);
    }
    for (const f of lists.candidate) {
      const g = beforeList.get(f.id);
      if (!g) continue;
      const fresh = paths.candidate.filter(p => companion.test(p) && !baselinePaths.has(p) && arms.candidate.classifyPath(p).featureId === f.id).length;
      if (f.artifacts !== g.artifacts + fresh) rootViolations.push(`3: ${f.id} count ${g.artifacts} → ${f.artifacts}, ${fresh} new companions`);
    }
    const features: unknown[] = [];
    for (const f of lists.candidate.filter(x => beforeList.has(x.id))) {
      const selected = { baseline: arms.baseline.selectFeature(sets.baseline, f.id), candidate: arms.candidate.selectFeature(sets.candidate, f.id) };
      if (overLimit(selected.baseline) || overLimit(selected.candidate)) { totals.features.overLimit.push(`${root.id}:${f.id}`); continue; }
      totals.features.common++;
      const [b, c] = await Promise.all([arms.baseline.analyze(selected.baseline), arms.candidate.analyze(selected.candidate)]);
      const invalid = { baseline: invalidEvidence(b, files), candidate: invalidEvidence(c, files) };
      totals.evidenceInvalid.baseline += invalid.baseline.length; totals.evidenceInvalid.candidate += invalid.candidate.length;
      const judged = judgeFeature(selected, b, c, isTemplate, candidatePaths, f.id);
      for (const e of invalid.candidate) judged.violations.push(`7: invalid evidence ${e}`);
      if (judged.nameFree) totals.features.nameFree++; else totals.features.renamed++;
      const k = judged.counts;
      const changed = Object.keys(k.practices).length || k.findingsAdded || k.findingsRemoved || k.decisionsAdded || k.decisionsRemoved || k.traceAdded || k.traceRemoved || k.traceResolution || selected.baseline.artifacts.length !== selected.candidate.artifacts.length;
      if (changed) { totals.features.changed++; if (judged.nameFree) totals.features.changedNameFree++; else totals.features.changedRenamed++; }
      for (const [key, n] of Object.entries(k.practices)) totals.practices[key] = (totals.practices[key] ?? 0) + n;
      totals.findings.added += k.findingsAdded; totals.findings.removed += k.findingsRemoved;
      totals.decisions.added += k.decisionsAdded; totals.decisions.removed += k.decisionsRemoved;
      totals.traceability.added += k.traceAdded; totals.traceability.removed += k.traceRemoved; totals.traceability.resolution += k.traceResolution;
      totals.totalUp += k.scoreUp; totals.scoreDown += k.scoreDown; totals.c24NewEvidence += k.c24.length;
      rootViolations.push(...judged.violations.map(x => `${f.id}: ${x}`));
      if (changed || judged.violations.length) features.push({ feature: f.id, nameFree: judged.nameFree, violations: judged.violations, ...k, c24: k.c24.map(e => ({ path: e.path, line: e.line, text: e.text.slice(0, 160) })) });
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
