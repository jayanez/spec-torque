import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, chmod, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import { release, tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import { analyze, discoverWorkspace, selectFeature } from '../dist/integration.js';
import { fieldText } from './pane-field.mjs';
import { commitScratchRepository, initScratchRepository, scratchGit } from './scratch-git.mjs';

// Opt-in real-client walkthrough of the installed Claude Code ZIP. It drives the
// native pane through a pseudo-terminal and submits no model prompt.
const [binary, zipPath, toolsPath, ...extra] = process.argv.slice(2);
assert.ok(binary && zipPath && toolsPath && !extra.length,
  'Usage: qualify:claude -- <claude executable> <spectorque-claude ZIP> <node_modules with node-pty and @xterm/headless>');
const run = promisify(execFile);
const require = createRequire(import.meta.url);
const pty = require(resolve(toolsPath, 'node-pty'));
const { Terminal } = require(resolve(toolsPath, '@xterm/headless'));
const executable = resolve(binary);
const zip = resolve(zipPath);
const bytes = await readFile(zip);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const files = unzipSync(bytes);
for (const name of ['.claude-plugin/plugin.json', '.mcp.json', 'hooks/hooks.json', 'hooks/register.js', 'dist/presentation.js', 'dist/cli.js', 'dist/mcp.js', 'web-dist/index.html', 'skills/spec-review/SKILL.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES']) {
  assert.ok(files[name]?.length, 'Required archive entry: ' + name);
}
assert.ok(!Object.keys(files).some(name => name.startsWith('tests/')), 'Tests must not be packaged.');
// Fail on an unusable client before creating any directory.
const version = (await run(executable, ['--version'])).stdout.trim();
// The canonical path, so the client's working directory and the trust key below are the
// same string: Windows runners report TEMP in 8.3 form (RUNNER~1), which realpath expands.
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-claude-')));
await mkdir('.spec-torque', { recursive: true });
const output = await mkdtemp(resolve('.spec-torque/claude-'));
// SPECTORQUE_CLAUDE_ISOLATED=1 (CI) uses a fresh profile with a dummy API key and a
// loopback trap as the API endpoint and proxy; otherwise the operator's profile is used.
const isolated = process.env.SPECTORQUE_CLAUDE_ISOLATED === '1';
// The CI workflow enforces egress at the OS layer and names it here; the trap only observes.
const boundary = process.env.SPECTORQUE_CLAUDE_NETWORK ?? (isolated ? 'none enforced; loopback trap observes proxy-honoring requests only' : 'operator profile; network not restricted or captured');
const systemDirs = process.platform === 'win32'
  ? [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'), process.env.SystemRoot ?? 'C:\\Windows']
  : ['/usr/bin', '/bin'];
// verify_changes reads git (#130). On Windows, Git for Windows is outside the system directories, so the controlled
// PATH also gets the directory of the git that this script resolves from the operator's PATH.
const gitDir = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  .find(dir => (process.platform === 'win32' ? ['git.exe', 'git.cmd'] : ['git']).some(name => existsSync(join(dir, name))));
const requests = [];
let trap, configFile;
// Child sessions must not inherit this process's own Claude Code session markers.
let env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^CLAUDE_?CODE/.test(key)));
if (isolated) {
  trap = createServer((req, res) => { requests.push(req.method + ' ' + req.url); res.writeHead(403, { 'content-type': 'application/json' }).end('{}'); });
  trap.on('connect', (req, socket) => { socket.on('error', () => {}); requests.push('CONNECT ' + req.url); socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
  trap.on('connection', socket => socket.on('error', () => {}));
  await new Promise(done => trap.listen(0, '127.0.0.1', done));
  const endpoint = 'http://127.0.0.1:' + trap.address().port;
  const home = join(scratch, 'home');
  const config = join(home, 'claude-config');
  await mkdir(config, { recursive: true });
  const key = 'sk-ant-api03-spectorque-qualification-0000000000000000000000000000';
  configFile = join(config, '.claude.json');
  await writeFile(configFile, JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', customApiKeyResponses: { approved: [key.slice(-20)], rejected: [] }, projects: {} }));
  env = Object.fromEntries(Object.entries(env).filter(([name]) => /^(SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|USER|USERNAME|LOGNAME|SHELL)$/i.test(name)));
  // A controlled PATH: this Node.js, the client's own directory and system directories only.
  const separator = process.platform === 'win32' ? ';' : ':';
  Object.assign(env, {
    PATH: [dirname(process.execPath), dirname(await realpath(executable)), ...systemDirs, ...(gitDir && !systemDirs.includes(gitDir) ? [gitDir] : [])].join(separator),
    HOME: home, USERPROFILE: home, APPDATA: join(home, 'roaming'), LOCALAPPDATA: join(home, 'local'), XDG_CONFIG_HOME: join(home, 'config'), XDG_CACHE_HOME: join(home, 'cache'),
    CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: key, ANTHROPIC_BASE_URL: endpoint,
    HTTP_PROXY: endpoint, HTTPS_PROXY: endpoint, ALL_PROXY: endpoint, NO_PROXY: '127.0.0.1,localhost',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
  });
}
Object.assign(env, { TERM: 'xterm-256color', COLORTERM: 'truecolor' });
// Pre-accept workspace trust in the isolated profile, as documented for ~/.claude.json: the key is
// the folder the client starts in. Its exact spelling on Windows is undocumented, so both the
// native and the forward-slash form are written; a mismatch fails the session and reports the key
// the client saved (see session()).
const projects = async () => JSON.parse(await readFile(configFile, 'utf8')).projects;
async function trust(workspace) {
  if (!isolated) return;
  const config = JSON.parse(await readFile(configFile, 'utf8'));
  const path = await realpath(workspace);
  for (const key of new Set([path, path.replaceAll('\\', '/')])) config.projects[key] = { hasTrustDialogAccepted: true };
  await writeFile(configFile, JSON.stringify(config));
}
const evidence = { zip: relative(process.cwd(), zip), sha256, claude: version, node: process.version, platform: `${process.platform}/${process.arch}`, osRelease: release(), profile: isolated ? 'isolated' : 'operator', modelPrompts: 0, cases: [], trustDialogs: [] };
const record = (name, details = {}) => { evidence.cases.push({ name, ...details }); console.log((details.skipped ? '- ' : '✓ ') + name); };

// 60 rows: the pane draws one bar per dimension (#172), 10 more rows than the single dimensions line, and the pane's last
// controls (the workbench address) must stay on screen. The checks are unchanged.
const cols = 186, rows = 60;
// The trust dialog also draws a ❯ cursor, so it is recognised by its header as well as its option.
const trustPrompt = /Accessing workspace|Quick safety check|trust this folder/i, trustYes = /❯\s*(?:\d+\.\s*)?Yes, I trust this folder/;
// Pane text wraps at narrow widths, so plain markers are compared without whitespace.
const matches = (view, marker) => typeof marker === 'string' ? view.replace(/\s+/g, '').includes(marker.replace(/\s+/g, '')) : marker.test(view);
async function session(name, workspace, args, exercise, sessionEnv = env) {
  await trust(workspace);
  const screen = new Terminal({ cols, rows, scrollback: 0, allowProposedApi: true });
  const client = pty.spawn(executable, args, { cwd: workspace, env: sessionEnv, name: 'xterm-256color', cols, rows });
  let exited = false, exitStatus = '';
  const exit = new Promise(done => client.onExit(({ exitCode, signal }) => { exited = true; exitStatus = `exit code ${exitCode}, signal ${signal || 'none'}`; done(); }));
  client.onData(data => screen.write(data));
  const frames = [];
  const text = () => Array.from({ length: rows }, (_, row) => screen.buffer.active.getLine(row)?.translateToString(true) ?? '').join('\n');
  // Pane text without the side-pane border, joined so wrapped lines can be matched.
  const pane = () => text().split('\n').map(line => line.includes('│') ? line.slice(line.lastIndexOf('│') + 1).trimEnd() : line.trimEnd()).join('\n');
  async function see(marker, timeout = 20_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const view = pane();
      if (matches(view, marker)) return view;
      if (exited) break;
      await delay(50);
    }
    throw new Error(`${name}: Claude Code did not show ${marker}\n${text()}`);
  }
  // Waits until a marker leaves the pane, such as an error a completed refresh clears.
  async function gone(marker, timeout = 20_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (!matches(pane(), marker)) return;
      if (exited) break;
      await delay(50);
    }
    throw new Error(`${name}: Claude Code still showed ${marker}\n${text()}`);
  }
  async function absent(marker) {
    await delay(400);
    assert.ok(!matches(pane(), marker), `${name}: unexpected ${marker}`);
  }
  async function key(input, wait = 200) {
    if (exited) assert.fail(`${name}: Claude Code exited (${exitStatus})\n${text()}`);
    client.write(input);
    await delay(wait);
  }
  // A focused Button renders in inverse video; a focused Input shows its submit hint.
  function focused(label) {
    for (let row = 0; row < rows; row++) {
      const line = screen.buffer.active.getLine(row);
      const content = line?.translateToString(true) ?? '';
      const at = content.indexOf('[ ' + label + ' ]');
      if (at >= 0 && line.getCell(at)?.isInverse()) return true;
    }
    return false;
  }
  async function focus(label) {
    for (let i = 0; i < 24; i++) {
      if (label === 'input' ? /⏎ Review change/.test(text()) : focused(label)) return;
      await key('\t', 250);
    }
    throw new Error(`${name}: could not focus ${label}\n${text()}`);
  }
  async function press(label) { await focus(label); await key('\r', 600); }
  async function field(what, accept) {
    for (const deadline = Date.now() + 20_000; Date.now() < deadline && !exited;) {
      const value = fieldText(pane());
      if (value !== undefined && accept(value.replace(/\s+/g, ''))) return;
      await delay(50);
    }
    throw new Error(`${name}: the replacement field did not show ${what}${exited ? ` (${exitStatus})` : ''}\n${text()}`);
  }
  async function propose(original, replacement) {
    await focus('input');
    // The field keeps an unsent draft after Reject (#387), so clear whichever is longer: the source line or a kept draft.
    for (let i = 0; i < Math.max([...original].length, [...replacement].length) + 4; i++) client.write('\x7f');
    await field('an empty value', value => value === '');
    client.write(replacement);
    // Enter that reaches the client in the same read as the text is taken as a pasted line break, not as a submission, so
    // it waits until the end of the text is drawn.
    const end = replacement.replace(/\s+/g, '').slice(-20);
    await field('the typed replacement', value => value.endsWith(end));
    await key('\r', 800);
    await see('After: ' + replacement);
  }
  try {
    // Ready means the prompt or the trust dialog, stable across a short settle so a frame
    // split across pty chunks is not mistaken for the prompt.
    const ready = async () => {
      if (trustPrompt.test(text())) return true;
      if (!/❯/.test(text())) return false;
      await delay(1000);
      return /❯/.test(text());
    };
    // Generous, because a cold client on a hosted Windows runner can take tens of seconds.
    let started = false;
    for (const deadline = Date.now() + 60_000; Date.now() < deadline && !exited && !(started = await ready());) await delay(250);
    if (!started) assert.fail(`${name}: Claude Code showed neither its prompt nor the trust dialog${exited ? ` (${exitStatus})` : ''}\n${text()}`);
    if (trustPrompt.test(text())) {
      // "No, exit" is the default and an arrow sent before the dialog takes input is lost,
      // so confirm only once the cursor is seen on "Yes".
      const dialog = text(), before = isolated ? Object.keys(await projects()) : [];
      evidence.trustDialogs.push(name);
      for (let i = 0; i < 20 && !trustYes.test(text()); i++) await key('\x1b[B', 250);
      assert.match(text(), trustYes, `${name}: could not select "Yes, I trust this folder"\n${text()}`);
      await key('\r', 500);
      for (let i = 0; i < 40 && !exited && trustPrompt.test(text()); i++) await delay(250);
      assert.ok(!exited && !trustPrompt.test(text()), `${name}: the trust dialog did not close${exited ? ` (${exitStatus})` : ''}\n${text()}`);
      // The isolated profile pre-accepted trust, so the dialog means the key does not match.
      // Fail, naming the key the client saved once trust was accepted.
      if (isolated) {
        let saved = [];
        for (let i = 0; i < 20; i++) {
          saved = Object.keys(await projects()).filter(key => !before.includes(key));
          if (saved.length) break;
          await delay(250);
        }
        assert.fail(`${name}: Claude Code asked for workspace trust that the isolated profile pre-accepted.\nPre-accepted: ${JSON.stringify(before)}\nSaved by the client: ${JSON.stringify(saved)}\n${dialog}`);
      }
    }
    return await exercise({ see, absent, gone, key, press, focus, propose, pane, text, frames });
  } finally {
    frames.push(text());
    if (!exited) { client.write('\x03'); await delay(400); client.write('\x03'); await Promise.race([exit, delay(4000)]); }
    if (!exited) { client.kill(); await Promise.race([exit, delay(3000)]); }
    screen.dispose();
    await writeFile(join(output, name + '.txt'), frames.join('\n\n--- frame ---\n\n'));
  }
}
async function openPane(ui) {
  await ui.key('/spectorque', 800);
  await ui.see('/spectorque');
  await ui.key('\r', 1500);
  await ui.see(/recognized decision markers|Analysis failed/);
}
/**
 * Every work-tree file's digest. A repository's `.git` is left out: git creates and removes lock files there on its own
 * (background maintenance), so its state is compared through `git status --porcelain` instead.
 */
async function snapshot(root) {
  const result = {};
  let repository = false;
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.name === '.git' && directory === root) { repository = true; continue; }
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) result[relative(root, full).split(sep).join('/')] = createHash('sha256').update(await readFile(full)).digest('hex');
    }
  }
  await walk(root);
  if (repository) result['(git status)'] = (await scratchGit(root, ['status', '--porcelain', '--untracked-files=all'])).stdout;
  return result;
}
const expected = async (root, feature) => analyze(selectFeature(await discoverWorkspace(root), feature));
const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const counts = report => plural(report.findings.length, 'finding') + ' · ' + plural(report.decisions.length, 'recognized decision marker');
// Portable listener check: a loopback TCP connection succeeds only while the server listens.
const listening = port => new Promise(done => {
  const socket = connect({ host: '127.0.0.1', port: Number(port) });
  socket.setTimeout(2000, () => { socket.destroy(); done(false); });
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('error', () => done(false));
});

const wording = {
  en: { word: 'MUST', replacement: 'FR-001: The system MUST respond within [NEEDS CLARIFICATION: maximum response time?].', question: ' [NEEDS CLARIFICATION: which cases?]' },
  es: { word: 'DEBE', replacement: 'FR-001: El sistema DEBE responder en [NEEDS CLARIFICATION: ¿tiempo máximo de respuesta?].', question: ' [NEEDS CLARIFICATION: ¿qué casos?]' },
};

try {
  for (const language of ['en', 'es']) {
    const { word, replacement, question } = wording[language];
    const workspace = join(scratch, language);
    for (const feature of ['booking', 'payments']) await cp(`fixtures/${language}-draft/specs/booking`, join(workspace, 'specs', feature), { recursive: true });
    const scope = 'specs/booking';
    const target = join(workspace, 'specs/booking/spec.md');
    const other = join(workspace, 'specs/payments/spec.md');
    const otherBefore = await readFile(other);
    await session(language + '-walkthrough', workspace, ['--plugin-dir', zip], async ui => {
      await openPane(ui);
      const all = await expected(workspace, null);
      await ui.see('Scope: All documents · 2 features');
      await ui.see('Select scope');
      await ui.see(counts(all));
      record(language + ': pane loads from ZIP with scope picker', { findings: all.findings.length });

      // Narrow through the command argument, the route every host shares.
      await ui.key('\x1b', 800);
      await ui.gone('Select scope');
      await ui.key('/spectorque ' + scope, 800);
      await ui.see('/spectorque ' + scope);
      await ui.key('\r', 1500);
      const scoped = await expected(workspace, scope);
      await ui.see('Scope: ' + scope);
      await ui.see(counts(scoped));
      const evidenceLine = scoped.findings[0].evidence[0];
      const source = (await readFile(join(workspace, evidenceLine.path), 'utf8')).split(/\r?\n/);
      assert.equal(source[evidenceLine.line - 1], evidenceLine.text);
      await ui.see(evidenceLine.path + ':' + evidenceLine.line);
      await ui.see(evidenceLine.text);
      record(language + ': scope selection and nested evidence', { scope, evidence: evidenceLine });

      const before = await snapshot(workspace);
      await ui.propose(evidenceLine.text, replacement);
      await ui.see('Before: ' + evidenceLine.text);
      await ui.press('Reject proposal');
      await ui.absent('After: ' + replacement);
      // The field keeps the unsent draft after Reject (#387); its start is unique on screen, where a narrow field may wrap the rest.
      await ui.see(replacement.split(' [')[0].slice(0, 30));
      assert.deepEqual(await snapshot(workspace), before, 'Rejection must not change any file.');
      record(language + ': review and reject leaves every file byte-identical');

      await ui.propose(evidenceLine.text, replacement);
      await ui.press('Apply reviewed change');
      // The pane writes asynchronously; wait for the write before deriving the expected state.
      for (let i = 0; i < 200 && (await readFile(target, 'utf8')).split(/\r?\n/)[evidenceLine.line - 1] !== replacement; i++) await delay(100);
      const applied = await expected(workspace, scope);
      await ui.see(counts(applied));
      const lines = (await readFile(target, 'utf8')).split(/\r?\n/);
      assert.equal(lines[evidenceLine.line - 1], replacement);
      assert.ok(lines[evidenceLine.line - 1].includes('FR-001') && lines[evidenceLine.line - 1].includes(word));
      assert.ok(applied.decisions.some(decision => decision.path === 'specs/booking/spec.md' && decision.line === evidenceLine.line));
      assert.notEqual(applied.id, scoped.id);
      assert.deepEqual(await readFile(other), otherBefore, 'Other features must not change.');
      record(language + ': explicit application keeps FR-001 and ' + word + ' and shows the pending decision', { revision: applied.id, decisions: applied.decisions.length });

      const next = applied.findings[0].evidence[0];
      await ui.propose(next.text, next.text + question);
      const external = '\n<!-- external edit ' + language + ' -->\n';
      await appendFile(join(workspace, next.path), external);
      const raced = await readFile(join(workspace, next.path), 'utf8');
      await ui.press('Apply reviewed change');
      await ui.see('Apply failed: Source changed');
      assert.equal(await readFile(join(workspace, next.path), 'utf8'), raced, 'A stale proposal must not write.');
      record(language + ': stale proposal is rejected and the external edit is preserved');

      await ui.press('Refresh analysis');
      // The external edit leaves the counts as they were, so they cannot show the refresh finished. A completed refresh
      // clears the apply error; a proposal submitted before that would be dropped by the pane as superseded.
      await ui.gone('Apply failed');
      const recovered = await expected(workspace, scope);
      await ui.see(counts(recovered));
      const fresh = recovered.findings[0].evidence[0];
      await ui.propose(fresh.text, fresh.text + question);
      await ui.press('Reject proposal');
      assert.ok((await readFile(join(workspace, next.path), 'utf8')).endsWith(external), 'Recovery keeps the external edit.');
      record(language + ': new analysis permits a fresh proposal and keeps the external edit', { revision: recovered.id });

      await ui.press('Open common workbench');
      // One line: the copied address is the link's, and the workbench opens on the pane's feature.
      const view = await ui.see(/Workbench: http:\/\/localhost:\d+\/[\s\S]{0,400}?Address copied to the clipboard · Opens on specs\/booking/);
      const url = /http:\/\/localhost:\d+/.exec(view)[0];
      ui.frames.push(ui.text()); // Evidence: the pane with the workbench line.
      const { stdout } = await run(process.execPath, ['--import', 'tsx', 'scripts/qualify-common-handoff.mjs', workspace, '--url', url, '--feature', scope], { timeout: 180_000 });
      const handoff = JSON.parse(stdout.slice(stdout.indexOf('{')));
      assert.equal(handoff.jsonExport && handoff.zipExport, true);
      assert.deepEqual(handoff.externalRequests, []);
      assert.deepEqual(handoff.pageErrors, []);
      const port = new URL(url).port;
      assert.ok(await listening(port));
      await ui.key('\x1b', 2500);
      assert.ok(!(await listening(port)), 'Closing the pane must stop the workbench.');
      record(language + ': common-workbench handoff exports match and the server stops with the pane', { url, handoff: handoff.output });
    });
  }

  // MCP and skills from the same ZIP: host discovery, then direct protocol calls.
  const plugin = join(scratch, 'plugin');
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(plugin, name)), { recursive: true });
    await writeFile(join(plugin, name), content);
  }
  const mcpWorkspace = join(scratch, 'mcp-host');
  await cp('fixtures/en-draft/specs', join(mcpWorkspace, 'specs'), { recursive: true });
  // The isolated MCP fixture is separate from the terminal walkthrough workspaces.
  await trust(mcpWorkspace);
  const beforeDiscovery = requests.length;
  const hostMcp = (await run(executable, ['--plugin-dir', zip, 'mcp', 'list'], { cwd: mcpWorkspace, env, timeout: 120_000 })).stdout;
  const afterMcpList = requests.length;
  assert.match(hostMcp, /plugin:spectorque:spectorque: .*dist[\\/]mcp\.js.*Connected/);
  const details = (await run(executable, ['--plugin-dir', zip, 'plugin', 'details', 'spectorque@inline'], { cwd: mcpWorkspace, env, timeout: 120_000 })).stdout;
  assert.match(details, /Skills \(3\)\s+spec-author, spec-refine, spec-review/);
  assert.match(details, /MCP servers \(1\)\s+spectorque/);
  // `plugin details` estimates token cost; its count_tokens calls are recorded, not inference.
  record('host discovers and connects the plugin MCP server and lists three skills', { mcp: hostMcp.split('\n').find(line => line.includes('spectorque'))?.trim(), requestsDuringMcpList: requests.slice(beforeDiscovery, afterMcpList), requestsDuringPluginDetails: requests.slice(afterMcpList) });

  for (const language of ['en', 'es']) {
    const workspace = join(scratch, 'mcp-' + language);
    await cp(`fixtures/${language}-draft/specs`, join(workspace, 'specs'), { recursive: true });
    // A committed work tree, so verify_changes has a base revision (#130).
    await commitScratchRepository(workspace);
    const before = await snapshot(workspace);
    const child = spawn(process.execPath, [join(plugin, 'dist/mcp.js')], { cwd: workspace, env: { ...env, SPECTORQUE_ROOT: workspace }, stdio: ['pipe', 'pipe', 'pipe'] });
    const pending = new Map();
    createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); pending.get(message.id)?.(message); pending.delete(message.id); });
    let id = 0;
    const request = (method, params) => new Promise((done, fail) => {
      const requestId = ++id;
      const timer = setTimeout(() => fail(new Error('MCP ' + method + ' timed out')), 15_000);
      pending.set(requestId, message => { clearTimeout(timer); done(message); });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
    });
    // Accept only a well-formed JSON-RPC success whose tool result is not an error.
    const call = async (name, args) => {
      const response = await request('tools/call', { name, arguments: args });
      assert.equal(response.jsonrpc, '2.0', name + ': not a JSON-RPC 2.0 response');
      assert.equal(response.error, undefined, name + ' returned a JSON-RPC error: ' + JSON.stringify(response.error));
      assert.ok(response.result && !response.result.isError, name + ' failed: ' + JSON.stringify(response).slice(0, 400));
      assert.equal(response.result.content?.[0]?.type, 'text', name + ': expected text content');
      const text = response.result.content[0].text;
      try { return JSON.parse(text); } catch { return text; }
    };
    try {
      const init = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'spectorque-qualification', version: '1' } });
      assert.equal(init.result.serverInfo.name, 'spectorque');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      const tools = (await request('tools/list', {})).result.tools;
      assert.deepEqual(tools.map(tool => tool.name).sort(), ['analyze_specs', 'create_specs', 'discover_specs', 'export_report', 'propose_refinement', 'refinement_context', 'spectorque_status', 'verify_changes']);
      assert.ok(tools.every(tool => tool.annotations.readOnlyHint && !tool.annotations.destructiveHint));
      const engine = await expected(workspace, null);
      const discovered = await call('discover_specs', {});
      assert.deepEqual(discovered.artifacts.map(a => a.path), ['specs/booking/spec.md']);
      const analyzed = await call('analyze_specs', {});
      assert.equal(analyzed.id, engine.id);
      assert.deepEqual(analyzed.findings, engine.findings);
      const first = engine.findings[0].evidence[0];
      const context = await call('refinement_context', { path: first.path, line: first.line, language });
      assert.ok(JSON.stringify(context).includes(first.text));
      const proposal = await call('propose_refinement', { path: first.path, line: first.line, replacement: wording[language].replacement, reason: 'qualification' });
      assert.equal(proposal.original, first.text);
      assert.match(proposal.baseHash, /^[a-f0-9]{64}$/);
      const created = await call('create_specs', { name: 'Qualification', purpose: language === 'es' ? 'Validar el borrador.' : 'Validate the draft.', actors: '', behavior: language === 'es' ? 'El sistema DEBE registrar reservas.' : 'The system MUST record bookings.', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language });
      assert.ok(Array.isArray(created) && created.length > 0);
      const report = await call('export_report', {});
      assert.ok(String(report).includes(first.path));
      const status = await call('spectorque_status', { view: 'roadmap' });
      assert.equal(status.schemaVersion, '1.0');
      const changes = await call('verify_changes', { base: 'HEAD' });
      assert.equal(changes.base.assessment, analyzed.id, 'an unchanged work tree compares equal to its base');
      assert.deepEqual([changes.definitions, changes.checks, changes.lines.changed, changes.head.uncommitted], [[], [], 0, false]);
      const escaped = await request('tools/call', { name: 'refinement_context', arguments: { path: '../outside.md', line: 1 } });
      assert.equal(escaped.result.isError, true);
      assert.deepEqual(await snapshot(workspace), before, 'MCP calls must not write files.');
      record(language + ': all eight MCP tools answer from the ZIP runtime without writing files', { revision: analyzed.id, created: created.map(a => a.path) });
    } finally {
      // Close stdio, then wait for exit with a bounded escalation.
      const exited = new Promise(done => child.once('exit', done));
      child.stdin.end();
      child.kill();
      if (await Promise.race([exited.then(() => true), delay(3000).then(() => false)]) === false) {
        child.kill('SIGKILL');
        await Promise.race([exited, delay(3000)]);
      }
    }
  }

  const empty = join(scratch, 'empty');
  await mkdir(empty);
  await session('empty-workspace', empty, ['--plugin-dir', zip], async ui => {
    await openPane(ui);
    await ui.see('0 findings · 0 recognized decision markers');
    await ui.see('No rule findings in this scope.');
  });
  record('empty workspace reports no findings');

  if (process.platform !== 'win32') {
    const unreadable = join(scratch, 'unreadable');
    await cp('fixtures/en-draft/specs', join(unreadable, 'specs'), { recursive: true });
    await chmod(join(unreadable, 'specs/booking/spec.md'), 0o000);
    try {
      await session('unreadable-file', unreadable, ['--plugin-dir', zip], async ui => {
        await openPane(ui);
        await ui.see(/Analysis failed: EACCES/);
      });
    } finally { await chmod(join(unreadable, 'specs/booking/spec.md'), 0o644); }
    record('unreadable source reports the read failure');
  } else {
    record('unreadable source reports the read failure', { skipped: true, reason: 'chmod 000 cannot make a file unreadable to its owner on Windows' });
  }

  const noNode = join(scratch, 'no-node');
  await cp('fixtures/en-draft/specs', join(noNode, 'specs'), { recursive: true });
  const bin = dirname(await realpath(executable));
  const nodeElsewhere = [];
  for (const dir of [bin, ...systemDirs]) if ((await readdir(dir).catch(() => [])).some(name => /^node(\.exe)?$/i.test(name))) nodeElsewhere.push(dir);
  const pathWithoutNode = [bin, ...systemDirs].join(process.platform === 'win32' ? ';' : ':');
  if (nodeElsewhere.length) {
    record('missing Node.js on PATH: skipped, a node executable is in a required system directory', { skipped: true, reason: 'a node executable is in a directory the client requires on PATH, so Node.js cannot be hidden', nodeElsewhere });
  } else {
    await session('missing-node', noNode, ['--plugin-dir', zip], async ui => {
      await openPane(ui);
      await ui.see(/Analysis failed: Node\.js 22\.20 or later is required on PATH/);
    }, { ...env, PATH: pathWithoutNode });
    record('missing Node.js on PATH is reported');
  }

  // Installed through a public marketplace path, scoped to one scratch project.
  const project = join(scratch, 'marketplace-project');
  await cp('fixtures/en-draft/specs', join(project, 'specs'), { recursive: true });
  const market = join(scratch, 'marketplace');
  for (const [name, content] of Object.entries(files)) {
    const path = join(market, 'spectorque', name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  await mkdir(join(market, '.claude-plugin'));
  // The committed catalog, with its npm source swapped for the archive under test and a scratch name.
  const catalog = JSON.parse(await readFile('.claude-plugin/marketplace.json', 'utf8'));
  catalog.name = 'spectorque-qualification';
  catalog.plugins = catalog.plugins.map(plugin => ({ ...plugin, source: './spectorque' }));
  await writeFile(join(market, '.claude-plugin/marketplace.json'), JSON.stringify(catalog, null, 2));
  const claude = (args, options = {}) => run(executable, args, { cwd: project, env, timeout: 120_000, ...options });
  // Always unregister the qualification copy, even when a later step fails.
  const removeInstall = async () => {
    await claude(['plugin', 'uninstall', 'spectorque@spectorque-qualification', '--scope', 'project']).catch(() => {});
    await claude(['plugin', 'marketplace', 'remove', 'spectorque-qualification', '--scope', 'project']).catch(() => {});
  };
  // A repository root of its own keeps project-scoped settings inside the scratch project.
  await initScratchRepository(project);
  await claude(['plugin', 'marketplace', 'add', market, '--scope', 'project']);
  try {
  const declared = JSON.parse(await readFile(join(project, '.claude/settings.json'), 'utf8').catch(() => '{}'));
  assert.ok(declared.extraKnownMarketplaces?.['spectorque-qualification'], 'The marketplace must be declared in the scratch project settings.');
  await claude(['plugin', 'install', 'spectorque@spectorque-qualification', '--scope', 'project']);
  const installed = JSON.parse((await claude(['plugin', 'list', '--json'])).stdout);
  const entry = installed.find(plugin => String(plugin.id ?? plugin.name).startsWith('spectorque@spectorque-qualification'));
  assert.ok(entry, 'Installed plugin is listed.');
  const projectSettings = JSON.parse(await readFile(join(project, '.claude/settings.json'), 'utf8'));
  await session('marketplace-installed', project, [], async ui => {
    await openPane(ui);
    await ui.see('specs/booking/spec.md:');
  });
  const isolated = join(scratch, 'second-profile');
  await mkdir(isolated);
  const secondProfile = JSON.parse((await claude(['plugin', 'list', '--json'], { cwd: isolated, env: { ...env, CLAUDE_CONFIG_DIR: join(scratch, 'second-config') } })).stdout);
  assert.ok(!secondProfile.some(plugin => String(plugin.id ?? plugin.name).startsWith('spectorque')), 'Another profile and directory must not inherit the install.');
  await claude(['plugin', 'uninstall', 'spectorque@spectorque-qualification', '--scope', 'project']);
  // Every marketplace command stays project-scoped so the operator's user marketplaces are untouched.
  await claude(['plugin', 'marketplace', 'remove', 'spectorque-qualification', '--scope', 'project']);
  assert.ok(!(await claude(['plugin', 'marketplace', 'list', '--json'])).stdout.includes('spectorque-qualification'), 'The project marketplace is removed.');
  const after = JSON.parse((await claude(['plugin', 'list', '--json'])).stdout);
  assert.ok(!after.some(plugin => String(plugin.id ?? plugin.name).startsWith('spectorque@spectorque-qualification')), 'Uninstalled plugin is no longer listed.');
  await session('marketplace-removed', project, [], async ui => {
    await ui.key('/spectorque', 1200);
    await ui.see('No commands match "/spectorque"');
  });
  // Observed host behavior: uninstall unregisters the plugin but may keep its cached copy.
  const cacheRetained = await readdir(entry.installPath).then(() => true, () => false);
  record('project-scoped marketplace install loads the pane; another profile does not inherit it; removal unloads it', { installed: entry, enabledPlugins: projectSettings.enabledPlugins, cacheRetainedAfterUninstall: cacheRetained });
  } finally {
    await removeInstall();
  }

  evidence.result = 'passed';
} catch (error) {
  evidence.result = 'failed';
  evidence.error = String(error?.stack || error);
  process.exitCode = 1;
} finally {
  evidence.output = output;
  evidence.network = isolated
    ? { boundary, observer: 'loopback trap as ANTHROPIC_BASE_URL and HTTP(S)_PROXY; observed requests rejected and recorded', requests }
    : { boundary };
  // Inference is POST /v1/messages; count_tokens and other rejected requests are only recorded.
  if (isolated && requests.some(entry => /^POST \/v1\/messages(\?|$)/.test(entry))) {
    evidence.result = 'failed';
    evidence.error = (evidence.error ? evidence.error + '\n' : '') + 'A model request reached the trap.';
    process.exitCode = 1;
  }
  trap?.close();
  await writeFile(join(output, 'evidence.json'), JSON.stringify(evidence, null, 2));
  // Evidence and terminal frames stay in the output directory; the scratch copies do not.
  await rm(scratch, { recursive: true, force: true, maxRetries: 3 }).catch(error => console.warn('Scratch cleanup failed: ' + error.message));
  console.log(JSON.stringify({ result: evidence.result, sha256, claude: version, profile: evidence.profile, cases: evidence.cases.length, trustDialogs: evidence.trustDialogs, network: evidence.network, output, error: evidence.error?.split('\n').slice(0, 6).join('\n') }, null, 2));
  // Pseudo-terminal and child handles can outlive their sessions on Windows; the
  // evidence is written, so end explicitly with the recorded status.
  process.exit(process.exitCode ?? 0);
}
