import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { file, logHead, template, validate, verifyLog } from '../scripts/editor-evidence.mjs';

// Rule-by-rule cases for scripts/editor-evidence.mjs: each assertion fails when its rule is removed.
function complete(row = 'cursor') {
  const record = template(row);
  Object.assign(record, { date: '2026-12-09', operator: 'owner', language: 'both', os: 'macOS 27.2 arm64', limits: 'One machine; no Windows.' });
  Object.assign(record.editor, { name: 'Cursor', version: '2.5.0' });
  Object.assign(record.spectorque, { version: '0.3.2', vsixSource: 'open-vsx', vsixSha256: null, commit: null });
  Object.assign(record.assistant, { name: 'Agent', version: '2.5.0', route: '.cursor/mcp.json', authenticated: true, modelTurn: true, baselineModelTurn: false });
  for (const check of record.checks) Object.assign(check, { result: 'pass', observed: 'Observed as described in the checklist.' });
  return record;
}
const scratch = () => mkdtempSync(join(tmpdir(), 'stq-rules-'));
const logPath = () => join(scratch(), 'log.jsonl');
const lines = (log: string) => readFileSync(log, 'utf8').split('\n').filter(Boolean);
const script = join(import.meta.dirname, '../scripts/editor-evidence.mjs');
const cli = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: scratch() });
const mutate = (change: (record: any) => void) => { const record = complete(); change(record); return validate(record).join('\n'); };

test('every validation rule has a case that fails without it', () => {
  assert.match(validate(null as never).join(), /must be a JSON object/);
  assert.match(validate([] as never).join(), /must be a JSON object/);
  assert.match(mutate(r => { r.evidenceClass = 'ci'; }), /evidenceClass/);
  assert.match(mutate(r => { r.spectorque.vsixSource = 'somewhere'; }), /vsixSource/);
  assert.match(mutate(r => { r.spectorque.vsixSha256 = 'A'.repeat(64); }), /vsixSha256 must be 64 hex/);
  assert.match(mutate(r => { r.spectorque.vsixSha256 = 'a'.repeat(63); }), /vsixSha256 must be 64 hex/);
  assert.match(mutate(r => { r.spectorque.vsixSource = 'local-vsix'; }), /vsixSha256 is required/);
  assert.match(mutate(r => { r.spectorque.commit = 'xyz'; }), /commit/);
  assert.match(mutate(r => { r.spectorque.commit = 'abc123'; }), /commit/);
  assert.equal(mutate(r => { r.spectorque.commit = 'abc1234'; }), '');
  assert.match(mutate(r => { r.assistant.authenticated = 'true'; }), /must be true or false/);
  assert.match(mutate(r => { r.language = 'fr'; }), /language must be/);
  assert.match(mutate(r => { r.checks[1].id = r.checks[0].id; }), /appears twice/);
  assert.match(mutate(r => { Object.assign(r.checks[0], { result: 'not-applicable', observed: '' }); }), /needs its reason/);
  assert.match(mutate(r => { r.checks[0].observed = '123456789'; }), /say what was observed/, '9 characters');
  assert.equal(mutate(r => { r.checks[0].observed = '1234567890'; }), '', '10 characters');
  assert.match(mutate(r => { r.operator = 'sk-abcdefghijklmnopqrstuvwxyz123456'; }), /credential/, 'a secret anywhere in the record');
  for (const secret of ['github_pat_' + 'a'.repeat(30), 'AIza' + 'a'.repeat(35), 'xoxb-1234567890-abcdef', '-----BEGIN PRIVATE KEY-----']) assert.match(mutate(r => { r.limits = secret; }), /credential/, secret);
  assert.equal(validate({ ...complete(), date: '2024-02-29' }).length, 0, 'a leap day');
  assert.match(validate({ ...complete(), date: '2026-02-29' }).join(), /real calendar date/);
});

test('verify finds a duplicate id and a non-entry line, and a third run is numbered', () => {
  const log = logPath();
  const first = file(complete(), log);
  for (const [at, note] of ['second', 'third'].entries()) {
    const rerun = complete();
    rerun.checks[0].observed = `A ${note} run on the same day, observed again.`;
    assert.equal(file(rerun, log).id, `${first.id}-run${at + 2}`);
  }
  const [a, b] = lines(log);
  // A hand-made entry with a correct seq and prev but a repeated id.
  const crafted = { ...JSON.parse(b), seq: 2, id: JSON.parse(a).id };
  writeFileSync(log, [a, JSON.stringify(crafted)].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /duplicate id/);
  writeFileSync(log, a + '\nnull\n');
  assert.throws(() => verifyLog(log), /Line 2: not an evidence entry/);
  assert.equal(logHead(join(scratch(), 'none.jsonl')), 'genesis');
});

test('verify re-checks the record of each entry, so a hand-appended invalid record is found', () => {
  const log = logPath();
  const entry = file(complete(), log);
  appendFileSync(log, JSON.stringify({ ...entry, seq: 2, id: 'other', prev: logHead(log), record: { ...entry.record, operator: '' } }) + '\n');
  assert.throws(() => verifyLog(log), /Line 2: the record is not valid/);
});

test('the CLI rejects unknown flags and malformed pins, honours the equals form, and works through a symlink', () => {
  const log = logPath();
  file(complete(), log);
  assert.equal(cli('verify', '--log', log, '--hed', logHead(log)).status, 2, 'a misspelt flag is not ignored');
  assert.equal(cli('verify', '--log', log, `--head=${'f'.repeat(64)}`).status, 1, 'the equals form is honoured, so a wrong pin fails');
  assert.equal(cli('verify', '--log', log, `--head=${logHead(log)}`).status, 0);
  assert.equal(cli('verify', '--log', log, '--head', 'abc').status, 2, 'a malformed pin is a usage error');
  assert.equal(cli('validate').status, 2, 'validate needs a file');
  const link = join(scratch(), 'evidence.mjs');
  symlinkSync(script, link);
  const viaLink = spawnSync(process.execPath, [link, 'verify', '--log', join(tmpdir(), 'stq-no-such-log-2.jsonl')], { encoding: 'utf8' });
  assert.equal(viaLink.status, 1, 'a missing log fails also when the script is reached through a symlink');
  assert.match(viaLink.stderr, /No evidence log/);
  const record = join(scratch(), 'record.json');
  writeFileSync(record, JSON.stringify(complete()));
  assert.match(cli('validate', record).stdout, /Valid\./);
  writeFileSync(record, JSON.stringify({ ...complete(), operator: '' }));
  const invalid = cli('validate', record);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Not ready to file/);
  assert.deepEqual(JSON.parse(cli('template', 'cursor').stdout), template('cursor'));
});
