import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { contentHash, createProposal } from '../../src/core.js';
import { applyWorkspaceProposal } from '../../src/node/workspace.js';
import type { compare, Prediction } from './replay-metrics.js';
import { eventId, eventV2, retentionMs } from './feedback-schema.js';

const fixture = 'fixtures/research/';
const run = (script: string, args: string[]) =>
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/research/' + script + '.ts', ...args], { encoding: 'utf8' });

test('feedback lifecycle preserves v1 inspection, deduplicates v2 and expires or deletes by set', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-lifecycle-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, 'store');
  const input = join(root, 'event.json');
  const fixtureRows = JSON.parse(await readFile(fixture + 'replay-selection.json', 'utf8'));
  const event = eventV2.parse({ ...fixtureRows[0].event, createdAt: new Date().toISOString() });
  const feedback = (action: string, ...args: string[]) => run('feedback', [action, '--store', store, ...args]);
  await writeFile(input, JSON.stringify(event));
  const id = feedback('record', '--input', input).trim();
  assert.equal(id, eventId(event));
  assert.equal(feedback('record', '--input', input).trim(), id);
  assert.equal(JSON.parse(feedback('list')).length, 1);
  assert.deepEqual(JSON.parse(feedback('export')), [{
    schemaVersion: 2, engineVersion: event.engineVersion, rule: event.rule, language: event.language,
    format: event.format, source: event.source, disposition: event.disposition,
  }]);
  const { set, sourceHash, provenance, line, ...v1Fields } = event;
  const v1 = { ...v1Fields, schemaVersion: 1 as const };
  await writeFile(join(store, eventId(v1) + '.json'), JSON.stringify(v1));
  const expired = eventV2.parse({ ...event, unit: fixtureRows[1].event.unit,
    createdAt: new Date(Date.now() - retentionMs - 1000).toISOString() });
  await writeFile(join(store, eventId(expired) + '.json'), JSON.stringify(expired));
  assert.equal(JSON.parse(feedback('list')).length, 2);
  assert.deepEqual(JSON.parse(feedback('purge')), { deleted: 1 });
  assert.deepEqual(JSON.parse(feedback('delete-set', '--set', set)), { deleted: 1 });
  assert.deepEqual(JSON.parse(feedback('delete-set', '--set', set)), { deleted: 0 });
  assert.deepEqual(await readdir(store), [eventId(v1) + '.json']);
  feedback('delete', '--id', eventId(v1));
  assert.deepEqual(await readdir(store), []);
});

test('frozen F0/F1 replay retains unknowns and reports both recovered and introduced errors', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-replay-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const args = ['--development', fixture + 'replay-development.json', '--selection', fixture + 'replay-selection.json',
    '--freeze', fixture + 'replay-freeze.json', '--labels', fixture + 'replay-development-labels.json'];
  const first = join(root, 'first.json');
  const second = join(root, 'second.json');
  run('replay', [...args, '--out', first]);
  run('replay', [...args, '--out', second]);
  const result = await readFile(first, 'utf8');
  assert.equal(result, await readFile(second, 'utf8'));
  const { metrics, predictions }: { metrics: ReturnType<typeof compare>; predictions: Prediction[] } = JSON.parse(result);
  assert.deepEqual(metrics.map(row => [row.group, row.detector.tp, row.detector.fp, row.detector.fn,
    row.detector.duplicateAlerts, row.detector.labeledUnknown]), [
    ['E1.2/en/F0', 1, 0, 1, 1, 2], ['E1.2/en/F1', 2, 1, 0, 0, 2],
    ['E1.2/es/F0', 1, 0, 1, 1, 2], ['E1.2/es/F1', 2, 1, 0, 0, 2],
  ]);
  assert.ok(predictions.filter(row => row.caseId.startsWith('quoted-')).every(
    row => row.status === 'unknown' && !row.questions.length && !row.alerts.length));
  const holdout = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/research/replay.ts',
    ...args, '--holdout', fixture + 'replay-development.json', '--out', join(root, 'blocked.json')], { encoding: 'utf8' });
  assert.notEqual(holdout.status, 0);
  assert.match(holdout.stderr, /Holdout is unfrozen or overlaps development/u);
});

test('a reviewed fixture edit is hash-bound and exercises the shared preservation checks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = 'spec.md';
  const file = join(root, path);
  for (const row of [
    { source: 'FR-1: The gateway MUST respond in 200 ms. Do not include anonymous callbacks.',
      equivalents: 'FR-1: The gateway MUST reply in 200 ms. Do not include anonymous callbacks.',
      changes: [['MUST', 'SHOULD'], ['200', '250'], ['ms', 'seconds'], ['FR-1', 'FR-2'], ['anonymous', 'internal']] },
    { source: 'FR-1: La pasarela DEBE responder en 200 ms. No incluir llamadas anónimas.',
      equivalents: 'FR-1: La pasarela DEBE contestar en 200 ms. No incluir llamadas anónimas.',
      changes: [['DEBE', 'PUEDE'], ['200', '250'], ['ms', 'segundos'], ['FR-1', 'FR-2'], ['anónimas', 'internas']] },
  ]) {
    await writeFile(file, row.source);
    for (const [before, after] of row.changes) {
      await assert.rejects(createProposal(path, row.source, 1, row.source.replace(before, after), 'Synthetic guard probe'));
    }
    const preview = await createProposal(path, row.source, 1, row.equivalents, 'Synthetic wording edit');
    assert.equal(await readFile(file, 'utf8'), row.source);
    assert.equal(preview.baseHash, await contentHash(row.source));
    // Synthetic approval of the exact displayed replacement, against the inspected revision.
    assert.equal(preview.replacement, row.equivalents);
    await writeFile(file, row.source + '\n');
    await assert.rejects(applyWorkspaceProposal(root, preview), /Source changed/u);
    assert.equal(await readFile(file, 'utf8'), row.source + '\n');
    await writeFile(file, row.source);
    assert.equal(await applyWorkspaceProposal(root, preview), row.equivalents);
    assert.equal(await readFile(file, 'utf8'), row.equivalents);
  }
});
