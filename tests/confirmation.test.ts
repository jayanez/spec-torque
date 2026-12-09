import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact } from '../src/core.js';
import { ConfirmationError, creditFor, createConfirmation, type Confirmation } from '../src/core/confirmation.js';
import type { ArtifactSet, Assessment } from '../src/core/types.js';

// I1 has three practices: I1.1 (structure) and I1.3 (template declaration) are signals, I1.2 is verified by a check.
// I3 has three too, but only I3.1 has a signal. A person confirms what a check cannot verify (#216).
const docs: [string, string][] = [
  ['specs/001-a/spec.md', '# A\n\nTemplate: spec-kit\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n'],
  ['specs/001-a/plan.md', '# Plan\n\nImplements FR-001 with a queue.\n'],
  ['specs/001-a/tasks.md', '- [ ] T001 Implement FR-001.\n'],
];
const setOf = (edit: (path: string, text: string) => string = (_, text) => text): ArtifactSet =>
  ({ name: 'confirm', artifacts: docs.map(([path, text]) => classifyArtifact(path, edit(path, text))) });
const REVIEWER = 'Ana Reviewer';
const WHEN = '2026-12-09T10:00:00.000Z';
const input = (practiceId: string, line = 1, path = 'specs/001-a/spec.md') => ({ practiceId, evidence: [{ path, line }], reviewer: REVIEWER, revision: 'a'.repeat(64), confirmedAt: WHEN });
const dimension = (a: Assessment, id: string) => a.dimensions.find(d => d.id === id)!;

test('credit without confirmations is the automatic assessment', async () => {
  const a = await analyze(setOf());
  const credit = creditFor(a, []);
  assert.equal(credit.confirmed, 0);
  assert.equal(credit.total, a.summary.score);
  assert.equal(credit.automatic, a.summary.score);
  assert.deepEqual(credit.dimensions.map(d => [d.id, d.score, d.automatic]), a.dimensions.map(d => [d.id, d.score, d.score]));
  assert.deepEqual(credit.records, []);
});

test('a confirmation raises only its own dimension, and only when every practice in it has a signal', async () => {
  const set = setOf();
  const a = await analyze(set);
  // I1: s = n, so confirming I1.1 (partial) lifts it from 2 + 1/3 to 2 + 2/3.
  assert.equal(dimension(a, 'I1').score, 2.3);
  assert.deepEqual(a.practices.filter(p => p.dimension === 'I1').map(p => p.status), ['partial', 'supported', 'partial']);
  const confirmation = await createConfirmation(set.artifacts, input('I1.1'));
  const credit = creditFor(a, [confirmation]);
  assert.equal(credit.dimensions.find(d => d.id === 'I1')!.score, 2.7);
  assert.equal(credit.dimensions.find(d => d.id === 'I1')!.automatic, 2.3);
  for (const d of credit.dimensions.filter(d => d.id !== 'I1')) assert.equal(d.score, d.automatic, d.id);
  assert.equal(credit.records[0].state, 'credited');
  // The delta is the one dimension's, in one decimal; the automatic total is untouched.
  assert.equal(credit.confirmed, 0.4);
  assert.equal(credit.automatic, a.summary.score);
  assert.equal(credit.total === null ? null : Math.round(credit.total * 10), a.summary.score === null ? null : Math.round(a.summary.score * 10 + 4));
});

test('a confirmation in a dimension where a practice has no signal waits: no credit yet', async () => {
  const set = setOf();
  const a = await analyze(set);
  assert.deepEqual(a.practices.filter(p => p.dimension === 'I3').map(p => p.status), ['partial', 'missing', 'missing']);
  const credit = creditFor(a, [await createConfirmation(set.artifacts, input('I3.1'))]);
  assert.equal(dimension(a, 'I3').score, credit.dimensions.find(d => d.id === 'I3')!.score);
  assert.equal(credit.records[0].state, 'pending');
  assert.equal(credit.confirmed, 0);
});

test('a confirmation never counts for a practice that has no signal or is already verified', async () => {
  const set = setOf();
  const a = await analyze(set);
  // I1.2 is supported by its check; E3.1 has no evidence at all.
  const credit = creditFor(a, [await createConfirmation(set.artifacts, input('I1.2')), await createConfirmation(set.artifacts, input('E3.1'))]);
  assert.deepEqual(credit.records.map(r => r.state), ['pending', 'pending']);
  assert.equal(credit.confirmed, 0);
  assert.equal(credit.total, a.summary.score);
});

test('editing a cited artifact makes the confirmation stale and removes its credit', async () => {
  const before = setOf();
  const confirmation = await createConfirmation(before.artifacts, input('I1.1'));
  // The cited document changes; the confirmation is bound to the hash it was made against.
  const after = setOf((path, text) => path.endsWith('spec.md') ? text + '- FR-002: The system MUST log every booking.\n' : text);
  const a = await analyze(after);
  const credit = creditFor(a, [confirmation]);
  assert.equal(credit.records[0].state, 'stale');
  assert.equal(credit.confirmed, 0);
  assert.equal(credit.total, a.summary.score);
  assert.deepEqual(credit.dimensions.map(d => d.score), a.dimensions.map(d => d.score));
  // A document the confirmation does not cite may change without staleness.
  const other = await analyze(setOf((path, text) => path.endsWith('tasks.md') ? text + '- [ ] T002 Log bookings.\n' : text));
  assert.equal(creditFor(other, [confirmation]).records[0].state, 'credited');
});

test('a confirmation whose cited artifact is not in the scope is outside it, with no credit', async () => {
  const set = setOf();
  const confirmation = await createConfirmation(set.artifacts, input('I1.1'));
  const narrower = await analyze({ name: 'narrow', artifacts: set.artifacts.filter(a => a.path.endsWith('plan.md')) });
  const credit = creditFor(narrower, [confirmation]);
  assert.equal(credit.records[0].state, 'outside');
  assert.equal(credit.confirmed, 0);
});

test('a confirmation is refused for an unknown practice, a missing line, no evidence or no reviewer', async () => {
  const { artifacts } = setOf();
  const refused = async (value: Parameters<typeof createConfirmation>[1]) => createConfirmation(artifacts, value).then(() => 'accepted', (e: unknown) => e instanceof ConfirmationError ? e.code : 'other');
  assert.equal(await refused(input('Z9.9')), 'unknownPractice');
  assert.equal(await refused(input('I1.1', 99)), 'missingLine');
  assert.equal(await refused(input('I1.1', 0)), 'missingLine');
  assert.equal(await refused(input('I1.1', 2)), 'missingLine'); // a blank line cites nothing
  assert.equal(await refused(input('I1.1', 1, 'specs/001-a/nope.md')), 'missingLine');
  assert.equal(await refused({ ...input('I1.1'), evidence: [] }), 'noEvidence');
  assert.equal(await refused({ ...input('I1.1'), reviewer: '   ' }), 'noReviewer');
  assert.equal(await refused({ ...input('I1.1'), reviewer: 'x'.repeat(101) }), 'noReviewer');
  assert.equal(await refused({ ...input('I1.1'), reviewer: 'Ana\nInjected' }), 'noReviewer');
});

test('a confirmation records the cited text, the artifact hashes and the revision it is bound to', async () => {
  const { artifacts } = setOf();
  const c = await createConfirmation(artifacts, { ...input('I1.1', 3), evidence: [{ path: 'specs/001-a/spec.md', line: 3 }, { path: 'specs/001-a/spec.md', line: 3 }, { path: 'specs/001-a/plan.md', line: 3 }] });
  assert.deepEqual(c.evidence, [{ path: 'specs/001-a/plan.md', line: 3, text: 'Implements FR-001 with a queue.' }, { path: 'specs/001-a/spec.md', line: 3, text: 'Template: spec-kit' }]);
  assert.deepEqual(c.artifacts.map(a => a.path), ['specs/001-a/plan.md', 'specs/001-a/spec.md']);
  assert.ok(c.artifacts.every(a => /^[a-f0-9]{64}$/.test(a.hash)));
  assert.equal(c.reviewer, REVIEWER);
  assert.equal(c.revision, 'a'.repeat(64));
  assert.equal(c.confirmedAt, WHEN);
});

test('the credit view names every record with its state, reviewer and revision', async () => {
  const set = setOf();
  const a = await analyze(set);
  const records: Confirmation[] = [await createConfirmation(set.artifacts, input('I1.1')), await createConfirmation(set.artifacts, input('I3.1'))];
  const credit = creditFor(a, records);
  assert.deepEqual(credit.records.map(r => [r.practiceId, r.state, r.reviewer, r.revision]), [['I1.1', 'credited', REVIEWER, 'a'.repeat(64)], ['I3.1', 'pending', REVIEWER, 'a'.repeat(64)]]);
});
