import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// Validates and files the evidence an owner pastes after an installed-editor run (Cursor, GitHub
// Copilot in VS Code, Codex IDE). The log is append-only and hash-chained: every line holds the
// SHA-256 of the line before it, so an edited or removed earlier line is found by `verify`. The head
// hash that `file` and `verify` print can be pinned (`verify --head <sha256>`, for example the head
// recorded in the base branch) to also catch an edit of the last line or a truncated tail. The checklists
// are in docs/editor-matrix.md. Nothing here runs an editor, calls a model or sends a file anywhere.
//   node scripts/editor-evidence.mjs template <row>
//   node scripts/editor-evidence.mjs validate <record.json | ->
//   node scripts/editor-evidence.mjs file <record.json | -> [--log docs/evidence/editor-matrix.jsonl]
//   node scripts/editor-evidence.mjs verify [--log ...] [--head <sha256>] [--allow-empty]

const DEFAULT_LOG = resolve(import.meta.dirname, '../docs/evidence/editor-matrix.jsonl');
const SCHEMA = 1;
const RESULTS = ['pass', 'fail', 'not-run', 'not-applicable'];
const BASELINE = ['install', 'command', 'render', 'scope', 'evidence', 'reject', 'accept', 'stale', 'export', 'lifecycle', 'restricted', 'spanish', 'no-model'];
export const ROWS = {
  cursor: { editor: 'Cursor', match: /cursor/iu, checks: [...BASELINE, 'mcp-config', 'mcp-connected', 'skills', 'handoff'] },
  copilot: { editor: 'Visual Studio Code with GitHub Copilot', match: /copilot/iu, checks: [...BASELINE, 'mcp-config', 'mcp-trust-prompt', 'mcp-connected', 'skills', 'handoff'] },
  'codex-ide': { editor: 'Visual Studio Code with the Codex extension', match: /codex/iu, checks: [...BASELINE, 'coexistence', 'mcp-config', 'mcp-connected', 'skills', 'handoff'] },
};
const SOURCES = ['open-vsx', 'marketplace', 'github-release', 'local-vsix'];
// Shapes of credentials that must never be filed: the log is committed and cannot be redacted without breaking its chain.
const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|npm_[A-Za-z0-9]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}|(?:Bearer|Basic) [A-Za-z0-9._=+/]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/u;

export function template(row) {
  if (!ROWS[row]) throw new Error(`Unknown row "${row}". Rows: ${Object.keys(ROWS).join(', ')}.`);
  return {
    row, date: 'YYYY-MM-DD', operator: 'your name or handle', evidenceClass: 'installed-editor',
    editor: { name: ROWS[row].editor, version: '' },
    os: '', spectorque: { version: '', vsixSource: SOURCES.join(' | '), vsixSha256: null, commit: null },
    // modelTurn: a handoff turn was submitted. baselineModelTurn: a turn was submitted while the baseline checks ran (must be false for no-model).
    assistant: { name: '', version: '', route: '', authenticated: false, modelTurn: false, baselineModelTurn: false },
    language: 'en | es | both',
    checks: ROWS[row].checks.map(id => ({ id, result: RESULTS.join(' | '), observed: '' })),
    limits: '',
  };
}

const isCalendarDate = text => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};

/** The problems found in a pasted record; an empty list means it can be filed. */
export function validate(record) {
  const problems = [];
  const bad = message => problems.push(message);
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['The record must be a JSON object.'];
  const spec = ROWS[record.row];
  if (!spec) bad(`row must be one of: ${Object.keys(ROWS).join(', ')}.`);
  if (typeof record.date !== 'string' || !isCalendarDate(record.date)) bad('date must be a real calendar date, YYYY-MM-DD.');
  if (!String(record.operator ?? '').trim()) bad('operator is required.');
  if (record.evidenceClass !== 'installed-editor') bad('evidenceClass must be "installed-editor"; CI, terminal and browser evidence are filed elsewhere.');
  for (const [path, value] of [['editor.name', record.editor?.name], ['editor.version', record.editor?.version], ['os', record.os], ['spectorque.version', record.spectorque?.version], ['assistant.name', record.assistant?.name], ['assistant.version', record.assistant?.version], ['assistant.route', record.assistant?.route]]) {
    if (typeof value !== 'string' || !value.trim()) bad(`${path} is required.`);
  }
  if (spec && typeof record.editor?.name === 'string' && !spec.match.test(record.editor.name)) bad(`editor.name does not match the ${record.row} row (${spec.editor}).`);
  if (!SOURCES.includes(record.spectorque?.vsixSource)) bad(`spectorque.vsixSource must be one of: ${SOURCES.join(', ')}.`);
  const digest = record.spectorque?.vsixSha256;
  if (digest !== null && digest !== undefined && !/^[0-9a-f]{64}$/u.test(digest)) bad('spectorque.vsixSha256 must be 64 hex characters or null (for a marketplace install).');
  if (['github-release', 'local-vsix'].includes(record.spectorque?.vsixSource) && !digest) bad('spectorque.vsixSha256 is required for a VSIX file.');
  const commit = record.spectorque?.commit;
  if (commit !== null && commit !== undefined && !/^[0-9a-f]{7,40}$/u.test(commit)) bad('spectorque.commit must be a 7 to 40 character commit hash or null.');
  for (const key of ['authenticated', 'modelTurn', 'baselineModelTurn']) if (typeof record.assistant?.[key] !== 'boolean') bad(`assistant.${key} must be true or false.`);
  if (!['en', 'es', 'both'].includes(record.language)) bad('language must be en, es or both.');
  if (!Array.isArray(record.checks)) bad('checks must be a list.');
  else {
    const seen = new Set();
    for (const check of record.checks) {
      if (!check || typeof check !== 'object') { bad('each check must be an object.'); continue; }
      if (seen.has(check.id)) bad(`check ${check.id} appears twice.`);
      seen.add(check.id);
      const observed = typeof check.observed === 'string' ? check.observed.trim() : '';
      if (spec && !spec.checks.includes(check.id)) bad(`check "${check.id}" is not part of the ${record.row} checklist.`);
      if (!RESULTS.includes(check.result)) bad(`check ${check.id}: result must be one of ${RESULTS.join(', ')}.`);
      if (['pass', 'fail'].includes(check.result) && observed.length < 10) bad(`check ${check.id}: say what was observed (at least 10 characters) for a ${check.result}.`);
      if (check.result === 'not-applicable' && !observed) bad(`check ${check.id}: not-applicable needs its reason.`);
      if (check.result === 'pass' && check.id === 'handoff' && !(record.assistant?.authenticated && record.assistant?.modelTurn)) bad('handoff: a pass needs assistant.authenticated and assistant.modelTurn true.');
      if (check.result === 'pass' && check.id === 'no-model' && record.assistant?.baselineModelTurn !== false) bad('no-model: a pass needs assistant.baselineModelTurn false.');
      if (check.result === 'pass' && check.id === 'spanish' && !['es', 'both'].includes(record.language)) bad('spanish: a pass needs language es or both.');
    }
    for (const id of spec?.checks ?? []) if (!seen.has(id)) bad(`check "${id}" is missing; use not-run when it was not attempted.`);
  }
  if (!String(record.limits ?? '').trim()) bad('limits is required: state what this run does not establish.');
  if (SECRET.test(JSON.stringify(record))) bad('The record contains what looks like a credential. Remove it before filing.');
  return problems;
}

const lineHash = line => createHash('sha256').update(line).digest('hex');
// A checkout that converted line endings must not break the chain, so a trailing CR is not part of a line.
const readLines = log => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').map(line => line.replace(/\r$/u, '')).filter(Boolean) : []);

/** The hash of the last line, which the next entry (or a pin) commits to; `genesis` for an empty log. */
export function logHead(log) {
  const lines = readLines(log);
  return lines.length ? lineHash(lines.at(-1)) : 'genesis';
}

/**
 * Checks the chain of a log and returns its entries; throws on bad JSON, a gap, an edit or a duplicate id.
 * `head` pins a line hash the chain must still contain, so an edit of that line or a cut tail is found.
 */
export function verifyLog(log, { head } = {}) {
  const entries = [];
  const hashes = [];
  let previous = 'genesis';
  for (const [at, line] of readLines(log).entries()) {
    let entry;
    try { entry = JSON.parse(line); } catch { throw new Error(`Line ${at + 1}: not valid JSON (an interrupted write?).`); }
    if (!entry || typeof entry !== 'object') throw new Error(`Line ${at + 1}: not an evidence entry.`);
    if (entry.seq !== at + 1) throw new Error(`Line ${at + 1}: expected seq ${at + 1}, found ${entry.seq}.`);
    if (entry.prev !== previous) throw new Error(`Line ${at + 1}: the chain is broken (an earlier line was edited or removed).`);
    if (entries.some(e => e.id === entry.id)) throw new Error(`Line ${at + 1}: duplicate id ${entry.id}.`);
    if (entry.schema === SCHEMA) {
      const problems = validate(entry.record);
      if (problems.length) throw new Error(`Line ${at + 1}: the record is not valid (${problems.join(' ')}).`);
    }
    entries.push(entry);
    previous = lineHash(line);
    hashes.push(previous);
  }
  if (head && !hashes.includes(head)) throw new Error(`The pinned head ${head} is not in the log: a line at or before it was edited, or the log was cut short.`);
  return entries;
}

/** Appends one validated record. Existing lines are never rewritten. */
export function file(record, log = DEFAULT_LOG, now = new Date()) {
  const problems = validate(record);
  if (problems.length) throw new Error(`The record cannot be filed:\n- ${problems.join('\n- ')}`);
  const entries = verifyLog(log);
  if (entries.some(e => JSON.stringify(e.record) === JSON.stringify(record))) throw new Error('This exact record is already filed.');
  if (existsSync(log) && !readFileSync(log, 'utf8').endsWith('\n')) throw new Error(`${log} does not end with a newline (an interrupted write?); repair it before filing.`);
  const stem = `${record.row}-${record.date}-${record.language}-${record.editor.version.replace(/[^\w.-]+/gu, '_')}-${record.os.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')}`;
  // A second honest run on the same day gets the next number; the date is never to be altered to file it.
  const taken = entries.filter(e => e.id === stem || e.id.startsWith(`${stem}-run`)).length;
  const id = taken ? `${stem}-run${taken + 1}` : stem;
  const entry = { seq: entries.length + 1, schema: SCHEMA, id, prev: logHead(log), filedAt: now.toISOString(), record };
  mkdirSync(dirname(log), { recursive: true });
  appendFileSync(log, JSON.stringify(entry) + '\n');
  return entry;
}

class UsageError extends Error {}

function main(argv) {
  let parsed;
  // Strict parsing: an unknown flag, a typo such as `--hed`, or a flag without its value is a usage error,
  // never a silently unpinned or redirected run (`--head=<sha>` and `--head <sha>` are both accepted).
  try { parsed = parseArgs({ args: argv, allowPositionals: true, strict: true, options: { log: { type: 'string' }, head: { type: 'string' }, 'allow-empty': { type: 'boolean' } } }); }
  catch (error) { throw new UsageError(error.message); }
  const { values, positionals: [command, source, ...extra] } = parsed;
  const log = resolve(values.log ?? DEFAULT_LOG);
  const usage = new UsageError('Usage: editor-evidence.mjs template <row> | validate <file|-> | file <file|-> [--log path] | verify [--log path] [--head sha256] [--allow-empty]');
  if (extra.length || !['template', 'validate', 'file', 'verify'].includes(command)) throw usage;
  if (command !== 'verify' && !source) throw usage;
  if (command === 'verify' && source) throw usage;
  if (values.head && !/^[0-9a-f]{64}$/u.test(values.head)) throw new UsageError('--head must be a 64 character lowercase SHA-256.');
  const read = () => JSON.parse(source === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(source), 'utf8'));
  if (command === 'template') console.log(JSON.stringify(template(source), null, 2));
  else if (command === 'validate') {
    const problems = validate(read());
    if (problems.length) { console.error(`Not ready to file:\n- ${problems.join('\n- ')}`); process.exitCode = 1; } else console.log('Valid.');
  } else if (command === 'file') { const entry = file(read(), log); console.log(`Filed ${entry.id} as line ${entry.seq} of ${log}\nHead ${logHead(log)}`); }
  else {
    const allowEmpty = values['allow-empty'];
    if (!existsSync(log) && !allowEmpty) throw new Error(`No evidence log at ${log}.`);
    const entries = verifyLog(log, { head: values.head });
    if (!entries.length && !allowEmpty) throw new Error(`${log} holds no entries.`);
    console.log(`${entries.length} entries, chain intact (${log}).\nHead ${logHead(log)}`);
  }
}
// The script is the entry point also when it is reached through a symlink (/tmp on macOS, a linked checkout).
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = error instanceof UsageError ? 2 : 1; }
}
