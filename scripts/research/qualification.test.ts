import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
    ...args.slice(0, -2), '--holdout', fixture + 'replay-development.json', '--out', join(root, 'blocked.json')], { encoding: 'utf8' });
  assert.notEqual(holdout.status, 0);
  assert.match(holdout.stderr, /Holdout is unfrozen or overlaps development/u);
});

test('holdout fixture scoring verifies sealed predictions before reading labels', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-holdout-smoke-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const text = 'FR-80: The notifier MUST send the receipt within 15 seconds.\nReview request: name the responsible service.';
  const holdout = JSON.stringify({ split: 'holdout', set: randomUUID(), documents: [{
    lineage: 'holdout-protocol-smoke', revision: randomUUID(), language: 'en',
    path: 'openspec/specs/holdout-protocol-smoke/spec.md', text,
    units: [{ id: randomUUID(), caseId: 'receipt-smoke', line: 1, contextLines: [2] }],
  }] });
  const freeze = JSON.parse(await readFile(fixture + 'replay-freeze.json', 'utf8'));
  const freezePath = join(root, 'freeze.json');
  const packetPath = join(root, 'packet.json');
  const receipt = join(root, 'receipt.json');
  const labels = join(root, 'labels.json');
  const result = join(root, 'result.json');
  await writeFile(freezePath, JSON.stringify({ ...freeze, holdoutHash: await contentHash(holdout) }));
  await writeFile(packetPath, holdout);

  const args = ['--development', fixture + 'replay-development.json', '--selection', fixture + 'replay-selection.json',
    '--freeze', freezePath, '--holdout', packetPath];
  const reject = (...extra: string[]) => spawnSync(process.execPath,
    ['--import', 'tsx', 'scripts/research/replay.ts', ...args, '--out', result, ...extra], { encoding: 'utf8' });
  assert.match(reject('--labels', labels).stderr, /Scoring holdout labels requires/u);
  run('replay', [...args, '--out', receipt]);
  const predictions = await readFile(receipt, 'utf8');
  const receiptHash = await contentHash(predictions);
  assert.equal(JSON.parse(predictions).metrics, undefined);
  assert.match(reject('--receipt', receipt, '--receipt-sha256', '0'.repeat(64), '--labels', labels).stderr,
    /Sealed predictions do not match/u);
  await writeFile(labels, JSON.stringify([{
    caseId: 'receipt-smoke', sourceHash: await contentHash(text), rule: 'E1.2', detector: 'clear',
    provenance: 'independent_adjudication', evidenceLines: [1, 2], clarification: ['actor'],
    rationale: 'Fixture exercises receipt verification with a bounded deadline and an open ownership question.',
  }]));
  run('replay', [...args, '--out', result, '--receipt', receipt, '--receipt-sha256', receiptHash, '--labels', labels]);
  const scored = JSON.parse(await readFile(result, 'utf8'));
  assert.equal(scored.predictionReceiptHash, receiptHash);
  assert.deepEqual(scored.predictions, JSON.parse(predictions).predictions);
  assert.equal(scored.metrics[1].clarification.categories.find((item: { category: string }) => item.category === 'actor').relevant, 1);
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

test('selected E1.4 feedback replays against a frozen engine and remains removable locally', {
  skip: process.env.SPECTORQUE_MONTH_REPLAY_BUNDLE ? false : 'Set SPECTORQUE_MONTH_REPLAY_BUNDLE to the frozen candidate core bundle',
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-month-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, 'store');
  const selection = fixture + 'replay-month-selection.json';
  const [selected] = JSON.parse(await readFile(selection, 'utf8'));
  const live = eventV2.parse({ ...selected.event, createdAt: new Date().toISOString() });
  const input = join(root, 'event.json');
  await writeFile(input, JSON.stringify(live));
  const feedback = (action: string, ...args: string[]) => run('feedback', [action, '--store', store, ...args]);
  assert.equal(feedback('record', '--input', input).trim(), selected.id);
  const [listed] = JSON.parse(feedback('list'));
  assert.equal(listed.id, selected.id);
  assert.equal(listed.sourceHash, selected.event.sourceHash);
  assert.deepEqual(JSON.parse(feedback('export')), [{
    schemaVersion: 2, engineVersion: '0.1.3', rule: 'E1.4', language: 'en', format: 'openspec',
    source: 'finding', disposition: 'false_positive',
  }]);

  const args = ['--development', fixture + 'replay-month-development.json', '--selection', selection,
    '--freeze', fixture + 'replay-month-freeze.json', '--labels', fixture + 'replay-month-labels.json'];
  const output = join(root, 'results.json');
  const bundle = process.env.SPECTORQUE_MONTH_REPLAY_BUNDLE!;
  run('replay', [...args, '--month-engine', bundle, '--out', output]);
  const results = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(results.selectedErrors[0].id, listed.id);
  const rows: Prediction[] = results.predictions;
  assert.deepEqual(rows.map(row => [row.caseId, row.arm, row.alerts.length, row.validAlerts, row.status]), [
    ['month-list', 'F0', 1, 1, 'supported'], ['month-list', 'F1', 0, 0, 'supported'],
    ['operator-permission', 'F0', 1, 1, 'supported'], ['operator-permission', 'F1', 1, 1, 'supported'],
    ['quoted-permission', 'F0', 0, 0, 'unknown'], ['quoted-permission', 'F1', 0, 0, 'unknown'],
    ['month-list-only', 'F0', 1, 1, 'supported'], ['month-list-only', 'F1', 0, 0, 'unknown'],
  ]);

  const wrongBundle = join(root, 'wrong.mjs');
  await writeFile(wrongBundle, (await readFile(bundle, 'utf8')) + '\n');
  const rejected = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/research/replay.ts',
    ...args, '--month-engine', wrongBundle, '--out', join(root, 'rejected.json')], { encoding: 'utf8' });
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /bundle does not match the freeze manifest/u);

  const changedSource = eventV2.parse({ ...selected.event, sourceHash: '0'.repeat(64) });
  const wrongSelection = join(root, 'wrong-selection.json');
  const wrongFreeze = join(root, 'wrong-freeze.json');
  const selectionText = JSON.stringify([{ ...selected, event: changedSource, id: eventId(changedSource) }]);
  const frozen = JSON.parse(await readFile(fixture + 'replay-month-freeze.json', 'utf8'));
  await writeFile(wrongSelection, selectionText);
  await writeFile(wrongFreeze, JSON.stringify({ ...frozen, selectionHash: await contentHash(selectionText) }));
  const stale = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/research/replay.ts',
    '--development', fixture + 'replay-month-development.json', '--selection', wrongSelection,
    '--freeze', wrongFreeze, '--month-engine', bundle, '--out', join(root, 'stale.json')], { encoding: 'utf8' });
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /does not match a frozen, unexpired development target/u);

  const expired = eventV2.parse({ ...live, unit: randomUUID(),
    createdAt: new Date(Date.now() - retentionMs - 1000).toISOString() });
  await writeFile(join(store, eventId(expired) + '.json'), JSON.stringify(expired));
  assert.equal(JSON.parse(feedback('list')).length, 1);
  assert.deepEqual(JSON.parse(feedback('purge')), { deleted: 1 });
  feedback('delete', '--id', selected.id);
  assert.deepEqual(await readdir(store), []);
});
