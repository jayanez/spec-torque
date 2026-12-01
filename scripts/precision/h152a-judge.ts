/**
 * H152a (#152) judge, frozen with docs/precision-h152a.md before the candidate: whether a candidate assessment differs
 * from B152a only as predictions 2 and 3 allow. Predictions 2 and 3 are H152's, so the per-feature check is the frozen
 * H152 `judge`; only the newly failing lines come from the H152a reference policy (`h152a-policy.ts`), so the replay
 * does not trust the rule it measures.
 *
 *   h152a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h152a-pairs.json]
 *   h152a-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *   h152a-judge.ts power --baseline <ref> --roots <roots.json>
 *
 * `scan` writes `<out>/h152a-scan.json` in the layout of the H152 scan (subject-packet.ts reads it with
 * `--direction added`). `power` runs before the candidate exists: it classifies with the baseline only and prints, per
 * root and in total, the number of distinct newly flagged line texts of features with a spec (counts only, no text).
 */
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Artifact } from '../../src/core/types.js';
import { keyOf } from './e21-judge.js';
import { documentsOf, judge, type Failing } from './h152-judge.js';
import { baselineFlagged, candidateFlagged, newlyFailing } from './h152a-policy.js';

export { documentsOf, judge };

/** Every newly failing line of the documents under H152a, whatever its role in the engine. */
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

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h152a-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || ((mode === 'scan' || mode === 'power') && values.roots && (values.out || mode === 'power')))) {
    throw new Error('Use: h152a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> | power --baseline <ref> --roots <roots.json>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h152a-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  if (mode === 'power') {
    // The pre-candidate power check: the reference policy on the documents of every feature with a spec, classified by
    // the baseline. Counts only, so no line is read before the labels.
    const engine = await archiveEngine(commit(values.baseline), join(temp, 'b'));
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    const perRoot: Record<string, number> = {};
    const all = new Set<string>();
    for (const root of roots) {
      const artifacts = classifyAll(engine, snapshot(root).files);
      const specs = new Set(artifacts.filter(a => !a.archived && a.role === 'spec').map(a => a.featureId));
      const texts = new Set(failingLines(artifacts.filter(a => specs.has(a.featureId))).filter(e => e.flagged).map(e => e.text.trim()));
      perRoot[root.id] = texts.size;
      for (const t of texts) all.add(t);
    }
    console.log(JSON.stringify({ kind: 'h152a-power', baseline: commit(values.baseline), engine: engine.ENGINE_VERSION, roots: roots.length, perRoot, distinctFlaggedLines: all.size }, null, 2));
    process.exit(0);
  }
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
    if (roots.some(root => root.restricted)) throw new Error('The H152a scan takes public roots only.');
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
    await writeFile(join(values.out!, 'h152a-scan.json'), JSON.stringify({ kind: 'h152a-scan', ...identity, totals, violations, overLimit, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h152a-${mode}`, ...identity, totals, violations, overLimit }, null, 2));
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  // A run that judged nothing, or compared one engine with itself, proves nothing: it fails instead of passing.
  if (!totals.features) console.error('No feature was judged.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || sameEngine) process.exitCode = 1;
}
