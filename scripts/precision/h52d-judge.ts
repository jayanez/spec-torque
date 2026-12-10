/**
 * H52d (#52) judge, frozen with docs/precision-h52d.md (Amendment H52d-3) before the candidate: whether a candidate assessment differs
 * from B52d′ only as the predictions of the page allow. It reads the documents itself and finds, by its own rules, the block units Rule A
 * admits (`admittedUnits`) and the scenario steps without a modal that stay acceptance (`acceptanceUnits`), independently of the
 * engine rule it measures; it shares only the block reader of the census (`block-units.ts`).
 *
 *   h52d-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h52d-pairs.json]
 *   h52d-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--units] [--allow-over-limit]
 *
 * `scan` writes `<out>/h52d-scan.json`: totals (E1.4 drift, I1.2 transitions, the P2.1/C1.1 budget), the violations, the features over
 * the 500-document limit (listed, never dropped), the Markdown files over 1 MB (listed) and, with `--units`, `<out>/h52d-units.json`,
 * the populations of gate 4 (read by h52d-packet.ts). A violation, a unit the candidate does not read, a run that judged nothing, a
 * scan with no admitted unit or a comparison of an engine with itself fails the run.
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
import { blockUnits, type BlockUnit } from './block-units.js';
import { hasModal, spanishDefinition } from './h171b-judge.js';
import { scoreUnder, totalUnder } from './rubric.js';

type Doc = Pick<Artifact, 'path' | 'content' | 'role' | 'archived' | 'featureId'> & Partial<Pick<Artifact, 'framework'>>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- Readers (the judge's own copies, frozen) -------------------------------------------------------------------
const earlierScenario = /^\s*(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|DADO|CUANDO|ENTONCES)\b/i;
/** Rule A leaves these alone: the scenario steps of H52c-a and the AND, BUT and Y steps that stay a limit. */
const scenarioLead = /^\s*(?:[-*]\s*)?(?:GIVEN|WHEN|THEN|AND|BUT|DADO|CUANDO|ENTONCES|Y)\b/i;
const earlierAdmissionId = /\b(?:FR|NFR|REQ)-\d+\b/i;
const anyId = /\b(?:FR|NFR|REQ|R|RF|RNF)-\d+\b/gi;
const admissibleFamily = /^(?:FR|NFR|REQ|RF|RNF)-/i;
const crossReference = /^(?:see|ver|refer|cf\.)(?![\p{L}\p{N}])/iu;

/** Whether the 0.1.36 line rule admits the first line of a unit of a spec document in full scope (H52c, H171b). */
export function earlierAdmits(text: string): boolean {
  if (earlierScenario.test(text)) return hasModal(text);
  return earlierAdmissionId.test(text) || hasModal(text) || spanishDefinition(text) !== undefined;
}
/** The text of a unit read for Rule A's third condition: IDs and the leading list, checkbox, bold and punctuation markup removed. */
const bodyOf = (text: string) => text.replace(anyId, ' ').replace(/^\s*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?/, '').replace(/^[\s*_`:—–-]+/u, '');

const at = (e: Evidence) => `${e.path}:${e.line}`;
export interface Population { root: string; repository: string; sha: string; feature: string; lineage: string; admitted: JudgedUnit[]; acceptance: JudgedUnit[]; prose: JudgedUnit[] }
export type JudgedUnit = Evidence & { end: number; id?: string; idSource: BlockUnit['idSource']; kind: 'item' | 'paragraph'; predicted?: 'requirement' | 'acceptance' | 'other' };
const active = (docs: Doc[]) => docs.filter(d => !d.archived);
const specUnits = (docs: Doc[]) => active(docs).filter(d => d.role === 'spec' && lineScope(d.path) === 'all').flatMap(doc =>
  blockUnits(doc.content).filter((u): u is BlockUnit & { kind: 'item' | 'paragraph' } => u.kind !== 'table-row').map(unit => ({ doc, unit })));
const judged = ({ doc, unit }: ReturnType<typeof specUnits>[number]): JudgedUnit => ({
  path: doc.path, line: unit.start, text: firstLine(unit).slice(0, 300), end: unit.end, ...(unit.id ? { id: unit.id } : {}), idSource: unit.idSource, kind: unit.kind,
});
const firstLine = (unit: BlockUnit) => unit.text.split('\n')[0];

/**
 * Rule A as the judge reads it: the items and paragraphs of active spec documents in full scope that the 0.1.36 rule does not
 * admit, that are no scenario step (nor an AND, BUT or Y step), whose identity is an FR, NFR, REQ, RF or RNF ID or that sit under
 * an OpenSpec `Requirement:` heading, that are no question and no cross-reference, and have a word of three letters.
 */
export function admittedUnits(docs: Doc[]): JudgedUnit[] {
  return specUnits(docs).filter(({ unit }) => {
    const first = firstLine(unit);
    if (earlierAdmits(first) || scenarioLead.test(first)) return false;
    if (!(unit.underRequirementHeading || (unit.id !== undefined && admissibleFamily.test(unit.id)))) return false;
    const body = bodyOf(unit.text);
    return /\p{L}{3,}/u.test(body) && !/[?¿]/.test(unit.text) && !crossReference.test(body);
  }).map(judged);
}
/** Scenario steps without a modal: acceptance since H52c-a (a line-level tag, shown with its enclosing block). */
export function acceptanceUnits(docs: Doc[]): JudgedUnit[] {
  return specUnits(docs).filter(({ unit }) => earlierScenario.test(firstLine(unit)) && !hasModal(firstLine(unit))).map(judged);
}
/**
 * The prose units: every item and paragraph of the active spec documents in full scope with a word of three letters, with the kind the
 * candidate gives it (`requirement` when the 0.1.36 rule or Rule A admits it, `acceptance` for a scenario step without a modal, `other`).
 * The recall sample is uniform over all of them, as the power arithmetic of H52d-1 row 8 needs (the requirements it finds are the recall population).
 */
export function proseUnits(docs: Doc[]): JudgedUnit[] {
  const admitted = new Set(admittedUnits(docs).map(at));
  return specUnits(docs).flatMap(entry => {
    const unit = judged(entry), first = firstLine(entry.unit);
    if (!/\p{L}{3,}/u.test(entry.unit.text)) return [];
    const predicted = admitted.has(at(unit)) || earlierAdmits(first) ? 'requirement' as const : earlierScenario.test(first) ? 'acceptance' as const : 'other' as const;
    return [{ ...unit, predicted }];
  });
}

// ---- Judge -----------------------------------------------------------------------------------------------------
const CHANGEABLE = new Set(['E1.2', 'E1.4', 'E2.1', 'I1.2', 'I2.2', 'P2.1', 'C1.1', 'C1.2']);
const ADDABLE = new Set(['E1.2.unbounded-wording', 'E1.3.pronoun-subject', 'E2.1.compound-obligation']);
const whole = (f: Finding) => JSON.stringify({ ...f, id: undefined });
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

/** Statuses a ratio practice can take when lines are added to its requirement set: E1.2 and E2.1. */
const RATIO_MOVES: Record<Status, Status[]> = {
  unknown: ['unknown', 'missing', 'partial', 'supported'], supported: ['supported', 'partial'], missing: ['missing', 'partial'], partial: ['partial'], not_applicable: ['not_applicable'],
};
/** I1.2 and I2.2: every unit Rule A adds is identified by its parent or heading, so identification can only improve its share. */
const IDENTIFICATION: Record<Status, Status> = { unknown: 'supported', supported: 'supported', partial: 'partial', missing: 'partial', not_applicable: 'not_applicable' };

/** Violations of the H52d predictions for one feature; empty when the change is as predicted. */
export function judge(before: Assessment, after: Assessment, docs: Doc[]): string[] {
  // `summary.reachable` (#125) is disclosure only, so it is not compared.
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => ({ ...rest, summary: { ...rest.summary, reachable: undefined } });
  const admitted = admittedUnits(docs);
  if (!admitted.length) return same(strip(before), strip(after)) ? [] : ['assessment changed in a feature without an admitted block unit'];
  const violations: string[] = [];
  const bad = (message: string) => violations.push(message);
  if (!same([before.practices.map(p => p.id), before.dimensions.map(d => d.id)], [after.practices.map(p => p.id), after.dimensions.map(d => d.id)])) return ['practice or dimension set changed'];
  for (const key of ['schemaVersion', 'rubricVersion', 'name', 'artifacts', 'decisions'] as const) if (!same(before[key], after[key])) bad(`${key} changed`);

  const byPath = new Map(active(docs).map(d => [d.path, d]));
  const admittedAt = new Set(admitted.map(at));
  const isAdmitted = (e: Evidence) => admittedAt.has(at(e));

  // Findings: the codes that read a requirement line are added only on admitted units; no finding of identification or reference
  // changes (a block unit is identified by its parent or heading, defines nothing and resolves nothing); every other finding is identical.
  const of = (a: Assessment, code: string) => a.findings.filter(f => f.code === code);
  const codes = new Set([...before.findings, ...after.findings].map(f => f.code));
  for (const code of codes) {
    const added = difference(of(after, code), of(before, code), whole), removed = difference(of(before, code), of(after, code), whole);
    if (!added.length && !removed.length) continue;
    if (!ADDABLE.has(code)) { bad(`${code} changed`); continue; }
    if (removed.length) bad(`${code} finding removed`);
    for (const f of added) if (!isAdmitted(f.evidence[0])) bad(`${code} added on a line the rule does not admit: ${at(f.evidence[0])}`);
  }

  // Traceability: identical, entry by entry.
  const traceKey = (t: Assessment['traceability'][number]) => JSON.stringify([t.from, t.to, t.resolved, t.evidence.line]);
  if (!same(before.traceability.map(traceKey), after.traceability.map(traceKey))) bad('the traceability entries changed');

  // Practices.
  const [pb, pa] = [new Map(before.practices.map(p => [p.id, p])), new Map(after.practices.map(p => [p.id, p]))];
  for (const [id, was] of pb) if (!CHANGEABLE.has(id) && !same(was, pa.get(id))) bad(`${id} changed`);
  const newItems = (id: string, test: (item: Evidence) => boolean) => {
    const known = new Set(pb.get(id)!.evidence.map(at));
    for (const item of pa.get(id)!.evidence) if (!known.has(at(item)) && !test(item)) bad(`${id} evidence ${at(item)} is not predicted`);
  };
  for (const id of ['I1.2', 'I2.2']) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    if (now.status !== IDENTIFICATION[was.status]) bad(`${id} ${was.status}->${now.status}, expected ${IDENTIFICATION[was.status]}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    newItems(id, isAdmitted);
  }
  {
    // E1.4 reads a modal on each spec requirement line; an admitted unit's first line has none (the E1.4 drift).
    const [was, now] = [pb.get('E1.4')!, pa.get('E1.4')!];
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
    // Actor context comes from lines that are no requirement: admitting units can remove it (partial->missing) or give a first requirement (missing->partial).
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    if (['unknown', 'not_applicable'].includes(was.status) ? now.status !== was.status : !['missing', 'partial', 'supported'].includes(now.status)) bad(`${id} ${was.status}->${now.status}`);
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
    const score = !rows.length || evaluated.length !== rows.length ? null : scoreUnder(after.rubricVersion, rows.map(p => p.status));
    const was = before.dimensions.find(x => x.id === d.id)!;
    if (d.score !== score || d.evaluated !== evaluated.length || d.applicable !== rows.length || d.title !== was.title || d.category !== was.category) bad(`dimension ${d.id}`);
  }
  const counted = (status: Status) => after.practices.filter(p => p.status === status).length;
  const s = after.summary;
  const total = after.dimensions.every(d => d.score !== null) ? totalUnder(after.rubricVersion, after.dimensions.map(d => d.score ?? 0)) : null;
  if (s.supported !== counted('supported') || s.partial !== counted('partial') || s.missing !== counted('missing') || s.unknown !== counted('unknown') ||
    s.notApplicable !== counted('not_applicable') || s.maximum !== before.summary.maximum || s.score !== total || s.assessedDimensions !== after.dimensions.filter(d => d.score !== null).length) bad('summary');
  return violations;
}

/**
 * The units Rule A admits that an engine does not read as requirement lines. A probe appends a vague word to the first line of each
 * unit and the engine reports it as E1.2 `unbounded-wording` exactly where the line is a requirement line (prediction 3 reads the
 * same finding): the candidate must report every judged unit, the baseline none.
 */
export async function unreadUnits(engine: { analyze: (set: { name: string; artifacts: Artifact[] }) => Promise<Assessment> }, artifacts: Artifact[], units: JudgedUnit[]): Promise<JudgedUnit[]> {
  if (!units.length) return [];
  const marked = new Set(units.map(at));
  const probed = artifacts.map(a => ({ ...a, content: a.content.split(/\r?\n/).map((text, i) => marked.has(`${a.path}:${i + 1}`) ? `${text} easily` : text).join('\n') }));
  const read = new Set((await engine.analyze({ name: 'probe', artifacts: probed })).findings.filter(f => f.code === 'E1.2.unbounded-wording').map(f => at(f.evidence[0])));
  return units.filter(u => !read.has(at(u)));
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, lineageOf, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h52d-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, units: { type: 'boolean', default: false }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || (mode === 'scan' && values.roots && values.out))) {
    throw new Error('Use: h52d-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--units]');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h52d-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = {
    roots: 0, features: 0, withAdmitted: 0, changed: 0, admittedUnits: 0, acceptanceUnits: 0, proseUnits: 0,
    transitions: {} as Record<string, number>, findingsAdded: {} as Record<string, number>, findingsRemoved: {} as Record<string, number>,
    /** Features where P2.1 or C1.1 went partial->missing (the budget of the Error budgets table, at most 2% of the features of the earlier roots). */
    actorContextLost: 0,
  };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const unread: { root: string; feature: string; units: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  const skippedLarge: { root: string; path: string }[] = [];
  const populations: Population[] = [];
  const bump = (table: Record<string, number>, key: string, n = 1) => { table[key] = (table[key] ?? 0) + n; };
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const found = judge(before, after, set.artifacts);
    if (found.length) violations.push({ root, feature, violations: found });
    const admitted = admittedUnits(set.artifacts);
    if (values.units) {
      const lineageDocs = new Map(set.artifacts.map(a => [a.path, a]));
      const prose = proseUnits(set.artifacts), acceptance = acceptanceUnits(set.artifacts);
      totals.acceptanceUnits += acceptance.length;
      totals.proseUnits += prose.length;
      // One population row per lineage of the feature (a spec path names its lineage).
      for (const path of new Set([...admitted, ...prose, ...acceptance].map(u => u.path))) {
        const artifact = lineageDocs.get(path)!;
        populations.push({ root, repository: repo, sha, feature, lineage: `${repo}|${lineageOf(path, artifact.framework, artifact.featureId)}`,
          admitted: admitted.filter(u => u.path === path), acceptance: acceptance.filter(u => u.path === path), prose: prose.filter(u => u.path === path) });
      }
    }
    if (!admitted.length) return;
    totals.withAdmitted++;
    totals.admittedUnits += admitted.length;
    // The engines must read the units the judge found, and the baseline none of them.
    const notRead = await unreadUnits(arms.candidate, set.artifacts, admitted);
    if (notRead.length) unread.push({ root, feature, units: notRead.map(at) });
    const alreadyRead = admitted.length - (await unreadUnits(arms.baseline, set.artifacts, admitted)).length;
    if (alreadyRead) violations.push({ root, feature, violations: [`${alreadyRead} judged unit(s) are already read by the baseline`] });
    const added = difference(after.findings, before.findings, whole), removed = difference(before.findings, after.findings, whole);
    for (const f of added) bump(totals.findingsAdded, f.code);
    for (const f of removed) bump(totals.findingsRemoved, f.code);
    let moved = added.length > 0 || removed.length > 0;
    let lost = false;
    for (const p of before.practices) {
      const next = after.practices.find(q => q.id === p.id)!.status;
      if (p.status !== next) { moved = true; bump(totals.transitions, `${p.id} ${p.status}->${next}`); }
      if (['P2.1', 'C1.1'].includes(p.id) && p.status === 'partial' && next === 'missing') lost = true;
    }
    if (lost) totals.actorContextLost++;
    if (moved) totals.changed++;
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
    if (roots.some(root => root.restricted)) throw new Error('The H52d scan takes public roots only.');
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
    await writeFile(join(values.out!, 'h52d-scan.json'), JSON.stringify({ kind: 'h52d-scan', ...identity, totals, violations, unread, overLimit, skippedLarge }, null, 2) + '\n', { mode: 0o600 });
    if (values.units) await writeFile(join(values.out!, 'h52d-units.json'), JSON.stringify({ kind: 'h52d-units', ...identity, populations }) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h52d-${mode}`, ...identity, totals, violations, unread, overLimit, skippedLarge }, null, 2));
  if (skippedLarge.length) console.error(`${skippedLarge.length} Markdown file(s) over 1 MB were not read (listed in the output).`);
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  if (unread.length) console.error(`${unread.length} feature(s) have a judged unit the candidate does not read.`);
  // A run that judged nothing, a scan that admits nothing, or one engine compared with itself proves nothing: it fails.
  if (!totals.features) console.error('No feature was judged.');
  if (mode === 'scan' && !totals.withAdmitted) console.error('No feature has an admitted block unit: the predictions were not exercised.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || unread.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || (mode === 'scan' && !totals.withAdmitted) || sameEngine) process.exitCode = 1;
}
