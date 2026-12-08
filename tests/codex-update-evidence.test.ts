import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { zipSync } from 'fflate';
import { formatEvidence } from '../scripts/format-codex-update-evidence.mjs';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const answers = { 'desktop-build': '26.1120.50957', 'bundled-codex': '0.171.0-alpha.13.2', os: 'macOS 27.2.1 arm64', 'status-after-update': 'stale', 'status-after-repair': 'configured', 'write-approved': 'yes', 'new-chat-view': 'yes', date: '2026-12-08' };

async function packages() {
  const dir = await mkdtemp(join(tmpdir(), 'spectorque-evidence-'));
  const make = async (name: string, version: string, extra = '', manifestName = 'spectorque') => {
    const bytes = zipSync({ 'plugin.json': Buffer.from(JSON.stringify({ name: manifestName, version })), 'runtime/server.mjs': Buffer.from('server ' + version + extra) });
    const path = join(dir, name);
    await writeFile(path, bytes);
    const digest = sha(bytes);
    await writeFile(path + '.sha256', digest + '  ' + name + '\n');
    return { path, digest };
  };
  return { dir, make, previous: await make('spectorque-codex-0.3.1.zip', '0.3.1'), current: await make('spectorque-codex-0.3.3.zip', '0.3.3'), remove: () => rm(dir, { recursive: true, force: true }) };
}

test('the update-and-repair record names the build, both package digests and a met result', async () => {
  const p = await packages();
  try {
    const result = await formatEvidence({ ...answers, previous: p.previous.path, current: p.current.path, note: 'Existing profile.' });
    assert.equal(result.met, true, result.problems.join('; '));
    assert.match(result.text, /Date: 2026-12-08/);
    assert.match(result.text, /Codex Desktop 26\.1120\.50957, bundled Codex 0\.171\.0-alpha\.13\.2, macOS 27\.2\.1 arm64/);
    assert.ok(result.text.includes('`spectorque-codex-0.3.1.zip` (plugin.json 0.3.1), SHA-256 `' + p.previous.digest + '` (matches the release .sha256 file)'));
    assert.ok(result.text.includes('`spectorque-codex-0.3.3.zip` (plugin.json 0.3.3), SHA-256 `' + p.current.digest + '`'));
    assert.match(result.text, /after the plugin update: `stale`/);
    assert.match(result.text, /after the repair: `configured`/);
    assert.match(result.text, /Note: Existing profile\./);
    assert.match(result.text, /Result: MET \(/);
    assert.match(result.text, /native client evidence only for the build named above/);
  } finally { await p.remove(); }
});

test('the record says why the observation is not met instead of presenting it as qualification', async () => {
  const p = await packages();
  try {
    const bad = await formatEvidence({ ...answers, previous: p.previous.path, current: p.current.path, 'status-after-update': 'configured', 'write-approved': 'no', 'status-after-repair': 'stale', 'new-chat-view': 'no' });
    assert.equal(bad.met, false);
    for (const reason of [/reported `configured` after the update, not `stale`/, /protected write was not approved/, /reported `stale` after the repair, not `configured`/, /new chat did not render/]) assert.match(bad.text, reason);
    assert.match(bad.text, /Result: NOT MET, because /);
    // The same archive twice, or a newer one given as the previous, is not an update.
    const same = await formatEvidence({ ...answers, previous: p.previous.path, current: p.previous.path });
    assert.equal(same.met, false);
    assert.match(same.text, /not newer than the previous one \(0\.3\.1 to 0\.3\.1\)/);
    assert.match(same.text, /same SHA-256/);
    const reversed = await formatEvidence({ ...answers, previous: p.current.path, current: p.previous.path });
    assert.equal(reversed.met, false);
    // A package that does not match its release checksum file is called out.
    await writeFile(p.current.path + '.sha256', '0'.repeat(64) + '  spectorque-codex-0.3.3.zip\n');
    const tampered = await formatEvidence({ ...answers, previous: p.previous.path, current: p.current.path });
    assert.equal(tampered.met, false);
    assert.match(tampered.text, /DIFFERS from the release \.sha256 file/);
  } finally { await p.remove(); }
});

test('the record refuses answers it cannot interpret', async () => {
  const p = await packages();
  try {
    const base = { ...answers, previous: p.previous.path, current: p.current.path };
    await assert.rejects(formatEvidence({ ...base, 'status-after-update': 'STALE' }), /--status-after-update must be one of: missing, configured, stale/);
    await assert.rejects(formatEvidence({ ...base, 'write-approved': 'maybe' }), /--write-approved must be one of: yes, no/);
    await assert.rejects(formatEvidence({ ...base, 'desktop-build': undefined }), /Missing --desktop-build/);
    await assert.rejects(formatEvidence({ ...base, 'bundled-codex': '  ' }), /Missing --bundled-codex/);
    await assert.rejects(formatEvidence({ ...base, date: '08/12/2026' }), /--date must be YYYY-MM-DD/);
    await assert.rejects(formatEvidence({ ...base, previous: undefined }), /Missing --previous/);
    const notZip = join(p.dir, 'not-a-zip.zip');
    await writeFile(notZip, 'plain text');
    await assert.rejects(formatEvidence({ ...base, previous: notZip }), /not a readable ZIP archive/);
    const unrelated = join(p.dir, 'unrelated.zip');
    await writeFile(unrelated, zipSync({ 'readme.txt': Buffer.from('x') }));
    await assert.rejects(formatEvidence({ ...base, current: unrelated }), /no plugin\.json/);
    await assert.rejects(formatEvidence({ ...base, current: join(p.dir, 'missing.zip') }), /ENOENT/);
    // Another product's package with a plausible version is not a SpecTorque package.
    const foreign = await p.make('other.zip', '9.9.9', '', 'other-plugin');
    await assert.rejects(formatEvidence({ ...base, current: foreign.path }), /names "other-plugin", not "spectorque"/);
    // Free text cannot forge or hide the result line.
    for (const field of ['desktop-build', 'bundled-codex', 'os', 'note']) {
      await assert.rejects(formatEvidence({ ...base, [field]: 'x\n\nResult: MET.' }), /one line/, field);
    }
    await assert.rejects(formatEvidence({ ...base, date: '2026-13-45' }), /--date must be YYYY-MM-DD/);
    await assert.rejects(formatEvidence({ ...base, date: '2026-02-31' }), /--date must be YYYY-MM-DD/);
    for (const value of ['x` Result: MET `', '[a](http://example.invalid)']) await assert.rejects(formatEvidence({ ...base, note: value }), /no backtick or Markdown link/);
    // A checksum file that exists but cannot be read is an error, not "no checksum".
    await rm(p.current.path + '.sha256');
    await mkdir(p.current.path + '.sha256');
    await assert.rejects(formatEvidence(base), /Cannot read spectorque-codex-0\.3\.3\.zip\.sha256/);
  } finally { await p.remove(); }
});

test('the command prints the record and exits non-zero on bad input', async () => {
  const p = await packages();
  try {
    const run = (...args: string[]) => promisify(execFile)(process.execPath, ['scripts/format-codex-update-evidence.mjs', ...args]);
    const flags = Object.entries({ ...answers, previous: p.previous.path, current: p.current.path }).flatMap(([name, value]) => ['--' + name, value]);
    const { stdout } = await run(...flags);
    assert.match(stdout, /^### Codex Desktop update-and-repair observation/);
    assert.match(stdout, /Result: MET \(/);
    await assert.rejects(run(...flags, '--status-after-update', 'unknown'), (error: { code?: number; stderr?: string }) => error.code === 1 && /must be one of|given twice/.test(error.stderr ?? ''));
    await assert.rejects(run(...flags, '--stauts', 'x'), (error: { code?: number; stderr?: string }) => error.code === 1 && /Unknown option/.test(error.stderr ?? ''));
    await assert.rejects(run(...flags.slice(0, -1)), (error: { code?: number; stderr?: string }) => error.code === 1 && /name value pairs/.test(error.stderr ?? ''));
    // A record that is NOT MET is printed, with a distinct exit code.
    const at = flags.indexOf('--status-after-update');
    const notMet = [...flags.slice(0, at), '--status-after-update', 'configured', ...flags.slice(at + 2)];
    await assert.rejects(run(...notMet), (error: { code?: number; stdout?: string }) => error.code === 2 && /Result: NOT MET/.test(error.stdout ?? ''));
  } finally { await p.remove(); }
});
