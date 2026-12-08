import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { file, ROWS, template, validate, verifyLog } from '../scripts/editor-evidence.mjs';

/** A complete record for a row: every check passes with an observation, the handoff needs a model turn. */
function complete(row = 'cursor') {
  const record = template(row);
  Object.assign(record, { date: '2026-12-09', operator: 'owner', language: 'both', os: 'macOS 27.2 arm64', limits: 'One machine; no Windows.' });
  Object.assign(record.editor, { version: '2.5.0' });
  Object.assign(record.spectorque, { version: '0.3.2', vsixSource: 'open-vsx', vsixSha256: null, commit: null });
  Object.assign(record.assistant, { name: 'Cursor Agent', version: '2.5.0', route: '.cursor/mcp.json', authenticated: true, modelTurn: true });
  for (const check of record.checks) Object.assign(check, { result: 'pass', observed: 'Observed as described in the checklist.' });
  return record;
}
const logPath = () => join(mkdtempSync(join(tmpdir(), 'stq-evidence-')), 'log.jsonl');

test('every row template lists its own checklist and is not fileable until completed', () => {
  for (const row of Object.keys(ROWS)) {
    const blank = template(row);
    assert.deepEqual(blank.checks.map((c: { id: string }) => c.id), ROWS[row].checks);
    assert.ok(validate(blank).length > 0, `${row}: a blank template must not validate`);
    assert.deepEqual(validate(complete(row)), [], row);
  }
  assert.throws(() => template('safari'), /Unknown row/);
});

test('a record needs observations, a known result for every check and stated limits', () => {
  const record = complete();
  record.checks[0].observed = '';
  record.checks[1].result = 'maybe';
  record.checks.pop();
  record.limits = ' ';
  const problems = validate(record).join('\n');
  assert.match(problems, /say what was observed/);
  assert.match(problems, /result must be one of/);
  assert.match(problems, /check "handoff" is missing/);
  assert.match(problems, /limits is required/);
  assert.match(validate({ ...complete(), checks: [...complete().checks, { id: 'invented', result: 'pass', observed: 'something observed' }] }).join(), /not part of the cursor checklist/);
});

test('a handoff cannot pass without an authenticated model turn, while failures and gaps stay recordable', () => {
  const record = complete();
  record.assistant.modelTurn = false;
  assert.match(validate(record).join(), /handoff: a pass needs assistant.authenticated and assistant.modelTurn/);
  record.checks.find((c: { id: string }) => c.id === 'handoff').result = 'not-run';
  assert.deepEqual(validate(record), []);
  record.checks[0] = { id: 'install', result: 'fail', observed: 'The VSIX was rejected by the editor.' };
  assert.deepEqual(validate(record), []);
});

test('credentials are refused so the committed log cannot leak one', () => {
  for (const secret of ['sk-abcdefghijklmnopqrstuvwxyz123456', 'ghp_abcdefghijklmnopqrstuvwxyz0123', 'Bearer abcdefghijklmnopqrstuvwxyz']) {
    const record = complete();
    record.checks[2].observed = `The panel showed ${secret} in the log.`;
    assert.match(validate(record).join(), /credential/, secret);
  }
});

test('filing is append-only, chained and refuses a repeated run', () => {
  const log = logPath();
  const first = file(complete(), log, new Date('2026-12-09T10:00:00Z'));
  assert.equal(first.seq, 1);
  assert.equal(first.prev, 'genesis');
  const second = file(complete('copilot'), log, new Date('2026-12-09T11:00:00Z'));
  assert.equal(second.seq, 2);
  assert.notEqual(second.prev, 'genesis');
  assert.equal(verifyLog(log).length, 2);
  assert.throws(() => file(complete(), log), /already filed/);
  const before = readFileSync(log, 'utf8');
  assert.throws(() => file({ ...complete(), operator: '' }, log), /cannot be filed/);
  assert.equal(readFileSync(log, 'utf8'), before, 'a refused record leaves the log untouched');
});

test('verify finds an edited, removed or reordered line', () => {
  const log = logPath();
  file(complete(), log);
  file(complete('copilot'), log);
  file(complete('codex-ide'), log);
  const lines = readFileSync(log, 'utf8').split('\n').filter(Boolean);
  writeFileSync(log, [lines[0].replace('"owner"', '"someone"'), lines[1], lines[2]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /chain is broken/, 'an edit of line 1 breaks line 2');
  writeFileSync(log, [lines[0], lines[2]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /expected seq 2|chain is broken/);
  writeFileSync(log, lines.join('\n') + '\n');
  assert.equal(verifyLog(log).length, 3);
});
