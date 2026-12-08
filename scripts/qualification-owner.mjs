// Owner-run rows of the Windows qualification (#34): an installed Codex Desktop and an installed Claude Desktop (Code tab).
// A hosted runner cannot drive them, so the owner runs a generated checklist on a real Windows machine and pastes the
// observations back as one JSON document. This script validates that document and appends it to an append-only,
// hash-chained record. It never posts anywhere, and it refuses hosted-CI evidence for these rows: the two classes are
// kept apart on purpose.
import { createHash } from 'node:crypto';
import { appendFile, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DESKTOP_HOSTS, MATRIX, PROFILE_MODES, SCENARIOS, TRUST_MODES } from './qualification-data.mjs';
import { fixtureDigest } from './qualification-evidence.mjs';

export const OWNER_SCHEMA = 'spectorque.owner-evidence/1';
export const DEFAULT_RECORD = 'qualification/installed-desktop.jsonl';
// Get-FileHash prints upper-case hex; entries are normalized to lower case before they are checked and stored.
const DIGEST = /^[0-9a-f]{64}$/;
const normalize = entry => {
  if (!entry || typeof entry !== 'object') return entry;
  const lower = value => (typeof value === 'string' ? value.trim().toLowerCase() : value);
  return { ...entry, package: entry.package && { ...entry.package, sha256: lower(entry.package.sha256) }, fixtures: Array.isArray(entry.fixtures) ? entry.fixtures.map(f => ({ ...f, sha256: lower(f?.sha256) })) : entry.fixtures };
};
const sha256 = text => createHash('sha256').update(text).digest('hex');
const ownerRows = () => MATRIX.filter(row => row.status === 'owner-run');
const SCENARIO_BY_ID = Object.fromEntries(SCENARIOS.map(s => [s.id, s]));

function rowOf(id) {
  const row = MATRIX.find(r => r.id === id);
  if (!row) throw new Error(`Unknown row "${id}". Owner-run rows: ${ownerRows().map(r => r.id).join(', ')}`);
  if (row.status !== 'owner-run') throw new Error(`Row "${id}" is ${row.status}, not owner-run; only owner-run rows take installed-desktop evidence.`);
  return row;
}

/** What to observe for each scenario in each Desktop, in the owner's words. */
const OBSERVE = {
  'codex-desktop': {
    install: 'Install the Codex ZIP from a local marketplace (`codex plugin marketplace add .`, `codex plugin add spectorque@spectorque-local --json`), or from the Desktop plugin list. Record the installed path and that the three review skills and `$spec-setup` appear in the `$` menu.',
    scopes: 'After `$spec-setup` (Windows prints the terminal fallback, not an environment action) invoke `$spec-view` in a local chat for the EN project, then the ES project. Compare All documents and each feature with the engine: findings count and first evidence line.',
    evidence: 'Open the finding at `specs/booking/spec.md:5` and check the excerpt equals the file line.',
    rejection: 'Preview a change on that line, choose Reject in the local workbench, and compare the file bytes (hash before and after).',
    'guarded-approval': 'Preview a fresh change, check the displayed path and diff, approve in the workbench, and confirm only that line changed.',
    'stale-source': 'Preview a change, edit the target file from another program, then approve: the request must fail and the outside edit must remain.',
    'same-scope-refresh': 'Use Refresh in the viewer on the same scope: it keeps the scope and shows the pending decision.',
    exports: 'In the workbench download JSON and ZIP: JSON equals the displayed revision, ZIP paths and bytes equal the scope.',
    uninstall: 'Remove the plugin (`codex plugin remove`, `codex plugin marketplace remove`) and confirm the skills no longer appear in a new chat.',
    restart: 'Quit and reopen Codex Desktop, open a new local chat in the bound worktree and confirm the viewer still opens.',
    'workspace-isolation': 'Open the EN and ES worktrees in separate chats and confirm each shows its own root and revision.',
    'lifecycle-cleanup': 'Stop the workbench, close the chats and confirm with `Get-NetTCPConnection` and `Get-Process node` that test-owned listeners and processes are gone.',
    'trust-denial': 'Mark the project untrusted before opening it (Open restricted) and record whether the project MCP tools are unavailable.',
  },
  'claude-desktop': {
    install: 'With the Desktop\'s bundled Claude Code, add a local directory marketplace for the ZIP at project scope (`claude plugin marketplace add <dir> --scope project`, `claude plugin install spectorque@<name> --scope project`) in the EN and ES disposable git folders.',
    scopes: 'Open a Code-tab session in each folder and type `/spectorque`. The pane must show `5 findings` for the draft fixture in EN and ES, matching the engine.',
    evidence: 'Select the `FR-001` finding and confirm the pane shows `specs/booking/spec.md:5` and the exact excerpt.',
    rejection: 'Review a clarification and reject it; compare file bytes before and after.',
    'guarded-approval': 'Apply a reviewed clarification explicitly; the file must contain exactly the replacement and the pane must show the pending decision.',
    'stale-source': 'Make a proposal for another line, append a line to the file from outside, then apply: expect `Apply failed: Source changed…` and the outside edit intact; **Refresh analysis** recovers.',
    'same-scope-refresh': 'Use **Refresh analysis** on the same scope and confirm the scope and decision are kept.',
    exports: 'Use **Open common workbench**, then `npm run qualify:handoff -- <workspace> --url <address>` from a checkout: JSON and ZIP must match and no external request is made.',
    uninstall: 'Run `claude plugin uninstall spectorque@<name> --scope project` and confirm `/spectorque` no longer matches in a new session.',
    'workspace-isolation': 'Confirm a folder without the project install does not offer `/spectorque`, and that the other language folder keeps its own findings.',
    'lifecycle-cleanup': 'Close the pane and confirm the workbench loopback port stops answering.',
  },
};

const HOST_STEPS = {
  'codex-desktop': [
    'Install Codex Desktop for this architecture and sign in. Note the version in **Settings → About** and the bundled Codex CLI version.',
    'Build or download `spectorque-codex-<version>.zip` and verify it against its `.sha256`. See `integrations/codex/README.md`.',
    'Create two disposable git projects outside the checkout from `fixtures/en-draft` and `fixtures/es-draft` (add the Spanish booking spec as `specs/other/spec.md` in the EN project if you want two features). Keep a hash of each file before you start.',
    'Follow `docs/codex-desktop-probe.md#qualify-the-installed-viewer-zip`. Each native opening takes one model turn: count them.',
  ],
  'claude-desktop': [
    'Install Claude Desktop for this architecture and sign in. Note the version in **Settings → About** and the Claude Code version it bundles (Mods need 2.1.286 or later).',
    'Build or download `spectorque-claude-<version>.zip` and verify it against its published digest.',
    'Create two disposable git projects outside the checkout from `fixtures/en-draft` and `fixtures/es-draft`. Keep a hash of each file before you start.',
    'Follow `docs/host-common-qualification.md#claude-desktop`. Desktop sends the first prompt of a session to the model: count those turns. Computer-use tools cannot drive the Claude app, so do these steps by hand.',
  ],
};

/** The entry the owner fills in. Every required scenario starts undecided, so an unfilled template is invalid. */
export function template(rowId) {
  const row = rowOf(rowId);
  const host = DESKTOP_HOSTS[row.host];
  return {
    schema: OWNER_SCHEMA,
    row: row.id,
    evidenceClass: 'installed-desktop',
    operator: '',
    observedAt: '',
    os: { platform: row.platform, arch: row.arch, release: '', edition: '' },
    client: { name: host.name, version: '', build: '' },
    package: { name: '', sha256: '' },
    spectorqueVersion: '',
    trust: 'trusted',
    profile: 'existing-profile',
    fixtures: [],
    modelTurns: null,
    network: 'not measured',
    cases: host.required.map(scenario => ({ scenario, status: null, note: '' })),
    notes: '',
  };
}

export function checklist(rowId) {
  const row = rowOf(rowId);
  const host = DESKTOP_HOSTS[row.host];
  const architecture = row.arch === 'arm64' ? 'ARM64' : 'AMD64';
  const lines = [
    `# Owner checklist: ${row.id}`,
    '',
    `Records an **installed ${host.name}** on a real Windows ${row.arch} machine. Evidence class: \`installed-desktop\`.`,
    '',
    'Hosted CI runs (`ci-hosted`) of the same package are not evidence for this row, and this record is not evidence for them. They stay separate.',
    '',
    '## Before you start',
    '',
    `1. Run \`$env:PROCESSOR_ARCHITECTURE\` in PowerShell on the machine. It must print \`${architecture}\`. An emulated build does not qualify this row.`,
    '2. Use only synthetic fixtures and disposable projects. Do not paste credentials, tokens, account names or paths that identify you.',
    ...HOST_STEPS[row.host].map((step, i) => `${i + 3}. ${step}`),
    '',
    '## Collect the facts (PowerShell)',
    '',
    '```powershell',
    '$env:PROCESSOR_ARCHITECTURE',
    '(Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, OSArchitecture | Format-List | Out-String)',
    'Get-FileHash -Algorithm SHA256 .\\<the ZIP you installed>',
    'node scripts/qualification-owner.mjs fixtures en-draft es-draft   # from a checkout; prints the fixture digests',
    '```',
    '',
    '## Observe, one result per scenario',
    '',
    'Mark each as `passed`, `failed` or `skipped`, with a short note. A failure or a skip needs its reason; both are valid evidence. Leave nothing undecided.',
    '',
    '| Scenario | Question | What to do and observe |',
    '|---|---|---|',
    ...host.required.map(id => `| \`${id}\` | ${SCENARIO_BY_ID[id].question} | ${OBSERVE[row.host][id].replaceAll('|', '\\|')} |`),
    '',
    '## File the result',
    '',
    '1. Save the filled template (`node scripts/qualification-owner.mjs checklist --row ' + row.id + ' --template > evidence.json`) with your observations.',
    `2. \`node scripts/qualification-owner.mjs file evidence.json\` validates it and appends it to \`${DEFAULT_RECORD}\`. Add \`--dry-run\` to validate only.`,
    '3. Commit the appended line yourself. The record is append-only and hash-chained; \`node scripts/qualification-owner.mjs verify\` detects edits.',
    '',
    `The script rejects \`ci-hosted\` evidence, CI provenance (run, runner, workflow), another architecture, undecided scenarios and anything that looks like a credential.`,
    '',
  ];
  return lines.join('\n');
}

const ASSIGNED_SECRET = /\b(?:password|passwd|secret|token|api[_-]?key|account[_-]?key|sig)\s*[=:]\s*[^\s]{6,}/i;
const CREDENTIAL = /(\bsk[-_][A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{30,}|glpat-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|:\/\/[^\s/:@]+:[^\s/@]+@|\bAuthorization:\s*\S+\s+\S{8,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~+/=-]{20,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\.)/;
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) { out.push(key); strings(item, out); }
  return out;
}

/** The problems that keep a pasted entry from being installed-Desktop evidence. Empty means valid. */
export function validateOwnerEvidence(raw, { now = new Date() } = {}) {
  const entry = normalize(raw);
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  need(entry?.schema === OWNER_SCHEMA, `schema must be ${OWNER_SCHEMA}`);
  need(entry?.evidenceClass === 'installed-desktop', `evidenceClass is "${entry?.evidenceClass}": an installed Desktop row takes only installed-desktop evidence, and ci-hosted evidence cannot stand in for it`);
  const ci = ['run', 'runner', 'workflow', 'job', 'image'].filter(key => entry?.[key] !== undefined).concat(['runner', 'image', 'emulated'].filter(key => entry?.os?.[key] !== undefined).map(key => 'os.' + key));
  need(ci.length === 0, `CI provenance (${ci.join(', ')}) cannot back an installed Desktop row`);
  let row;
  try { row = rowOf(entry?.row); } catch (error) { problems.push(error.message); }
  if (row) {
    const host = DESKTOP_HOSTS[row.host];
    need(entry.os?.platform === row.platform, `os.platform must be ${row.platform} for ${row.id}`);
    need(entry.os?.arch === row.arch, `os.arch must be ${row.arch} for ${row.id}`);
    const required = host.required;
    const seen = new Map();
    for (const c of entry.cases ?? []) {
      need(required.includes(c.scenario), `case for scenario "${c.scenario}" is not asked for by ${row.id}`);
      need(!seen.has(c.scenario), `scenario "${c.scenario}" is answered twice`);
      seen.set(c.scenario, c);
      need(['passed', 'failed', 'skipped'].includes(c.status), `scenario "${c.scenario}" has no status (passed, failed or skipped)`);
      need(c.status === 'passed' || Boolean(c.note?.trim() || c.reason?.trim()), `scenario "${c.scenario}" is ${c.status} and needs a reason in note`);
    }
    for (const id of required) need(seen.has(id), `scenario "${id}" is not answered`);
  }
  need(Boolean(entry?.operator?.trim()), 'operator is required (a handle is enough)');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(entry?.observedAt ?? '') ? new Date(entry.observedAt + 'T00:00:00Z') : undefined;
  need(Boolean(date) && !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(entry.observedAt), 'observedAt must be a real calendar date such as 2026-12-09');
  need(!date || date <= now, 'observedAt is in the future');
  need(Boolean(entry?.os?.release), 'os.release (the Windows build, for example 10.0.26100) is required');
  need(Boolean(entry?.client?.name && entry?.client?.version), 'client needs a name and a version');
  need(Boolean(entry?.package?.name) && DIGEST.test(entry?.package?.sha256 ?? ''), 'package needs a name and its SHA-256 (64 hex digits)');
  need(Boolean(entry?.spectorqueVersion), 'spectorqueVersion is required');
  need(TRUST_MODES.includes(entry?.trust), `trust must be one of ${TRUST_MODES.join(', ')}`);
  need(PROFILE_MODES.includes(entry?.profile), `profile must be one of ${PROFILE_MODES.join(', ')}`);
  need(Array.isArray(entry?.fixtures) && entry.fixtures.length > 0 && entry.fixtures.every(f => f.name && DIGEST.test(f.sha256 ?? '')), 'fixtures need a name and a SHA-256 each');
  need(Number.isInteger(entry?.modelTurns) && entry.modelTurns >= 0, 'modelTurns must be the number of model turns used (0 or more)');
  need(!strings(entry).some(text => CREDENTIAL.test(text) || ASSIGNED_SECRET.test(text)), 'the entry contains something that looks like a credential; remove it and file again');
  return problems;
}

const lineDigest = line => sha256(JSON.stringify({ sequence: line.sequence, previous: line.previous, filedAt: line.filedAt, id: line.id, result: line.result, entry: line.entry }));

async function readLines(path) {
  let text;
  try { text = await readFile(path, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return { text: '', lines: [] }; throw error; }
  // A Windows clone may have converted the line endings; the hash covers the line without them.
  return { text, lines: text.split(/\r?\n/).filter(Boolean) };
}

/** Problems found in a record file: a broken chain, a changed line or a malformed entry. Empty means intact. */
export async function verifyRecord(path) {
  const { lines } = await readLines(path);
  const problems = [];
  let previous = null;
  for (const [index, raw] of lines.entries()) {
    let line;
    try { line = JSON.parse(raw); } catch { problems.push(`line ${index + 1} is not JSON`); break; }
    if (line.sequence !== index + 1) problems.push(`line ${index + 1} has sequence ${line.sequence}`);
    if (line.previous !== previous) problems.push(`line ${index + 1} breaks the chain: it does not follow the previous line`);
    if (line.digest !== lineDigest(line)) problems.push(`line ${index + 1} was changed after it was filed (digest)`);
    previous = sha256(raw);
  }
  return problems;
}

/** Validates, then appends one entry. The file is only ever extended; earlier bytes are never rewritten. */
export async function fileEvidence(path, raw, { now = new Date().toISOString() } = {}) {
  const entry = normalize(raw);
  const problems = validateOwnerEvidence(entry, { now: new Date(now) });
  if (problems.length) throw new Error(`Not filed. The entry is not valid installed-desktop evidence:\n- ${problems.join('\n- ')}`);
  await mkdir(dirname(resolve(path)), { recursive: true });
  // One filing at a time: two concurrent runs would otherwise both write the same sequence number.
  const lock = await open(path + '.lock', 'wx').catch(() => { throw new Error('Not filed. Another filing is in progress (or a stale .lock file remains next to the record).'); });
  try {
    const { text, lines } = await readLines(path);
    const broken = await verifyRecord(path);
    if (broken.length) throw new Error(`Not filed. The record is damaged (chain): ${broken.join('; ')}`);
    const key = item => sha256(JSON.stringify([item.row, item.observedAt, item.operator, item.client.version, item.package.sha256]));
    if (lines.some(existing => key(JSON.parse(existing).entry) === key(entry))) throw new Error('Not filed. This observation (row, date, operator, client version and package) is already filed.');
    const statuses = entry.cases.map(c => c.status);
    let result = 'passed';
    if (statuses.includes('failed')) result = 'failed';
    else if (statuses.includes('skipped')) result = 'partial';
    const sequence = lines.length + 1;
    const line = {
      sequence,
      previous: lines.length ? sha256(lines.at(-1)) : null,
      filedAt: now,
      id: `${entry.row}-${entry.observedAt}-${sequence}`,
      result,
      entry,
    };
    line.digest = lineDigest(line);
    // The file always ends with a newline, so appending never joins two entries.
    await appendFile(path, (text && !text.endsWith('\n') ? '\n' : '') + JSON.stringify(line) + '\n');
    return line;
  } finally {
    await lock.close();
    await unlink(path + '.lock').catch(() => {});
  }
}

/** Decodes a pasted file: Windows PowerShell 5.1 writes UTF-16 with a byte-order mark for `>`, and `Out-File -Encoding utf8` adds a BOM. */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  const text = new TextDecoder('utf-8').decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function options(argv) {
  const positional = [], named = new Map();
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { positional.push(argv[i]); continue; }
    const flag = ['--template', '--dry-run'].includes(argv[i]);
    const name = argv[i].slice(2);
    if (!flag && (argv[i + 1] === undefined || argv[i + 1].startsWith('--'))) throw new Error(`--${name} needs a value.`);
    named.set(name, flag ? true : argv[++i]);
  }
  return { positional, named };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  try {
    const { positional, named } = options(rest);
    if (command === 'list') {
      for (const row of ownerRows()) console.log(`${row.id}\t${DESKTOP_HOSTS[row.host].name}, Windows ${row.arch}`);
    } else if (command === 'checklist') {
      const id = named.get('row');
      if (!id) throw new Error('Usage: qualification-owner.mjs checklist --row <row> [--template]');
      console.log(named.get('template') ? JSON.stringify(template(id), null, 2) : checklist(id));
    } else if (command === 'fixtures') {
      console.log(JSON.stringify(await fixtureDigest(process.cwd(), positional), null, 2));
    } else if (command === 'file') {
      const source = positional[0];
      if (!source) throw new Error('Usage: qualification-owner.mjs file <evidence.json | -> [--record path] [--dry-run]');
      const bytes = source === '-' ? await new Promise((done, fail) => { const chunks = []; process.stdin.on('data', c => chunks.push(c)).on('end', () => done(Buffer.concat(chunks))).on('error', fail); }) : await readFile(source);
      const text = decodeText(bytes);
      let entry;
      try { entry = JSON.parse(text); } catch (error) { throw new Error(`The pasted evidence is not JSON: ${error.message}`); }
      const record = named.get('record') ?? DEFAULT_RECORD;
      if (named.get('dry-run')) {
        const problems = validateOwnerEvidence(entry);
        if (problems.length) throw new Error(`Not valid:\n- ${problems.join('\n- ')}`);
        console.log('Valid installed-desktop evidence. Nothing was filed (dry run).');
      } else {
        const line = await fileEvidence(record, entry);
        console.log(`Filed ${line.id} as sequence ${line.sequence} (${line.result}) in ${record}. Commit the appended line yourself; this script posts nothing.`);
      }
    } else if (command === 'verify') {
      const record = named.get('record') ?? DEFAULT_RECORD;
      const problems = await verifyRecord(record);
      if (problems.length) throw new Error(`${record} is not intact:\n- ${problems.join('\n- ')}`);
      console.log(`${record} is intact.`);
    } else throw new Error('Usage: qualification-owner.mjs list | checklist --row <row> [--template] | fixtures <name>... | file <evidence.json | -> [--record path] [--dry-run] | verify [--record path]');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
