import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Artifact, Assessment, Finding } from '../src/core.js';
import { budgeted, judge, otherSpec, rangeCitations, rangesIn } from '../scripts/precision/h173a-judge.js';

// H173a (#173): ID ranges cited by plan and tasks lines resolve every ID they cover (docs/precision-h173a.md). Frozen before
// the candidate with the B173a pin: on B173a (develop 9c91591, engine 0.1.29) the H173a expectations run only with SPECTORQUE_H173A_TESTS=1
// (and fail there); from the candidate on they are always on, and the B173a pin runs with SPECTORQUE_H173A_BASELINE=1 on a
// B173a engine. H173a stopped at gate 1 (docs/precision-h173a.md, Amendment H173a-3): the expectations now run only on request.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; files: Record<string, string[]>;
  expected: Record<string, string>; findings: string[]; traceability: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h173a-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const onBaseline = (ENGINE_VERSION as string) === '0.1.29';
const artifactsOf = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => classifyArtifact(path, lines.join('\n') + '\n'));
const run = async (twin: Twin) => {
  const a = await analyze({ name: twin.id, artifacts: artifactsOf(twin) });
  return {
    status: Object.fromEntries(Object.keys(twin.expected).map(id => [id, a.practices.find(p => p.id === id)?.status])),
    findings: a.findings.map(f => `${f.practiceId}|${f.evidence[0]?.path}|${f.evidence[0]?.line}`).sort(),
    traceability: a.traceability.map(t => `${t.to}|${t.resolved}`),
  };
};
const meets = async (twin: Twin) => {
  const { status, findings, traceability } = await run(twin);
  return isDeepStrictEqual(status, twin.expected) && isDeepStrictEqual(findings, [...twin.findings].sort()) && isDeepStrictEqual(traceability, twin.traceability);
};

test('H173a twins have unique IDs and an EN/ES twin of the same construct; targets are unmet and the others met on B173a', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(cases.length, 36);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
    assert.equal(entry.baseline, entry.construct === 'target' ? 'unmet' : 'met', entry.id);
  }
  const text = (id: string) => Object.values(cases.find(c => c.id === id)!.files).flat().join('\n');
  assert.match(text('bare-en-dash-es'), /RF-001–004/u);
  assert.match(text('hyphen-prefixed-en'), /FR-001-FR-003/u);
  assert.match(text('word-es'), /RF-001 a RF-003/u);
  // H173's failure: the range qualified by another specification removes the endpoint's undefined-reference error.
  assert.match(text('other-spec-en'), /SPEC-002 FR-001-FR-003/u);
  assert.deepEqual(cases.find(c => c.id === 'other-spec-en')!.findings, []);
  assert.match(text('underscore-es'), /x_RF-001-RF-003/u);
});

test('B173a meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H173A_BASELINE === '1' || onBaseline ? false : 'the B173a pin: set SPECTORQUE_H173A_BASELINE=1 on a B173a engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin), twin.baseline === 'met', twin.id);
});

test('every H173a twin meets its expected statuses, complete findings and traceability', { skip: process.env.SPECTORQUE_H173A_TESTS === '1' ? false : 'H173a stopped: its expectations run only with SPECTORQUE_H173A_TESTS=1 (they fail on every engine without the reverted candidate)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

// ---- The judge's readers ------------------------------------------------------------------------------------------
test('the judge reads an expandable range by its own grammar, at word boundaries', () => {
  const read = (text: string) => rangesIn(text).map(r => r.ids.join(','));
  assert.deepEqual(read('Implement REQ-001–004.'), ['REQ-001,REQ-002,REQ-003,REQ-004']);
  assert.deepEqual(read('FR-001-FR-003 and fr-7..fr-9'), ['FR-001,FR-002,FR-003', 'FR-7,FR-8,FR-9']);
  assert.deepEqual(read('Cubre RF-001 a RF-003 y RNF-01 to RNF-02.'), ['RF-001,RF-002,RF-003', 'RNF-01,RNF-02']);
  assert.deepEqual(read('FR-008 to FR-12'), ['FR-008,FR-009,FR-010,FR-011,FR-12']);
  assert.equal(read('FR-001 to FR-200')[0].split(',').length, 200, '199 apart is within the cap');
  for (const text of ['FR-003-FR-001', 'FR-001-FR-201', 'FR-001–04', 'FR-001 to 3 nodes', 'FR-001 to NFR-003', 'VPC-FR-001 to VPC-FR-003', 'FR-001 and FR-003',
    'FR-001-003', 'SC-001 to SC-003', 'FR-001 to FR-001', 'x_FR-001-FR-003', 'FR-001-FR-003_x', 'FR-001..FR-003.5', 'FR-1.2 to FR-3']) {
    assert.deepEqual(read(text), [], text);
  }
});

test('the judge applies the 200-ID budget per line, in line order, and counts the ranges it cuts', () => {
  const { ranges, cut } = budgeted('FR-1-FR-150 FR-200-FR-260 FR-300-FR-349 FR-400-FR-401');
  assert.deepEqual(ranges.map(r => r.ids.length), [150, 50]);
  assert.equal(cut, 2);
  assert.equal(budgeted('FR-1-FR-100 FR-101-FR-200').cut, 0, 'exactly 200 IDs fit');
});

test('the judge reads another specification right before a range, not its own', () => {
  assert.equal(otherSpec('T001 SPEC-002 ', 'specs/001-demo'), true);
  assert.equal(otherSpec('T001 SPEC-2: ', 'specs/001-demo'), true);
  assert.equal(otherSpec('T001 SPEC-001 ', 'specs/001-demo'), false);
  assert.equal(otherSpec('T001 implement ', 'specs/001-demo'), false);
  assert.equal(otherSpec('SPEC-002 then more text ', 'specs/001-demo'), false);
});

const doc = (path: string, role: Artifact['role'], content: string, archived = false) => ({ path, role, content, archived, featureId: path.replace(/\/[^/]+$/, '') });

test('the judge reads range citations from plan and tasks lines of active documents only, CRLF included', () => {
  const docs = [doc('specs/001-a/spec.md', 'spec', '- FR-001 to FR-003: The system MUST log.\n'), doc('specs/001-a/tasks.md', 'tasks', '# Tasks\r\n\r\n- [ ] T001 FR-001-FR-002\r\n'),
    doc('specs/001-a/plan.md', 'plan', 'Covers REQ-1–3.\n'), doc('specs/001-b/tasks.md', 'tasks', 'FR-001 to FR-009\n', true)];
  assert.deepEqual(rangeCitations(docs).map(c => `${c.path}:${c.line}:${c.ids.join(',')}`), ['specs/001-a/tasks.md:3:FR-001,FR-002', 'specs/001-a/plan.md:1:REQ-1,REQ-2,REQ-3']);
});

// ---- The judge's checks: every allowance and every violation ---------------------------------------------------------
const SPEC = 'specs/001-demo/spec.md', TASKS = 'specs/001-demo/tasks.md';
type Line = { path: string; line: number; text: string };
const assess = (docs: ReturnType<typeof doc>[]) => analyze({ name: 'x', artifacts: docs.map(d => classifyArtifact(d.path, d.content)) });
const finding = (line: Line, id: string, extra: Partial<Finding> = {}): Finding => ({ id: 'f', practiceId: 'I2.3', dimension: 'I2', severity: 'error',
  code: 'I2.3.undefined-reference', params: { id }, message: '', suggestion: '', source: 'rule', evidence: [line], ...extra });
const traceOf = (line: Line, to: string, resolved: boolean) => ({ from: line.path, to, evidence: line, resolved });
const tasksLine = (text: string, line = 3): Line => ({ path: TASKS, line, text });
/** The B173a reading, whatever engine runs the test: only the IDs written are cited, so FR-002 appears nowhere. */
const writtenOnly = (a: Assessment) => {
  a.traceability = a.traceability.filter(t => t.to !== 'FR-002');
  a.findings = a.findings.filter(f => f.params.id !== 'FR-002');
  return a;
};

/** A feature whose spec defines FR-001 and FR-003 and whose tasks cite `cite` on line 3 and, on line 4, the undefined FR-009. */
async function fixture(cite: string) {
  const docs = [doc(SPEC, 'spec', '# Demo\n\n- FR-001: The system MUST log.\n- FR-003: The system MUST export.\n'), doc(TASKS, 'tasks', `# Tasks\n\n- [ ] T001 ${cite}\n- [ ] T002 Implement FR-009.\n`)];
  return { docs, before: writtenOnly(await assess(docs)), line: tasksLine(`- [ ] T001 ${cite}`) };
}

test('the judge accepts the predicted change: added covered entries, their undefined-reference errors, and nothing else', async () => {
  const { docs, before, line } = await fixture('Implement FR-001 to FR-003.');
  assert.ok(before.findings.some(f => f.params.id === 'FR-009'), 'the baseline has a real finding');
  const after = structuredClone(before);
  after.traceability.splice(1, 0, traceOf(line, 'FR-002', false));
  after.findings.push(finding(line, 'FR-002'));
  assert.deepEqual(judge(before, before, docs), []);
  assert.deepEqual(judge(before, after, docs), []);
  // Volatile fields and the reachable total are not compared.
  const volatile = structuredClone(after);
  Object.assign(volatile, { engineVersion: '9.9.9', id: 'other', createdAt: 'now', summary: { ...volatile.summary, reachable: 1 } });
  assert.deepEqual(judge(before, volatile, docs), []);
  // An added unresolved entry without its error passes the judge: a SPEC-<n> range gives none (the twins pin the errors).
  const silent = structuredClone(before);
  silent.traceability.splice(1, 0, traceOf(line, 'FR-002', false));
  assert.deepEqual(judge(before, silent, docs), []);
  // A lower-case range is read upper-cased on both sides.
  const lower = await fixture('Implement fr-001 to fr-003.');
  const lowerAfter = structuredClone(lower.before);
  lowerAfter.traceability.splice(1, 0, traceOf(lower.line, 'FR-002', false));
  lowerAfter.findings.push(finding(lower.line, 'FR-002'));
  assert.deepEqual(judge(lower.before, lowerAfter, lower.docs), []);
});

test('the judge rejects traceability changes the predictions do not allow', async () => {
  const { docs, before, line } = await fixture('Implement FR-001 to FR-003.');
  const msg = (after: Assessment) => judge(before, after, docs).join('|');
  const added = (to: string, at = line) => { const a = structuredClone(before); a.traceability.splice(1, 0, traceOf(at, to, false)); return a; };
  assert.match(msg(added('FR-004')), /FR-004 added .* which no range there covers/);
  assert.match(msg(added('FR-002', tasksLine('- [ ] T002 Implement FR-009.', 4))), /FR-002 added .* which no range there covers/);
  const flipped = structuredClone(before); flipped.traceability[0].resolved = !flipped.traceability[0].resolved;
  assert.match(msg(flipped), /removed or changed/);
  const popped = structuredClone(before); popped.traceability.pop();
  assert.match(msg(popped), /removed or changed/);
  const middle = structuredClone(before); middle.traceability.splice(1, 1);
  assert.match(msg(middle), /removed or changed/);
  const swapped = structuredClone(before); swapped.traceability.reverse();
  assert.match(msg(swapped), /removed or changed/);
  // A range in a spec document or an archived tasks document covers nothing.
  const elsewhere = [doc(SPEC, 'spec', '# Demo\n\n- FR-001 to FR-003: The system MUST log.\n'), doc(TASKS, 'tasks', '# Tasks\n\n- [ ] T001 Implement FR-001 and FR-003.\n')];
  const e = await assess(elsewhere), eAfter = structuredClone(e);
  eAfter.traceability.push(traceOf(tasksLine('- [ ] T001 Implement FR-001 and FR-003.'), 'FR-002', false));
  assert.match(judge(e, eAfter, elsewhere).join('|'), /without a range citation/);
  assert.match(judge(e, eAfter, [...elsewhere, doc('specs/001-demo/old-tasks.md', 'tasks', 'FR-001 to FR-003\n', true)]).join('|'), /without a range citation/);
});

test('the judge rejects findings the predictions do not allow', async () => {
  const { docs, before, line } = await fixture('Implement FR-001 to FR-003.');
  const msg = (after: Assessment) => judge(before, after, docs).join('|');
  const withEntry = () => { const a = structuredClone(before); a.traceability.splice(1, 0, traceOf(line, 'FR-002', false)); return a; };
  const other = withEntry(); other.findings.push(finding(line, 'FR-002', { code: 'E1.2.unbounded-wording', practiceId: 'E1.2', severity: 'warning' }));
  assert.match(msg(other), /E1\.2\.unbounded-wording added/);
  const warning = withEntry(); warning.findings.push(finding(line, 'FR-002', { severity: 'warning' }));
  assert.match(msg(warning), /I2\.3\.undefined-reference added/);
  const resolved = withEntry(); resolved.traceability[1].resolved = true; resolved.findings.push(finding(line, 'FR-002'));
  assert.match(msg(resolved), /without an added unresolved entry/);
  const twice = withEntry(); twice.findings.push(finding(line, 'FR-002'), finding(line, 'FR-002'));
  assert.match(msg(twice), /without an added unresolved entry/);
  const bare = withEntry(); bare.findings.push({ ...finding(line, 'FR-002'), evidence: [] });
  assert.match(msg(bare), /added without evidence/);
  // Removing the baseline's real finding (FR-009, line 4, no range there) is a violation; so is changing it.
  const removed = structuredClone(before); removed.findings = removed.findings.filter(f => f.params.id !== 'FR-009');
  assert.match(msg(removed), /I2\.3\.undefined-reference removed at specs\/001-demo\/tasks\.md:4/);
  const edited = structuredClone(before); edited.findings.find(f => f.params.id === 'FR-009')!.message = 'changed';
  assert.match(msg(edited), /removed/);
  const duplicated = structuredClone(before); duplicated.findings.push(structuredClone(duplicated.findings.find(f => f.params.id === 'FR-009')!));
  const lessOne = structuredClone(duplicated); lessOne.findings.pop();
  assert.match(judge(duplicated, lessOne, docs).join('|'), /removed/);
});

/** A feature whose tasks line 3 cites `cite` and whose spec defines only FR-001, read as B173a reads it, with FR-003 undefined on line 3. */
async function qualified(cite: string) {
  const docs = [doc(SPEC, 'spec', '# Demo\n\n- FR-001: The system MUST log.\n'), doc(TASKS, 'tasks', `# Tasks\n\n- [ ] T001 Implement ${cite}.\n- [ ] T002 Implement FR-003.\n`)];
  const line = tasksLine(`- [ ] T001 Implement ${cite}.`);
  const before = writtenOnly(await assess(docs));
  if (!before.findings.some(f => f.evidence[0].line === 3 && f.params.id === 'FR-003')) before.findings.push(finding(line, 'FR-003'));
  /** The candidate's reading: FR-002 added on line 3, and FR-003's error on line 3 removed. */
  const candidate = (from: Assessment = before) => {
    const a = structuredClone(from);
    a.traceability.splice(1, 0, traceOf(line, 'FR-002', false));
    const at = a.findings.findIndex(f => f.evidence[0].line === 3 && f.params.id === 'FR-003' && f.code === 'I2.3.undefined-reference');
    a.findings.splice(at, 1);
    return a;
  };
  return { docs, line, before, candidate };
}

test('the judge allows removing an undefined-reference error only for an ID inside a range qualified by another specification', async () => {
  const { docs, line, before, candidate } = await qualified('SPEC-002 FR-001-FR-003');
  assert.deepEqual(judge(before, candidate(), docs), []);
  // The same ID removed on another line (no range there) is a violation.
  const otherLine = candidate(); otherLine.findings = otherLine.findings.filter(f => f.evidence[0].line !== 4);
  assert.match(judge(before, otherLine, docs).join('|'), /removed at specs\/001-demo\/tasks\.md:4/);
  // An ID outside the qualified range, a second removal of the same ID and another code removed there are violations.
  for (const extra of [finding(line, 'FR-004'), finding(line, 'FR-003'), finding(line, 'FR-003', { code: 'E1.2.unbounded-wording', practiceId: 'E1.2', severity: 'warning' })]) {
    const was = structuredClone(before); was.findings.push(extra);
    const now = structuredClone(candidate());
    assert.match(judge(was, now, docs).join('|'), /removed at specs\/001-demo\/tasks\.md:3/, `${extra.code} ${extra.params.id}`);
  }
  // Own specification, no qualifier, or a qualifier that does not stand right before the range: not allowed.
  for (const cite of ['SPEC-001 FR-001-FR-003', 'FR-001-FR-003', 'SPEC-002 and then FR-001-FR-003', 'FR-001-FR-003 in SPEC-002']) {
    const q = await qualified(cite);
    assert.match(judge(q.before, q.candidate(), q.docs).join('|'), /I2\.3\.undefined-reference removed at specs\/001-demo\/tasks\.md:3/, cite);
  }
});

test('the judge rejects any other change to the assessment, a new field included', async () => {
  const { docs, before } = await fixture('Implement FR-001 to FR-003.');
  const msg = (after: Assessment) => judge(before, after, docs).join('|');
  const practice = structuredClone(before); practice.practices.find(p => p.id === 'I2.3')!.status = 'missing';
  assert.match(msg(practice), /practices changed/);
  const summary = structuredClone(before); summary.summary.partial++;
  assert.match(msg(summary), /summary changed/);
  const dimension = structuredClone(before); dimension.dimensions[0].evaluated++;
  assert.match(msg(dimension), /dimensions changed/);
  const field = Object.assign(structuredClone(before), { extra: ['x'] });
  assert.match(msg(field), /extra changed/);
  // A feature without a range citation must be identical, findings included.
  const plain = [docs[0], doc(TASKS, 'tasks', '- [ ] T001 Implement FR-009.\n')];
  const p = await assess(plain), q = structuredClone(p);
  q.findings = [];
  assert.match(judge(p, q, plain).join('|'), /without a range citation/);
});

// ---- The packet's refusals ---------------------------------------------------------------------------------------
test('the packet refuses a scan that is not a passing H173a scan, and a root the roots file does not hold', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'h173a-packet-'));
  const roots = join(dir, 'roots.json');
  writeFileSync(roots, JSON.stringify([{ id: 'r1', repository: 'github.com/a/b', path: dir, ref: 'HEAD', restricted: false }]));
  const scan = (body: object) => { const file = join(dir, `scan-${Math.random()}.json`); writeFileSync(file, JSON.stringify(body)); return file; };
  const good = { kind: 'h173a-scan', revisions: { baseline: 'a', candidate: 'b' }, violations: [], detail: [] };
  const fails = (file: string) => {
    try { execFileSync(process.execPath, ['--import', 'tsx', 'scripts/precision/h173a-packet.ts', '--detail', file, '--roots', roots, '--out', join(dir, 'out'), '--allow-short'], { stdio: 'pipe' }); return ''; }
    catch (error) { return String((error as { stderr: Buffer }).stderr); }
  };
  assert.match(fails(scan({ ...good, kind: 'h173-scan' })), /h173a-scan/);
  assert.match(fails(scan({ ...good, violations: [{ feature: 'x' }] })), /violations/);
  assert.match(fails(scan({ ...good, revisions: { baseline: 'a', candidate: 'a' } })), /one engine with itself/);
  assert.match(fails(scan({ ...good, detail: [{ root: 'r2', repository: 'github.com/a/b', sha: 'x', feature: 'f', citations: [] }] })), /r2 is not in/);
  assert.match(fails(scan({ ...good, detail: [{ root: 'r1', repository: 'github.com/c/d', sha: 'x', feature: 'f', citations: [] }] })), /is github\.com\/c\/d, not github\.com\/a\/b/);
  assert.match(fails(scan(good)), /No range citation/);
});

test('Amendment H173a-2: a defined-outside-scope warning stands for an undefined-reference error, both added and removed', async () => {
  const { docs, before, line } = await fixture('Implement FR-001 to FR-003.');
  const outside = (extra: Partial<Finding> = {}) => finding(line, 'FR-002', { code: 'I2.3.defined-outside-scope', severity: 'warning', params: { id: 'FR-002', path: 'specs/002-other/spec.md', line: 3 }, ...extra });
  const after = structuredClone(before);
  after.traceability.splice(1, 0, traceOf(line, 'FR-002', false));
  after.findings.push(outside());
  assert.deepEqual(judge(before, after, docs), []);
  const error = structuredClone(after); error.findings[error.findings.length - 1] = outside({ severity: 'error' });
  assert.match(judge(before, error, docs).join('|'), /defined-outside-scope added/);
  // The qualified range's removal covers the warning too, and a removed warning elsewhere is a violation.
  const q = await qualified('SPEC-002 FR-001-FR-003');
  const was = structuredClone(q.before);
  const at3 = was.findings.find(f => f.evidence[0].line === 3 && f.params.id === 'FR-003')!;
  Object.assign(at3, { code: 'I2.3.defined-outside-scope', severity: 'warning', params: { id: 'FR-003', path: 'specs/002-other/spec.md', line: 4 } });
  const now = structuredClone(was);
  now.traceability.splice(1, 0, traceOf(q.line, 'FR-002', false));
  now.findings = now.findings.filter(f => f !== now.findings.find(g => g.evidence[0].line === 3 && g.params.id === 'FR-003'));
  assert.deepEqual(judge(was, now, q.docs), []);
  const elsewhere = structuredClone(now); elsewhere.findings = elsewhere.findings.filter(f => f.evidence[0].line !== 4);
  assert.match(judge(was, elsewhere, q.docs).join('|'), /removed at specs\/001-demo\/tasks\.md:4/);
});
