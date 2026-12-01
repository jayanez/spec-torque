/**
 * H94 (#94) judge, frozen before the candidate: whether a candidate assessment differs from the baseline only as
 * predictions 2 and 3 of docs/precision-h94.md allow. The exempt lines are the baseline's E2.1 finding lines that
 * the reference policy (`e21-policy.ts`, rules 1-6) exempts and that are not hard-wrapped continuations (rule 7,
 * the H5a rule copied below), so the replay does not trust the rule it measures.
 *
 *   e21-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h94-pairs.json]
 *   e21-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *
 * `scan` judges every feature with a spec of each public root and writes `<out>/h94-scan.json`: the violations,
 * the features over the 500-document limit (listed, never dropped silently) and, for every changed feature, its
 * exempt lines and removed findings (`detail`, the verification.ts scan layout read by subject-packet.ts). It
 * covers every feature with a spec, OpenSpec included; verification.ts scan reads Spec Kit features only. Added
 * findings are judged as violations, so `findingsAdded` stays empty. A violation fails the run.
 */
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { definedId } from '../../src/core/line-start.js';
import type { Artifact, Assessment, Evidence, Finding, PracticeResult } from '../../src/core/types.js';
import { exempt } from './e21-policy.js';

/** The H5a continuation flag of every line of a document (engine 0.1.21, `linesOf` in src/core/analyze.ts). */
const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;
export function continuations(content: string): boolean[] {
  let fenced = false;
  let continuable = false;
  return content.split(/\r?\n/).map(text => {
    const fenceRun = /^\s*(?:```|~~~)/.test(text);
    if (fenceRun) fenced = !fenced;
    const textLine = !fenced && !fenceRun && text.trim() !== '' && !thematicBreak.test(text);
    const continuation = continuable && textLine && !blockStart.test(text) && !(/^\S/.test(text) && definedId(text));
    continuable = textLine && !closedBlock.test(text);
    return continuation;
  });
}

export type Exempt = Evidence & { spec: boolean };
/** The baseline's E2.1 finding lines that H94 exempts, read from the documents themselves. */
export function exemptLines(baseline: Assessment, artifacts: Pick<Artifact, 'path' | 'content' | 'role'>[]): Exempt[] {
  const byPath = new Map(artifacts.map(a => [a.path, { role: a.role, lines: a.content.split(/\r?\n/), continued: continuations(a.content) }]));
  const found: Exempt[] = [];
  for (const f of baseline.findings.filter(f => f.practiceId === 'E2.1')) {
    const { path, line } = f.evidence[0];
    const doc = byPath.get(path);
    if (!doc) throw new Error(`E2.1 finding on ${path}, which is not in the set.`);
    const text = doc.lines[line - 1];
    if (exempt(text) && !doc.continued[line - 1]) found.push({ path, line, text: text.slice(0, 300), spec: doc.role === 'spec' });
  }
  return found;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const keyOf = (f: Finding) => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${f.code}`;
const UP = new Set(['missing->partial', 'missing->supported', 'partial->supported']);
/** The reason the engine derives from a status and its hits (src/core/analyze.ts). */
const reasonFor = (p: PracticeResult) => p.status === 'supported' ? 'reason.check-satisfied' : p.evidence.length ? 'reason.signals-found' : 'reason.no-evidence';

/** Violations of H94 predictions 2 and 3 (and the gate-5 evidence rule) for one feature; empty when as predicted. */
export function judge(before: Assessment, after: Assessment, exempted: Exempt[]): string[] {
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => rest;
  if (!exempted.length) return same(strip(before), strip(after)) ? [] : ['assessment changed without an exempt line'];
  const violations: string[] = [];
  const at = new Set(exempted.map(e => `${e.path}|${e.line}`));
  const specAt = new Set(exempted.filter(e => e.spec).map(e => `${e.path}|${e.line}`));
  const on = (set: Set<string>, e?: Evidence) => Boolean(e && set.has(`${e.path}|${e.line}`));
  // Findings are compared whole (all but the positional id), as multisets.
  const whole = (f: Finding) => JSON.stringify({ ...f, id: undefined });
  const diff = (from: Finding[], minus: Finding[]) => {
    const left = new Map<string, number>();
    for (const f of minus) left.set(whole(f), (left.get(whole(f)) ?? 0) + 1);
    return from.filter(f => { const n = left.get(whole(f)) ?? 0; if (n) { left.set(whole(f), n - 1); return false; } return true; });
  };
  for (const f of diff(after.findings, before.findings)) violations.push(`finding added ${keyOf(f)}`);
  for (const f of diff(before.findings, after.findings)) {
    if (!(f.practiceId === 'E2.1' && f.code === 'E2.1.compound-obligation' && on(at, f.evidence[0]))) violations.push(`finding removed ${keyOf(f)}`);
  }
  // The policy removes every E2.1 finding on an exempt line.
  for (const f of after.findings) if (f.practiceId === 'E2.1' && on(at, f.evidence[0])) violations.push(`exempt finding kept ${keyOf(f)}`);
  const ids = (a: Assessment) => [a.practices.map(p => p.id), a.dimensions.map(d => d.id)];
  if (!same(ids(before), ids(after))) return [...violations, 'practice or dimension set changed'];
  for (const was of before.practices) {
    const now = after.practices.find(p => p.id === was.id)!;
    if (same(was, now)) continue;
    if (was.id !== 'E2.1') { violations.push(`${was.id} changed`); continue; }
    // E2.1 moves only up, and only when an exempt line is a spec requirement line; its evidence gains only exempt
    // spec lines (gate 5) and its reason is the one the engine derives from status and hits.
    const move = `${was.status}->${now.status}`;
    if (!specAt.size) violations.push(`E2.1 ${move} without an exempt spec line`);
    else if (was.status !== now.status && !UP.has(move)) violations.push(`E2.1 ${move}`);
    const kept = new Set(was.evidence.map(e => `${e.path}|${e.line}`));
    for (const e of now.evidence) if (!kept.has(`${e.path}|${e.line}`) && !on(specAt, e)) violations.push(`E2.1 evidence ${e.path}:${e.line} is not an exempt spec line`);
    if (now.reasonCode !== reasonFor(now)) violations.push(`E2.1 reason ${now.reasonCode}`);
    const rest = (p: PracticeResult) => ({ ...p, status: undefined, evidence: undefined, reasonCode: undefined, reasonParams: undefined, reason: undefined });
    if (!same(rest(was), rest(now)) || !same(was.reasonParams, now.reasonParams)) violations.push('E2.1 changed beyond status, evidence and reason');
  }
  for (const was of before.dimensions) {
    const now = after.dimensions.find(d => d.id === was.id)!;
    if (same(was, now)) continue;
    const rises = was.id === 'E2' && was.score !== null && now.score !== null && now.score > was.score && same({ ...was, score: 0 }, { ...now, score: 0 });
    if (!rises) violations.push(`dimension ${was.id} ${was.score}->${now.score}`);
  }
  const s = before.summary, t = after.summary;
  if (!(t.score === s.score || (s.score !== null && t.score !== null && t.score > s.score))) violations.push(`total ${s.score}->${t.score}`);
  const counted = (status: string) => after.practices.filter(p => p.status === status).length;
  if (t.maximum !== s.maximum || t.reachable !== s.reachable || t.assessedDimensions !== s.assessedDimensions) violations.push('summary changed');
  if (t.supported !== counted('supported') || t.partial !== counted('partial') || t.missing !== counted('missing') || t.unknown !== counted('unknown') || t.notApplicable !== counted('not_applicable')) violations.push('summary counts');
  for (const key of ['artifacts', 'decisions', 'traceability', 'name', 'schemaVersion', 'rubricVersion'] as const) if (!same(before[key], after[key])) violations.push(`${key} changed`);
  return violations;
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h94-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || (mode === 'scan' && values.roots && values.out))) {
    throw new Error('Use: e21-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h94-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = { roots: 0, features: 0, withExempt: 0, changed: 0, exemptLines: 0, findingsRemoved: 0, transitions: {} as Record<string, number> };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  // `detail` has the layout of the verification.ts scan detail, so subject-packet.ts reads either file.
  type Removed = { practiceId: string; path: string; line: number; message: string; text: string };
  const detail: { root: string; repository: string; sha: string; feature: string; exempt: Exempt[]; findingsRemoved: Removed[]; findingsAdded: Removed[] }[] = [];
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const exempted = exemptLines(before, set.artifacts);
    if (exempted.length) { totals.withExempt++; totals.exemptLines += exempted.length; }
    const found = judge(before, after, exempted);
    if (found.length) violations.push({ root, feature, violations: found });
    const afterKeys = new Set(after.findings.map(keyOf));
    const removed = before.findings.filter(f => !afterKeys.has(keyOf(f)))
      .map(f => ({ practiceId: f.practiceId, path: f.evidence[0].path, line: f.evidence[0].line, message: f.message, text: f.evidence[0].text }));
    totals.findingsRemoved += removed.length;
    let moved = removed.length > 0;
    for (const p of before.practices) {
      const next = after.practices.find(q => q.id === p.id)!.status;
      if (p.status !== next) { moved = true; const t = `${p.id} ${p.status}->${next}`; totals.transitions[t] = (totals.transitions[t] ?? 0) + 1; }
    }
    if (moved) { totals.changed++; detail.push({ root, repository: repo, sha, feature, exempt: exempted, findingsRemoved: removed, findingsAdded: [] }); }
  };
  if (mode === 'synthetic') {
    const fixture = z.object({ cases: z.array(z.object({ id: z.string(), files: z.record(z.string(), z.array(z.string())) })) })
      .parse(JSON.parse(await readFile(join(repository, values.fixture!), 'utf8')));
    totals.roots = 1;
    for (const entry of fixture.cases) {
      await compare('fixture', '', '', entry.id, { name: entry.id, artifacts: Object.entries(entry.files).map(([path, lines]) => arms.baseline.classifyArtifact(path, lines.join('\n') + '\n')) });
    }
  } else {
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    if (roots.some(root => root.restricted)) throw new Error('The H94 scan takes public roots only.');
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
    await writeFile(join(values.out!, 'h94-scan.json'), JSON.stringify({ kind: 'h94-scan', ...identity, totals, violations, overLimit, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h94-${mode}`, ...identity, totals, violations, overLimit }, null, 2));
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  // A run that judged nothing, or compared one engine with itself, proves nothing: it fails instead of passing.
  if (!totals.features) console.error('No feature was judged.');
  if (identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features
    || identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate) process.exitCode = 1;
}
