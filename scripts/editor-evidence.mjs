import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Validates and files the evidence an owner pastes after an installed-editor run (Cursor, GitHub
// Copilot in VS Code, Codex IDE). The log is append-only and hash-chained: every line holds the
// SHA-256 of the line before it, so an edited or removed line is found by `verify`. The checklists
// are in docs/editor-matrix.md. Nothing here runs an editor, calls a model or sends a file anywhere.
//   node scripts/editor-evidence.mjs template <row>
//   node scripts/editor-evidence.mjs validate <record.json | ->
//   node scripts/editor-evidence.mjs file <record.json | -> [--log docs/evidence/editor-matrix.jsonl]
//   node scripts/editor-evidence.mjs verify [--log ...]

export const DEFAULT_LOG = 'docs/evidence/editor-matrix.jsonl';
export const RESULTS = ['pass', 'fail', 'not-run', 'not-applicable'];
export const BASELINE = ['install', 'command', 'render', 'scope', 'evidence', 'reject', 'accept', 'stale', 'export', 'lifecycle', 'restricted', 'spanish', 'no-model'];
export const ROWS = {
  cursor: { editor: 'Cursor', checks: [...BASELINE, 'mcp-config', 'mcp-connected', 'skills', 'handoff'] },
  copilot: { editor: 'Visual Studio Code with GitHub Copilot', checks: [...BASELINE, 'mcp-config', 'mcp-trust-prompt', 'mcp-connected', 'skills', 'handoff'] },
  'codex-ide': { editor: 'Visual Studio Code with the Codex extension', checks: [...BASELINE, 'coexistence', 'mcp-config', 'mcp-connected', 'skills', 'handoff'] },
};
/** Checks that need an authenticated assistant turn; they are never part of the deterministic baseline. */
export const MODEL_CHECKS = ['handoff'];
const SOURCES = ['open-vsx', 'marketplace', 'github-release', 'local-vsix'];
// Shapes of credentials that must never be filed (the log is committed).
const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/u;

export function template(row) {
  if (!ROWS[row]) throw new Error(`Unknown row "${row}". Rows: ${Object.keys(ROWS).join(', ')}.`);
  return {
    row, date: 'YYYY-MM-DD', operator: 'your name or handle', evidenceClass: 'installed-editor',
    editor: { name: ROWS[row].editor, version: '' },
    os: '', spectorque: { version: '', vsixSource: SOURCES.join(' | '), vsixSha256: null, commit: null },
    assistant: { name: '', version: '', route: '', authenticated: false, modelTurn: false },
    language: 'en | es | both',
    checks: ROWS[row].checks.map(id => ({ id, result: RESULTS.join(' | '), observed: '' })),
    limits: '',
  };
}

/** The problems found in a pasted record; an empty list means it can be filed. */
export function validate(record) {
  const problems = [];
  const bad = message => problems.push(message);
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['The record must be a JSON object.'];
  const spec = ROWS[record.row];
  if (!spec) bad(`row must be one of: ${Object.keys(ROWS).join(', ')}.`);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(record.date ?? '') || Number.isNaN(Date.parse(record.date))) bad('date must be YYYY-MM-DD.');
  if (!String(record.operator ?? '').trim()) bad('operator is required.');
  if (record.evidenceClass !== 'installed-editor') bad('evidenceClass must be "installed-editor"; CI, terminal and browser evidence are filed elsewhere.');
  for (const [path, value] of [['editor.name', record.editor?.name], ['editor.version', record.editor?.version], ['os', record.os], ['spectorque.version', record.spectorque?.version], ['assistant.name', record.assistant?.name], ['assistant.version', record.assistant?.version], ['assistant.route', record.assistant?.route]]) {
    if (typeof value !== 'string' || !value.trim()) bad(`${path} is required.`);
  }
  if (spec && record.editor?.name && !record.editor.name.toLowerCase().includes(spec.editor.split(' ')[0].toLowerCase())) bad(`editor.name does not match the ${record.row} row (${spec.editor}).`);
  if (!SOURCES.includes(record.spectorque?.vsixSource)) bad(`spectorque.vsixSource must be one of: ${SOURCES.join(', ')}.`);
  const digest = record.spectorque?.vsixSha256;
  if (digest !== null && digest !== undefined && !/^[0-9a-f]{64}$/u.test(digest)) bad('spectorque.vsixSha256 must be 64 hex characters or null (for a marketplace install).');
  if (typeof record.assistant?.authenticated !== 'boolean' || typeof record.assistant?.modelTurn !== 'boolean') bad('assistant.authenticated and assistant.modelTurn must be true or false.');
  if (!['en', 'es', 'both'].includes(record.language)) bad('language must be en, es or both.');
  if (!Array.isArray(record.checks)) bad('checks must be a list.');
  else {
    const seen = new Set();
    for (const check of record.checks) {
      if (seen.has(check?.id)) bad(`check ${check?.id} appears twice.`);
      seen.add(check?.id);
      if (spec && !spec.checks.includes(check?.id)) bad(`check "${check?.id}" is not part of the ${record.row} checklist.`);
      if (!RESULTS.includes(check?.result)) bad(`check ${check?.id}: result must be one of ${RESULTS.join(', ')}.`);
      if (['pass', 'fail'].includes(check?.result) && String(check.observed ?? '').trim().length < 10) bad(`check ${check?.id}: say what was observed (at least 10 characters) for a ${check.result}.`);
      if (check?.result === 'not-applicable' && !String(check.observed ?? '').trim()) bad(`check ${check?.id}: not-applicable needs its reason.`);
      if (check?.result === 'pass' && MODEL_CHECKS.includes(check.id) && !(record.assistant?.authenticated && record.assistant?.modelTurn)) bad(`check ${check.id}: a pass needs assistant.authenticated and assistant.modelTurn true.`);
      if (check?.result === 'pass' && check.id === 'no-model' && record.assistant?.modelTurn && !record.checks.some(c => c.id === 'handoff')) bad('no-model: the deterministic baseline must be run without a model turn.');
    }
    for (const id of spec?.checks ?? []) if (!seen.has(id)) bad(`check "${id}" is missing; use not-run when it was not attempted.`);
  }
  if (!String(record.limits ?? '').trim()) bad('limits is required: state what this run does not establish.');
  if (SECRET.test(JSON.stringify(record))) bad('The record contains what looks like a credential. Remove it before filing.');
  return problems;
}

const lineHash = line => createHash('sha256').update(line).digest('hex');
const readLines = log => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);

/** Checks the chain of a log and returns its entries; throws on a gap, an edit or a duplicate id. */
export function verifyLog(log) {
  const entries = [];
  let previous = 'genesis';
  for (const [at, line] of readLines(log).entries()) {
    const entry = JSON.parse(line);
    if (entry.seq !== at + 1) throw new Error(`Line ${at + 1}: expected seq ${at + 1}, found ${entry.seq}.`);
    if (entry.prev !== previous) throw new Error(`Line ${at + 1}: the chain is broken (an earlier line was edited or removed).`);
    if (entries.some(e => e.id === entry.id)) throw new Error(`Line ${at + 1}: duplicate id ${entry.id}.`);
    const problems = validate(entry.record);
    if (problems.length) throw new Error(`Line ${at + 1}: ${problems.join(' ')}`);
    entries.push(entry);
    previous = lineHash(line);
  }
  return entries;
}

/** Appends one validated record. Existing lines are never rewritten. */
export function file(record, log = DEFAULT_LOG, now = new Date()) {
  const problems = validate(record);
  if (problems.length) throw new Error(`The record cannot be filed:\n- ${problems.join('\n- ')}`);
  const entries = verifyLog(log);
  const lines = readLines(log);
  const id = `${record.row}-${record.date}-${record.editor.version.replace(/[^\w.-]+/gu, '_')}-${record.os.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')}`;
  if (entries.some(e => e.id === id)) throw new Error(`Evidence ${id} is already filed; the log is append-only. Use a later date or another version for a new run.`);
  const entry = { seq: entries.length + 1, id, prev: lines.length ? lineHash(lines.at(-1)) : 'genesis', filedAt: now.toISOString(), record };
  mkdirSync(dirname(log), { recursive: true });
  appendFileSync(log, JSON.stringify(entry) + '\n');
  return entry;
}

function main(argv) {
  const [command, argument, ...rest] = argv;
  const option = name => { const at = rest.indexOf(name); return at < 0 ? undefined : rest[at + 1]; };
  const log = resolve(option('--log') ?? DEFAULT_LOG);
  const read = source => JSON.parse(source === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(source), 'utf8'));
  if (command === 'template') console.log(JSON.stringify(template(argument), null, 2));
  else if (command === 'validate') {
    const problems = validate(read(argument));
    if (problems.length) { console.error(`Not ready to file:\n- ${problems.join('\n- ')}`); process.exitCode = 1; } else console.log('Valid.');
  } else if (command === 'file') { const entry = file(read(argument), log); console.log(`Filed ${entry.id} as line ${entry.seq} of ${log}`); }
  else if (command === 'verify') console.log(`${verifyLog(log).length} entries, chain intact (${log}).`);
  else { console.error('Usage: editor-evidence.mjs template <row> | validate <file|-> | file <file|-> [--log path] | verify [--log path]'); process.exitCode = 2; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
