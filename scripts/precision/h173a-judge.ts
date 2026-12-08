/**
 * H173a (#173) judge, frozen with docs/precision-h173a.md before the candidate: whether a candidate assessment differs
 * from B173a only as predictions 2 and 3 allow. It reads the documents itself and finds, by its own copy of the range
 * grammar and the per-line budget (`rangeCitations`), the plan and tasks lines whose ranges the analysis expands,
 * independently of the engine rule it measures. H173's judge (h173-judge.ts) stays as it ran.
 *
 *   h173a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h173a-pairs.json]
 *   h173a-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *   h173a-judge.ts power --baseline <ref> --roots <roots.json>
 *
 * `scan` writes `<out>/h173a-scan.json`: totals, the violations, the features over the 500-document limit (listed, never
 * dropped), the Markdown files over 1 MB (listed) and, for every changed feature, the expanded ranges whose IDs the
 * candidate added (`detail`, read by h173a-packet.ts). `power` runs before the candidate exists, with the baseline only,
 * and prints counts, no text. A violation, a run that judged nothing, a scan with no range citation or a comparison of
 * an engine with itself fails.
 */
import { execFileSync } from 'node:child_process';
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Artifact, Assessment, Evidence, Finding } from '../../src/core/types.js';

type Doc = Pick<Artifact, 'path' | 'content' | 'role' | 'archived' | 'featureId'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- Readers (the judge's own copies, frozen) -------------------------------------------------------------------
// The change report's range grammar (changes.ts, #127) over the analysis families, any case: `X-1 to X-3`, `X-1 a X-3`,
// `X-1..X-3`, `X-1–X-3`, `X-1-X-3`, and a bare second number of the same width after `..` or an en dash. H173a R1: no
// letter, digit, underscore or hyphen touches it (the analysis reads IDs at word boundaries).
const range = /(?<![A-Za-z0-9_-])((?:FR|NFR|REQ|R|RF|RNF)-)(\d+)(?:(?:[ \t]+(?:to|a)[ \t]+|[ \t]*(?:\.\.|–|-)[ \t]*)\1(\d+)|[ \t]*(?:\.\.|–)[ \t]*(\d+))(?![A-Za-z0-9_-]|\.\d)/gi;
const MAX = 200n;
/** H173a R2: the expanded ranges of one line cover at most this many IDs in all, in line order. */
const BUDGET = 200;

export interface RangeCitation extends Evidence { range: string; ids: string[]; index: number; before: string }
/**
 * The ranges a line cites that the analysis expands: ascending, fewer than 200 apart, a bare second number of the first
 * one's width, within what is left of the line's 200-ID budget. `cut` counts the expandable ranges the budget leaves out.
 */
export function rangesIn(text: string): { range: string; ids: string[]; index: number }[] { return budgeted(text).ranges; }
export function budgeted(text: string): { ranges: { range: string; ids: string[]; index: number }[]; cut: number } {
  const out: { range: string; ids: string[]; index: number }[] = [];
  let left = BUDGET, cut = 0;
  for (const m of text.matchAll(range)) {
    const [whole, prefix, low, prefixed, bare] = m;
    if (bare !== undefined && bare.length !== low.length) continue;
    const high = prefixed ?? bare;
    const [a, b] = [BigInt(low), BigInt(high)];
    if (b <= a || b - a >= MAX) continue;
    if (b - a >= BigInt(left)) { cut++; continue; }
    left -= Number(b - a) + 1;
    const ids: string[] = [];
    for (let n = a; n <= b; n++) ids.push((prefix + (n === b ? high : String(n).padStart(low.length, '0'))).toUpperCase());
    out.push({ range: whole, ids, index: m.index });
  }
  return { ranges: out, cut };
}
// The `SPEC-<n>` qualifier of references.ts, as the analysis reads it in the 64 characters before an ID.
const specQualifier = /(?<![\p{L}\p{N}_-])SPEC-(\d+)(?:['’]s)?[ \t]*(?:[/:#§][ \t]*)?$/iu;
/** Whether the text before a range (`before`, its 64 characters) names another specification than the feature's own folder number. */
export function otherSpec(before: string, featureId: string): boolean {
  const spec = specQualifier.exec(before)?.[1];
  const own = /(?:^|\/)(\d+)-[^/]*$/.exec(featureId)?.[1];
  return spec !== undefined && (own === undefined || Number(spec) !== Number(own));
}

const linesOf = (doc: Doc) => doc.content.split(/\r?\n/);
const active = (docs: Doc[]) => docs.filter(d => !d.archived);
/** The ranges of plan and tasks lines that the analysis expands (it reads references from plan and tasks documents only). */
export function rangeCitations(docs: Doc[]): RangeCitation[] {
  const out: RangeCitation[] = [];
  for (const doc of active(docs)) {
    if (doc.role !== 'plan' && doc.role !== 'tasks') continue;
    linesOf(doc).forEach((text, i) => { for (const r of rangesIn(text)) out.push({ path: doc.path, line: i + 1, text: text.slice(0, 300), before: text.slice(Math.max(0, r.index - 64), r.index), ...r }); });
  }
  return out;
}

// ---- Judge -----------------------------------------------------------------------------------------------------
const whole = (f: Finding) => JSON.stringify({ ...f, id: undefined });
const at = (e: { path: string; line: number }) => `${e.path}:${e.line}`;
function difference<T>(from: T[], minus: T[], key: (item: T) => string): T[] {
  const left = new Map<string, number>();
  for (const item of minus) left.set(key(item), (left.get(key(item)) ?? 0) + 1);
  return from.filter(item => { const n = left.get(key(item)) ?? 0; if (n) { left.set(key(item), n - 1); return false; } return true; });
}

/**
 * Amendment H173a-2: the finding B173a gives an unresolved, unqualified reference. An `I2.3.undefined-reference` error, or (H189,
 * #189) an `I2.3.defined-outside-scope` warning when a definition outside the scope names the ID.
 */
const unresolvedFinding = (f: Finding) => (f.code === 'I2.3.undefined-reference' && f.severity === 'error') || (f.code === 'I2.3.defined-outside-scope' && f.severity === 'warning');

/** Violations of H173a predictions 2 and 3 for one feature; empty when the change is as predicted. */
export function judge(before: Assessment, after: Assessment, docs: Doc[]): string[] {
  // `summary.reachable` (#125) is disclosure only, so it is not compared.
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => ({ ...rest, summary: { ...rest.summary, reachable: undefined } });
  const citations = rangeCitations(docs);
  if (!citations.length) return same(strip(before), strip(after)) ? [] : ['assessment changed in a feature without a range citation'];
  const violations: string[] = [];
  const bad = (message: string) => violations.push(message);
  // Everything but traceability and findings is identical (prediction 3a).
  const rest = (a: Assessment) => { const { traceability: _t, findings: _f, ...r } = strip(a); return r; };
  if (!same(rest(before), rest(after))) {
    const [was, now] = [rest(before) as Record<string, unknown>, rest(after) as Record<string, unknown>];
    const changed = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(key => !same(was[key], now[key]));
    for (const key of changed) bad(`${key} changed`);
    if (!changed.length) bad('assessment fields reordered');
  }
  // Traceability (3b): the baseline entries, unchanged and in order, are a subsequence of the candidate's; every added
  // entry is an ID that a range on its line covers.
  const covered = new Map<string, Set<string>>();
  for (const c of citations) covered.set(at(c), new Set([...covered.get(at(c)) ?? [], ...c.ids]));
  const entry = (t: Assessment['traceability'][number]) => JSON.stringify(t);
  const added: Assessment['traceability'] = [];
  let i = 0;
  for (const t of after.traceability) {
    if (i < before.traceability.length && entry(before.traceability[i]) === entry(t)) { i++; continue; }
    added.push(t);
    if (!covered.get(at(t.evidence))?.has(t.to.toUpperCase())) bad(`traceability ${t.to} added at ${at(t.evidence)}, which no range there covers`);
  }
  if (i < before.traceability.length) bad(`traceability entry removed or changed: ${before.traceability[i].to} at ${at(before.traceability[i].evidence)}`);
  // Findings (3c): only unresolved-reference findings added, each for an added unresolved entry. H173a: the only finding
  // removed is an unresolved-reference finding for an ID that an expanded range on its line covers, where that range
  // is qualified by another specification (`SPEC-<n>` before its first ID), at most once per such ID and line.
  const external = new Map<string, number>();
  for (const c of citations) {
    const doc = active(docs).find(d => d.path === c.path);
    if (doc && otherSpec(c.before, doc.featureId)) for (const id of c.ids) external.set(at(c) + ':' + id, (external.get(at(c) + ':' + id) ?? 0) + 1);
  }
  for (const f of difference(before.findings, after.findings, whole)) {
    const key = f.evidence[0] ? at(f.evidence[0]) + ':' + String(f.params.id).toUpperCase() : '';
    const n = external.get(key) ?? 0;
    if (!unresolvedFinding(f) || !n) { bad(`${f.code} removed${f.evidence[0] ? ' at ' + at(f.evidence[0]) : ''}`); continue; }
    external.set(key, n - 1);
  }
  const unresolved = new Map<string, number>();
  for (const t of added) if (!t.resolved) unresolved.set(at(t.evidence) + ':' + t.to.toUpperCase(), (unresolved.get(at(t.evidence) + ':' + t.to.toUpperCase()) ?? 0) + 1);
  for (const f of difference(after.findings, before.findings, whole)) {
    if (!f.evidence[0]) { bad(`${f.code} added without evidence`); continue; }
    const key = at(f.evidence[0]) + ':' + String(f.params.id).toUpperCase();
    if (!unresolvedFinding(f)) { bad(`${f.code} added at ${at(f.evidence[0])}`); continue; }
    const n = unresolved.get(key) ?? 0;
    if (!n) bad(`${f.code} added for ${f.params.id} at ${at(f.evidence[0])} without an added unresolved entry`);
    else unresolved.set(key, n - 1);
  }
  return violations;
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h173a-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || ((mode === 'scan' || mode === 'power') && values.roots && (values.out || mode === 'power')))) {
    throw new Error('Use: h173a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> | power --baseline <ref> --roots <roots.json>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h173a-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  if (mode === 'power') {
    // The pre-candidate power check: distinct range texts on plan and tasks lines, read with the baseline's classification.
    const engine = await archiveEngine(commit(values.baseline), join(temp, 'b'));
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    const all = new Set<string>();
    let rootsWith = 0;
    for (const root of roots) {
      const found = rangeCitations(classifyAll(engine, snapshot(root).files));
      if (found.length) rootsWith++;
      for (const c of found) all.add(root.id + '\0' + c.text.trim());
    }
    console.log(JSON.stringify({ kind: 'h173a-power', baseline: commit(values.baseline), engine: engine.ENGINE_VERSION, roots: roots.length, rootsWithRange: rootsWith, distinctRangeLines: all.size }, null, 2));
    process.exit(0);
  }
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = { roots: 0, features: 0, withRange: 0, changed: 0, rangeLines: 0, budgetCutLines: 0, traceAdded: 0, traceAddedResolved: 0, undefinedAdded: 0, undefinedRemoved: 0, featuresWithUndefinedAdded: 0 };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  const skippedLarge: { root: string; path: string }[] = [];
  const detail: { root: string; repository: string; sha: string; feature: string; citations: RangeCitation[]; added: { to: string; resolved: boolean; path: string; line: number }[] }[] = [];
  /** Plan and tasks lines on which the budget leaves an expandable range unexpanded (Amendment H173-2). */
  const cutLines = (docs: Doc[]) => active(docs).filter(d => d.role === 'plan' || d.role === 'tasks').reduce((n, d) => n + linesOf(d).filter(text => budgeted(text).cut > 0).length, 0);
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const found = judge(before, after, set.artifacts);
    if (found.length) violations.push({ root, feature, violations: found });
    totals.budgetCutLines += cutLines(set.artifacts);
    const citations = rangeCitations(set.artifacts);
    if (!citations.length) return;
    totals.withRange++;
    totals.rangeLines += new Set(citations.map(at)).size;
    const added = difference(after.traceability, before.traceability, t => JSON.stringify(t));
    const undefinedAdded = difference(after.findings, before.findings, whole).filter(unresolvedFinding).length;
    totals.undefinedRemoved += difference(before.findings, after.findings, whole).filter(unresolvedFinding).length;
    totals.traceAdded += added.length;
    totals.traceAddedResolved += added.filter(t => t.resolved).length;
    totals.undefinedAdded += undefinedAdded;
    if (undefinedAdded) totals.featuresWithUndefinedAdded++;
    if (added.length || undefinedAdded || !same(before.findings.map(whole), after.findings.map(whole))) {
      totals.changed++;
      // Only the expanded ranges whose IDs the candidate added go to the adjudication packet.
      const addedAt = new Set(added.map(t => at(t.evidence) + ':' + t.to.toUpperCase()));
      detail.push({ root, repository: repo, sha, feature, citations: citations.filter(c => c.ids.some(id => addedAt.has(at(c) + ':' + id))),
        added: added.map(t => ({ to: t.to, resolved: t.resolved, path: t.evidence.path, line: t.evidence.line })) });
    }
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
    if (roots.some(root => root.restricted)) throw new Error('The H173a scan takes public roots only.');
    await mkdir(values.out!, { recursive: true, mode: 0o700 });
    for (const root of roots) {
      const { sha, files } = snapshot(root);
      totals.roots++;
      const artifacts = classifyAll(arms.baseline, files);
      // The replay classifies with the baseline; a candidate that classified differently would go unjudged.
      if (!same(artifacts, classifyAll(arms.candidate, files))) throw new Error(`${root.id}: the engines classify the documents differently.`);
      const set = { name: root.id, artifacts };
      // Files over 1 MB are not read by `snapshot`; they are listed, not dropped silently.
      for (const item of execFileSync('git', ['-C', root.path, 'ls-tree', '-r', '-l', '-z', sha], { maxBuffer: 1 << 28 }).toString().split('\0')) {
        const m = /^\d+ blob \w+ +(\d+)\t(.+\.md)$/iu.exec(item);
        if (m && Number(m[1]) > 1_000_000) skippedLarge.push({ root: root.id, path: m[2] });
      }
      // Every feature with an active document is judged: a feature without a range citation must stay identical.
      for (const feature of [...new Set(artifacts.filter(a => !a.archived).map(a => a.featureId))].sort()) {
        await compare(root.id, root.repository, sha, feature, arms.baseline.selectFeature(set, feature));
      }
    }
    await writeFile(join(values.out!, 'h173a-scan.json'), JSON.stringify({ kind: 'h173a-scan', ...identity, totals, violations, overLimit, skippedLarge, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h173a-${mode}`, ...identity, totals, violations, overLimit, skippedLarge }, null, 2));
  if (skippedLarge.length) console.error(`${skippedLarge.length} Markdown file(s) over 1 MB were not read (listed in the output).`);
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  if (!totals.features) console.error('No feature was judged.');
  if (mode === 'scan' && !totals.withRange) console.error('No feature cites a range: predictions 2 and 3 were not exercised.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || (mode === 'scan' && !totals.withRange) || sameEngine) process.exitCode = 1;
}
