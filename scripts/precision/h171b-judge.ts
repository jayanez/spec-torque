/**
 * H171b (#171) judge, frozen with docs/precision-h171b.md before the candidate: whether a candidate assessment differs
 * from B171b only as predictions 2 and 3 allow. It reads the documents itself and finds, by its own rules, the spec lines
 * the hypothesis admits (`admittedLines`: an RF/RNF ID in defining position, a word after it, no modal and no FR/NFR/REQ
 * ID), independently of the engine rule it measures.
 *
 *   h171b-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h171b-pairs.json]
 *   h171b-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *   h171b-judge.ts power --baseline <ref> --roots <roots.json>
 *
 * `scan` writes `<out>/h171b-scan.json`: totals (including the E1.4 drift), the violations, the features over the
 * 500-document limit (listed, never dropped), the Markdown files over 1 MB (listed) and, for every changed feature, the
 * admitted lines (`detail`, read by h171b-packet.ts). `power` runs before the candidate exists, with the baseline only,
 * and prints counts, no text. A violation, a run that judged nothing, a scan with no admitted line or a comparison of an
 * engine with itself fails the run.
 */
import { execFileSync } from 'node:child_process';
import { realpathSync, rmSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { lineScope } from '../../src/core/artifacts.js';
import type { Artifact, Assessment, Evidence, Finding, PracticeResult, Status } from '../../src/core/types.js';

type Doc = Pick<Artifact, 'path' | 'content' | 'role' | 'archived' | 'featureId'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- Readers (the judge's own copies, frozen) -------------------------------------------------------------------
const fenceRun = /^\s*(?:```|~~~)/;
const closedStart = /^\s*(?:#|>|```|~~~)/;
const scenario = /^\s*(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)\b/i;
const earlierAdmissionId = /\b(?:FR|NFR|REQ)-\d+\b/i;
const anyId = /\b(?:FR|NFR|REQ|R|RF|RNF)-\d+\b/gi;
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/iu;
const calendarMay = /(?<![\p{L}\p{N}\p{M}_])(?:May[ \t]+(?:\d{4}|(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?)(?=[,.]|[ \t]+(?:is|was)\b)|(?:[Ii]n|[Dd]uring|[Ss]ince|[Uu]ntil|[Oo]f)[ \t]+May(?![\p{L}\p{N}\p{M}_]))/gu;
const monthItem = (name: string) => `(?:${name}|\`${name}\`|"${name}"|'${name}'|“${name}”|‘${name}’)`;
const monthEnumerationMay = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}_])(${monthItem('Apr(?:il)?')}[ \\t]*,[ \\t]*)${monthItem('May')}([ \\t]*,[ \\t]*${monthItem('Jun(?:e)?')})(?![\\p{L}\\p{N}\\p{M}_])`, 'giu');
export const hasModal = (text: string) => modal.test(text.normalize('NFC').replace(calendarMay, ' ').replace(monthEnumerationMay, '$1 $2'));
// The defining position of H3a: after an optional heading marker, list marker, task checkbox and bold or code markup.
const definingAt = /^\s*(?:#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|`)?[ \t]*/;
const definingIdAt = /(?:FR|NFR|REQ|R|RF|RNF)-\d+(?!\.\d)\b/iy;

/** The RF/RNF ID a line defines (upper-cased) when, after it and with every ID removed, a word of three letters follows. */
export function spanishDefinition(text: string): string | undefined {
  definingIdAt.lastIndex = definingAt.exec(text)![0].length;
  const id = definingIdAt.exec(text)?.[0];
  if (!id || !/^RN?F-/i.test(id)) return undefined;
  return /\p{L}{3,}/u.test(text.slice(definingIdAt.lastIndex).replace(anyId, ' ')) ? id.toUpperCase() : undefined;
}

const linesOf = (doc: Doc) => doc.content.split(/\r?\n/);
const active = (docs: Doc[]) => docs.filter(d => !d.archived);
/** The documents of each feature (the engine resolves and counts definitions per feature). */
const featuresOf = (docs: Doc[]) => { const by = new Map<string, Doc[]>(); for (const d of active(docs)) by.set(d.featureId, [...by.get(d.featureId) ?? [], d]); return by; };

export type AdmittedLine = Evidence & { id: string };
/**
 * Rule A1 as the judge reads it: the lines of active spec documents in full scope, outside fences, not a heading, quote
 * or fence line and not a scenario step, that define an RF/RNF ID with a word after it, and that the earlier rule did
 * not admit (no FR/NFR/REQ ID and no modal).
 */
export function admittedLines(docs: Doc[]): AdmittedLine[] {
  const out: AdmittedLine[] = [];
  for (const doc of active(docs)) {
    if (doc.role !== 'spec' || lineScope(doc.path) !== 'all') continue;
    let fenced = false;
    linesOf(doc).forEach((text, i) => {
      if (fenceRun.test(text)) { fenced = !fenced; return; }
      if (fenced || closedStart.test(text) || scenario.test(text) || earlierAdmissionId.test(text) || hasModal(text)) return;
      const id = spanishDefinition(text);
      if (id) out.push({ path: doc.path, line: i + 1, text: text.slice(0, 300), id });
    });
  }
  return out;
}

// ---- Judge -----------------------------------------------------------------------------------------------------
const CHANGEABLE = new Set(['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2', 'P2.1', 'C1.1', 'C1.2']);
const ADDABLE = new Set(['E1.2.unbounded-wording', 'E1.3.pronoun-subject', 'E2.1.compound-obligation']);
const credit = (s: Status) => s === 'supported' ? 1 : s === 'partial' ? 0.5 : 0;
const whole = (f: Finding) => JSON.stringify({ ...f, id: undefined });
const at = (e: Evidence) => `${e.path}:${e.line}`;
/** The reason the engine derives from a status and its hits; a practice that stays unknown or not applicable keeps its reason. */
const reasonOk = (was: PracticeResult, now: PracticeResult) => now.status === was.status && ['unknown', 'not_applicable'].includes(now.status) ? now.reasonCode === was.reasonCode
  : now.reasonCode === (now.status === 'supported' ? 'reason.check-satisfied' : now.evidence.length ? 'reason.signals-found' : 'reason.no-evidence');

function multiset<T>(items: T[], key: (item: T) => string) {
  const counts = new Map<string, { item: T; n: number }>();
  for (const item of items) { const k = key(item); counts.set(k, { item, n: (counts.get(k)?.n ?? 0) + 1 }); }
  return counts;
}
/** Items of `from` that `minus` does not cover, as multisets. */
function difference<T>(from: T[], minus: T[], key: (item: T) => string): T[] {
  const left = multiset(minus, key);
  return from.filter(item => { const e = left.get(key(item)); if (e && e.n) { e.n--; return false; } return true; });
}

/** Statuses a ratio practice can take when lines are added to its requirement set: E1.2 and E2.1 (prediction 3e). */
const RATIO_MOVES: Record<Status, Status[]> = {
  unknown: ['unknown', 'missing', 'partial', 'supported'], supported: ['supported', 'partial'], missing: ['missing', 'partial'], partial: ['partial'], not_applicable: ['not_applicable'],
};

/** Violations of H171b predictions 2 and 3 for one feature; empty when the change is as predicted. */
export function judge(before: Assessment, after: Assessment, docs: Doc[]): string[] {
  // `summary.reachable` (#125) is disclosure only, so it is not compared.
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => ({ ...rest, summary: { ...rest.summary, reachable: undefined } });
  const admitted = admittedLines(docs);
  if (!admitted.length) return same(strip(before), strip(after)) ? [] : ['assessment changed in a feature without an admitted RF/RNF line'];
  const violations: string[] = [];
  const bad = (message: string) => violations.push(message);
  if (!same([before.practices.map(p => p.id), before.dimensions.map(d => d.id)], [after.practices.map(p => p.id), after.dimensions.map(d => d.id)])) return ['practice or dimension set changed'];
  for (const key of ['schemaVersion', 'rubricVersion', 'name', 'artifacts', 'decisions'] as const) if (!same(before[key], after[key])) bad(`${key} changed`);

  const byPath = new Map(active(docs).map(d => [d.path, d]));
  const featureOf = (path: string) => byPath.get(path)?.featureId ?? '';
  const lineAt = (path: string, line: number) => (byPath.get(path) ? linesOf(byPath.get(path)!)[line - 1] : undefined) ?? '';
  const admittedAt = new Set(admitted.map(at));
  const isAdmitted = (e: Evidence) => admittedAt.has(at(e));
  // Per feature: the IDs an admitted line names anywhere on it, the IDs it defines, and the prefixes it joins to an ID.
  const namedOnAdmitted = new Map<string, Set<string>>(), definedOnAdmitted = new Map<string, Set<string>>(), prefixesOnAdmitted = new Map<string, Set<string>>();
  const add = (table: Map<string, Set<string>>, feature: string, value: string) => table.set(feature, (table.get(feature) ?? new Set()).add(value));
  for (const l of admitted) {
    const feature = featureOf(l.path), full = lineAt(l.path, l.line);
    add(definedOnAdmitted, feature, l.id);
    for (const m of full.matchAll(anyId)) {
      add(namedOnAdmitted, feature, m[0].toUpperCase());
      const prefix = /([\p{L}\p{N}]+)[-_.:/]$/u.exec(full.slice(0, m.index))?.[1];
      if (prefix) add(prefixesOnAdmitted, feature, prefix.toUpperCase());
    }
  }

  // Findings: the codes that read admitted lines are added only on them; the identification and reference codes as
  // prediction 3 says; every other finding is identical.
  const of = (a: Assessment, code: string) => a.findings.filter(f => f.code === code);
  const diff = (code: string) => ({ added: difference(of(after, code), of(before, code), whole), removed: difference(of(before, code), of(after, code), whole) });
  const codes = new Set([...before.findings, ...after.findings].map(f => f.code));
  for (const code of codes) {
    const { added, removed } = diff(code);
    if (!added.length && !removed.length) continue;
    if (ADDABLE.has(code)) {
      if (removed.length) bad(`${code} finding removed`);
      for (const f of added) if (!isAdmitted(f.evidence[0])) bad(`${code} added on a line the rule does not admit: ${at(f.evidence[0])}`);
    } else if (code === 'I1.2.duplicate-identifier') {
      // Which entry carries the error may move to an admitted line; the IDs with a duplicate only grow.
      const ids = (fs: Finding[]) => new Set(fs.map(f => String(f.params.id).toUpperCase()));
      const [was, now] = [ids(of(before, code)), ids(of(after, code))];
      for (const id of was) if (!now.has(id)) bad(`duplicate-identifier removed for ${id}`);
      for (const f of [...added, ...removed]) {
        const id = String(f.params.id).toUpperCase();
        if (!definedOnAdmitted.get(featureOf(f.evidence[0].path))?.has(id)) bad(`duplicate-identifier changed for ${id}, which no admitted line defines`);
      }
    } else if (code === 'I2.3.undefined-reference') {
      for (const f of removed) {
        const id = String(f.params.id).toUpperCase();
        if (!namedOnAdmitted.get(featureOf(f.evidence[0].path))?.has(id)) bad(`undefined-reference removed for ${id}, which no admitted line names`);
      }
      for (const f of added) {
        const { path, line } = f.evidence[0], id = String(f.params.id).toUpperCase();
        const text = lineAt(path, line), index = text.toUpperCase().indexOf(id);
        const prefix = index > 0 ? /([\p{L}\p{N}]+)[-_.:/]$/u.exec(text.slice(0, index))?.[1]?.toUpperCase() : undefined;
        if (!prefix || !prefixesOnAdmitted.get(featureOf(path))?.has(prefix)) bad(`undefined-reference added for ${id} without a namespace an admitted line joins (${path}:${line})`);
      }
    } else bad(`${code} changed`);
  }

  // Traceability: the same entries; `resolved` turns true only for an ID an admitted line names.
  const traceKey = (t: Assessment['traceability'][number]) => JSON.stringify([t.from, t.to, t.evidence.line]);
  if (!same(before.traceability.map(traceKey), after.traceability.map(traceKey))) bad('the traceability entries changed');
  else before.traceability.forEach((t, i) => {
    const now = after.traceability[i];
    if (now.resolved === t.resolved) return;
    if (!now.resolved || !namedOnAdmitted.get(featureOf(t.from))?.has(t.to.toUpperCase())) bad(`traceability ${t.to} resolved ${t.resolved}->${now.resolved}`);
  });

  // Practices.
  const [pb, pa] = [new Map(before.practices.map(p => [p.id, p])), new Map(after.practices.map(p => [p.id, p]))];
  for (const [id, was] of pb) if (!CHANGEABLE.has(id) && !same(was, pa.get(id))) bad(`${id} changed`);
  const newItems = (id: string, test: (item: Evidence) => boolean) => {
    const known = new Set(pb.get(id)!.evidence.map(at));
    for (const item of pa.get(id)!.evidence) if (!known.has(at(item)) && !test(item)) bad(`${id} evidence ${at(item)} is not predicted`);
  };
  const count = (a: Assessment, code: string) => of(a, code).length;
  const identification: Status = count(after, 'I1.2.missing-identifier') === 0 && count(after, 'I1.2.duplicate-identifier') === 0 ? 'supported' : 'partial';
  for (const id of ['I1.2', 'I2.2']) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    const expected = ['not_applicable'].includes(was.status) ? was.status : identification;
    if (now.status !== expected) bad(`${id} ${was.status}->${now.status}, expected ${expected}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    newItems(id, isAdmitted);
  }
  {
    // E1.4 reads a modal on each spec requirement line; an admitted line has none (prediction 3d, the E1.4 drift).
    const [was, now] = [pb.get('E1.4')!, pa.get('E1.4')!];
    // Unknown means no spec requirement line (the spec role is present, since an admitted line is a spec line).
    const expected: Status = was.status === 'unknown' ? 'missing' : was.status === 'supported' ? 'partial' : was.status;
    if (now.status !== expected) bad(`E1.4 ${was.status}->${now.status}, expected ${expected}`);
    if (!same(was.evidence, now.evidence)) bad('E1.4 evidence changed');
    if (!reasonOk(was, now)) bad('E1.4 reason');
  }
  for (const id of ['E1.2', 'E2.1']) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    if (!RATIO_MOVES[was.status].includes(now.status)) bad(`${id} ${was.status}->${now.status}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    newItems(id, isAdmitted);
  }
  for (const id of ['P2.1', 'C1.1']) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    if (was.status === 'not_applicable' ? now.status !== was.status : !['missing', 'partial'].includes(now.status) || (was.status === 'unknown' && now.status !== 'unknown')) bad(`${id} ${was.status}->${now.status}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    for (const item of now.evidence) if (byPath.get(item.path)?.role !== 'spec') bad(`${id} evidence ${at(item)} is not a spec line`);
  }
  {
    // C1.2 needs some spec requirement: it may move missing->partial when the feature had none, its hits unchanged.
    const [was, now] = [pb.get('C1.2')!, pa.get('C1.2')!];
    if (now.status !== was.status && !(was.status === 'missing' && now.status === 'partial' && pb.get('E1.4')!.status === 'unknown')) bad(`C1.2 ${was.status}->${now.status}`);
    if (!same(was.evidence, now.evidence)) bad('C1.2 evidence changed');
    if (!reasonOk(was, now)) bad('C1.2 reason');
  }

  // Dimensions and summary follow the practices.
  const applicable = after.practices.filter(p => p.status !== 'not_applicable');
  for (const d of after.dimensions) {
    const rows = applicable.filter(p => p.dimension === d.id), evaluated = rows.filter(p => p.status !== 'unknown');
    const score = !rows.length || evaluated.length !== rows.length ? null : Math.round(3 * rows.reduce((n, p) => n + credit(p.status), 0) / rows.length);
    const was = before.dimensions.find(x => x.id === d.id)!;
    if (d.score !== score || d.evaluated !== evaluated.length || d.applicable !== rows.length || d.title !== was.title || d.category !== was.category) bad(`dimension ${d.id}`);
  }
  const counted = (status: Status) => after.practices.filter(p => p.status === status).length;
  const s = after.summary;
  const total = after.dimensions.every(d => d.score !== null) ? after.dimensions.reduce((n, d) => n + (d.score ?? 0), 0) : null;
  if (s.supported !== counted('supported') || s.partial !== counted('partial') || s.missing !== counted('missing') || s.unknown !== counted('unknown') ||
    s.notApplicable !== counted('not_applicable') || s.maximum !== before.summary.maximum || s.score !== total || s.assessedDimensions !== after.dimensions.filter(d => d.score !== null).length) bad('summary');
  return violations;
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h171b-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || ((mode === 'scan' || mode === 'power') && values.roots && (values.out || mode === 'power')))) {
    throw new Error('Use: h171b-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> | power --baseline <ref> --roots <roots.json>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h171b-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  if (mode === 'power') {
    // The pre-candidate power check: distinct admitted line texts in features with a spec, read with the baseline's classification.
    const engine = await archiveEngine(commit(values.baseline), join(temp, 'b'));
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    const perRoot: Record<string, number> = {};
    const all = new Set<string>();
    for (const root of roots) {
      const lines = admittedLines(classifyAll(engine, snapshot(root).files));
      perRoot[root.id] = new Set(lines.map(l => l.text.trim())).size;
      for (const l of lines) all.add(l.text.trim());
    }
    console.log(JSON.stringify({ kind: 'h171b-power', baseline: commit(values.baseline), engine: engine.ENGINE_VERSION, roots: roots.length, perRoot, distinctAdmittedLines: all.size }, null, 2));
    process.exit(0);
  }
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = {
    roots: 0, features: 0, withAdmitted: 0, changed: 0, admittedLines: 0,
    transitions: {} as Record<string, number>, findingsAdded: {} as Record<string, number>, findingsRemoved: {} as Record<string, number>, traceResolved: 0,
  };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  const skippedLarge: { root: string; path: string }[] = [];
  const detail: { root: string; repository: string; sha: string; feature: string; admitted: AdmittedLine[] }[] = [];
  const bump = (table: Record<string, number>, key: string, n = 1) => { table[key] = (table[key] ?? 0) + n; };
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const found = judge(before, after, set.artifacts);
    if (found.length) violations.push({ root, feature, violations: found });
    const admitted = admittedLines(set.artifacts);
    if (!admitted.length) return;
    totals.withAdmitted++;
    totals.admittedLines += admitted.length;
    const added = difference(after.findings, before.findings, whole), removed = difference(before.findings, after.findings, whole);
    for (const f of added) bump(totals.findingsAdded, f.code);
    for (const f of removed) bump(totals.findingsRemoved, f.code);
    const resolved = after.traceability.filter((t, i) => t.resolved && !before.traceability[i]?.resolved).length;
    totals.traceResolved += resolved;
    let moved = added.length > 0 || removed.length > 0 || resolved > 0;
    for (const p of before.practices) {
      const next = after.practices.find(q => q.id === p.id)!.status;
      if (p.status !== next) { moved = true; bump(totals.transitions, `${p.id} ${p.status}->${next}`); }
    }
    if (moved) { totals.changed++; detail.push({ root, repository: repo, sha, feature, admitted }); }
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
    if (roots.some(root => root.restricted)) throw new Error('The H171b scan takes public roots only.');
    await mkdir(values.out!, { recursive: true, mode: 0o700 });
    for (const root of roots) {
      const { sha, files } = snapshot(root);
      totals.roots++;
      const artifacts = classifyAll(arms.baseline, files);
      // The replay classifies with the baseline; a candidate that classified differently would go unjudged.
      if (!same(artifacts, classifyAll(arms.candidate, files))) throw new Error(`${root.id}: the engines classify the documents differently.`);
      const set = { name: root.id, artifacts };
      // Files over 1 MB are not read by `snapshot`; they are listed, not dropped silently.
      for (const entry of execFileSync('git', ['-C', root.path, 'ls-tree', '-r', '-l', '-z', sha], { maxBuffer: 1 << 28 }).toString().split('\0')) {
        const m = /^\d+ blob \w+ +(\d+)\t(.+\.md)$/iu.exec(entry);
        if (m && Number(m[1]) > 1_000_000) skippedLarge.push({ root: root.id, path: m[2] });
      }
      // Every feature with an active document is judged, spec or not: a feature without a spec must stay identical too.
      for (const feature of [...new Set(artifacts.filter(a => !a.archived).map(a => a.featureId))].sort()) {
        await compare(root.id, root.repository, sha, feature, arms.baseline.selectFeature(set, feature));
      }
    }
    await writeFile(join(values.out!, 'h171b-scan.json'), JSON.stringify({ kind: 'h171b-scan', ...identity, totals, violations, overLimit, skippedLarge, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h171b-${mode}`, ...identity, totals, violations, overLimit, skippedLarge }, null, 2));
  if (skippedLarge.length) console.error(`${skippedLarge.length} Markdown file(s) over 1 MB were not read (listed in the output).`);
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  // A run that judged nothing, a scan that admits nothing, or one engine compared with itself proves nothing: it fails.
  if (!totals.features) console.error('No feature was judged.');
  if (mode === 'scan' && !totals.withAdmitted) console.error('No feature has an admitted RF/RNF line: predictions 2 and 3 were not exercised.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || (mode === 'scan' && !totals.withAdmitted) || sameEngine) process.exitCode = 1;
}
