// The uniform qualification evidence record (#34). Every Windows job turns the native evidence of its
// client script into one record: Windows version and architecture, client name and version, the SHA-256
// of the installed package, trust and profile mode, the exact fixtures, the cases passed or skipped with
// reasons, and an evidence class. Hosted CI is always `ci-hosted`; installed-Desktop evidence is a
// different class, filed by scripts/qualification-owner.mjs, and the two are never mixed.
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { arch, platform, release, version as osVersion } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COVERAGE, HOSTS, MATRIX, PROFILE_MODES, SCENARIOS, SCHEMA, TRUST_MODES } from './qualification-data.mjs';

export { SCHEMA };

const DIGEST = /^[0-9a-f]{64}$/;
const sha256Bytes = bytes => createHash('sha256').update(bytes).digest('hex');
export const sha256File = async path => sha256Bytes(await readFile(path));
const versionOf = text => /\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?/.exec(String(text ?? ''))?.[0] ?? String(text ?? '').trim();
const splitPlatform = text => { const [os, cpu] = String(text ?? '').split('/'); return { platform: os, arch: cpu }; };

/** SHA-256 over the sorted relative paths and file hashes of each named fixture directory under `fixtures/`. */
export async function fixtureDigest(root, names) {
  const out = [];
  for (const name of names) {
    const base = resolve(root, 'fixtures', name);
    let entries;
    try { entries = await readdir(base, { recursive: true, withFileTypes: true }); } catch (error) { throw new Error(`Unknown fixture "${name}": ${error.message}`); }
    const files = entries.filter(entry => entry.isFile()).map(entry => relative(base, join(entry.parentPath ?? entry.path, entry.name)).split(sep).join('/')).sort();
    const digest = createHash('sha256');
    for (const file of files) digest.update(JSON.stringify([file, await sha256File(join(base, file))]) + '\n');
    out.push({ name, sha256: digest.digest('hex'), files: files.length });
  }
  return out;
}

const passedOrFailed = ok => (ok ? 'passed' : 'failed');
// What scripts/qualify-codex.mjs records for each language, one case per observation.
const CODEX_STEPS = [
  ['three project skills and eight tools discovered by the real app-server', r => r.skills?.length === 3 && r.tools?.length === 8],
  ['a proposal writes nothing', r => r.proposalDoesNotWrite === true],
  ['browser rejection writes nothing', r => r.rejectionDoesNotWrite === true],
  ['a stale source is rejected and the external edit preserved', r => r.staleSourcePreserved === true],
  ['explicit approval through the common workbench', r => r.workbenchApply === true],
  ['reanalysis changes the revision and the report exports', r => r.exportedReport === true && r.before !== r.after],
  ['JSON and ZIP handoff of the applied work tree', r => Boolean(r.jsonZipHandoff)],
];
const claim = (cases, result) => ({ cases, result: cases.some(c => c.status === 'failed') ? 'failed' : result });

/**
 * Read one client script's own evidence file into the common fields. Nothing is inferred from a missing
 * flag: a case that the script did not record as passed is failed here.
 */
export function fromNative(host, native) {
  const where = splitPlatform(native.platform);
  const base = { node: native.node, platform: where.platform ?? native.platform, arch: native.architecture ?? where.arch, osRelease: native.osRelease, osVersion: native.osVersion };
  if (host === 'claude-code') {
    const cases = (native.cases ?? []).map(c => (c.skipped ? { name: c.name, status: 'skipped', reason: c.reason ?? c.name } : { name: c.name, status: 'passed' }));
    return {
      ...base, client: { name: 'Claude Code', version: versionOf(native.claude) }, packageSha256: native.sha256, packageFile: native.zip,
      profile: native.profile === 'isolated' ? 'isolated' : 'operator', trust: 'trusted',
      trustDetail: native.profile === 'isolated' ? 'workspace trust pre-accepted in the isolated profile' : 'operator profile',
      modelPrompts: native.modelPrompts, network: native.network ? { boundary: native.network.boundary, observed: (native.network.requests ?? []).length } : undefined,
      ...claim(cases, native.result === 'passed' ? 'passed' : 'failed'), error: native.error,
    };
  }
  if (host === 'opencode') {
    const cases = ['en', 'es'].map(language => ({ name: `${language}: native TUI walkthrough`, status: passedOrFailed(native.results?.[language] === 'passed'), ...(native.results?.[language] === 'passed' ? {} : { reason: 'the walkthrough did not finish' }) }));
    // A missing list is not an empty list: the script always writes it, so its absence fails the run.
    if (!Array.isArray(native.blockedProxyDestinations)) cases.push({ name: 'no outbound HTTP(S) through the rejecting proxy', status: 'failed', reason: 'the script recorded no proxy observation' });
    const blocked = (native.blockedProxyDestinations ?? []).length;
    if (blocked) cases.push({ name: 'no outbound HTTP(S) through the rejecting proxy', status: 'failed', reason: `${blocked} destinations were attempted` });
    return {
      ...base, client: { name: 'OpenCode', version: versionOf(native.opencode) }, packageSha256: native.sha256, variant: native.variant,
      profile: 'isolated', trust: 'not-exercised', trustDetail: 'OpenCode has no workspace trust prompt that gates the plugin', commit: native.commit,
      network: { boundary: native.networkBoundary, observed: blocked }, ...claim(cases, 'passed'),
    };
  }
  if (host === 'codex-cli' || host === 'codex-cli-install') {
    const cases = host === 'codex-cli-install'
      ? (native.cases ?? []).map(c => ({ name: c.name, status: c.status ?? 'passed', ...(c.reason ? { reason: c.reason } : {}) }))
      : (native.results ?? []).flatMap(r => CODEX_STEPS.map(([name, seen]) => {
        const ok = seen(r);
        return { name: `${r.language}: ${name}`, status: passedOrFailed(ok), ...(ok ? {} : { reason: 'not observed in the script\'s evidence' }) };
      }));
    if (host === 'codex-cli') for (const language of ['en', 'es']) if (!cases.some(c => c.name.startsWith(language + ':'))) cases.push({ name: `${language}: app-server walkthrough`, status: 'failed', reason: 'no result was recorded' });
    if (typeof native.inferenceRequests !== 'number') cases.push({ name: 'no inference request reached the loopback model-provider trap', status: 'failed', reason: 'the script recorded no request count' });
    else if (native.inferenceRequests) cases.push({ name: 'no inference request reached the loopback model-provider trap', status: 'failed', reason: `${native.inferenceRequests} requests` });
    return {
      ...base, client: { name: 'Codex CLI', version: versionOf(native.codex) }, packageSha256: native.sha256, packageFile: native.zip,
      profile: 'isolated', trust: 'trusted', trustDetail: 'projects marked trusted in an isolated CODEX_HOME', modelPrompts: native.inferenceRequests,
      network: { boundary: 'loopback model-provider trap (observes; egress is not blocked by the OS)', observed: native.inferenceRequests ?? 0 },
      // The install script records only the steps it finished, so its own verdict decides, not the case count.
      ...claim(cases, host === 'codex-cli-install' ? (native.result === 'passed' ? 'passed' : 'failed') : (cases.length ? 'passed' : 'failed')), error: native.error,
    };
  }
  if (host === 'vscode' || host === 'vscode-restricted') {
    const flags = [['installedVsix', 'the installed VSIX is the extension under test'], ['panelRendered', 'webview renders the loopback workbench'], ['rejected', 'rejection'], ['applied', 'explicit approval writes the change'], ['staleRejected', 'stale source rejected and preserved'], ['exported', 'JSON export'], ['zipExported', 'ZIP export'], ['singletonPanel', 'repeated command reuses the panel'], ['serverStopped', 'closing the tab stops the listener'], ['changedSet', 'Changed on this branch'], ['changedBase', 'changed set against a named base'], ['uninstalled', 'uninstall removes the extension']];
    // The host names the mode; evidence of the other mode is a failure, never a silent pass.
    const restricted = host === 'vscode-restricted';
    const modeMismatch = restricted ? native.restrictedMode === undefined : native.restrictedMode !== undefined;
    const cases = modeMismatch ? [{ name: 'the evidence file belongs to this mode', status: 'failed', reason: restricted ? 'a trusted-run file was given for the restricted record' : 'a restricted-run file was given for the trusted record' }] : restricted
      ? [['restrictedMode', 'workspace is untrusted'], ['commandBlocked', 'the command is blocked'], ['noPanel', 'no SpecTorque tab opens']].map(([key, name]) => ({ name, status: passedOrFailed(native[key] === true), ...(native[key] === true ? {} : { reason: 'not observed' }) }))
      : flags.map(([key, name]) => ({ name, status: passedOrFailed(native[key] === true), ...(native[key] === true ? {} : { reason: 'not observed' }) }));
    return {
      ...base, client: { name: 'Visual Studio Code', version: native.vscode }, packageSha256: native.sha256, profile: 'isolated',
      trust: restricted ? 'restricted' : 'trusted', trustDetail: restricted ? 'Workspace Trust retained (not disabled by the test helper)' : 'trusted workspace, isolated user data and extensions directories',
      modelPrompts: 0, ...claim(cases, 'passed'),
    };
  }
  if (host === 'pi') {
    // A skipped terminal check would leave the asserted scenarios unobserved, so a skip fails the record.
    const cases = (native.cases ?? []).map(c => (c.status === 'skipped' ? { name: c.name, status: 'failed', reason: `skipped (${c.reason ?? 'no reason'}), which leaves asserted scenarios unobserved` } : { name: c.name, status: c.status ?? 'passed', ...(c.reason ? { reason: c.reason } : {}) }));
    return {
      ...base, client: { name: 'Pi', version: native.pi }, packageSha256: native.package?.sha256, packageName: native.package?.name, packageVersion: native.package?.version,
      profile: 'isolated', trust: 'untrusted-and-trusted', trustDetail: '--no-approve and --approve are both exercised in an isolated agent directory', modelPrompts: 0,
      ...claim(cases, native.result === 'passed' ? 'passed' : 'failed'), error: native.error,
    };
  }
  throw new Error(`No adapter for host "${host}".`);
}

function scenarioStatuses(host, result) {
  const entries = {};
  for (const { id } of SCENARIOS) {
    const coverage = COVERAGE[host][id];
    if (coverage.status === 'asserted') entries[id] = { status: result === 'passed' ? 'passed' : 'failed', ...(coverage.note ? { note: coverage.note } : {}) };
    else entries[id] = { status: coverage.status === 'not-asserted' ? 'not-covered' : 'not-applicable', reason: coverage.reason };
  }
  return entries;
}

/**
 * One record from one client run. `facts` carries the runner (os, node, runner label, run ids); the
 * caller reads them from the process and environment so that the builder stays deterministic.
 */
export function buildRecord({ host, variant, native, facts, fixtures, packageSha256, packageName, route, evidenceClass = 'ci-hosted', client }) {
  if (evidenceClass !== 'ci-hosted') throw new Error('Hosted CI evidence is always ci-hosted; installed-desktop evidence is filed by qualification-owner.mjs.');
  if (!HOSTS[host]) throw new Error(`Unknown host "${host}". Known: ${Object.keys(HOSTS).join(', ')}`);
  const read = native ? fromNative(host, native) : undefined;
  const given = packageSha256;
  if (read?.packageSha256 && given && read.packageSha256 !== given) {
    throw new Error(`Package digest mismatch: the client script recorded ${read.packageSha256}, the installed artifact hashes to ${given}.`);
  }
  const cases = read ? read.cases : [{ name: 'native evidence', status: 'failed', reason: 'The client script left no native evidence file; see the failing step.' }];
  const result = read ? read.result : 'failed';
  const runnerArch = facts.runner?.architecture;
  const emulated = Boolean(runnerArch) && runnerArch.toLowerCase() !== facts.os.arch;
  const clientInfo = { ...(read?.client ?? { name: HOSTS[host].name, version: 'unknown' }), ...(client?.name ? { name: client.name } : {}), ...(client?.version ? { version: client.version } : {}) };
  return {
    schema: SCHEMA,
    id: `${host}-${variant}-${facts.run?.id ?? 'local'}-${facts.run?.attempt ?? '1'}`,
    evidenceClass,
    host,
    variant,
    route: route ?? HOSTS[host].route,
    os: { platform: facts.os.platform, arch: facts.os.arch, release: facts.os.release, version: facts.os.version, runner: facts.runner?.label, image: facts.runner?.image, emulated },
    node: read?.node ?? facts.node,
    client: clientInfo,
    package: { name: packageName ?? read?.packageName, file: read?.packageFile, sha256: read?.packageSha256 ?? given },
    trust: read?.trust ?? 'not-exercised',
    trustDetail: read?.trustDetail,
    profile: read?.profile ?? 'isolated',
    fixtures,
    result,
    cases,
    scenarios: scenarioStatuses(host, result),
    modelPrompts: read?.modelPrompts ?? null,
    network: read?.network,
    commit: facts.run?.commit ?? read?.commit,
    run: facts.run,
    at: facts.at,
    ...(read?.error ? { error: String(read.error).split('\n').slice(0, 6).join('\n') } : {}),
    limits: 'GitHub-hosted runner evidence. It says nothing about an installed Desktop application, a signed-in account, a model turn or another Windows build.',
  };
}

/** The problems that keep a CI record from being evidence. An empty array means valid. */
export function validateRecord(record) {
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  need(record.schema === SCHEMA, `schema must be ${SCHEMA}`);
  need(record.evidenceClass === 'ci-hosted', 'a CI record must be class ci-hosted');
  need(Boolean(HOSTS[record.host]), `host "${record.host}" is not a hosted-CI client`);
  need(record.os?.platform && record.os?.arch && record.os?.release, 'os needs platform, arch and release');
  need(Boolean(record.os?.runner), 'os.runner (the runner label) is required for a hosted record');
  need(record.client?.name && (record.result === 'failed' || /\d+\.\d+/.test(record.client?.version ?? '')), 'client needs a name and a numeric version');
  need(record.result === 'failed' || DIGEST.test(record.package?.sha256 ?? ''), 'package digest must be a SHA-256 in hex');
  need(TRUST_MODES.includes(record.trust), `trust must be one of ${TRUST_MODES.join(', ')}`);
  need(PROFILE_MODES.includes(record.profile), `profile must be one of ${PROFILE_MODES.join(', ')}`);
  need(Array.isArray(record.fixtures) && record.fixtures.length > 0 && record.fixtures.every(f => f.name && DIGEST.test(f.sha256 ?? '')), 'fixtures need a name and a SHA-256 each');
  need(Array.isArray(record.cases) && record.cases.length > 0, 'cases must list at least one case');
  for (const c of record.cases ?? []) {
    need(['passed', 'skipped', 'failed'].includes(c.status), `case "${c.name}" has an unknown status`);
    need(c.status === 'passed' || Boolean(c.reason), `case "${c.name}" needs a reason when it is ${c.status}`);
  }
  const failed = (record.cases ?? []).some(c => c.status === 'failed');
  need(!(failed && record.result === 'passed'), 'result cannot be passed while a case failed');
  need(['passed', 'failed'].includes(record.result), 'result must be passed or failed');
  need(SCENARIOS.every(({ id }) => record.scenarios?.[id]?.status), 'every scenario needs a status');
  for (const [id, entry] of Object.entries(record.scenarios ?? {})) need(!['not-covered', 'not-applicable'].includes(entry.status) || Boolean(entry.reason), `scenario ${id} needs a reason`);
  need(Boolean(record.at) && Boolean(record.run?.id ?? record.run?.url), 'run id or url and time are required');
  return problems;
}

const cell = text => String(text ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function renderMarkdown(record) {
  const lines = [];
  lines.push(`### ${record.client.name} ${record.client.version} · ${record.os.platform}/${record.os.arch} · ${record.result}`, '');
  lines.push('| Field | Value |', '|---|---|');
  const rows = [
    ['Evidence class', `\`${record.evidenceClass}\` (hosted runner, not an installed Desktop)`],
    ['Host and route', `${record.host}: ${record.route}`],
    [record.os.platform === 'win32' ? 'Windows' : 'OS', `${record.os.version ?? record.os.platform} ${record.os.release} (${record.os.arch})${record.os.emulated ? ' (Node.js is emulated on this runner)' : ''}`],
    ['Runner', `${record.os.runner}${record.os.image ? `, image ${record.os.image}` : ''}`],
    ['Client', `${record.client.name} ${record.client.version}`],
    ['Package', `${record.package.name ?? record.package.file ?? 'installed artifact'} SHA-256 \`${record.package.sha256}\``],
    ['Trust and profile', `${record.trust}${record.trustDetail ? ` (${record.trustDetail})` : ''}; profile ${record.profile}`],
    ['Fixtures', record.fixtures.map(f => `${f.name} \`${f.sha256.slice(0, 12)}…\` (${f.files ?? '?'} files)`).join('; ')],
    ['Model turns', record.modelPrompts ?? 'not recorded'],
    ['Network', record.network ? `${record.network.boundary}; ${record.network.observed} requests observed` : 'not recorded'],
    ['Node.js', record.node ?? 'not recorded'],
    ['Commit and run', `${(record.commit ?? 'unknown').slice(0, 12)}${record.run?.url ? `, [run](${record.run.url})` : ''}`],
  ];
  for (const [name, value] of rows) lines.push(`| ${name} | ${cell(value)} |`);
  if (record.error) lines.push('', '```text', record.error, '```');
  lines.push('', '| Case | Status | Reason |', '|---|---|---|');
  for (const c of record.cases) lines.push(`| ${cell(c.name)} | ${c.status} | ${cell(c.reason ?? '')} |`);
  lines.push('', '| Scenario | Status | Note |', '|---|---|---|');
  for (const { id, title } of SCENARIOS) {
    const entry = record.scenarios[id];
    lines.push(`| ${title} | ${entry.status} | ${cell(entry.reason ?? entry.note ?? '')} |`);
  }
  lines.push('', `_${record.limits}_`, '');
  return lines.join('\n');
}

const STATUS_LABEL = { 'ci-automated': 'CI-automated', 'owner-run': 'Owner-run (installed Desktop)', inaccessible: 'Inaccessible', unsupported: 'Unsupported' };

export function renderMatrixMarkdown() {
  const lines = ['| Row | Status | Evidence class | Where | Why |', '|---|---|---|---|---|'];
  for (const row of MATRIX) {
    lines.push(`| \`${row.id}\` | ${STATUS_LABEL[row.status]} | ${row.evidenceClass ?? 'none'} | ${row.workflow ? `${row.workflow}, job ${row.job}, ${row.runner}` : 'none'} | ${cell(row.reason ?? row.route)} |`);
  }
  return lines.join('\n') + '\n';
}

function parse(argv) {
  const options = new Map();
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (!name.startsWith('--')) throw new Error(`Unexpected argument ${name}`);
    const flag = ['--summary'].includes(name);
    options.set(name.slice(2), flag ? true : argv[++i]);
    if (!flag && options.get(name.slice(2)) === undefined) throw new Error(`${name} needs a value`);
  }
  return options;
}

export function factsFromEnvironment(environment, extra = {}) {
  const url = environment.GITHUB_RUN_ID && environment.GITHUB_REPOSITORY ? `${environment.GITHUB_SERVER_URL ?? 'https://github.com'}/${environment.GITHUB_REPOSITORY}/actions/runs/${environment.GITHUB_RUN_ID}` : undefined;
  return {
    os: { platform: platform(), arch: arch(), release: release(), version: osVersion() },
    node: process.version,
    runner: { label: extra.runner, image: environment.ImageOS ? `${environment.ImageOS}/${environment.ImageVersion ?? 'unknown'}` : undefined, architecture: environment.RUNNER_ARCH },
    run: { id: environment.GITHUB_RUN_ID, attempt: environment.GITHUB_RUN_ATTEMPT, url, commit: environment.GITHUB_SHA, workflow: environment.GITHUB_WORKFLOW, job: environment.GITHUB_JOB },
    at: new Date().toISOString(),
  };
}

async function record(options) {
  const host = options.get('host'), variant = options.get('variant');
  if (!host || !variant || !options.get('runner')) throw new Error('record needs --host, --variant and --runner.');
  if (options.has('package') && !options.get('package')) throw new Error('--package was given an empty path (an unset variable?).');
  let native;
  const nativePath = options.get('native');
  if (nativePath) {
    try { native = JSON.parse(await readFile(nativePath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw new Error(`Native evidence ${nativePath} is unreadable: ${error.message}`); }
  }
  const packagePath = options.get('package');
  const root = resolve(options.get('root') ?? '.');
  const fixtures = await fixtureDigest(root, (options.get('fixtures') ?? 'en-draft,es-draft').split(',').filter(Boolean));
  const evidence = buildRecord({
    host, variant, native, fixtures, facts: factsFromEnvironment(process.env, { runner: options.get('runner') }),
    // A package that was never built is part of the failure: the record is still written, without a digest.
    packageSha256: packagePath ? await sha256File(packagePath).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; }) : undefined, packageName: options.get('package-name'),
    client: { name: options.get('client-name'), version: options.get('client-version') },
  });
  const problems = validateRecord(evidence);
  if (problems.length) throw new Error(`The record is not valid evidence:\n- ${problems.join('\n- ')}`);
  const out = resolve(options.get('out') ?? '.spec-torque/evidence');
  await mkdir(out, { recursive: true });
  const stem = join(out, `${host}-${variant}`);
  const markdown = renderMarkdown(evidence);
  await writeFile(`${stem}.json`, JSON.stringify(evidence, null, 2) + '\n');
  await writeFile(`${stem}.md`, markdown);
  if (options.get('summary') && process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown + '\n');
  console.log(`${evidence.client.name} ${evidence.client.version} ${evidence.os.platform}/${evidence.os.arch}: ${evidence.result}, ${evidence.cases.length} cases, ${stem}.json`);
  // The record is written first so that a failure is evidence, then the step fails with it: a client script that exited
  // 0 with deficient evidence must not leave a green job beside a failed record.
  if (evidence.result !== 'passed') throw new Error(`The ${host} run for ${variant} is recorded as failed.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'record') await record(parse(rest));
    else if (command === 'matrix') process.stdout.write(renderMatrixMarkdown());
    else throw new Error('Usage: qualification-evidence.mjs record --host <host> --variant <variant> --runner <label> [--native file] [--package file] [--fixtures a,b] [--out dir] [--summary] | matrix');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
