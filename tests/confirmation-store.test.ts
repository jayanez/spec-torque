import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../src/core.js';
import { contentHash } from '../src/core/artifacts.js';
import { ConfirmationError } from '../src/core/confirmation.js';
import { CONFIRMATIONS_PATH, confirmPractice, loadCredit, readConfirmations } from '../src/node/confirmations.js';
import { discoverWorkspace } from '../src/node/workspace.js';

const SPEC = '# A\n\nTemplate: spec-kit\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n';
async function workTree() {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-confirm-'));
  await mkdir(join(root, 'specs/001-a'), { recursive: true });
  await writeFile(join(root, 'specs/001-a/spec.md'), SPEC);
  await writeFile(join(root, 'specs/001-a/plan.md'), '# Plan\n\nImplements FR-001 with a queue.\n');
  await writeFile(join(root, 'specs/001-a/tasks.md'), '- [ ] T001 Implement FR-001.\n');
  return root;
}
const request = async (text = SPEC) => ({ practiceId: 'I1.1', evidence: [{ path: 'specs/001-a/spec.md', line: 1 }], reviewer: 'Ana Reviewer', revision: 'b'.repeat(64), artifacts: [{ path: 'specs/001-a/spec.md', hash: await contentHash(text) }] });
const assess = async (root: string) => analyze(await discoverWorkspace(root));

test('a confirmation is stored in the work tree, read back validated, and credited until the document changes', async () => {
  const root = await workTree();
  try {
    assert.deepEqual(await readConfirmations(root), []);
    const before = await assess(root);
    assert.equal((await loadCredit(root, before)).confirmed, 0);
    const saved = await confirmPractice(root, await request(), new Date('2026-12-09T10:00:00Z'));
    assert.equal(saved.confirmedAt, '2026-12-09T10:00:00.000Z');
    const file = JSON.parse(await readFile(join(root, CONFIRMATIONS_PATH), 'utf8'));
    assert.equal(file.schemaVersion, '1.0');
    assert.deepEqual(file.confirmations[0].evidence, [{ path: 'specs/001-a/spec.md', line: 1, text: '# A' }]);
    assert.deepEqual(await readConfirmations(root), file.confirmations);
    const credit = await loadCredit(root, before);
    assert.equal(credit.records[0].state, 'credited');
    assert.equal(credit.confirmed, 0.4);
    // An edit to the cited document makes it stale and removes the credit; no confirmation carries over silently.
    await writeFile(join(root, 'specs/001-a/spec.md'), SPEC + '- FR-002: The system MUST log bookings.\n');
    const edited = await loadCredit(root, await assess(root));
    assert.equal(edited.records[0].state, 'stale');
    assert.equal(edited.confirmed, 0);
    // Confirming again replaces the stale record instead of adding a second one.
    const next = await confirmPractice(root, await request(await readFile(join(root, 'specs/001-a/spec.md'), 'utf8')));
    assert.equal((await readConfirmations(root)).length, 1);
    assert.equal((await loadCredit(root, await assess(root))).records[0].state, 'credited');
    assert.notEqual(next.artifacts[0].hash, saved.artifacts[0].hash);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the work tree, not the request, supplies the cited text and hashes', async () => {
  const root = await workTree();
  try {
    // A reviewer who saw other text than the disk holds (an unsaved edit) cannot confirm it.
    await assert.rejects(confirmPractice(root, await request('# Another document\n')), /changed since it was assessed/);
    await assert.rejects(confirmPractice(root, { ...await request(), evidence: [{ path: 'specs/001-a/spec.md', line: 99 }] }), (e: unknown) => e instanceof ConfirmationError && e.code === 'missingLine');
    await assert.rejects(confirmPractice(root, { ...await request(), practiceId: 'Z9.9' }), (e: unknown) => e instanceof ConfirmationError && e.code === 'unknownPractice');
    await assert.rejects(confirmPractice(root, { ...await request(), evidence: [{ path: '../outside.md', line: 1 }] }), /not a specification document/);
    await assert.rejects(readFile(join(root, CONFIRMATIONS_PATH)), { code: 'ENOENT' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('only a document that discovery lists can be cited: no other file of the work tree is copied into the record', async () => {
  const root = await workTree();
  try {
    await writeFile(join(root, '.env'), 'TOKEN=secret\n');
    await writeFile(join(root, 'notes.txt'), 'private note\n');
    for (const path of ['.env', 'notes.txt']) {
      const hash = await contentHash(await readFile(join(root, path), 'utf8'));
      await assert.rejects(confirmPractice(root, { ...await request(), evidence: [{ path, line: 1 }], artifacts: [{ path, hash }] }), (e: unknown) => e instanceof ConfirmationError && e.code === 'missingLine');
    }
    await assert.rejects(readFile(join(root, CONFIRMATIONS_PATH)), { code: 'ENOENT' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('an invalid confirmation file is refused on read and leaves the automatic credit with the reason', async () => {
  const root = await workTree();
  try {
    await mkdir(join(root, '.spectorque'));
    const file = join(root, CONFIRMATIONS_PATH);
    for (const [content, reason] of [['{', /not valid JSON/], ['{"schemaVersion":"2.0","confirmations":[]}', /version 1\.0/], ['{"schemaVersion":"1.0","confirmations":[{"practiceId":"I1.1"}]}', /version 1\.0/], ['{"schemaVersion":"1.0","confirmations":[],"extra":1}', /version 1\.0/]] as const) {
      await writeFile(file, content);
      await assert.rejects(readConfirmations(root), reason);
      const a = await assess(root);
      const credit = await loadCredit(root, a);
      assert.match(credit.problem!, reason);
      assert.equal(credit.total, a.summary.score);
      assert.deepEqual(credit.records, []);
      // A write never replaces a file it could not read.
      await assert.rejects(confirmPractice(root, await request()), reason);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a symbolic link in place of the confirmation file or its folder is refused', async () => {
  const root = await workTree(); const elsewhere = await mkdtemp(join(tmpdir(), 'spectorque-elsewhere-'));
  try {
    await writeFile(join(elsewhere, 'confirmations.json'), '{"schemaVersion":"1.0","confirmations":[]}');
    await mkdir(join(root, '.spectorque'));
    await symlink(join(elsewhere, 'confirmations.json'), join(root, CONFIRMATIONS_PATH));
    await assert.rejects(readConfirmations(root), /not a regular file/);
    await rm(join(root, '.spectorque'), { recursive: true });
    await symlink(elsewhere, join(root, '.spectorque'));
    await assert.rejects(confirmPractice(root, await request()), /outside the work tree/);
  } finally { await rm(root, { recursive: true, force: true }); await rm(elsewhere, { recursive: true, force: true }); }
});

test('concurrent confirmations all reach the file', async () => {
  const root = await workTree();
  try {
    const practices = ['I1.1', 'I1.3', 'I3.1'];
    await Promise.all(practices.map(async practiceId => confirmPractice(root, { ...await request(), practiceId })));
    assert.deepEqual((await readConfirmations(root)).map(c => c.practiceId), practices);
  } finally { await rm(root, { recursive: true, force: true }); }
});
