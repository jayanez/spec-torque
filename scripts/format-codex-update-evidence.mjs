// Formats the owner-run Codex Desktop update-and-repair observation (#117) from the answers the owner
// read in Desktop plus the two package ZIPs, which it hashes. It reads nothing from Desktop and posts
// nothing: the owner pastes the printed record wherever it belongs.
//
//   node scripts/format-codex-update-evidence.mjs --previous <0.3.1.zip> --current <newer.zip> \
//     --desktop-build "<Desktop version or build>" --bundled-codex "<version>" --os "<macOS version and arch>" \
//     --status-after-update stale --status-after-repair configured --write-approved yes --new-chat-view yes [--date <YYYY-MM-DD>] [--note <text>]
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const STATUSES = ['missing', 'configured', 'stale'];
const YES_NO = ['yes', 'no'];
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;

function required(options, name, allowed) {
  const value = options[name];
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing --' + name + '.');
  if (allowed && !allowed.includes(value)) throw new Error('--' + name + ' must be one of: ' + allowed.join(', ') + '.');
  return value.trim();
}

/** Free text goes into a record that other people read for its result line, so it holds one line and no control characters. */
function text(value, name) {
  if (value === undefined) return undefined;
  if (/[\p{Cc}\u2028\u2029`]/u.test(value) || value.includes('](') || value.length > 300) throw new Error('--' + name + ' must be one line of at most 300 characters, with no backtick or Markdown link.');
  return value.trim();
}

/** The version in the archive's own manifest, its SHA-256, and whether the release checksum file agrees. */
async function describePackage(path) {
  const file = resolve(path);
  const bytes = await readFile(file);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  let entries;
  try { entries = unzipSync(bytes); } catch (error) { throw new Error(basename(file) + ' is not a readable ZIP archive: ' + error.message); }
  if (!entries['plugin.json']) throw new Error(basename(file) + ' has no plugin.json: it is not a SpecTorque Codex package.');
  let manifest = {};
  try { manifest = JSON.parse(Buffer.from(entries['plugin.json']).toString('utf8')); } catch { /* reported as a missing version below */ }
  if (manifest.name !== 'spectorque') throw new Error(basename(file) + ': its plugin.json names "' + manifest.name + '", not "spectorque".');
  const version = manifest.version;
  if (typeof version !== 'string' || !VERSION.test(version)) throw new Error(basename(file) + ' has no valid plugin.json version.');
  let checksum = 'no .sha256 file beside the archive';
  let published;
  try {
    published = (await readFile(file + '.sha256', 'utf8')).trim().split(/\s+/u)[0].toLowerCase();
  } catch (error) {
    // The file is optional; one that exists but cannot be read is not.
    if (error.code !== 'ENOENT') throw new Error('Cannot read ' + basename(file) + '.sha256: ' + error.message);
  }
  if (published !== undefined) checksum = published === sha256 ? 'matches the release .sha256 file' : 'DIFFERS from the release .sha256 file';
  return { name: basename(file), version, sha256, checksum };
}

/** A date that exists: 2026-02-31 does not. */
function isRealDate(date) {
  const time = Date.parse(date + 'T00:00:00Z');
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date;
}

/** Orders the numeric parts of two versions; a prerelease suffix is not ranked. */
function compare(a, b) {
  const [x, y] = [a, b].map(version => version.split('-')[0].split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export async function formatEvidence(options) {
  const input = {
    desktopBuild: text(required(options, 'desktop-build'), 'desktop-build'),
    bundledCodex: text(required(options, 'bundled-codex'), 'bundled-codex'),
    os: text(required(options, 'os'), 'os'),
    statusAfterUpdate: required(options, 'status-after-update', STATUSES),
    statusAfterRepair: required(options, 'status-after-repair', STATUSES),
    writeApproved: required(options, 'write-approved', YES_NO),
    newChatView: required(options, 'new-chat-view', YES_NO),
  };
  const note = text(options.note, 'note');
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || !isRealDate(date)) throw new Error('--date must be YYYY-MM-DD.');
  const previous = await describePackage(required(options, 'previous'));
  const current = await describePackage(required(options, 'current'));

  const problems = [];
  if (compare(previous.version, current.version) >= 0) problems.push('the current package is not newer than the previous one (' + previous.version + ' to ' + current.version + ')');
  if (previous.sha256 === current.sha256) problems.push('the two packages have the same SHA-256');
  if (previous.checksum.startsWith('DIFFERS') || current.checksum.startsWith('DIFFERS')) problems.push('a package differs from its release .sha256 file');
  if (input.statusAfterUpdate !== 'stale') problems.push('`$spec-setup` reported `' + input.statusAfterUpdate + '` after the update, not `stale`');
  if (input.writeApproved !== 'yes') problems.push('the protected write was not approved in Desktop');
  if (input.statusAfterRepair !== 'configured') problems.push('`$spec-setup` reported `' + input.statusAfterRepair + '` after the repair, not `configured`');
  if (input.newChatView !== 'yes') problems.push('`$spec-view` in a new chat did not render the assessment of this worktree');

  const lines = [
    '### Codex Desktop update-and-repair observation (#117, owner-run)',
    '',
    '- Date: ' + date,
    '- Installed build: Codex Desktop ' + input.desktopBuild + ', bundled Codex ' + input.bundledCodex + ', ' + input.os,
    '- Previous package: `' + previous.name + '` (plugin.json ' + previous.version + '), SHA-256 `' + previous.sha256 + '` (' + previous.checksum + ')',
    '- Current package: `' + current.name + '` (plugin.json ' + current.version + '), SHA-256 `' + current.sha256 + '` (' + current.checksum + ')',
    '- `$spec-setup` after the plugin update: `' + input.statusAfterUpdate + '` (expected `stale`)',
    '- Protected `.codex/config.toml` write approved in Desktop: ' + input.writeApproved,
    '- `$spec-setup` after the repair: `' + input.statusAfterRepair + '` (expected `configured`)',
    '- `$spec-view` in a new local chat rendered this worktree\'s assessment: ' + input.newChatView,
    ...(note ? ['- Note: ' + note] : []),
    '',
    problems.length ? 'Result: NOT MET, because ' + problems.join('; ') + '.' : 'Result: MET (answers reported by the owner; both packages hashed here).',
    '',
    'Recorded by the owner from the installed Codex Desktop. This record was formatted by `scripts/format-codex-update-evidence.mjs`, which hashed the two ZIPs and read nothing from Desktop; it is native client evidence only for the build named above.',
    '',
  ];
  return { met: problems.length === 0, problems, text: lines.join('\n') };
}

const OPTIONS = ['previous', 'current', 'desktop-build', 'bundled-codex', 'os', 'status-after-update', 'status-after-repair', 'write-approved', 'new-chat-view', 'date', 'note'];

function parseArguments(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    if (!flag.startsWith('--') || argv[i + 1] === undefined) throw new Error('Expected --name value pairs; got ' + flag + '.');
    const name = flag.slice(2);
    if (!OPTIONS.includes(name)) throw new Error('Unknown option ' + flag + '.');
    if (name in options) throw new Error('Option ' + flag + ' given twice.');
    options[name] = argv[i + 1];
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { met, text: record } = await formatEvidence(parseArguments(process.argv.slice(2)));
    process.stdout.write(record);
    // A NOT MET record is printed, but a script that chains on this command must not read it as success.
    if (!met) process.exitCode = 2;
  } catch (error) {
    process.stderr.write(String(error.message ?? error) + '\n');
    process.exitCode = 1;
  }
}
