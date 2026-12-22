import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { analyze, classifyArtifact } from '../src/core.js';
import type { Assessment } from '../src/core.js';
import { render } from '../src/core/i18n.js';
import { loadEngine } from '../scripts/precision/engines.js';
import { check, judgeH366a, leadingUnrecognizedId, predictC13, scopeUnrecognized } from '../scripts/precision/h366a-judge.js';

// Amendment H366a-2 (docs/precision-h366a.md): H366a on the head of #425 that reads a recognized family behind a namespace as recognized
// (Amendment H366-3), and the judge itself pinned. The frozen twins stay in tests/precision-h366a.test.ts, unchanged.
const kiro = '.kiro/specs/001-summary/';
const selection = (name: string, files: Record<string, string>) => ({ name, artifacts: Object.entries(files).map(([path, text]) => classifyArtifact(kiro + path, text)) });
const c13 = (a: Assessment) => a.practices.find(p => p.id === 'C1.3')!;
const en = '## Requirements\n- REQ-1: The system MUST display the summary.\n- VPC-REQ-02: The consumer, once connected,\n  MUST revalidate the summary.\n';
const es = '## Requisitos\n- RF-001: El sistema DEBE mostrar el resumen.\n- SRS-RF-002: El servicio, una vez conectado,\n  DEBE guardar registros.\n';
const citesEn = '- [ ] T1: Display and revalidate (REQ-1, VPC-REQ-02).\n', citesEs = '- [ ] T1: Mostrar y guardar (RF-001, SRS-RF-002).\n';

// [name, requirements.md, tasks.md, C1.3 status, reason code, params]
const twins: [string, string, string, string, string, Record<string, unknown>][] = [
  ['namespaced-wrapped-en', en, citesEn, 'supported', 'reason.check-satisfied', {}],
  ['namespaced-wrapped-es', es, citesEs, 'supported', 'reason.check-satisfied', {}],
  // With a wrapped unrecognized ID beside it, only that one is named.
  ['namespaced-and-unrecognized-en', en + '- PERF-1: The summary, once requested,\n  MUST render in two seconds.\n', citesEn, 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'PERF-1' }],
  ['namespaced-and-unrecognized-es', es + '- PERF-1: El resumen, una vez solicitado,\n  DEBE mostrarse en dos segundos.\n', citesEs, 'partial', 'reason.unrecognized-requirements', { count: 1, ids: 'PERF-1' }],
];
for (const [name, requirements, tasks, status, code, params] of twins) {
  test(`H366a-2 twin ${name}: C1.3 ${status} with ${code}`, async () => {
    const p = c13(await analyze(selection(name, { 'requirements.md': requirements, 'tasks.md': tasks })));
    assert.deepEqual([p.status, p.reasonCode, p.reasonParams], [status, code, params]);
  });
}

test('the judge reads a namespaced recognized ID as recognized, as the engine does', () => {
  for (const [text, want] of [['- VPC-REQ-01: a', undefined], ['- **SRS-RF-02:** a', undefined], ['- SPEC-12-FR-3.1: a', undefined], ['- FR-AUTH-001: a', 'FR-AUTH-001'], ['- REQ-A-R2-1: a', 'REQ-A-R2-1'],
    ['- VPC-REQ-01-A-2: a', 'VPC-REQ-01-A-2'],
    ['- XREQ-1: a', 'XREQ-1']] as const) assert.equal(leadingUnrecognizedId(text), want, text);
});

test('the judge accepts the predicted moves and rejects every other change', async () => {
  const engine = await loadEngine(fileURLToPath(new URL('..', import.meta.url)));
  const scope = selection('wrapped', { 'requirements.md': twins[2][1], 'design.md': '# Plan\n\n## Architecture\nThe API stores the summary.\n', 'tasks.md': citesEn });
  const after = await analyze(scope);
  assert.deepEqual(scopeUnrecognized(engine, scope), ['PERF-1']);
  assert.deepEqual(scopeUnrecognized(engine, scope, false), [], 'H366 alone does not read the wrapped requirement');
  // The baseline's reading: C1.3 `supported`, with the higher C1 score and total that go with it.
  const before = structuredClone(after);
  Object.assign(c13(before), { status: 'supported', reasonCode: 'reason.check-satisfied', reasonParams: {}, reason: render('en', 'reason.check-satisfied') });
  const [score, total] = [after.dimensions.find(d => d.id === 'C1')!.score, after.summary.score];
  assert.ok(score !== null && total !== null, 'the scope is scored');
  before.dimensions.find(d => d.id === 'C1')!.score = score + 0.3;
  before.summary.score = total + 0.3;
  const predicted = predictC13(engine, scope, before);
  assert.deepEqual(predicted, { 'C1.3': 'partial' });
  assert.deepEqual(check.judge!(engine, scope, before, after, predicted), []);
  const changed = (change: (a: Assessment) => void) => { const a = structuredClone(after); change(a); return a; };
  const violates = (rule: string, a: Assessment, b = before) => assert.ok(judgeH366a(engine, scope, b, a, predicted).some(v => v.startsWith(rule)), rule);
  violates('P2', before); // the candidate that did not move
  violates('P2', changed(a => { c13(a).reasonParams = { count: 2, ids: 'PERF-1' }; }));
  violates('P2', changed(a => { c13(a).reasonCode = 'reason.signals-found'; }));
  violates('P2', changed(a => { c13(a).reason = render('en', 'reason.signals-found'); }));
  violates('P1', changed(a => { a.practices.find(p => p.id === 'E1.1')!.status = 'supported'; }));
  violates('P1', changed(a => { c13(a).evidence = []; }));
  violates('P1', changed(a => { a.findings = [{ ...a.findings[0], id: 'x' }]; }));
  violates('P3', changed(a => { a.dimensions.find(d => d.id === 'C1')!.score = 0.1; }));
  violates('P3', changed(a => { a.summary.partial += 1; }));
  violates('P3', changed(a => { a.summary.notApplicable += 1; }));
  violates('P1', changed(a => { a.rubricVersion = 'x'; }));
  violates('P1', changed(a => { (a as { schemaVersion: string }).schemaVersion = 'x'; }));
  // J0: a baseline that names an ID the reader does not see on the leading line alone.
  violates('J0', after, after);
});
