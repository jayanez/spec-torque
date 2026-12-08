// Owner-run installed-Desktop rows (#34): the generated checklist, the validation of pasted-back evidence and the
// append-only record. Installed-Desktop evidence and hosted-CI evidence are different classes and never mix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DESKTOP_HOSTS, MATRIX } from '../scripts/qualification-data.mjs';
import { checklist, decodeText, fileEvidence, template, validateOwnerEvidence, verifyRecord } from '../scripts/qualification-owner.mjs';

const sha = 'b'.repeat(64);
const rows = MATRIX.filter(row => row.status === 'owner-run');

/** A complete, valid entry for a row: every required scenario observed and passed. */
function entry(rowId: string, change: Record<string, unknown> = {}) {
  const row = rows.find(r => r.id === rowId)!;
  const base = template(rowId);
  return {
    ...base,
    operator: 'owner',
    observedAt: '2026-12-01',
    os: { platform: 'win32', arch: row.arch, release: '10.0.26100', edition: 'Windows 11 Pro' },
    client: { name: DESKTOP_HOSTS[row.host].name, version: '26.1200.1', build: '123' },
    package: { name: 'spectorque-claude-0.3.2.zip', sha256: sha },
    spectorqueVersion: '0.3.2',
    fixtures: [{ name: 'en-draft', sha256: sha }, { name: 'es-draft', sha256: sha }],
    modelTurns: 2,
    cases: DESKTOP_HOSTS[row.host].required.map((scenario: string) => ({ scenario, status: 'passed', note: 'observed' })),
    ...change,
  };
}

test('there is an owner-run row for Codex Desktop and Claude Desktop on both Windows architectures', () => {
  assert.deepEqual(rows.map(r => r.id).sort(), ['claude-desktop-win32-arm64', 'claude-desktop-win32-x64', 'codex-desktop-win32-arm64', 'codex-desktop-win32-x64']);
});

test('the checklist for a row names its steps, the observations to make and how to file them', () => {
  for (const row of rows) {
    const text = checklist(row.id);
    assert.match(text, new RegExp(row.id));
    assert.match(text, /installed-desktop/);
    assert.match(text, /Get-FileHash/);
    assert.match(text, /qualification-owner\.mjs file/);
    for (const scenario of DESKTOP_HOSTS[row.host].required) assert.ok(text.includes('`' + scenario + '`'), `${row.id} asks about ${scenario}`);
    assert.match(text, /not evidence for this row/i, 'CI runs are named as a different class');
    assert.match(text, row.arch === 'arm64' ? /ARM64/ : /AMD64/);
  }
  assert.throws(() => checklist('claude-code-win32-x64'), /owner-run/);
  assert.throws(() => checklist('nope'), /Unknown row/);
});

test('the template is the entry to fill, with every required scenario undecided', () => {
  const base = template('codex-desktop-win32-arm64');
  assert.equal(base.schema, 'spectorque.owner-evidence/1');
  assert.equal(base.row, 'codex-desktop-win32-arm64');
  assert.equal(base.evidenceClass, 'installed-desktop');
  assert.equal(base.os.arch, 'arm64');
  assert.deepEqual(base.cases.map((c: { scenario: string }) => c.scenario), DESKTOP_HOSTS['codex-desktop'].required);
  assert.ok(validateOwnerEvidence(base).length > 0, 'an unfilled template is not evidence');
});

test('a complete entry is valid', () => {
  for (const row of rows) assert.deepEqual(validateOwnerEvidence(entry(row.id)), [], row.id);
});

test('CI-class evidence and CI provenance are rejected for an installed row', () => {
  const ci = validateOwnerEvidence(entry('claude-desktop-win32-x64', { evidenceClass: 'ci-hosted' }));
  assert.ok(ci.some(p => /ci-hosted/.test(p) && /installed-desktop/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { run: { id: '1', url: 'https://github.com/x/y/actions/runs/1' } })).some(p => /CI provenance/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { os: { platform: 'win32', arch: 'x64', release: '10.0.26100', runner: 'windows-latest' } })).some(p => /CI provenance/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { client: { name: 'Claude Desktop', version: '1' }, workflow: 'qualify-windows.yml' })).some(p => /CI provenance/.test(p)));
});

test('only an owner-run row can be filed, on the machine\'s own architecture', () => {
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { row: 'claude-code-win32-x64' })).some(p => /owner-run/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { row: 'cursor-win32-x64' })).some(p => /owner-run/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { row: 'unknown-row' })).some(p => /Unknown row/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-arm64', { os: { platform: 'win32', arch: 'x64', release: '10.0.26100' } })).some(p => /arm64/.test(p)));
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { os: { platform: 'darwin', arch: 'x64', release: '1' } })).some(p => /win32/.test(p)));
});

test('each required observation is needed once, and a failure or skip must say why', () => {
  const row = 'codex-desktop-win32-x64';
  const base = entry(row);
  assert.ok(validateOwnerEvidence({ ...base, cases: base.cases.slice(1) }).some(p => /install/.test(p)));
  assert.ok(validateOwnerEvidence({ ...base, cases: [...base.cases, base.cases[0]] }).some(p => /twice/.test(p)));
  assert.ok(validateOwnerEvidence({ ...base, cases: [...base.cases, { scenario: 'made-up', status: 'passed', note: 'x' }] }).some(p => /made-up/.test(p)));
  assert.ok(validateOwnerEvidence({ ...base, cases: [{ scenario: 'install', status: 'failed' }, ...base.cases.slice(1)] }).some(p => /reason/.test(p)));
  assert.ok(validateOwnerEvidence({ ...base, cases: [{ scenario: 'install', status: 'maybe', note: 'x' }, ...base.cases.slice(1)] }).some(p => /status/.test(p)));
  assert.deepEqual(validateOwnerEvidence({ ...base, cases: [{ scenario: 'install', status: 'failed', note: 'Desktop could not install the ZIP' }, ...base.cases.slice(1)] }), [], 'a failure with its reason is valid evidence');
});

test('identifying facts are required', () => {
  const problems = (change: Record<string, unknown>) => validateOwnerEvidence(entry('claude-desktop-win32-x64', change));
  assert.ok(problems({ operator: '' }).some(p => /operator/.test(p)));
  assert.ok(problems({ observedAt: 'yesterday' }).some(p => /observedAt/.test(p)));
  assert.ok(problems({ observedAt: '2999-01-01' }).some(p => /future/.test(p)));
  assert.ok(problems({ package: { name: 'x.zip', sha256: 'abc' } }).some(p => /SHA-256/.test(p)));
  assert.ok(problems({ client: { name: 'Claude Desktop' } }).some(p => /client/.test(p)));
  assert.ok(problems({ fixtures: [] }).some(p => /fixture/.test(p)));
  assert.ok(problems({ modelTurns: -1 }).some(p => /modelTurns/.test(p)));
  assert.ok(problems({ profile: 'whatever' }).some(p => /profile/.test(p)));
  assert.ok(problems({ trust: 'whatever' }).some(p => /trust/.test(p)));
  assert.ok(problems({ schema: 'x' }).some(p => /schema/.test(p)));
});

test('pasted credentials are refused wherever they appear', () => {
  for (const secret of ['sk-ant-api03-abcdefghijklmnopqrstuvwx', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789', '-----BEGIN PRIVATE KEY-----', 'Bearer abcdefghijklmnopqrstuvwxyz0123']) {
    const cases = entry('claude-desktop-win32-x64').cases.map((c: object, i: number) => (i === 0 ? { ...c, note: `token ${secret}` } : c));
    assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { cases })).some(p => /credential/i.test(p)), secret);
  }
});

test('the record is append-only and hash-chained', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const file = join(dir, 'installed-desktop.jsonl');
    const first = await fileEvidence(file, entry('claude-desktop-win32-x64'), { now: '2026-12-01T10:00:00.000Z' });
    assert.equal(first.sequence, 1);
    assert.equal(first.previous, null);
    assert.equal(first.result, 'passed');
    assert.equal(first.entry.evidenceClass, 'installed-desktop');
    const afterFirst = await readFile(file, 'utf8');
    assert.equal(afterFirst.split('\n').filter(Boolean).length, 1);

    const second = await fileEvidence(file, entry('codex-desktop-win32-arm64', { observedAt: '2026-12-02' }), { now: '2026-12-02T10:00:00.000Z' });
    assert.equal(second.sequence, 2);
    assert.equal(second.previous, createHash('sha256').update(afterFirst.trimEnd()).digest('hex'));
    const afterSecond = await readFile(file, 'utf8');
    assert.ok(afterSecond.startsWith(afterFirst), 'earlier bytes are never rewritten');
    assert.deepEqual(await verifyRecord(file), []);

    // The same observation cannot be filed twice, and an invalid one leaves the record untouched.
    await assert.rejects(fileEvidence(file, entry('claude-desktop-win32-x64'), { now: '2026-12-05T10:00:00.000Z' }), /already filed/);
    await assert.rejects(fileEvidence(file, entry('claude-desktop-win32-x64', { evidenceClass: 'ci-hosted', observedAt: '2026-12-03' }), { now: '2026-12-03T10:00:00.000Z' }), /ci-hosted/);
    assert.equal(await readFile(file, 'utf8'), afterSecond);

    // A changed earlier line breaks the chain and refuses further filing.
    await writeFile(file, afterSecond.replace('"modelTurns":2', '"modelTurns":0'));
    assert.ok((await verifyRecord(file)).some(p => /chain/.test(p)));
    await assert.rejects(fileEvidence(file, entry('codex-desktop-win32-x64', { observedAt: '2026-12-04' }), { now: '2026-12-04T10:00:00.000Z' }), /chain/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a partial or failing observation is filed as such, never as a pass', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const file = join(dir, 'record.jsonl');
    const base = entry('codex-desktop-win32-x64');
    const skipped = await fileEvidence(file, { ...base, cases: [{ scenario: 'install', status: 'skipped', note: 'no Desktop on this build' }, ...base.cases.slice(1)] }, { now: '2026-12-01T10:00:00.000Z' });
    assert.equal(skipped.result, 'partial');
    const failed = await fileEvidence(file, { ...base, observedAt: '2026-12-02', cases: [{ scenario: 'install', status: 'failed', note: 'the ZIP did not install' }, ...base.cases.slice(1)] }, { now: '2026-12-02T10:00:00.000Z' });
    assert.equal(failed.result, 'failed');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the command line prints a checklist, validates a pasted file and files it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/qualification-owner.mjs', ...args], { encoding: 'utf8' });
    const listed = run('list');
    assert.equal(listed.status, 0, listed.stderr);
    assert.match(listed.stdout, /codex-desktop-win32-x64/);
    const printed = run('checklist', '--row', 'claude-desktop-win32-arm64');
    assert.equal(printed.status, 0, printed.stderr);
    assert.match(printed.stdout, /Claude Desktop/);
    const json = run('checklist', '--row', 'claude-desktop-win32-arm64', '--template');
    assert.equal(JSON.parse(json.stdout).row, 'claude-desktop-win32-arm64');
    assert.notEqual(run('checklist', '--row', 'cursor-win32-x64').status, 0);

    const pasted = join(dir, 'pasted.json');
    const record = join(dir, 'record.jsonl');
    await writeFile(pasted, JSON.stringify(entry('claude-desktop-win32-x64', { evidenceClass: 'ci-hosted' })));
    const rejected = run('file', pasted, '--record', record);
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /ci-hosted/);
    await writeFile(pasted, JSON.stringify(entry('claude-desktop-win32-x64')));
    const dry = run('file', pasted, '--record', record, '--dry-run');
    assert.equal(dry.status, 0, dry.stderr);
    await assert.rejects(readFile(record, 'utf8'), { code: 'ENOENT' });
    const filed = run('file', pasted, '--record', record);
    assert.equal(filed.status, 0, filed.stderr);
    assert.match(filed.stdout, /sequence 1/);
    assert.equal(run('verify', '--record', record).status, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// Findings of the pre-PR review: the record must survive a Windows clone and PowerShell's habits.
test('the chain survives line-ending conversion and an upper-case hash from Get-FileHash is accepted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const file = join(dir, 'record.jsonl');
    const upper = entry('claude-desktop-win32-x64', { package: { name: 'spectorque-claude-0.3.2.zip', sha256: 'ABCDEF0123456789'.repeat(4) } });
    const first = await fileEvidence(file, upper, { now: '2026-12-01T10:00:00.000Z' });
    assert.equal(first.entry.package.sha256, 'abcdef0123456789'.repeat(4), 'stored in lower case');
    await fileEvidence(file, entry('codex-desktop-win32-x64', { observedAt: '2026-12-02' }), { now: '2026-12-02T10:00:00.000Z' });
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.replaceAll('\n', '\r\n'));
    assert.deepEqual(await verifyRecord(file), [], 'a CRLF checkout is the same record');
    await fileEvidence(file, entry('codex-desktop-win32-arm64', { observedAt: '2026-12-03' }), { now: '2026-12-03T10:00:00.000Z' });
    assert.deepEqual(await verifyRecord(file), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('an edit to the last line, a deleted middle line and a swapped pair are all detected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const file = join(dir, 'record.jsonl');
    for (const [i, id] of ['claude-desktop-win32-x64', 'codex-desktop-win32-x64', 'claude-desktop-win32-arm64'].entries()) {
      await fileEvidence(file, entry(id, { observedAt: `2026-12-0${i + 1}` }), { now: `2026-12-0${i + 1}T10:00:00.000Z` });
    }
    const lines = (await readFile(file, 'utf8')).trimEnd().split('\n');
    await writeFile(file, [lines[0], lines[1], lines[2].replace('"modelTurns":2', '"modelTurns":9')].join('\n') + '\n');
    assert.ok((await verifyRecord(file)).some(p => /line 3 was changed/.test(p)), 'the last line carries its own digest');
    await writeFile(file, [lines[0], lines[2]].join('\n') + '\n');
    assert.ok((await verifyRecord(file)).some(p => /line 2/.test(p)), 'a deleted middle line');
    await writeFile(file, [lines[1], lines[0], lines[2]].join('\n') + '\n');
    assert.ok((await verifyRecord(file)).length > 0, 'swapped lines');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('two concurrent filings cannot both take the same sequence number', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const file = join(dir, 'record.jsonl');
    const results = await Promise.allSettled([
      fileEvidence(file, entry('claude-desktop-win32-x64'), { now: '2026-12-01T10:00:00.000Z' }),
      fileEvidence(file, entry('codex-desktop-win32-x64', { observedAt: '2026-12-02' }), { now: '2026-12-02T10:00:00.000Z' }),
    ]);
    assert.ok(results.some(r => r.status === 'fulfilled'));
    assert.deepEqual(await verifyRecord(file), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a pasted file from Windows PowerShell is decoded, and bad dates and wider credentials are refused', () => {
  const text = JSON.stringify({ a: 1 });
  assert.equal(decodeText(Buffer.from('﻿' + text, 'utf8')), text, 'UTF-8 with a byte-order mark');
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])), text, 'UTF-16LE as `>` writes it in Windows PowerShell 5.1');
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { observedAt: '2026-02-31' })).some(p => /calendar/.test(p)));
  for (const secret of ['github_pat_11ABCDEFG0123456789abcdef', 'sk_live_abcdefghijklmnop1234', 'password=hunter2hunter2', 'https://user:secret@example.com/x', 'Authorization: Basic dXNlcjpwYXNzd29yZA==', 'AccountKey=abcdefghijklmnopqrstuvwxyz']) {
    const cases = entry('claude-desktop-win32-x64').cases.map((c: object, i: number) => (i === 0 ? { ...c, note: secret } : c));
    assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { cases })).some(p => /credential/i.test(p)), secret);
  }
  assert.ok(validateOwnerEvidence(entry('claude-desktop-win32-x64', { 'sk-ant-api03-abcdefghijklmnopqrstuvwx': 'x' })).some(p => /credential/i.test(p)), 'keys are scanned too');
  const plain = entry('claude-desktop-win32-x64').cases.map((c: object, i: number) => (i === 0 ? { ...c, note: 'Bearer of bad news; sk-learn is not a key; the token expired dialog was shown' } : c));
  assert.deepEqual(validateOwnerEvidence(entry('claude-desktop-win32-x64', { cases: plain })), []);
});

test('the command line fails loudly on a missing value, a damaged record and unreadable input', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-owner-'));
  try {
    const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/qualification-owner.mjs', ...args], { encoding: 'utf8' });
    assert.match(run('file', 'x.json', '--record').stderr, /needs a value/);
    const bad = join(dir, 'bad.json');
    await writeFile(bad, '{ nope');
    assert.match(run('file', bad, '--record', join(dir, 'r.jsonl')).stderr, /not JSON/);
    const record = join(dir, 'r.jsonl');
    const pasted = join(dir, 'ok.json');
    await writeFile(pasted, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(entry('claude-desktop-win32-x64')), 'utf16le')]));
    assert.equal(run('file', pasted, '--record', record).status, 0, 'a UTF-16 file from PowerShell is accepted');
    assert.match(run('file', pasted, '--record', record).stderr, /already filed/);
    await writeFile(record, (await readFile(record, 'utf8')).replace('"modelTurns":2', '"modelTurns":7'));
    const verified = run('verify', '--record', record);
    assert.equal(verified.status, 1);
    assert.match(verified.stderr, /not intact/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
