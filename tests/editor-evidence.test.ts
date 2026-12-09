import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { file, logHead, ROWS, template, validate, verifyLog } from '../scripts/editor-evidence.mjs';

/** A complete record for a row: every check passes with an observation, the handoff needs a model turn. */
function complete(row = 'cursor') {
  const record = template(row);
  Object.assign(record, { date: '2026-12-09', operator: 'owner', language: 'both', os: 'macOS 27.2 arm64', limits: 'One machine; no Windows.' });
  Object.assign(record.editor, { name: row === 'cursor' ? 'Cursor' : row === 'copilot' ? 'Visual Studio Code with GitHub Copilot' : 'Visual Studio Code with the Codex extension', version: '2.5.0' });
  Object.assign(record.spectorque, { version: '0.3.2', vsixSource: 'open-vsx', vsixSha256: null, commit: null });
  Object.assign(record.assistant, { name: 'Agent', version: '2.5.0', route: '.cursor/mcp.json', authenticated: true, modelTurn: true, baselineModelTurn: false });
  for (const check of record.checks) Object.assign(check, { result: 'pass', observed: 'Observed as described in the checklist.' });
  return record;
}
const logPath = () => join(mkdtempSync(join(tmpdir(), 'stq-evidence-')), 'log.jsonl');
const lines = (log: string) => readFileSync(log, 'utf8').split('\n').filter(Boolean);
const script = join(import.meta.dirname, '../scripts/editor-evidence.mjs');
const cli = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: mkdtempSync(join(tmpdir(), 'stq-cwd-')) });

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
  record.checks[2].observed = 12345678901234;
  record.checks.pop();
  record.limits = ' ';
  const problems = validate(record).join('\n');
  assert.match(problems, /say what was observed/);
  assert.match(problems, /result must be one of/);
  assert.match(problems, /check "handoff" is missing/);
  assert.match(problems, /limits is required/);
  assert.match(validate({ ...complete(), checks: [...complete().checks, { id: 'invented', result: 'pass', observed: 'something observed' }] }).join(), /not part of the cursor checklist/);
  assert.match(validate({ ...complete(), checks: [null, ...complete().checks.slice(1)] }).join(), /each check must be an object/);
});

test('contradictory records are refused: language, baseline model use, editor name, calendar date, VSIX digest', () => {
  const english = complete();
  english.language = 'en';
  assert.match(validate(english).join(), /spanish: a pass needs language es or both/);
  english.checks.find((c: { id: string }) => c.id === 'spanish').result = 'not-run';
  assert.deepEqual(validate(english), []);

  const modelled = complete();
  modelled.assistant.baselineModelTurn = true;
  assert.match(validate(modelled).join(), /no-model: a pass needs assistant.baselineModelTurn false/);

  const copilotNamedCodex = complete('copilot');
  copilotNamedCodex.editor.name = 'Visual Studio Code with the Codex extension';
  assert.match(validate(copilotNamedCodex).join(), /does not match the copilot row/);
  const codexNamedCopilot = complete('codex-ide');
  codexNamedCopilot.editor.name = 'Visual Studio Code with GitHub Copilot';
  assert.match(validate(codexNamedCopilot).join(), /does not match the codex-ide row/);

  for (const date of ['2026-02-31', '2026-13-05', '2026-01-00', '26-1-1']) assert.match(validate({ ...complete(), date }).join(), /real calendar date/, date);
  const file = complete();
  file.spectorque.vsixSource = 'github-release';
  assert.match(validate(file).join(), /vsixSha256 is required/);
  file.spectorque.vsixSha256 = 'a'.repeat(64);
  assert.deepEqual(validate(file), []);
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

test('ordinary observations that mention Basic or Bearer are not mistaken for a credential', () => {
  const record = complete();
  record.checks[2].observed = 'Basic install-activate-render-reject-accept path passed; Bearer tokens were not used.';
  assert.deepEqual(validate(record), []);
});

test('credentials are refused so the committed log cannot leak one', () => {
  for (const secret of ['sk-abcdefghijklmnopqrstuvwxyz123456', 'ghp_abcdefghijklmnopqrstuvwxyz0123', 'Bearer abcdefghijklmnopqrstuvwxyz', 'AKIAABCDEFGHIJKLMNOP', `npm_${'a'.repeat(36)}`, 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij']) {
    const record = complete();
    record.checks[2].observed = `The panel showed ${secret} in the log.`;
    assert.match(validate(record).join(), /credential/, secret);
  }
});

test('filing is append-only and chained, refuses an identical record and numbers a second run of the day', () => {
  const log = logPath();
  const first = file(complete(), log, new Date('2026-12-09T10:00:00Z'));
  assert.equal(first.seq, 1);
  assert.equal(first.prev, 'genesis');
  const second = file(complete('copilot'), log, new Date('2026-12-09T11:00:00Z'));
  assert.equal(second.seq, 2);
  assert.notEqual(second.prev, 'genesis');
  assert.equal(verifyLog(log).length, 2);
  assert.throws(() => file(complete(), log), /already filed/);
  const rerun = complete();
  rerun.checks[0].observed = 'A second run on the same day, observed again after a fix.';
  assert.equal(file(rerun, log).id, `${first.id}-run2`, 'the date stays true; the run is numbered');
  const before = readFileSync(log, 'utf8');
  assert.throws(() => file({ ...complete(), operator: '' }, log), /cannot be filed/);
  assert.equal(readFileSync(log, 'utf8'), before, 'a refused record leaves the log untouched');
});

test('verify finds an edited, removed, reordered or duplicated line before the end', () => {
  const log = logPath();
  file(complete(), log);
  file(complete('copilot'), log);
  file(complete('codex-ide'), log);
  const original = lines(log);
  writeFileSync(log, [original[0].replace('"owner"', '"someone"'), original[1], original[2]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /chain is broken/, 'an edit of line 1 breaks line 2');
  writeFileSync(log, [original[1], original[2]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /expected seq 1, found 2/);
  writeFileSync(log, [original[0], original[2], original[1]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /expected seq 2, found 3/);
  writeFileSync(log, [original[0], original[0]].join('\n') + '\n');
  assert.throws(() => verifyLog(log), /expected seq 2, found 1/);
  writeFileSync(log, original.join('\n') + '\n');
  assert.equal(verifyLog(log).length, 3);
});

test('a pinned head also catches an edited last line and a cut tail', () => {
  const log = logPath();
  file(complete(), log);
  file(complete('copilot'), log);
  const head = logHead(log);
  file(complete('codex-ide'), log);
  const original = lines(log);
  // Without a pin neither change is visible to the chain alone: that is the documented limit.
  writeFileSync(log, [original[0], original[1], original[2].replace('"owner"', '"someone"')].join('\n') + '\n');
  assert.equal(verifyLog(log).length, 3);
  assert.equal(verifyLog(log, { head }).length, 3, 'the pin is line 2, still intact');
  writeFileSync(log, [original[0], original[1].replace('"owner"', '"someone"')].join('\n') + '\n');
  assert.throws(() => verifyLog(log, { head }), /pinned head/, 'an edit at or before the pin is found');
  writeFileSync(log, original[0] + '\n');
  assert.throws(() => verifyLog(log, { head }), /pinned head/, 'a log cut below the pin is found');
});

test('CRLF checkouts, half-written lines and a missing newline are handled, not silently accepted', () => {
  const log = logPath();
  file(complete(), log);
  file(complete('copilot'), log);
  const text = readFileSync(log, 'utf8');
  writeFileSync(log, text.replace(/\n/gu, '\r\n'));
  assert.equal(verifyLog(log).length, 2, 'a CRLF conversion does not break the chain');
  writeFileSync(log, text + '{"seq":3,');
  assert.throws(() => verifyLog(log), /Line 3: not valid JSON/);
  writeFileSync(log, text.trimEnd());
  assert.throws(() => file(complete('codex-ide'), log), /does not end with a newline/);
});

test('the CLI honours --log, fails on a missing or empty log and rejects an unknown command', () => {
  const log = logPath();
  file(complete(), log);
  file(complete('copilot'), log);
  const ok = cli('verify', '--log', log);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /2 entries/);
  const pinned = cli('verify', '--log', log, '--head', logHead(log));
  assert.equal(pinned.status, 0, pinned.stderr);
  assert.notEqual(cli('verify', '--log', join(tmpdir(), 'stq-no-such-log.jsonl')).status, 0, 'a missing log is not "intact"');
  const empty = logPath();
  writeFileSync(empty, '');
  assert.notEqual(cli('verify', '--log', empty).status, 0, 'an empty log is not "intact"');
  assert.equal(cli('verify', '--log', empty, '--allow-empty').status, 0);
  assert.notEqual(cli('verify', '--log', log, '--head', 'f'.repeat(64)).status, 0);
  assert.equal(cli('bogus').status, 2);
  assert.equal(cli('verify', '--log', log, '--head').status, 2, 'a flag without its value is a usage error, not an unpinned pass');
  assert.equal(cli('verify', '--head').status, 2);
  const input = join(mkdtempSync(join(tmpdir(), 'stq-in-')), 'record.json');
  writeFileSync(input, JSON.stringify(complete('codex-ide')));
  const filed = cli('file', input, '--log', log);
  assert.equal(filed.status, 0, filed.stderr);
  assert.match(filed.stdout, /line 3/);
  assert.match(cli('verify', '--log', log).stdout, /3 entries/);
  appendFileSync(log, 'not json\n');
  assert.notEqual(cli('verify', '--log', log).status, 0);
});
