import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileField, reconcileSnapshots, type FieldObservation } from '../src/core/lifecycle-reconciliation.js';

import { readFileSync } from 'node:fs';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';

const value = (text: string): FieldObservation => ({ state: 'observed', value: text });

test('reconciliation distinguishes agreement, conflicts, and field authority', () => {
  const base = value('5');
  assert.equal(reconcileField(undefined, value('3'), value('2'), 'external').state, 'unbound');
  assert.equal(reconcileField(base, value('3'), value('2'), 'external').state, 'conflict');
  assert.equal(reconcileField(base, value('3'), value('3'), 'external').state, 'equal-change');
  assert.equal(reconcileField(base, base, base, 'external').state, 'unchanged');
  assert.deepEqual(reconcileField(base, value('3'), base, 'external'),
    { state: 'local-change', authority: 'external', proposalTo: 'external' });
  assert.deepEqual(reconcileField(base, base, value('2'), 'local'),
    { state: 'external-change', authority: 'local', proposalTo: 'local' });
  assert.equal(reconcileField(base, { state: 'unknown' }, base, 'external').state, 'unknown');
  assert.equal(reconcileField(base, { state: 'retired' }, base, 'external').state, 'retired');
});


test('snapshot reconciliation uses stable IDs and never infers retirement from omissions', () => {
  const fixture = (name: string) => readFileSync(new URL('../fixtures/lifecycle/' + name, import.meta.url), 'utf8');
  const profile = { ...parseSourceProfile(fixture('jira-profile.json')), mode: 'hybrid' as const };
  const base = { ...parseSourceSnapshot(fixture('jira-cloud-base.json')), mode: 'hybrid' as const };
  const external = parseSourceSnapshot(fixture('jira-cloud-en.json'));
  const report = reconcileSnapshots(profile, base, external, base);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, language: base.language === 'en' ? 'es' : 'en' }, base), /language and provenance/);
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, origin: base.origin === 'synthetic' ? 'export' : 'synthetic' }, base), /language and provenance/);
  const ambiguous = { ...profile, bindings: ['10042', '10093'].map(itemId => ({ itemId, localPath: 'specs/booking.md' })) };
  assert.throws(() => reconcileSnapshots(ambiguous, base, external, base), /unique local path bindings/);
  const booking = report.items.find(item => item.id === '10042');
  assert.equal(booking?.key, external.items.find(item => item.id === '10042')?.key);
  assert.equal(booking?.fields.find(field => field.fieldId === 'customfield_10032')?.state, 'external-change');
  const reversed = { ...profile, bindings: [...profile.bindings].reverse(), fields: [...profile.fields].reverse() };
  assert.deepEqual(reconcileSnapshots(reversed, base, external, base), report);
  const omitted = { ...external, coverage: 'partial' as const, items: external.items.filter(item => item.id !== '10042') };
  assert.equal(reconcileSnapshots(profile, base, omitted, base).items[0].fields
    .find(field => field.fieldId === 'customfield_10032')?.state, 'unknown');
  assert.equal(reconcileSnapshots(profile, base, omitted, base, { itemId: '10042', fieldId: 'customfield_10032' })
    .items[0].fields.find(field => field.fieldId === 'customfield_10032')?.state, 'retired');
  assert.throws(() => reconcileSnapshots(profile, base, { ...external, scope: 'different' }, base), /profile-scope-mismatch/);
});
