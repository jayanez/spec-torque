/**
 * H152 (#152) judge, frozen with Amendment H152-1 before the candidate: whether a candidate assessment differs from
 * B152 only as predictions 2 and 3 of docs/precision-h152.md allow. The newly failing lines are found in the documents
 * with the reference policy (`h152-policy.ts`), so the replay does not trust the rule it measures.
 *
 *   h152-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h152-pairs.json]
 *   h152-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *
 * `scan` judges every feature with a spec of each public root and writes `<out>/h152-scan.json`: the violations, the
 * features over the 500-document limit (listed, never dropped silently) and, for every changed feature, its newly
 * failing lines and added findings (`detail`, the layout subject-packet.ts reads with `--direction added`). A removed
 * finding is a violation, so `findingsRemoved` stays empty. A violation fails the run.
 */
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Artifact, Assessment, Evidence, Finding, PracticeResult } from '../../src/core/types.js';
import { keyOf } from './e21-judge.js';
import { baselineFlagged, candidateFlagged, newlyFailing } from './h152-policy.js';

/** A line the candidate fails and B152 passes; `flagged` when the line rule (not only the status cue) is new. */
export type Failing = Evidence & { spec: boolean; flagged: boolean };
/** Every newly failing line of the documents, whatever its role in the engine. */
export function failingLines(artifacts: Pick<Artifact, 'path' | 'content' | 'role'>[]): Failing[] {
  const found: Failing[] = [];
  for (const a of artifacts) {
    a.content.split(/\r?\n/).forEach((text, i) => {
      if (newlyFailing(text)) found.push({ path: a.path, line: i + 1, text: text.slice(0, 300), spec: a.role === 'spec', flagged: candidateFlagged(text) && !baselineFlagged(text) });
    });
  }
  return found;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const DOWN = new Set(['supported->partial', 'supported->missing', 'partial->missing']);
/** The reason the engine derives from a status and its hits (src/core/analyze.ts). */
const reasonFor = (p: PracticeResult) => p.status === 'supported' ? 'reason.check-satisfied' : p.evidence.length ? 'reason.signals-found' : 'reason.no-evidence';

/** The documents of a feature, by path: their role and lines, to check the E2.1 evidence a candidate gains. */
export type Documents = Map<string, { role: string; lines: string[] }>;
export const documentsOf = (artifacts: Pick<Artifact, 'path' | 'content' | 'role'>[]): Documents =>
  new Map(artifacts.map(a => [a.path, { role: a.role, lines: a.content.split(/\r?\n/) }]));

/** Violations of H152 predictions 2 and 3 (and the gate-5 evidence rule) for one feature; empty when as predicted. */
export function judge(before: Assessment, after: Assessment, failing: Failing[], documents: Documents): string[] {
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => rest;
  if (!failing.length) return same(strip(before), strip(after)) ? [] : ['assessment changed without a newly failing line'];
  const violations: string[] = [];
  const at = (list: Failing[]) => new Set(list.map(e => `${e.path}|${e.line}`));
  const flaggedAt = at(failing.filter(e => e.flagged)), specAt = at(failing.filter(e => e.spec));
  const on = (set: Set<string>, e?: Evidence) => Boolean(e && set.has(`${e.path}|${e.line}`));
  // Findings are compared whole (all but the positional id), as multisets.
  const whole = (f: Finding) => JSON.stringify({ ...f, id: undefined });
  const diff = (from: Finding[], minus: Finding[]) => {
    const left = new Map<string, number>();
    for (const f of minus) left.set(whole(f), (left.get(whole(f)) ?? 0) + 1);
    return from.filter(f => { const n = left.get(whole(f)) ?? 0; if (n) { left.set(whole(f), n - 1); return false; } return true; });
  };
  for (const f of diff(before.findings, after.findings)) violations.push(`finding removed ${keyOf(f)}`);
  for (const f of diff(after.findings, before.findings)) {
    if (!(f.practiceId === 'E2.1' && f.code === 'E2.1.compound-obligation' && on(flaggedAt, f.evidence[0]))) violations.push(`finding added ${keyOf(f)}`);
  }
  const ids = (a: Assessment) => [a.practices.map(p => p.id), a.dimensions.map(d => d.id)];
  if (!same(ids(before), ids(after))) return [...violations, 'practice or dimension set changed'];
  for (const was of before.practices) {
    const now = after.practices.find(p => p.id === was.id)!;
    if (same(was, now)) continue;
    if (was.id !== 'E2.1') { violations.push(`${was.id} changed`); continue; }
    // E2.1 moves only down, and only when a newly failing line is a spec line; evidence loses only newly failing spec
    // lines (gate 5), gains lines only to replace them, and the reason is the one derived from status and hits.
    const move = `${was.status}->${now.status}`;
    if (!specAt.size) violations.push(`E2.1 ${move} without a newly failing spec line`);
    else if (was.status !== now.status && !DOWN.has(move)) violations.push(`E2.1 ${move}`);
    const key = (e: Evidence) => `${e.path}|${e.line}`;
    const kept = new Set(now.evidence.map(key));
    const lost = was.evidence.filter(e => !kept.has(key(e)));
    for (const e of lost) if (!on(specAt, e)) violations.push(`E2.1 evidence ${e.path}:${e.line} left without being a newly failing spec line`);
    if (!lost.length && !same(was.evidence, now.evidence)) violations.push('E2.1 evidence changed without losing a line');
    // A lost line can only make room for a later passing spec line (the evidence is the first passing lines): at most as
    // many lines are gained as lost, each an existing spec line that is not newly failing; kept lines stay identical.
    const held = new Set(was.evidence.map(key));
    const gained = now.evidence.filter(e => !held.has(key(e)));
    if (gained.length > lost.length) violations.push(`E2.1 evidence gained ${gained.length} lines for ${lost.length} lost`);
    for (const e of gained) {
      const doc = documents.get(e.path);
      if (!doc || doc.role !== 'spec' || e.line < 1 || e.line > doc.lines.length || on(at(failing), e)) violations.push(`E2.1 evidence ${e.path}:${e.line} gained is not a passing spec line`);
    }
    const wasAt = new Map(was.evidence.map(e => [key(e), e]));
    if (now.evidence.some(e => held.has(key(e)) && !same(e, wasAt.get(key(e))))) violations.push('E2.1 evidence kept a line with a different text');
    if (now.reasonCode !== reasonFor(now)) violations.push(`E2.1 reason ${now.reasonCode}`);
    const rest = (p: PracticeResult) => ({ ...p, status: undefined, evidence: undefined, reasonCode: undefined, reasonParams: undefined, reason: undefined });
    if (!same(rest(was), rest(now)) || !same(was.reasonParams, now.reasonParams)) violations.push('E2.1 changed beyond status, evidence and reason');
  }
  for (const was of before.dimensions) {
    const now = after.dimensions.find(d => d.id === was.id)!;
    if (same(was, now)) continue;
    const falls = was.id === 'E2' && was.score !== null && now.score !== null && now.score < was.score && same({ ...was, score: 0 }, { ...now, score: 0 });
    if (!falls) violations.push(`dimension ${was.id} ${was.score}->${now.score}`);
  }
  const s = before.summary, t = after.summary;
  if (!(t.score === s.score || (s.score !== null && t.score !== null && t.score < s.score))) violations.push(`total ${s.score}->${t.score}`);
  const counted = (status: string) => after.practices.filter(p => p.status === status).length;
  if (t.maximum !== s.maximum || t.reachable !== s.reachable || t.assessedDimensions !== s.assessedDimensions) violations.push('summary changed');
  if (t.supported !== counted('supported') || t.partial !== counted('partial') || t.missing !== counted('missing') || t.unknown !== counted('unknown') || t.notApplicable !== counted('not_applicable')) violations.push('summary counts');
  for (const k of ['artifacts', 'decisions', 'traceability', 'name', 'schemaVersion', 'rubricVersion'] as const) if (!same(before[k], after[k])) violations.push(`${k} changed`);
  return violations;
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h152-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || (mode === 'scan' && values.roots && values.out))) {
    throw new Error('Use: h152-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h152-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = { roots: 0, features: 0, withFailing: 0, changed: 0, failingLines: 0, flaggedLines: 0, findingsAdded: 0, transitions: {} as Record<string, number> };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  type Added = { practiceId: string; path: string; line: number; message: string; text: string };
  const detail: { root: string; repository: string; sha: string; feature: string; failing: Failing[]; findingsRemoved: Added[]; findingsAdded: Added[] }[] = [];
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const failing = failingLines(set.artifacts);
    if (failing.length) { totals.withFailing++; totals.failingLines += failing.length; totals.flaggedLines += failing.filter(e => e.flagged).length; }
    const found = judge(before, after, failing, documentsOf(set.artifacts));
    if (found.length) violations.push({ root, feature, violations: found });
    // As multisets: two identical findings on one line are two.
    const left = new Map<string, number>();
    for (const f of before.findings) left.set(keyOf(f), (left.get(keyOf(f)) ?? 0) + 1);
    const added = after.findings.filter(f => { const n = left.get(keyOf(f)) ?? 0; if (n) { left.set(keyOf(f), n - 1); return false; } return true; })
      .map(f => ({ practiceId: f.practiceId, path: f.evidence[0].path, line: f.evidence[0].line, message: f.message, text: f.evidence[0].text }));
    totals.findingsAdded += added.length;
    let moved = added.length > 0 || after.findings.length !== before.findings.length;
    for (const p of before.practices) {
      const next = after.practices.find(q => q.id === p.id)!.status;
      if (p.status !== next) { moved = true; const t = `${p.id} ${p.status}->${next}`; totals.transitions[t] = (totals.transitions[t] ?? 0) + 1; }
    }
    if (moved) { totals.changed++; detail.push({ root, repository: repo, sha, feature, failing, findingsRemoved: [], findingsAdded: added }); }
  };
  if (mode === 'synthetic') {
    const fixture = z.object({ cases: z.array(z.object({ id: z.string(), files: z.record(z.string(), z.array(z.string())) })) })
      .parse(JSON.parse(await readFile(join(repository, values.fixture!), 'utf8')));
    totals.roots = 1;
    for (const entry of fixture.cases) {
      const classify = (engine: typeof arms.baseline) => Object.entries(entry.files).map(([path, lines]) => engine.classifyArtifact(path, lines.join('\n') + '\n'));
      const artifacts = classify(arms.baseline);
      if (!same(artifacts, classify(arms.candidate))) throw new Error(`${entry.id}: the engines classify the documents differently.`);
      await compare('fixture', '', '', entry.id, { name: entry.id, artifacts });
    }
  } else {
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    if (roots.some(root => root.restricted)) throw new Error('The H152 scan takes public roots only.');
    await mkdir(values.out!, { recursive: true, mode: 0o700 });
    for (const root of roots) {
      const { sha, files } = snapshot(root);
      totals.roots++;
      const artifacts = classifyAll(arms.baseline, files);
      // The replay classifies with the baseline; a candidate that classified differently would go unjudged.
      if (!same(artifacts, classifyAll(arms.candidate, files))) throw new Error(`${root.id}: the engines classify the documents differently.`);
      const set = { name: root.id, artifacts };
      for (const feature of [...new Set(artifacts.filter(a => !a.archived && a.role === 'spec').map(a => a.featureId))].sort()) {
        await compare(root.id, root.repository, sha, feature, arms.baseline.selectFeature(set, feature));
      }
    }
    await writeFile(join(values.out!, 'h152-scan.json'), JSON.stringify({ kind: 'h152-scan', ...identity, totals, violations, overLimit, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h152-${mode}`, ...identity, totals, violations, overLimit }, null, 2));
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  // A run that judged nothing, or compared one engine with itself, proves nothing: it fails instead of passing.
  if (!totals.features) console.error('No feature was judged.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || sameEngine) process.exitCode = 1;
}
