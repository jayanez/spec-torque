/** H218 (#218) gate 6 scoring: unblinding, precision, miss rate and κ against the frozen thresholds. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../scripts/precision/h218-labels.js';

const label = (id: string, yes: boolean) => ({ id, observable: yes ? 'yes' as const : 'no' as const, kind: yes ? 'state' : 'none', language: 'en', reason: '' });
const key = (id: string, accepted: boolean) => ({ id, accepted, kinds: accepted ? ['state'] : [], source: id });

test('both-yes counts as positive; a discordant item is neither positive nor negative', () => {
  const ids = ['a1', 'a2', 'r1', 'r2'];
  const k = [key('a1', true), key('a2', true), key('r1', false), key('r2', false)];
  const a = [label('a1', true), label('a2', true), label('r1', true), label('r2', false)];
  const b = [label('a1', true), label('a2', false), label('r1', true), label('r2', false)];
  const result = score(a, b, k);
  assert.equal(ids.length, result.items);
  assert.equal(result.precision, 0.5);
  assert.equal(result.missRate, 0.5);
  assert.equal(result.discordant, 1);
  assert.deepEqual(result.discordantIds, [{ id: 'a2', predicate: true, a: true, b: false }]);
});

test('thresholds: 0.90 precision, 0.15 miss rate, κ 0.6', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `i${i}`);
  const k = ids.map((id, i) => key(id, i < 10));
  const all = ids.map((id, i) => label(id, i < 10));
  const result = score(all, all, k);
  assert.deepEqual(result.verdict, { precision: true, missRate: true, kappa: true });
});

test('a missing label throws', () => {
  assert.throws(() => score([], [], [key('x', true)]), /Missing label for x/);
});
