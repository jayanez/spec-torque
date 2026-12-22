import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { analyze, classifyArtifact } from '../src/core.js';
import type { Assessment } from '../src/core.js';
import { render } from '../src/core/i18n.js';
import { loadEngine } from '../scripts/precision/engines.js';
import { summarize } from '../scripts/precision/h217.js';
import { check, judgeC13, predictC13, scopeUnrecognized, unrecognizedIds } from '../scripts/precision/h366-judge.js';

// Amendment H366-3 (docs/precision-h366.md, after the independent review of 171901b): a recognized family behind a hyphen-joined
// namespace (`VPC-REQ-01`, `SRS-RF-01`, H9 and H171a) is in a recognized family, as R1 reads it, so it no longer counts as an
// unrecognized ID; and the frozen judge itself is pinned. The twins of b93aba4 stay in tests/precision-h366.test.ts, unchanged.
const kiro = '.kiro/specs/001-summary/';
const selection = (name: string, files: Record<string, string>) => ({ name, artifacts: Object.entries(files).map(([path, text]) => classifyArtifact(kiro + path, text)) });
const c13 = (a: Assessment) => a.practices.find(p => p.id === 'C1.3')!;

// [name, requirements.md, tasks.md, C1.3 status, reason code, params]
const twins: [string, string, string, string, string, Record<string, unknown>][] = [
  ['namespaced-cited-en', '## Requirements\n- REQ-1: The system MUST display the summary.\n- **VPC-REQ-02:** The consumer MUST revalidate the summary.\n',
    '- [ ] T1: Display (REQ-1).\n- [ ] T2: Revalidate (VPC-REQ-02).\n', 'supported', 'reason.check-satisfied', {}],
  ['namespaced-cited-es', '## Requisitos\n- RF-001: El sistema DEBE mostrar el resumen.\n- SRS-RF-002: El servicio DEBE guardar registros.\n',
    '- [ ] T1: Mostrar (RF-001).\n- [ ] T2: Guardar (SRS-RF-002).\n', 'supported', 'reason.check-satisfied', {}],
  // With an unrecognized ID beside it, only that one is named.
  ['namespaced-and-unrecognized-en', '## Requirements\n- REQ-1: The system MUST display the summary.\n- VPC-REQ-02: The consumer MUST revalidate it.\n- PERF-1: The summary MUST render in two seconds.\n',
    '- [ ] T1: Display (REQ-1, VPC-REQ-02).\n', 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'PERF-1' }],
  ['namespaced-and-unrecognized-es', '## Requisitos\n- RF-001: El sistema DEBE mostrar el resumen.\n- SRS-RF-002: El servicio DEBE guardar registros.\n- PERF-1: El resumen DEBE mostrarse en dos segundos.\n',
    '- [ ] T1: Mostrar (RF-001, SRS-RF-002).\n', 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'PERF-1' }],
  // Recorded limit: a namespaced requirement is no C1.3 unit (H217a defines none), so an uncited one is read as on B366.
  ['namespaced-uncited-en', '## Requirements\n- REQ-1: The system MUST display the summary.\n- VPC-REQ-02: The consumer MUST revalidate it.\n',
    '- [ ] T1: Display (REQ-1).\n', 'supported', 'reason.check-satisfied', {}],
  // A family name followed by a group is not a namespace: `FR-AUTH-001` is no recognized ID, and it still blocks.
  ['grouped-en', '## Requirements\n- FR-001: The system MUST display the summary.\n- FR-AUTH-001: The system MUST lock the account.\n',
    '- [ ] T1: Display (FR-001, FR-AUTH-001).\n', 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'FR-AUTH-001' }],
  // The namespace pattern is anchored at the end of the token: a suffix after the family number is no recognized form, though
  // references.ts reads `REQ-01` in it (recorded shape, second independent review).
  ['namespaced-suffixed-en', '## Requirements\n- REQ-1: The system MUST display the summary.\n- VPC-REQ-01-A-2: The system MUST save the summary.\n',
    '- [ ] T1: Display (REQ-1).\n- [ ] T2: Save (VPC-REQ-01-A-2).\n', 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'VPC-REQ-01-A-2' }],
];

for (const [name, requirements, tasks, status, code, params] of twins) {
  test(`H366-3 twin ${name}: C1.3 ${status} with ${code}`, async () => {
    const p = c13(await analyze(selection(name, { 'requirements.md': requirements, 'tasks.md': tasks })));
    assert.deepEqual([p.status, p.reasonCode, p.reasonParams], [status, code, params]);
  });
}

test('the judge reads a namespaced recognized ID as recognized, as the engine does', () => {
  const lines = ['- VPC-REQ-01: It MUST revalidate.', '- **SRS-RF-02:** El servicio DEBE guardar.', '- SPEC-12-FR-3: It MUST link.', '- FR-AUTH-001: It MUST lock.', '- PERF-1: It MUST be fast.',
    '- VPC-REQ-01-A-2: It MUST save.'];
  assert.deepEqual(unrecognizedIds(lines.join('\n')), ['FR-AUTH-001', 'PERF-1', 'VPC-REQ-01-A-2']);
});

// ---- The judge's rules -------------------------------------------------------------------------------------------------
test('the judge accepts the predicted move and rejects every other change', async () => {
  const engine = await loadEngine(fileURLToPath(new URL('..', import.meta.url)));
  const scope = selection('mixed', {
    'requirements.md': '## Requirements\n- [ ] REQ-1: The system MUST display the summary.\n- [ ] PERF-1: The summary MUST render in two seconds.\n- [ ] SEC-1: The system MUST check access.\n',
    'tasks.md': '- [ ] TASK-1: Display the summary (REQ-1).\n' });
  const after = await analyze(scope);
  assert.deepEqual(scopeUnrecognized(engine, scope), ['PERF-1', 'SEC-1']);
  // The baseline's reading: C1.3 `supported` with the check's reason, and a higher C1 score and total than the candidate's.
  const before = structuredClone(after);
  Object.assign(c13(before), { status: 'supported', reasonCode: 'reason.check-satisfied', reasonParams: {}, reason: render('en', 'reason.check-satisfied') });
  before.dimensions.find(d => d.id === 'C1')!.score = 2.7; before.summary.score = (after.summary.score ?? 0) + 0.4;
  const predicted = predictC13(engine, scope, before);
  assert.deepEqual(predicted, { 'C1.3': 'partial' });
  assert.deepEqual(judgeC13(engine, scope, before, after, predicted), []);
  assert.deepEqual(check.judge!(engine, scope, before, after, predicted), [], 'the check routes to judgeC13');
  const violates = (changed: Assessment, rule: string) => assert.ok(judgeC13(engine, scope, before, changed, predicted).some(v => v.startsWith(rule)), rule);
  const wrongCount = structuredClone(after); c13(wrongCount).reasonParams = { count: 1, ids: 'PERF-1' }; violates(wrongCount, 'P2');
  const wrongCode = structuredClone(after); c13(wrongCode).reasonCode = 'reason.signals-found'; violates(wrongCode, 'P2');
  assert.ok(check.judge!(engine, scope, before, wrongCode, predicted).some(v => v.startsWith('P2: C1.3 reason')), 'the check judges with judgeC13');
  assert.ok(judgeC13(engine, scope, before, after, { 'C1.3': 'supported' }).some(v => v.startsWith('P2: C1.3 partial (predicted supported')), 'the status is judged against the prediction');
  const wrongText = structuredClone(after); c13(wrongText).reason = render('en', 'reason.signals-found'); violates(wrongText, 'P2');
  const moved = structuredClone(after); moved.practices.find(p => p.id === 'E1.1')!.status = 'supported'; violates(moved, 'P1');
  const scored = structuredClone(after); scored.dimensions.find(d => d.id === 'C1')!.score = 0.1; violates(scored, 'P3');
  // Where C1.3 stays `supported`, stray params or text are a violation (judgeScope's P1 compared them).
  const keptWrong = (change: Partial<Assessment['practices'][number]>) => {
    const kept = structuredClone(before); Object.assign(c13(kept), change);
    return judgeC13(engine, scope, before, kept, { 'C1.3': 'supported' }).some(v => v.startsWith('P2: C1.3 reason'));
  };
  assert.ok(keptWrong({ reasonParams: { count: 2 } }), 'params');
  assert.ok(keptWrong({ reasonCode: 'reason.signals-found' }), 'code');
  assert.ok(keptWrong({ reason: render('en', 'reason.signals-found') }), 'text');
});

test('the judge keeps a baseline reason where no unrecognized ID exists', async () => {
  const engine = await loadEngine(fileURLToPath(new URL('..', import.meta.url)));
  const scope = selection('uncited', {
    'requirements.md': '## Requirements\n- [ ] REQ-1: The system MUST display the summary.\n- [ ] REQ-2: The system MUST export the summary.\n',
    'tasks.md': '- [ ] TASK-1: Display the summary (REQ-1).\n' });
  const after = await analyze(scope);
  assert.deepEqual([c13(after).status, c13(after).reasonCode], ['partial', 'reason.signals-found']);
  const predicted = predictC13(engine, scope, after);
  assert.deepEqual(judgeC13(engine, scope, after, after, predicted), []);
  const changed = structuredClone(after); c13(changed).reasonCode = 'reason.unrecognized-requirements';
  assert.ok(judgeC13(engine, scope, after, changed, predicted).some(v => v.startsWith('P2: C1.3 reason')));
});

test('the judge predicts at most five IDs in the reason', async () => {
  const engine = await loadEngine(fileURLToPath(new URL('..', import.meta.url)));
  const requirements = ['## Requirements', '- [ ] REQ-1: The system MUST display the summary.', ...[1, 2, 3, 4, 5, 6].map(n => `- [ ] PERF-${n}: The summary MUST render in ${n} seconds.`)].join('\n');
  const scope = selection('six', { 'requirements.md': requirements + '\n', 'tasks.md': '- [ ] TASK-1: Display the summary (REQ-1).\n' });
  const after = await analyze(scope);
  assert.deepEqual(c13(after).reasonParams, { count: 6, ids: 'PERF-1, PERF-2, PERF-3, PERF-4, PERF-5' });
  const before = structuredClone(after);
  Object.assign(c13(before), { status: 'supported', reasonCode: 'reason.check-satisfied', reasonParams: {}, reason: render('en', 'reason.check-satisfied') });
  assert.deepEqual(judgeC13(engine, scope, before, after, predictC13(engine, scope, before)), []);
});

test('summarize counts lowered totals', () => {
  const r = (scope: string, before: number | null, after: number | null) => ({ scope, before, after, changed: before === after ? [] : ['C1.3 supported→partial'], violations: [] });
  const s = summarize([r('a', 7.3, 6.9), r('e', 6, 5.6), r('b', 5, 5), r('c', null, 4), r('d', 4, 4.2)]);
  assert.equal(s.totalsLowered, 2); assert.equal(s.totalsRaised, 1); assert.equal(s.totalsFromNone, 1);
});
