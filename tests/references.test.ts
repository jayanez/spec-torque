import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact } from '../src/core.js';
import { idRanges, rangePattern } from '../src/core/references.js';

// H173a (#173): the range grammar shared by the change report and the analysis (docs/precision-h173a.md).
const analysisRanges = rangePattern('(?:FR|NFR|REQ|R|RF|RNF)-', 'i', 'A-Za-z0-9_-');
const reportRanges = rangePattern('(?:FR|NFR|REQ|SC)-|T');
const covered = (text: string, budget?: number) => idRanges(text, analysisRanges, budget).map(r => r.covered.join(','));

test('a range covers every ID from first to last, in the first width, the last as written', () => {
  assert.deepEqual(covered('REQ-001–004'), ['REQ-001,REQ-002,REQ-003,REQ-004']);
  assert.deepEqual(covered('RF-001 a RF-003'), ['RF-001,RF-002,RF-003']);
  assert.deepEqual(covered('FR-008 to FR-12'), ['FR-008,FR-009,FR-010,FR-011,FR-12']);
  assert.deepEqual(covered('nfr-1..nfr-2'), ['nfr-1,nfr-2']);
});

test('a reversed, equal or oversized range is read but not expanded; a bare number of another width is no range', () => {
  assert.deepEqual(idRanges('FR-003-FR-001 FR-002 to FR-002 FR-001-FR-201', analysisRanges).map(r => [r.first, r.last, r.covered.length]),
    [['FR-003', 'FR-001', 0], ['FR-002', 'FR-002', 0], ['FR-001', 'FR-201', 0]]);
  assert.deepEqual(idRanges('FR-001–04 VPC-FR-001 to VPC-FR-003 FR-001 to NFR-003', analysisRanges), []);
  assert.deepEqual(covered('FR-001-FR-200'), [Array.from({ length: 200 }, (_, i) => `FR-${String(i + 1).padStart(3, '0')}`).join(',')]);
});

test('the analysis reads a range at word boundaries; the change report keeps its own boundary', () => {
  assert.deepEqual(covered('x_FR-001-FR-003 FR-001-FR-003_x'), []);
  assert.deepEqual(idRanges('x_FR-001-FR-003', reportRanges).map(r => r.covered.join(',')), ['FR-001,FR-002,FR-003']);
  assert.deepEqual(idRanges('T001..T003 SC-1 to SC-2', reportRanges).map(r => r.covered.join(',')), ['T001,T002,T003', 'SC-1,SC-2']);
});

test('the budget bounds the IDs a line\'s ranges cover in all: a range that would exceed it is not expanded', () => {
  assert.deepEqual(covered('FR-1-FR-150 FR-200-FR-260 FR-300-FR-349', 200), [covered('FR-1-FR-150')[0], '', covered('FR-300-FR-349')[0]]);
});

test('the analysis cites each range\'s IDs once per line within the budget, and a long line of ranges stays fast', async () => {
  const spec = classifyArtifact('specs/001-a/spec.md', '- FR-1: The system MUST log.\n');
  const line = 'FR-1-FR-199 '.repeat(80_000);
  const started = performance.now();
  const a = await analyze({ name: 'x', artifacts: [spec, classifyArtifact('specs/001-a/tasks.md', line + '\n')] });
  // The first range expands (199 IDs); the others, past the 200-ID budget, cite their two written IDs.
  assert.equal(a.traceability.length, 199 + 2 * 79_999);
  assert.ok(performance.now() - started < 10_000, 'a 1 MB line of ranges is analyzed in linear time');
});

test('a range on a plan line cites its IDs, in English and in Spanish', async () => {
  for (const [id, prefix, plan] of [['FR', 'FR', 'Covers FR-001-FR-003.'], ['RF', 'RF', 'Cubre RF-001 a RF-003.']] as const) {
    const spec = classifyArtifact('specs/001-a/spec.md', [1, 2, 3].map(n => `- ${prefix}-00${n}: The system MUST log ${n}.`).join('\n') + '\n');
    const a = await analyze({ name: 'x', artifacts: [spec, classifyArtifact('specs/001-a/plan.md', `# Plan\n\n${plan}\n`), classifyArtifact('specs/001-a/tasks.md', '# Tasks\n\n- [ ] T001 Build it.\n')] });
    assert.deepEqual(a.traceability.filter(t => t.from.endsWith('plan.md')).map(t => `${t.to}:${t.resolved}`), [`${id}-001:true`, `${id}-002:true`, `${id}-003:true`], id);
  }
});

test('a range of a family the specification does not use is not a citation (H8, H171)', async () => {
  const spec = classifyArtifact('specs/001-a/spec.md', '- FR-001: The system MUST log.\n');
  const tasks = classifyArtifact('specs/001-a/tasks.md', '# Tasks\n\n- [ ] T001 Tune RF-433 to RF-435 and R-1 to R-3.\n');
  const a = await analyze({ name: 'x', artifacts: [spec, tasks] });
  assert.deepEqual(a.traceability, []);
  assert.deepEqual(a.findings.filter(f => f.practiceId === 'I2.3'), []);
});

test('the budget counts every ID a range covers, endpoints included, and admits a range that fits exactly', () => {
  const sizes = (text: string) => idRanges(text, analysisRanges, 200).map(r => r.covered.length);
  assert.deepEqual(sizes('FR-1-FR-100 FR-200-FR-299'), [100, 100]);
  assert.deepEqual(sizes('FR-1-FR-100 FR-200-FR-300'), [100, 0]);
  assert.deepEqual(sizes('FR-1-FR-100 FR-200-FR-299 FR-400-FR-401'), [100, 100, 0]);
});
