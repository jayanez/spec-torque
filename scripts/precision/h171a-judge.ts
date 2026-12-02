/**
 * H171a (#171) judge, frozen with docs/precision-h171a.md before the candidate: whether a candidate assessment differs
 * from B171 only as predictions 2 and 3 allow. It reads the documents itself (RF/RNF tokens, defining positions, spec
 * names, requirement headings), independently of the engine rule it measures, and derives the identification statuses
 * from the finding counts of the two assessments.
 *
 *   h171a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] [--fixture fixtures/precision/h171a-pairs.json]
 *   h171a-judge.ts scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> [--allow-over-limit]
 *   h171a-judge.ts power --baseline <ref> --roots <roots.json>
 *
 * `scan` writes `<out>/h171a-scan.json`: totals (including the modal-less measurement of prediction 5), the violations,
 * the features over the 500-document limit (listed, never dropped) and, for every changed feature, the lines that
 * carry an RF/RNF token (`detail`, read by h171a-packet.ts). `power` runs before the candidate exists, with the baseline
 * only, and prints counts, no text. A violation, a run that judged nothing or a comparison of an engine with itself
 * fails the run.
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

// ---- Readers ---------------------------------------------------------------------------------------------------
const spanishToken = () => /\b(?:RF|RNF)-\d+\b/gi;
const hasToken = (text: string) => spanishToken().test(text);
const fenceRun = /^\s*(?:```|~~~)/;
const thematic = /^\s*(?:[-*_=][ \t]*){3,}$/;
const removal = /(?<!\p{L})(?:removed|deprecated|superseded|withdrawn|obsolete|(?:eliminad|obsolet|retirad|reemplazad)[oa]s?)(?!\p{L})/iu;
const level = (text: string) => /^\s*(#{1,6})[ \t]/.exec(text)?.[1].length;
const linesOf = (doc: Doc) => doc.content.split(/\r?\n/);
const active = (docs: Doc[]) => docs.filter(d => !d.archived);
const specs = (docs: Doc[]) => active(docs).filter(d => d.role === 'spec');

/** Lines outside fenced blocks, with their 1-based numbers. */
function* unfenced(doc: Doc): Generator<{ text: string; line: number }> {
  let fenced = false;
  const lines = linesOf(doc);
  for (let i = 0; i < lines.length; i++) {
    if (fenceRun.test(lines[i])) { fenced = !fenced; continue; }
    if (!fenced) yield { text: lines[i], line: i + 1 };
  }
}

/** Upper-cased RF/RNF IDs on any line of the spec documents, whatever the line's shape (prediction 3, rule R3). */
export const namedInSpecs = (docs: Doc[]) => new Set(specs(docs).flatMap(d => linesOf(d).flatMap(t => t.match(spanishToken())?.map(m => m.toUpperCase()) ?? [])));
/** Whether the spec documents name any RF/RNF ID (the family gate of rule R4). */
export const specUsesFamily = (docs: Doc[]) => namedInSpecs(docs).size > 0;
/** The documents of each feature (the engine resolves, gates and counts definitions per feature). */
const featuresOf = (docs: Doc[]) => { const by = new Map<string, Doc[]>(); for (const d of active(docs)) by.set(d.featureId, [...by.get(d.featureId) ?? [], d]); return by; };
/** Whether any active document carries an RF/RNF token (prediction 2). */
export const anyToken = (docs: Doc[]) => active(docs).some(d => hasToken(d.content));

const definingPrefix = String.raw`^\s*(?:#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|\x60)?[ \t]*`;
/** Count of defining-position lines per upper-cased RF/RNF ID in the spec documents (outside fences). */
export function definingCounts(docs: Doc[]): Map<string, number> {
  const counts = new Map<string, number>();
  const pattern = new RegExp(definingPrefix + String.raw`((?:RF|RNF)-\d+)(?!\.\d)\b`, 'i');
  for (const doc of specs(docs)) for (const { text } of unfenced(doc)) {
    const id = pattern.exec(text)?.[1]?.toUpperCase();
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** Requirement headings (H52-1) of the spec documents under one grammar: the defining families and the ID families counted. */
export function headingCount(docs: Doc[], defining: string, counted: string): number {
  const head = new RegExp(String.raw`^\s*#{1,6}[ \t]+(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|\x60)?[ \t]*(?:${defining})-\d+(?!\.\d)\b`, 'i');
  const any = new RegExp(String.raw`\b(?:${counted})-\d+\b`, 'gi');
  let found = 0;
  for (const doc of specs(docs)) {
    if (lineScope(doc.path) !== 'all') continue;
    const lines = linesOf(doc);
    let fenced = false;
    const kind = lines.map(text => {
      if (fenceRun.test(text)) { fenced = !fenced; return 'content'; }
      if (fenced) return 'content';
      if (level(text)) return 'heading';
      return text.trim() && !thematic.test(text) ? 'content' : 'blank';
    });
    lines.forEach((text, i) => {
      if (kind[i] !== 'heading' || !head.test(text) || (text.match(any) ?? []).length !== 1 || removal.test(text)) return;
      for (let j = i + 1; j < lines.length; j++) {
        if (kind[j] === 'heading' && level(lines[j])! <= level(text)!) return;
        if (kind[j] === 'content') { found++; return; }
      }
    });
  }
  return found;
}
const headingsBefore = (docs: Doc[]) => headingCount(docs, 'FR|NFR|REQ', 'FR|NFR|REQ|R');
const headingsAfter = (docs: Doc[]) => headingCount(docs, 'FR|NFR|REQ|RF|RNF', 'FR|NFR|REQ|R|RF|RNF');

const blockStart = /^\s*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d+[.)])(?:[ \t]|$)|\||>|<|```|~~~)/;
const closedBlock = /^\s*(?:#{1,6}(?:[ \t]|$)|\||>|<|```|~~~)/;
const definingToken = new RegExp(definingPrefix + String.raw`(?:RF|RNF)-\d+(?!\.\d)\b`, 'i');
/**
 * Prediction 3a: whether an RF/RNF ID identifies the 1-based `line` of a spec document: the line carries a token, or the
 * item or paragraph it continues starts with an RF/RNF ID in defining position, or the nearest heading above it does.
 */
export function identifiedByToken(lines: string[], line: number): boolean {
  if (hasToken(lines[line - 1] ?? '')) return true;
  let i = line - 1;
  while (i > 0 && lines[i].trim() && !blockStart.test(lines[i]) && lines[i - 1].trim() && !closedBlock.test(lines[i - 1]) && !fenceRun.test(lines[i - 1])) i--;
  if (definingToken.test(lines[i]) && !/^\s*\|/.test(lines[i])) return true;
  for (let j = line - 2; j >= 0; j--) if (level(lines[j])) return definingToken.test(lines[j]);
  return false;
}

// ---- Judge -----------------------------------------------------------------------------------------------------
const CHANGEABLE = new Set(['I1.2', 'I2.2', 'P2.3', 'I2.3', 'C1.3', 'C2.3']);
const TRACE_ROLES: Record<string, string[]> = { 'I2.3': ['plan', 'tasks'], 'C1.3': ['tasks'], 'C2.3': ['tasks'] };
const credit = (s: Status) => s === 'supported' ? 1 : s === 'partial' ? 0.5 : 0;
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

/** The statuses I1.2 and I2.2 may have, from the finding counts of the two assessments and the heading units (prediction 3). */
function identificationStatuses(before: Assessment, after: Assessment, docs: Doc[], id: string): Set<Status> {
  const was = before.practices.find(p => p.id === id)!.status;
  const count = (a: Assessment, code: string) => a.findings.filter(f => f.code === code).length;
  const [mB, mA] = [count(before, 'I1.2.missing-identifier'), count(after, 'I1.2.missing-identifier')];
  const unique = count(after, 'I1.2.duplicate-identifier') === 0;
  const [hB, hA] = [headingsBefore(docs), headingsAfter(docs)];
  // A heading that mentions a second ID is no unit any more (rare): the statuses must still be coherent with the counts.
  if (hA < hB) return new Set<Status>(mA === 0 && unique ? ['supported', 'unknown'] : ['missing', 'partial']);
  // Requirement lines S: none when the status was unknown; some when lines are unidentified; otherwise either.
  const ambiguous = was !== 'unknown' && mB === 0 && hB > 0;
  const possible = was === 'unknown' ? [0] : ambiguous ? [0, 1] : [1];
  const out = new Set<Status>();
  for (const s of possible) {
    const units = s + hA;
    const improved = was === 'partial' || was === 'supported' || mA < mB || hA > hB || (was === 'unknown' && hA > 0);
    out.add(!units ? 'unknown' : mA === 0 && unique ? 'supported' : improved ? 'partial' : 'missing');
  }
  return out;
}

/** Violations of H171a predictions 2 and 3 for one feature; empty when the change is as predicted. */
export function judge(before: Assessment, after: Assessment, docs: Doc[]): string[] {
  // `summary.reachable` (#125) is disclosure only, so it is not compared.
  const strip = ({ engineVersion: _v, id: _i, createdAt: _c, ...rest }: Assessment) => ({ ...rest, summary: { ...rest.summary, reachable: undefined } });
  if (!anyToken(docs)) return same(strip(before), strip(after)) ? [] : ['assessment changed in a feature without an RF/RNF token'];
  const violations: string[] = [];
  const bad = (message: string) => violations.push(message);
  if (!same([before.practices.map(p => p.id), before.dimensions.map(d => d.id)], [after.practices.map(p => p.id), after.dimensions.map(d => d.id)])) return ['practice or dimension set changed'];
  for (const key of ['schemaVersion', 'rubricVersion', 'name', 'artifacts', 'decisions'] as const) if (!same(before[key], after[key])) bad(`${key} changed`);

  const byPath = new Map(active(docs).map(d => [d.path, d]));
  const features = featuresOf(docs);
  const [named, family, defining] = ['named', 'family', 'defining'].map(() => new Map<string, any>());
  for (const [feature, parts] of features) { named.set(feature, namedInSpecs(parts)); family.set(feature, specUsesFamily(parts)); defining.set(feature, definingCounts(parts)); }
  const featureOf = (path: string) => byPath.get(path)?.featureId ?? '';
  const lineAt = (path: string, line: number) => (byPath.get(path) ? linesOf(byPath.get(path)!)[line - 1] : undefined) ?? '';
  const roleOf = (path: string) => byPath.get(path)?.role;
  const isSpanish = (id: unknown) => /^RN?F-\d+$/i.test(String(id));

  // Findings.
  const rest = (a: Assessment) => a.findings.filter(f => !['I1.2.missing-identifier', 'I1.2.duplicate-identifier', 'I2.3.undefined-reference', 'I2.3.opposite-obligations'].includes(f.code));
  if (difference(rest(before), rest(after), whole).length || difference(rest(after), rest(before), whole).length) bad('a finding outside the predicted classes changed');
  const of = (a: Assessment, code: string) => a.findings.filter(f => f.code === code);
  const diff = (code: string) => ({ added: difference(of(after, code), of(before, code), whole), removed: difference(of(before, code), of(after, code), whole) });
  const missing = diff('I1.2.missing-identifier');
  if (missing.added.length) bad('missing-identifier finding added');
  for (const f of missing.removed) {
    const { path, line } = f.evidence[0];
    const doc = byPath.get(path);
    if (doc?.role !== 'spec' || !identifiedByToken(linesOf(doc), line)) bad(`missing-identifier removed on a line no RF/RNF ID identifies: ${path}:${line}`);
  }
  const duplicate = diff('I1.2.duplicate-identifier');
  if (duplicate.removed.length) bad('duplicate-identifier finding removed');
  for (const f of duplicate.added) if (!isSpanish(f.params.id) || (defining.get(featureOf(f.evidence[0].path))?.get(String(f.params.id).toUpperCase()) ?? 0) < 2) bad(`duplicate-identifier added without two defining lines: ${f.params.id}`);
  const undefinedRef = diff('I2.3.undefined-reference');
  if (undefinedRef.removed.length) bad('undefined-reference finding removed');
  for (const f of undefinedRef.added) {
    const { path, line } = f.evidence[0];
    const id = String(f.params.id).toUpperCase();
    if (!isSpanish(id)) bad(`undefined-reference added for a non-RF ID ${id}`);
    else if (!['plan', 'tasks'].includes(roleOf(path) ?? '') || !lineAt(path, line).toUpperCase().includes(id)) bad(`undefined-reference ${id} not on a plan or tasks line at ${path}:${line}`);
    else if (!family.get(featureOf(path))) bad(`undefined-reference ${id} in a feature whose spec uses no RF/RNF ID`);
    else if (named.get(featureOf(path))?.has(id)) bad(`undefined-reference ${id} although a spec line names it`);
  }
  const opposite = diff('I2.3.opposite-obligations');
  for (const f of [...opposite.added, ...opposite.removed]) {
    const { path, line } = f.evidence[0];
    const other = f.params as { path?: string; line?: number };
    // A token on either line, or between them when both are in one document (a chain of opposite lines retargets the previous one).
    const between = other.path === path ? linesOf(byPath.get(path)!).slice(Math.min(line, Number(other.line)) - 1, Math.max(line, Number(other.line))) : [lineAt(path, line), lineAt(String(other.path), Number(other.line))];
    if (!between.some(hasToken)) bad(`opposite-obligations changed without an RF/RNF token on either line or between them (${path}:${line})`);
  }

  // Traceability: the baseline's entries stay; the added ones are RF/RNF references of plan and tasks lines, resolved as rule R3 says.
  const trace = (a: Assessment) => a.traceability;
  const traceKey = (t: Assessment['traceability'][number]) => JSON.stringify([t.from, t.to, t.evidence.line, t.resolved]);
  if (difference(trace(before), trace(after), traceKey).length) bad('a baseline traceability entry changed or left');
  const addedTrace = difference(trace(after), trace(before), traceKey);
  for (const t of addedTrace) {
    const feature = featureOf(t.from), names = named.get(feature)?.has(t.to.toUpperCase());
    if (!isSpanish(t.to) || !['plan', 'tasks'].includes(roleOf(t.from) ?? '') || !family.get(feature)) bad(`traceability entry added outside the family gate: ${t.from} ${t.to}`);
    else if (t.resolved !== names) bad(`traceability entry ${t.to} resolved=${t.resolved} but the spec ${names ? 'names' : 'does not name'} it`);
  }
  if (addedTrace.filter(t => !t.resolved).length < undefinedRef.added.length) bad('an undefined-reference finding has no unresolved traceability entry');

  // Practices.
  const [pb, pa] = [new Map(before.practices.map(p => [p.id, p])), new Map(after.practices.map(p => [p.id, p]))];
  for (const [id, was] of pb) if (!CHANGEABLE.has(id) && !same(was, pa.get(id))) bad(`${id} changed`);
  const newItems = (id: string, test: (item: Evidence) => boolean) => {
    const was = pb.get(id)!, now = pa.get(id)!;
    const known = new Set(was.evidence.map(e => `${e.path}:${e.line}`));
    for (const item of now.evidence) if (!known.has(`${item.path}:${item.line}`) && !test(item)) bad(`${id} evidence ${item.path}:${item.line} is not predicted`);
    if (headingsAfter(docs) >= headingsBefore(docs) && now.evidence.length < 4 && was.evidence.some(e => !now.evidence.some(n => n.path === e.path && n.line === e.line))) bad(`${id} lost evidence`);
  };
  for (const id of ['I1.2', 'I2.2']) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    if (!identificationStatuses(before, after, docs, id).has(now.status)) bad(`${id} ${was.status}->${now.status}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    newItems(id, e => hasToken(lineAt(e.path, e.line)));
  }
  if (!same(pa.get('I1.2')!.status, pa.get('I2.2')!.status)) bad('I1.2 and I2.2 differ');
  {
    const [was, now] = [pb.get('P2.3')!, pa.get('P2.3')!];
    if (now.status !== was.status && !(was.status === 'missing' && now.status === 'partial')) bad(`P2.3 ${was.status}->${now.status}`);
    if (now.status === 'partial' && was.status === 'missing' && !now.evidence.some(e => /RNF-\d+/i.test(lineAt(e.path, e.line)))) bad('P2.3 moved without an RNF-n line');
    if (!reasonOk(was, now)) bad('P2.3 reason');
    newItems('P2.3', e => /RNF-\d+/i.test(lineAt(e.path, e.line)));
  }
  for (const [id, roles] of Object.entries(TRACE_ROLES)) {
    const [was, now] = [pb.get(id)!, pa.get(id)!];
    const gains = addedTrace.some(t => roles.includes(roleOf(t.from) ?? '') && lineScope(t.from) !== 'validation');
    const expected: Status = ['unknown', 'not_applicable'].includes(was.status) ? was.status : was.status === 'partial' || gains ? 'partial' : was.status;
    if (now.status !== expected) bad(`${id} ${was.status}->${now.status}, expected ${expected}`);
    if (!reasonOk(was, now)) bad(`${id} reason`);
    newItems(id, e => hasToken(lineAt(e.path, e.line)) && roles.includes(roleOf(e.path) ?? ''));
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

// ---- Measurements (prediction 5, gate 4 detail) -----------------------------------------------------------------
const modal = /(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|SHOULD|MAY|DEBERÍAN|DEBERÍA|DEBERÁN|DEBERÁ|DEBEN|DEBE|PUEDEN|PUEDE)(?![\p{L}\p{N}\p{M}_])/iu;
/** Spec lines with an RF/RNF token, outside fences, split by whether they carry a modal (the engine's admission cue for them). */
export function modalLessCounts(docs: Doc[]) {
  const counts = { specLines: 0, withModal: 0, modalLess: 0, modalLessDefining: 0, modalLessTableRow: 0 };
  for (const doc of specs(docs)) for (const { text } of unfenced(doc)) {
    if (!hasToken(text) || /^\s*#/.test(text)) continue;
    counts.specLines++;
    if (modal.test(text.normalize('NFC'))) { counts.withModal++; continue; }
    counts.modalLess++;
    if (definingToken.test(text)) counts.modalLessDefining++;
    if (/^\s*\|/.test(text)) counts.modalLessTableRow++;
  }
  return counts;
}
export type TokenLine = Evidence & { role: string; stratum: 'spec' | 'trace' };
/** Lines with an RF/RNF token outside fences, in spec documents (`spec`) and in plan and tasks documents (`trace`). */
export function tokenLines(docs: Doc[]): TokenLine[] {
  return active(docs).flatMap(doc => {
    const stratum = doc.role === 'spec' ? 'spec' as const : ['plan', 'tasks'].includes(doc.role) ? 'trace' as const : undefined;
    return stratum ? [...unfenced(doc)].filter(l => hasToken(l.text)).map(l => ({ path: doc.path, line: l.line, text: l.text.slice(0, 300), role: doc.role, stratum })) : [];
  });
}

// Compared as real paths: a symbolic link, a space or a non-ASCII character in the path must not skip the run.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { z } = await import('zod');
  const { archiveEngine, commit, repository } = await import('./engines.js');
  const { classifyAll, rootSchema, snapshot } = await import('./sources.js');
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    baseline: { type: 'string' }, candidate: { type: 'string', default: 'HEAD' }, fixture: { type: 'string', default: 'fixtures/precision/h171a-pairs.json' },
    roots: { type: 'string' }, out: { type: 'string' }, 'allow-over-limit': { type: 'boolean', default: false },
  } });
  const mode = positionals[0] ?? (values.roots ? 'scan' : 'synthetic');
  if (!values.baseline || !(mode === 'synthetic' || ((mode === 'scan' || mode === 'power') && values.roots && (values.out || mode === 'power')))) {
    throw new Error('Use: h171a-judge.ts [synthetic] --baseline <ref> [--candidate <ref>] | scan --baseline <ref> [--candidate <ref>] --roots <roots.json> --out <dir> | power --baseline <ref> --roots <roots.json>');
  }
  const temp = await mkdtemp(join(tmpdir(), 'spectorque-h171a-'));
  process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
  if (mode === 'power') {
    // The pre-candidate power check: distinct RF/RNF line texts outside fences in the documents of features with a spec.
    const engine = await archiveEngine(commit(values.baseline), join(temp, 'b'));
    const roots = rootSchema.parse(JSON.parse(await readFile(values.roots!, 'utf8')));
    const perRoot: Record<string, number> = {};
    const all = { spec: new Set<string>(), trace: new Set<string>() };
    for (const root of roots) {
      const artifacts = classifyAll(engine, snapshot(root).files);
      const withSpec = new Set(artifacts.filter(a => !a.archived && a.role === 'spec').map(a => a.featureId));
      const lines = tokenLines(artifacts.filter(a => withSpec.has(a.featureId)));
      perRoot[root.id] = new Set(lines.map(l => l.text.trim())).size;
      for (const l of lines) all[l.stratum].add(l.text.trim());
    }
    console.log(JSON.stringify({ kind: 'h171a-power', baseline: commit(values.baseline), engine: engine.ENGINE_VERSION, roots: roots.length, perRoot, distinctTokenLines: { spec: all.spec.size, trace: all.trace.size } }, null, 2));
    process.exit(0);
  }
  const revisions = { baseline: commit(values.baseline), candidate: commit(values.candidate!) };
  const arms = { baseline: await archiveEngine(revisions.baseline, join(temp, 'b')), candidate: await archiveEngine(revisions.candidate, join(temp, 'c')) };
  const identity = { revisions, engines: { baseline: arms.baseline.ENGINE_VERSION, candidate: arms.candidate.ENGINE_VERSION } };
  const totals = {
    roots: 0, features: 0, withTokens: 0, changed: 0, specLines: 0, withModal: 0, modalLess: 0, modalLessDefining: 0, modalLessTableRow: 0,
    transitions: {} as Record<string, number>, findingsAdded: {} as Record<string, number>, findingsRemoved: {} as Record<string, number>, traceAdded: 0, traceUnresolvedAdded: 0,
  };
  const violations: { root: string; feature: string; violations: string[] }[] = [];
  const overLimit: { root: string; feature: string }[] = [];
  const skippedLarge: { root: string; path: string }[] = [];
  const detail: { root: string; repository: string; sha: string; feature: string; tokenLines: TokenLine[] }[] = [];
  const bump = (table: Record<string, number>, key: string, n = 1) => { table[key] = (table[key] ?? 0) + n; };
  const compare = async (root: string, repo: string, sha: string, feature: string, set: { name: string; artifacts: Artifact[] }) => {
    if (set.artifacts.length > 500 || set.artifacts.some(a => a.content.length > 1_000_000)) { overLimit.push({ root, feature }); return; }
    totals.features++;
    const [before, after] = [await arms.baseline.analyze(set), await arms.candidate.analyze(set)];
    const found = judge(before, after, set.artifacts);
    if (found.length) violations.push({ root, feature, violations: found });
    if (!anyToken(set.artifacts)) return;
    totals.withTokens++;
    const modalLess = modalLessCounts(set.artifacts);
    for (const [k, n] of Object.entries(modalLess)) (totals as Record<string, any>)[k] += n;
    const left = new Map<string, number>();
    for (const f of before.findings) left.set(whole(f), (left.get(whole(f)) ?? 0) + 1);
    const added = after.findings.filter(f => { const n = left.get(whole(f)) ?? 0; if (n) { left.set(whole(f), n - 1); return false; } return true; });
    for (const f of added) bump(totals.findingsAdded, f.code);
    for (const f of difference(before.findings, after.findings, whole)) bump(totals.findingsRemoved, f.code);
    const addedTrace = difference(after.traceability, before.traceability, t => JSON.stringify([t.from, t.to, t.evidence.line, t.resolved]));
    totals.traceAdded += addedTrace.length;
    totals.traceUnresolvedAdded += addedTrace.filter(t => !t.resolved).length;
    let moved = added.length > 0 || addedTrace.length > 0 || before.findings.length !== after.findings.length;
    for (const p of before.practices) {
      const next = after.practices.find(q => q.id === p.id)!.status;
      if (p.status !== next) { moved = true; bump(totals.transitions, `${p.id} ${p.status}->${next}`); }
    }
    if (moved) { totals.changed++; detail.push({ root, repository: repo, sha, feature, tokenLines: tokenLines(set.artifacts) }); }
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
    if (roots.some(root => root.restricted)) throw new Error('The H171 scan takes public roots only.');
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
    await writeFile(join(values.out!, 'h171a-scan.json'), JSON.stringify({ kind: 'h171a-scan', ...identity, totals, violations, overLimit, skippedLarge, detail }, null, 2) + '\n', { mode: 0o600 });
  }
  console.log(JSON.stringify({ kind: `h171a-${mode}`, ...identity, totals, violations, overLimit, skippedLarge }, null, 2));
  if (skippedLarge.length) console.error(`${skippedLarge.length} Markdown file(s) over 1 MB were not read (listed in the output).`);
  if (overLimit.length) console.error(`${overLimit.length} feature(s) over the analysis limit were not judged.`);
  // A run that judged nothing, or compared one engine with itself, proves nothing: it fails instead of passing.
  if (!totals.features) console.error('No feature was judged.');
  // A scan in which no feature carries a token exercises none of the predictions (wrong roots, English-only repositories).
  if (mode === 'scan' && !totals.withTokens) console.error('No feature carries an RF/RNF token: predictions 2 and 3 were not exercised.');
  const sameEngine = identity.revisions.baseline === identity.revisions.candidate || identity.engines.baseline === identity.engines.candidate;
  if (sameEngine) console.error('The baseline and the candidate are the same engine.');
  if (violations.length || (overLimit.length && !values['allow-over-limit']) || !totals.features || (mode === 'scan' && !totals.withTokens) || sameEngine) process.exitCode = 1;
}
