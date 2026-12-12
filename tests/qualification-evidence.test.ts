// Uniform qualification evidence (#34): the record builder, its validator, the Markdown summary,
// the coverage and unsupported-combination data, and the command line used by the workflows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  SCHEMA, buildRecord, fixtureDigest, fromNative, renderMarkdown, renderMatrixMarkdown, validateRecord,
} from '../scripts/qualification-evidence.mjs';
import { COVERAGE, HOSTS, MATRIX, SCENARIOS } from '../scripts/qualification-data.mjs';

const sha = 'a'.repeat(64);
const facts = {
  os: { platform: 'win32', arch: 'x64', release: '10.0.26100', version: 'Windows Server 2025 Datacenter' },
  node: 'v22.23.4',
  runner: { label: 'windows-latest', image: 'win25/20261201.1', architecture: 'X64' },
  run: { id: '123', attempt: '1', url: 'https://github.com/jayanez/spec-torque/actions/runs/123', commit: 'f'.repeat(40), workflow: 'Qualify Windows', job: 'codex-cli' },
  at: '2026-12-09T10:00:00.000Z',
};
const claudeNative = {
  zip: 'artifacts/spectorque-claude-0.3.2.zip', sha256: sha, claude: '2.1.311 (Claude Code)', node: 'v22.23.4', platform: 'win32/x64', osRelease: '10.0.26100',
  profile: 'isolated', modelPrompts: 0, trustDialogs: [], result: 'passed',
  cases: [{ name: 'en: pane loads' }, { name: 'unreadable source reports the read failure', skipped: true, reason: 'POSIX permissions cannot be set on Windows' }],
  network: { boundary: 'windows-firewall-client', requests: ['CONNECT downloads.claude.ai:443'] },
};
const input = (host: string, native: unknown, extra: Record<string, unknown> = {}) => ({
  host, variant: 'win32-x64', native, facts, fixtures: [{ name: 'en-draft', sha256: sha }, { name: 'es-draft', sha256: sha }], ...extra,
});

test('a Claude Code record states the facts #34 asks for and is valid', () => {
  const record = buildRecord(input('claude-code', claudeNative));
  assert.equal(record.schema, SCHEMA);
  assert.equal(record.evidenceClass, 'ci-hosted');
  assert.deepEqual(record.os, { platform: 'win32', arch: 'x64', release: '10.0.26100', version: 'Windows Server 2025 Datacenter', runner: 'windows-latest', image: 'win25/20261201.1', emulated: false });
  assert.deepEqual(record.client, { name: 'Claude Code', version: '2.1.311' });
  assert.equal(record.package.sha256, sha);
  assert.equal(record.profile, 'isolated');
  assert.equal(record.trust, 'trusted');
  assert.deepEqual(record.fixtures.map((f: { name: string }) => f.name), ['en-draft', 'es-draft']);
  assert.equal(record.result, 'passed');
  assert.deepEqual(record.cases.map((c: { status: string }) => c.status), ['passed', 'skipped']);
  assert.match(record.cases[1].reason, /POSIX/);
  assert.deepEqual(validateRecord(record), []);
});

test('the evidence class of a CI record is always ci-hosted and a desktop class is refused', () => {
  assert.throws(() => buildRecord(input('claude-code', claudeNative, { evidenceClass: 'installed-desktop' })), /ci-hosted/);
  const record = buildRecord(input('claude-code', claudeNative));
  assert.ok(validateRecord({ ...record, evidenceClass: 'installed-desktop' }).some((p: string) => /ci-hosted/.test(p)));
});

test('a Node build that differs from the runner architecture is recorded as emulated', () => {
  const record = buildRecord(input('claude-code', claudeNative, { facts: { ...facts, runner: { ...facts.runner, architecture: 'ARM64' } } }));
  assert.equal(record.os.emulated, true);
});

test('a missing native result becomes a failed record, never a pass', () => {
  const record = buildRecord(input('claude-code', undefined));
  assert.equal(record.result, 'failed');
  assert.equal(record.cases[0].status, 'failed');
  assert.match(record.cases[0].reason, /native evidence/i);
  assert.equal(record.scenarios.install.status, 'failed');
});

test('a digest supplied from the installed artifact must match the one the client script recorded', () => {
  assert.throws(() => buildRecord(input('claude-code', claudeNative, { packageSha256: 'b'.repeat(64) })), /digest/i);
  assert.equal(buildRecord(input('claude-code', claudeNative, { packageSha256: sha })).package.sha256, sha);
});

test('scenario status follows what each script asserts and the result', () => {
  const claude = buildRecord(input('claude-code', claudeNative));
  assert.equal(claude.scenarios.install.status, 'passed');
  const codex = buildRecord(input('codex-cli', {
    codex: 'codex-cli 0.170.0', node: 'v22.23.4', platform: 'win32/x64', inferenceRequests: 0,
    results: ['en', 'es'].map(language => ({
      language, skills: ['spec-author', 'spec-refine', 'spec-review'], tools: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'spectorque_status'], before: '1', after: '2',
      proposalDoesNotWrite: true, rejectionDoesNotWrite: true, staleSourcePreserved: true, workbenchApply: true, exportedReport: true, jsonZipHandoff: '/x',
    })),
  }, { packageSha256: sha }));
  assert.equal(codex.result, 'passed');
  assert.equal(codex.cases.length, 14);
  assert.equal(codex.scenarios['same-scope-refresh'].status, 'passed');
  // One observation missing from the script's own evidence fails the run instead of being assumed.
  const noStale = buildRecord(input('codex-cli', { codex: 'codex-cli 0.170.0', platform: 'win32/x64', inferenceRequests: 0, results: [{ language: 'en', skills: [], tools: [] }, { language: 'es' }] }, { packageSha256: sha }));
  assert.equal(noStale.result, 'failed');
  assert.match(noStale.cases.find((c: { status: string }) => c.status === 'failed').reason, /not observed/);
  assert.equal(codex.scenarios.uninstall.status, 'not-applicable');
  assert.match(codex.scenarios.uninstall.reason, /codex-cli-install/);
  const failed = buildRecord(input('claude-code', { ...claudeNative, result: 'failed', error: 'boom' }));
  assert.equal(failed.result, 'failed');
  assert.equal(failed.scenarios.install.status, 'failed');
  assert.equal(failed.error, 'boom');
  for (const id of SCENARIOS.map((s: { id: string }) => s.id)) assert.ok(claude.scenarios[id], id);
});

test('every host has a coverage entry for every scenario', () => {
  for (const host of Object.keys(HOSTS)) {
    for (const { id } of SCENARIOS) {
      const entry = COVERAGE[host]?.[id];
      assert.ok(entry && ['asserted', 'not-asserted', 'not-applicable'].includes(entry.status), `${host}/${id}`);
      if (entry.status !== 'asserted') assert.ok(entry.reason, `${host}/${id} states why`);
    }
  }
});

test('adapters read each client script\'s own evidence', () => {
  const opencode = fromNative('opencode', {
    commit: 'c'.repeat(40), cleanSource: true, node: 'v22.23.4', platform: 'win32', architecture: 'arm64', osRelease: '10.0.26200', osVersion: 'Windows 11 Enterprise',
    variant: 'windows-arm64', sha256: sha, opencode: 'opencode v2.1.4', results: { en: 'passed', es: 'passed' }, networkBoundary: 'windows-firewall', blockedProxyDestinations: [],
  });
  assert.deepEqual(opencode.client, { name: 'OpenCode', version: '2.1.4' });
  assert.equal(opencode.result, 'passed');
  assert.deepEqual(opencode.cases.map((c: { name: string }) => c.name), ['en: native TUI walkthrough', 'es: native TUI walkthrough']);
  assert.equal(opencode.packageSha256, sha);
  assert.equal(fromNative('opencode', { ...opencode, results: { en: 'passed' }, sha256: sha }).result, 'failed');

  const vscode = fromNative('vscode', { vscode: '1.147.0', node: 'v22.20.0', platform: 'win32', installedVsix: true, panelRendered: true, rejected: true, applied: true, staleRejected: true, exported: true, zipExported: true, singletonPanel: true, serverStopped: true, changedSet: true, changedBase: true, uninstalled: true });
  assert.deepEqual(vscode.client, { name: 'Visual Studio Code', version: '1.147.0' });
  assert.equal(vscode.result, 'passed');
  assert.equal(vscode.trust, 'trusted');
  const incomplete = fromNative('vscode', { vscode: '1.147.0', platform: 'win32', panelRendered: true, rejected: false });
  assert.equal(incomplete.result, 'failed');

  const restricted = fromNative('vscode-restricted', { vscode: '1.147.0', platform: 'win32', restrictedMode: true, commandBlocked: true, noPanel: true });
  assert.equal(restricted.trust, 'restricted');
  assert.equal(restricted.result, 'passed');

  const pi = fromNative('pi', { pi: '1.5.2', package: { name: 'pi-spectorque', version: '0.3.2', sha256: sha }, node: 'v22.23.4', platform: 'win32/arm64', result: 'passed', cases: [{ name: 'en/text: exact summary' }] });
  assert.deepEqual(pi.client, { name: 'Pi', version: '1.5.2' });
  assert.equal(pi.packageSha256, sha);
  assert.equal(pi.trust, 'untrusted-and-trusted');
});

test('validation names every defect it finds', () => {
  const good = buildRecord(input('claude-code', claudeNative));
  const defects = (change: Record<string, unknown>) => validateRecord({ ...good, ...change });
  assert.ok(defects({ schema: 'x' }).some((p: string) => /schema/.test(p)));
  assert.ok(defects({ host: 'nope' }).some((p: string) => /host/.test(p)));
  assert.ok(defects({ package: { ...good.package, sha256: 'xyz' } }).some((p: string) => /digest/.test(p)));
  assert.ok(defects({ cases: [] }).some((p: string) => /cases/.test(p)));
  assert.ok(defects({ cases: [{ name: 'a', status: 'skipped' }] }).some((p: string) => /reason/.test(p)));
  assert.ok(defects({ cases: [{ name: 'a', status: 'failed', reason: 'x' }] }).some((p: string) => /result/.test(p)));
  assert.ok(defects({ trust: 'maybe' }).some((p: string) => /trust/.test(p)));
  assert.ok(defects({ fixtures: [] }).some((p: string) => /fixture/.test(p)));
  assert.ok(defects({ client: { name: 'Claude Code' } }).some((p: string) => /client/.test(p)));
  assert.ok(defects({ os: { ...good.os, runner: undefined } }).some((p: string) => /runner/.test(p)));
  assert.ok(defects({ scenarios: {} }).some((p: string) => /scenario/.test(p)));
});

test('the Markdown summary shows the record and escapes table cells', () => {
  const record = buildRecord(input('claude-code', { ...claudeNative, cases: [{ name: 'a | b' }, ...claudeNative.cases] }));
  const text = renderMarkdown(record);
  assert.match(text, /^### Claude Code 2\.1\.311 · win32\/x64 · passed/m);
  assert.match(text, /ci-hosted/);
  assert.doesNotMatch(text, /installed-desktop/);
  assert.match(text, /a \\\| b/);
  assert.match(text, new RegExp(sha));
  assert.match(text, /POSIX permissions cannot be set on Windows/);
  assert.match(text, /windows-latest/);
  assert.match(text, /\| Trust denial \| not-covered \|/);
});

test('fixture digests follow the bytes and not the order of discovery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-fixture-'));
  try {
    await mkdir(join(dir, 'fixtures/one/specs'), { recursive: true });
    await writeFile(join(dir, 'fixtures/one/specs/b.md'), 'b');
    await writeFile(join(dir, 'fixtures/one/a.md'), 'a');
    const first = await fixtureDigest(dir, ['one']);
    assert.equal(first[0].name, 'one');
    assert.equal(first[0].files, 2);
    assert.match(first[0].sha256, /^[0-9a-f]{64}$/);
    assert.deepEqual(await fixtureDigest(dir, ['one']), first);
    await writeFile(join(dir, 'fixtures/one/a.md'), 'changed');
    assert.notEqual((await fixtureDigest(dir, ['one']))[0].sha256, first[0].sha256);
    await assert.rejects(fixtureDigest(dir, ['missing']), /fixture/i);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the unsupported-combination matrix is explicit data', () => {
  const ids = MATRIX.map((row: { id: string }) => row.id);
  assert.equal(new Set(ids).size, ids.length);
  const status = (id: string) => MATRIX.find((row: { id: string }) => row.id === id)?.status;
  for (const arch of ['x64', 'arm64']) {
    assert.equal(status(`codex-desktop-win32-${arch}`), 'owner-run');
    assert.equal(status(`claude-desktop-win32-${arch}`), 'owner-run');
    assert.equal(status(`cursor-win32-${arch}`), 'inaccessible');
    for (const host of ['claude-code', 'codex-cli', 'codex-cli-install', 'pi', 'vscode', 'vscode-restricted', 'opencode']) assert.equal(status(`${host}-win32-${arch}`), 'ci-automated', `${host}-${arch}`);
  }
  assert.equal(status('opencode-win32-arm64-baseline'), 'unsupported');
  for (const row of MATRIX) {
    assert.ok(['ci-automated', 'owner-run', 'inaccessible', 'unsupported'].includes(row.status));
    assert.ok(row.reason || row.status === 'ci-automated', row.id);
    if (row.status === 'ci-automated') {
      assert.equal(row.evidenceClass, 'ci-hosted');
      const workflow = readFileSync(resolve('.github/workflows', row.workflow!), 'utf8');
      assert.ok(workflow.includes(row.runner!), `${row.id}: ${row.workflow} uses ${row.runner}`);
      assert.ok(new RegExp(`^  ${row.job}:`, 'm').test(workflow), `${row.id}: job ${row.job} in ${row.workflow}`);
    } else if (row.status === 'owner-run') {
      assert.equal(row.evidenceClass, 'installed-desktop');
    }
  }
  const markdown = renderMatrixMarkdown();
  for (const id of ids) assert.ok(markdown.includes('`' + id + '`'), id);
});

test('the matrix and its explanation are documented in English and Spanish', () => {
  for (const file of ['docs/windows-qualification.md', 'docs/windows-qualification.es.md']) {
    assert.ok(existsSync(file), file);
    const text = readFileSync(file, 'utf8');
    for (const row of MATRIX) assert.ok(text.includes('`' + row.id + '`'), `${file} lists ${row.id}`);
  }
});

test('the command line writes JSON and Markdown, appends the job summary and never hides a failed result', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-evidence-'));
  try {
    const native = join(dir, 'native.json');
    await writeFile(native, JSON.stringify(claudeNative));
    const summary = join(dir, 'summary.md');
    const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/qualification-evidence.mjs', 'record', '--out', join(dir, 'out'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary, RUNNER_OS: 'Windows', RUNNER_ARCH: 'X64', GITHUB_RUN_ID: '9', GITHUB_RUN_ATTEMPT: '1', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'jayanez/spec-torque', GITHUB_SHA: 'd'.repeat(40), GITHUB_WORKFLOW: 'wf', GITHUB_JOB: 'job', ImageOS: 'win25', ImageVersion: '1.2.3' },
    });
    const ok = run('--host', 'claude-code', '--variant', 'win32-x64', '--runner', 'windows-latest', '--native', native, '--fixtures', 'en-draft,es-draft', '--summary');
    assert.equal(ok.status, 0, ok.stderr);
    const record = JSON.parse(await readFile(join(dir, 'out/claude-code-win32-x64.json'), 'utf8'));
    assert.equal(record.run.id, '9');
    assert.equal(record.run.url, 'https://github.com/jayanez/spec-torque/actions/runs/9');
    assert.equal(record.os.runner, 'windows-latest');
    assert.equal(record.fixtures[0].name, 'en-draft');
    assert.match(record.fixtures[0].sha256, /^[0-9a-f]{64}$/);
    assert.match(await readFile(join(dir, 'out/claude-code-win32-x64.md'), 'utf8'), /Claude Code 2\.1\.311/);
    assert.match(await readFile(summary, 'utf8'), /Claude Code 2\.1\.311/);

    const missing = run('--host', 'claude-code', '--variant', 'win32-arm64', '--runner', 'windows-11-arm', '--native', join(dir, 'absent.json'), '--fixtures', 'en-draft');
    assert.equal(missing.status, 1, 'a failed record is written, then the step fails with it');
    assert.match(missing.stderr, /recorded as failed/);
    assert.equal(JSON.parse(await readFile(join(dir, 'out/claude-code-win32-arm64.json'), 'utf8')).result, 'failed');

    const mismatch = run('--host', 'claude-code', '--variant', 'win32-x64', '--runner', 'windows-latest', '--native', native, '--package', native, '--fixtures', 'en-draft');
    assert.notEqual(mismatch.status, 0);
    assert.match(mismatch.stderr, /digest/i);
    const unknown = run('--host', 'emacs', '--variant', 'win32-x64', '--runner', 'windows-latest', '--native', native);
    assert.notEqual(unknown.status, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// Findings of the pre-PR review: a record must not read as passed when the run did not observe something.
test('a restricted VS Code record goes through the same builder and the mode follows the host', () => {
  const restrictedNative = { vscode: '1.149.0', platform: 'win32', restrictedMode: true, commandBlocked: true, noPanel: true, sha256: sha };
  const record = buildRecord(input('vscode-restricted', restrictedNative));
  assert.equal(record.result, 'passed');
  assert.equal(record.trust, 'restricted');
  assert.equal(record.scenarios['trust-denial'].status, 'passed');
  assert.equal(record.scenarios.exports.status, 'not-applicable');
  assert.deepEqual(validateRecord(record), []);
  // Evidence of the other mode is a failure, in both directions.
  assert.equal(buildRecord(input('vscode', restrictedNative)).result, 'failed');
  const trustedNative = { vscode: '1.149.0', platform: 'win32', installedVsix: true, panelRendered: true, rejected: true, applied: true, staleRejected: true, exported: true, zipExported: true, singletonPanel: true, serverStopped: true, changedSet: true, changedBase: true, uninstalled: true, sha256: sha };
  assert.equal(buildRecord(input('vscode', trustedNative)).result, 'passed');
  assert.equal(buildRecord(input('vscode-restricted', trustedNative)).result, 'failed');
  assert.equal(buildRecord(input('vscode', { ...trustedNative, installedVsix: false })).result, 'failed');
});

test('the Codex install record follows the script\'s verdict and error, not the number of cases it reached', () => {
  const base = { codex: 'codex-cli 0.170.0', platform: 'win32/x64', cases: [{ name: 'install' }] };
  const partial = buildRecord(input('codex-cli-install', { ...base, inferenceRequests: 0, result: 'failed', error: 'boom' }, { packageSha256: sha }));
  assert.equal(partial.result, 'failed');
  assert.equal(partial.error, 'boom');
  assert.equal(partial.scenarios.uninstall.status, 'failed');
  assert.equal(buildRecord(input('codex-cli-install', { ...base, inferenceRequests: 0, result: 'passed' }, { packageSha256: sha })).result, 'passed');
  assert.equal(buildRecord(input('codex-cli-install', { ...base, result: 'passed' }, { packageSha256: sha })).result, 'failed', 'a missing request count is not zero requests');
  assert.equal(buildRecord(input('codex-cli-install', { ...base, inferenceRequests: 2, result: 'passed' }, { packageSha256: sha })).result, 'failed');
});

test('a skipped Pi terminal check fails the record, and a missing proxy observation fails OpenCode', () => {
  const pi = { pi: '1.5.2', package: { name: 'pi-spectorque', version: '0.3.2', sha256: sha }, platform: 'win32/x64', result: 'passed' };
  const skipped = buildRecord(input('pi', { ...pi, cases: [{ name: 'en/text' }, { name: 'en/terminal', status: 'skipped', reason: 'no --terminal-driver was supplied' }] }));
  assert.equal(skipped.result, 'failed');
  assert.match(skipped.cases[1].reason, /unobserved/);
  const opencode = { sha256: sha, opencode: 'opencode v2.1.4', platform: 'win32', results: { en: 'passed', es: 'passed' }, networkBoundary: 'windows-firewall' };
  assert.equal(buildRecord(input('opencode', opencode)).result, 'failed');
  assert.equal(buildRecord(input('opencode', { ...opencode, blockedProxyDestinations: [] })).result, 'passed');
  assert.equal(buildRecord(input('opencode', { ...opencode, blockedProxyDestinations: ['CONNECT example.com:443'] })).result, 'failed');
});

test('every automated row has a record step for its host in its workflow, and no workflow records an unknown host', () => {
  for (const row of MATRIX.filter(r => r.status === 'ci-automated')) {
    const workflow = readFileSync(resolve('.github/workflows', row.workflow!), 'utf8');
    assert.ok(workflow.includes(`record --host ${row.host} `), `${row.id}: ${row.workflow} records ${row.host}`);
  }
  const known = new Set(MATRIX.map(r => r.host));
  for (const file of ['qualify-claude.yml', 'qualify-opencode.yml', 'qualify-pi.yml', 'qualify-windows.yml']) {
    for (const [, host] of readFileSync(resolve('.github/workflows', file), 'utf8').matchAll(/record --host (\S+)/g)) assert.ok(known.has(host), `${file}: ${host}`);
  }
});

test('an unreadable native file, an empty package path and an unknown fixture are refused rather than guessed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stq-evidence-'));
  try {
    const bad = join(dir, 'bad.json');
    await writeFile(bad, '{ not json');
    const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/qualification-evidence.mjs', 'record', '--out', join(dir, 'out'), '--host', 'claude-code', '--variant', 'win32-x64', '--runner', 'windows-latest', '--fixtures', 'en-draft', ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_RUN_ID: '1' } });
    const unreadable = run('--native', bad);
    assert.equal(unreadable.status, 1);
    assert.match(unreadable.stderr, /unreadable/);
    const empty = run('--native', bad, '--package', '');
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /empty path/);
    assert.match(run('--native', join(dir, 'absent.json'), '--fixtures', 'no-such-fixture').stderr, /Unknown fixture/);
    assert.match(spawnSync(process.execPath, ['scripts/qualification-evidence.mjs', 'matrix'], { encoding: 'utf8' }).stdout, /codex-desktop-win32-x64/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Markdown cells escape backslashes before pipes, so a Windows path cannot hide a column break', () => {
  const record = buildRecord(input('claude-code', { ...claudeNative, cases: [{ name: 'path C:\\Users\\x\\ | next' }] }));
  assert.match(renderMarkdown(record), /path C:\\\\Users\\\\x\\\\ \\\| next/);
});
