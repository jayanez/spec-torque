/**
 * H189 (#189) judge, frozen with the pre-registration (docs/precision-h189.md): compares what two engine revisions assess per
 * feature scope, on the committed Markdown of local Git roots, and checks every difference against predictions 2 and 3. It reads
 * the documents itself and checks each new location by its own copy of the defining-position grammar. Public roots only: the
 * detail names paths. Nothing is written to a root.
 *
 *   node --import tsx scripts/precision/h189-judge.ts power --baseline <ref> --roots <roots.json>
 *   node --import tsx scripts/precision/h189-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { archiveEngine, commit, type Engine } from './engines.js';
import { rootSchema, snapshot } from './sources.js';
import { excludedPath } from '../../src/node/scope.js';

type Result = Awaited<ReturnType<Engine['analyze']>>;
type Finding = Result['findings'][number];
/** A document of a root, as the judge needs it. */
export interface Doc { path: string; role: string; archived: boolean; content: string }

export const UNDEFINED = 'I2.3.undefined-reference';
export const OUTSIDE = 'I2.3.defined-outside-scope';
const LIMIT = 500;

// The judge's own copy of the defining position (H3a): after an optional heading marker, list marker, task checkbox and bold or
// code markup, the ID comes first. Whitespace runs are collapsed first, so the pattern stays linear on long blank lines.
const defining = /^ ?(?:#{1,6} )?(?:(?:[-*+]|\d+[.)]) )?(?:\[[ xX]\] )?(?:\*\*|__|`)? ?((?:FR|NFR|REQ|R|RF|RNF)-\d+)(?!\.\d)\b/i;

/** The ID a line writes in defining position, upper-cased, if any. */
export function definedBy(text: string): string | undefined {
  return defining.exec(text.replace(/[ \t]+/g, ' '))?.[1].toUpperCase();
}

/** Lines outside fenced blocks, numbered from 1. */
function unfencedLines(content: string): { line: number; text: string }[] {
  let fenced = false;
  const out: { line: number; text: string }[] = [];
  content.replace(/^﻿/, '').split(/\r?\n/).forEach((text, i) => {
    if (/^\s*(?:```|~~~)/.test(text)) { fenced = !fenced; return; }
    if (!fenced) out.push({ line: i + 1, text });
  });
  return out;
}

/** Defining lines per ID, among the active specification documents not in `scope`, in path then line order. */
export function outsideDefinitions(docs: readonly Doc[], scope: ReadonlySet<string>): Map<string, { path: string; line: number }[]> {
  const byId = new Map<string, { path: string; line: number }[]>();
  const outside = docs.filter(d => d.role === 'spec' && !d.archived && !scope.has(d.path)).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  for (const doc of outside) {
    for (const { line, text } of unfencedLines(doc.content)) {
      const id = definedBy(text);
      if (id) byId.set(id, [...(byId.get(id) ?? []), { path: doc.path, line }]);
    }
  }
  return byId;
}

const comparable = (r: Result) => ({ artifacts: r.artifacts, practices: r.practices, dimensions: r.dimensions, summary: r.summary, decisions: r.decisions, traceability: r.traceability });
const sameFinding = (a: Finding, b: Finding) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Judges one feature scope (predictions 2 and 3). `docs`: every document of the root; `scope`: the paths the scope reads.
 * Returns the violations and the counted changes.
 */
export function judgeFeature(b: Result, c: Result, docs: readonly Doc[], scope: ReadonlySet<string>) {
  const violations: string[] = [];
  const v = (s: string) => violations.push(s);
  const undefinedRefs = b.findings.filter(f => f.code === UNDEFINED).length;
  const counts = { undefinedRefs, replaced: 0, keptWithOutside: [] as { id: string; line: string; at: string }[], notFirst: [] as { id: string; cited: string; first: string }[] };
  const before = comparable(b), after = comparable(c);
  for (const key of Object.keys(before) as (keyof typeof before)[]) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) v(`${undefinedRefs ? '3a' : '2'}: ${key} changed`);
  }
  if (b.findings.length !== c.findings.length) { v(`${undefinedRefs ? '3b' : '2'}: findings ${b.findings.length} → ${c.findings.length}`); return { violations, counts }; }
  const files = new Map(docs.map(d => [d.path, d]));
  const outside = outsideDefinitions(docs, scope);
  b.findings.forEach((f, i) => {
    const g = c.findings[i];
    if (sameFinding(f, g)) {
      if (f.code === UNDEFINED) {
        const seen = outside.get(String(f.params.id).toUpperCase());
        if (seen) counts.keptWithOutside.push({ id: String(f.params.id), line: `${f.evidence[0]?.path}:${f.evidence[0]?.line}`, at: `${seen[0].path}:${seen[0].line}` });
      }
      return;
    }
    if (!undefinedRefs) { v(`2: finding ${i} changed`); return; }
    const sameLine = JSON.stringify(f.evidence) === JSON.stringify(g.evidence) && f.id === g.id && f.practiceId === g.practiceId;
    if (f.code !== UNDEFINED || g.code !== OUTSIDE || !sameLine || g.params.id !== f.params.id) { v(`3b: finding ${i} ${f.code} → ${g.code}`); return; }
    counts.replaced++;
    const path = String(g.params.path), line = Number(g.params.line), id = String(g.params.id).toUpperCase();
    const doc = files.get(path);
    if (scope.has(path)) v(`3c: ${id} located in the scope, ${path}:${line}`);
    else if (!doc || doc.role !== 'spec' || doc.archived) v(`3c: ${id} located in no active specification, ${path}:${line}`);
    else if (!unfencedLines(doc.content).some(l => l.line === line && definedBy(l.text) === id)) v(`3c: ${path}:${line} does not define ${id}`);
    const first = outside.get(id)?.[0];
    if (first && (first.path !== path || first.line !== line)) counts.notFirst.push({ id, cited: `${path}:${line}`, first: `${first.path}:${first.line}` });
  });
  return { violations, counts };
}

/** Evidence is valid when its line exists at its path and starts with the cited text (gate 4). */
export function invalidEvidence(result: Result, files: Map<string, string>): string[] {
  const all = [...result.findings.flatMap(f => f.evidence), ...result.decisions, ...result.practices.flatMap(p => p.evidence), ...result.traceability.map(t => t.evidence)];
  return all.filter(e => {
    const line = (files.get(e.path) ?? '').replace(/^﻿/, '').split(/\r?\n/)[e.line - 1];
    return line === undefined || !e.text.trim() || !line.trim().startsWith(e.text.trim().slice(0, 200));
  }).map(e => `${e.path}:${e.line}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, roots: { type: 'string' }, out: { type: 'string' } } });
  const mode = positionals[0];
  if (!['power', 'scan'].includes(mode) || !values.baseline || !values.roots) throw new Error('Use: h189-judge.ts power|scan --baseline <ref> [--candidate <ref>] --roots <roots.json> [--out <file>]');
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h189-'));
  const revisions = { baseline: commit(values.baseline), candidate: mode === 'scan' ? commit(values.candidate!) : null };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'baseline')), candidate: revisions.candidate ? await archiveEngine(revisions.candidate, join(temp, 'candidate')) : null };
  const roots = rootSchema.parse(JSON.parse((await readFile(values.roots)).toString()));
  const totals = {
    roots: 0, unreadable: [] as { id: string; error: string }[], violations: 0,
    features: { judged: 0, overLimit: [] as string[], withUndefined: 0, changed: 0 },
    undefinedRefs: 0, withOutside: 0, replaced: 0, keptWithOutside: 0, notFirst: 0, evidenceInvalid: 0,
  };
  const detail: unknown[] = [];
  for (const root of roots) {
    if (root.restricted) throw new Error('Restricted roots are not supported: the detail names paths.');
    let snap: ReturnType<typeof snapshot>;
    try { snap = snapshot(root); } catch (error) { totals.unreadable.push({ id: root.id, error: error instanceof Error ? error.message.split('\n')[0] : String(error) }); continue; }
    const { sha, files } = snap;
    totals.roots++;
    const discover = (engine: Engine) => [...files.keys()].filter(p => engine.isSpecCandidate(p, true) && !excludedPath(p));
    const paths = discover(arms.baseline);
    const rootViolations: string[] = [];
    if (arms.candidate && JSON.stringify(discover(arms.candidate)) !== JSON.stringify(paths)) rootViolations.push('2: discovery changed');
    const set = { name: root.id, artifacts: paths.map(p => arms.baseline.classifyArtifact(p, files.get(p)!)) };
    const candidateSet = arms.candidate ? { name: root.id, artifacts: paths.map(p => arms.candidate!.classifyArtifact(p, files.get(p)!)) } : null;
    const docs: Doc[] = set.artifacts.map(a => ({ path: a.path, role: a.role, archived: a.archived, content: a.content }));
    const features: unknown[] = [];
    for (const f of arms.baseline.listFeatures(set.artifacts)) {
      const selected = arms.baseline.selectFeature(set, f.id);
      if (selected.artifacts.length > LIMIT || selected.artifacts.some(a => a.content.length > 1_000_000)) { totals.features.overLimit.push(`${root.id}:${f.id}`); continue; }
      totals.features.judged++;
      const scope = new Set(selected.artifacts.map(a => a.path));
      const b = await arms.baseline.analyze(selected);
      const undefinedRefs = b.findings.filter(x => x.code === UNDEFINED);
      if (undefinedRefs.length) totals.features.withUndefined++;
      totals.undefinedRefs += undefinedRefs.length;
      const outside = outsideDefinitions(docs, scope);
      const withOutside = undefinedRefs.filter(x => outside.has(String(x.params.id).toUpperCase())).length;
      totals.withOutside += withOutside;
      if (!arms.candidate || !candidateSet) { if (withOutside) features.push({ feature: f.id, undefinedRefs: undefinedRefs.length, withOutside }); continue; }
      const c = await arms.candidate.analyze(arms.candidate.selectFeature(candidateSet, f.id));
      const judged = judgeFeature(b, c, docs, scope);
      for (const e of invalidEvidence(c, files)) judged.violations.push(`4: invalid evidence ${e}`);
      totals.evidenceInvalid += judged.violations.filter(x => x.startsWith('4:')).length;
      const k = judged.counts;
      if (k.replaced) totals.features.changed++;
      totals.replaced += k.replaced; totals.keptWithOutside += k.keptWithOutside.length; totals.notFirst += k.notFirst.length;
      rootViolations.push(...judged.violations.map(x => `${f.id}: ${x}`));
      if (k.replaced || k.keptWithOutside.length || judged.violations.length) features.push({ feature: f.id, violations: judged.violations, ...k });
    }
    totals.violations += rootViolations.length;
    detail.push({ root: root.id, repository: root.repository, revision: sha, violations: rootViolations, features });
  }
  await rm(temp, { recursive: true, force: true });
  const report = { mode, revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate?.ENGINE_VERSION ?? null }, totals };
  if (values.out) await writeFile(values.out, JSON.stringify({ ...report, detail }, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  // A root that cannot be read, or a run that reads none, fails the gate as a violation would.
  if (totals.violations || totals.unreadable.length || !totals.roots) process.exitCode = 1;
}
