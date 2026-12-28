// Regenerates the documentation screenshots in docs/assets from the built product and real hosts.
//
//   npm run package:integrations && npm run pack:hosts
//   npm run docs:capture -- [--tools <dir>] [--only workbench,sources,difference,planning,codex,claude,opencode,pi,vscode]
//   npm run docs:capture -- --only workbench-video,pi-video   (listing videos and the two booking stills; they also need ffmpeg)
//   npm run docs:capture -- --only demo                       (hosted MCP demo video: real calls to mcp.spectorque.dev)
//   npm run docs:capture -- --only difference                 (README "See the difference": draft and refined scores)
//
// The workbench and Codex viewer need only Playwright Chromium. Terminal hosts are driven in a
// pseudo-terminal with isolated profiles and no model calls, and their final screen is replayed into
// xterm.js for the image. They need the tools folder (default .spec-torque/capture-tools) with
// node-pty, @xterm/xterm and @earendil-works/pi-coding-agent, `claude` and `opencode` on PATH, and
// VSCODE_EXECUTABLE for VS Code. Desktop captures (Claude Desktop, Codex Desktop, ThinkRail) are
// taken separately; docs/assets/README.md lists the source of every image.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { startServer } from '../src/node/server.js';
import { bindWorkspace } from '../src/node/scoped-review.js';
import { writePlanningProject } from '../site/planning-project.js';
import { runDemoCalls } from './capture-demo-calls.mjs';
import { buildDemoPage } from './capture-demo-page.mjs';

const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const tools = resolve(option('--tools') ?? '.spec-torque/capture-tools');
const only = new Set((option('--only') ?? 'workbench,sources,difference,planning,codex,claude,opencode,pi,vscode').split(','));
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
const scratch = await mkdtemp(join(tmpdir(), 'spectorque-capture-'));
const browser = await chromium.launch();
const done = [];

// Each capture gets its own copy, named like a real project because hosts show the folder name.
async function fixture(name, source = 'en-draft') {
  const root = join(scratch, name, 'room-booking');
  await cp(resolve('fixtures/' + source), root, { recursive: true });
  return realpath(root);
}

// ---------- Web workbench ----------
async function workbench() {
  const root = await fixture('workbench', 'en-complete');
  const { server, url } = await startServer(root, 0);
  const page = await browser.newPage({ viewport: { width: 1360, height: 930 }, deviceScaleFactor: 1.5 });
  const shot = async (name) => { await delay(400); await page.screenshot({ path: `docs/assets/workbench/${name}.jpg`, type: 'jpeg', quality: 82 }); done.push(`docs/assets/workbench/${name}.jpg`); };
  try {
    await page.goto(url);
    await page.getByText('specs/booking/spec.md').first().waitFor();
    const finding = page.getByRole('button', { name: /Requirement has no stable identifier|Unbounded wording/ }).first();
    if (await finding.count()) await finding.click();
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(0, 0);
    await shot('analyze');
    await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
    await page.getByRole('textbox', { name: 'Project name' }).fill('Room booking');
    await shot('build');
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await shot('history');
    await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
    await shot('connect');
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  }
}

// ---------- Sources and provider evidence ----------
// No provider is contacted: the evidence view opens a synthetic snapshot from fixtures/lifecycle.
async function sources() {
  const { server, url } = await startServer(await fixture('sources', 'en-complete'), 0, {}, {
    providerConnections: true, providerFetch: () => { throw new Error('A documentation capture must not contact a provider.'); },
  });
  const page = await browser.newPage({ viewport: { width: 1360, height: 930 }, deviceScaleFactor: 1.5 });
  const shot = async (name) => { await delay(400); const path = `docs/assets/workbench/${name}.jpg`; await page.screenshot({ path, type: 'jpeg', quality: 82 }); done.push(path); };
  const blur = () => page.evaluate(() => document.activeElement?.blur());
  try {
    await page.goto(url);
    // The sample shown first has the same paths; leaving this view before the repository is read cancels the read.
    await page.locator('.source-panel').getByText('Local repository').first().waitFor();
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await page.locator('[data-source-option="azure-devops"]').click();
    await blur();
    await shot('sources');
    await page.locator('[data-source-option="snapshot"]').click();
    await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles('fixtures/lifecycle/azure-devops-en.json');
    await page.getByRole('option').filter({ hasText: '#42 ·' }).click();
    await blur();
    await shot('evidence');
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  }
}

// ---------- README "See the difference": the same feature as an early draft and refined ----------
// The draft is fixtures/en-complete with the decisions a first draft typically lacks taken out (the measurable FR-001
// becomes "fast"; no glossary, acceptance criteria, dependencies, risk, verification or definition of done). Every
// practice still gets a signal or a known miss, so both captures show a numeric /30 score and a full radar.
const DRAFT_EDITS = {
  'spec.md': [
    ['MUST return available rooms within 2 seconds for up to 100 rooms.', 'MUST be fast.'],
    [/## Glossary\n[^#]*/u, ''],
    [/## Acceptance criteria\n[^#]*/u, ''],
    [/## Dependencies\n[^#]*/u, ''],
  ],
  'plan.md': [['- Risk: calendar API may be unavailable.\n', ''], [/## Verification method\n[\s\S]*/u, '']],
  'tasks.md': [[/## Definition of done\n[^#]*/u, ''], [/## Verification method\n[\s\S]*/u, '']],
};

async function difference() {
  const draft = await fixture('difference-draft', 'en-complete');
  for (const [file, edits] of Object.entries(DRAFT_EDITS)) {
    const path = join(draft, 'specs/booking', file);
    let text = await readFile(path, 'utf8');
    for (const [from, to] of edits) {
      const next = text.replace(from, to);
      if (next === text) throw new Error(`The draft edit ${from} no longer matches ${file}; update DRAFT_EDITS.`);
      text = next;
    }
    await writeFile(path, text);
  }
  const shots = [
    { root: draft, path: 'docs/assets/listing/booking-before.jpg', finding: /Unbounded wording/ },
    { root: await fixture('difference-refined', 'en-complete'), path: 'docs/assets/listing/booking-after.jpg' },
  ];
  for (const { root, path, finding } of shots) {
    const { server, url } = await startServer(root, 0);
    const page = await browser.newPage({ viewport: { width: 1360, height: 930 }, deviceScaleFactor: 1.5 });
    try {
      await page.goto(url);
      await page.getByText('specs/booking/spec.md').first().waitFor();
      // Both scopes are fully assessed: the total and all ten dimensions are numbers.
      await page.getByText('10/10 dimensions assessed').waitFor();
      if (finding) await page.getByRole('button', { name: finding }).first().click();
      await page.evaluate(() => document.activeElement?.blur());
      await page.mouse.move(0, 0);
      await delay(400);
      await page.screenshot({ path, type: 'jpeg', quality: 82 });
      done.push(path);
    } finally {
      await page.close();
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }
}

// ---------- Web workbench: Planning ----------
// The synthetic Spec Kit project the site also shows, opened on the roadmap with its dependency levels.
async function planning() {
  const root = join(scratch, 'planning', 'room-booking');
  await writePlanningProject(root);
  const { server, url } = await startServer(await realpath(root), 0);
  const page = await browser.newPage({ viewport: { width: 1360, height: 930 }, deviceScaleFactor: 1.5 });
  try {
    await page.goto(url);
    // The project itself, not the example shown while it loads: a report belongs to the source it was read from.
    await page.locator('.source-panel').getByText('Local repository').waitFor();
    await page.getByRole('button', { name: 'Planning', exact: true }).click();
    await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByText('Order from declared dependencies').waitFor();
    // The report is below the score: start the picture at the review tabs.
    await page.evaluate(() => { document.activeElement?.blur(); document.querySelector('.work-tabs').scrollIntoView(); });
    await page.mouse.move(0, 0);
    await delay(400);
    await page.screenshot({ path: 'docs/assets/workbench/planning.jpg', type: 'jpeg', quality: 82 });
    done.push('docs/assets/workbench/planning.jpg');
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  }
}

// ---------- Codex Desktop inline viewer (MCP Apps host stub) ----------
async function codex() {
  const root = await fixture('codex');
  const binding = await bindWorkspace(root);
  const script = await build({ entryPoints: ['integrations/codex/viewer.ts'], bundle: true, platform: 'browser', target: 'es2022', format: 'iife', write: false });
  const html = (await readFile('integrations/codex/viewer.html', 'utf8')).replace('<!-- VIEWER_SCRIPT -->', () => '<script>' + script.outputFiles[0].text + '</script>');
  const page = await browser.newPage({ viewport: { width: 760, height: 1200 }, deviceScaleFactor: 2 });
  try {
    await page.exposeFunction('assessWorktree', async a => ({ ...await binding.assess(a.feature ?? 'specs/booking'), changed: Boolean(a.changed) }));
    await page.setContent('<body style="margin:0;background:#fff"><iframe id="viewer" style="border:0;width:760px;height:1200px"></iframe></body>');
    await page.evaluate(html => {
      const frame = document.querySelector('iframe');
      addEventListener('message', async event => {
        const m = event.data;
        const reply = result => frame.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*');
        if (m.method === 'ui/initialize') reply({ protocolVersion: '2026-01-26', hostContext: { locale: 'en-US' } });
        if (m.method === 'tools/call' && m.params.name === 'assess_worktree') reply({ _meta: { assessmentView: await window.assessWorktree(m.params.arguments) } });
      });
      frame.srcdoc = html;
    }, html);
    const frame = page.frameLocator('#viewer');
    await frame.getByText('Heuristic evidence').first().waitFor({ timeout: 15_000 });
    await frame.getByText('Preview a change').click();
    await delay(300);
    const last = await frame.getByText('Heuristic evidence').last().boundingBox();
    const height = Math.ceil(last.y + last.height + 14);
    await page.screenshot({ path: 'docs/assets/panels/codex.png', clip: { x: 0, y: 0, width: 760, height } });
    done.push('docs/assets/panels/codex.png');
  } finally { await page.close(); }
}

// ---------- Terminal hosts ----------
const requireTool = createRequire(join(tools, 'package.json'));
const COLS = 150, ROWS = 42;
async function terminalImage(log, path, record = true) {
  const xtermJs = await readFile(requireTool.resolve('@xterm/xterm/lib/xterm.js'), 'utf8');
  const xtermCss = await readFile(requireTool.resolve('@xterm/xterm/css/xterm.css'), 'utf8');
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  try {
    await page.setContent(`<style>${xtermCss}body{margin:0;background:#1e1e1e}#t{display:inline-block;padding:14px}</style><div id="t"></div><script>${xtermJs}</script>`);
    await page.evaluate(async ({ log, cols, rows }) => {
      const term = new window.Terminal({ cols, rows, fontFamily: 'Menlo, "SF Mono", monospace', fontSize: 13, lineHeight: 1.15, cursorBlink: false, allowProposedApi: true,
        theme: { background: '#1e1e1e', foreground: '#e6e6e6', cursor: '#1e1e1e' } });
      term.open(document.getElementById('t'));
      await new Promise(r => term.write(log, r));
    }, { log, cols: COLS, rows: ROWS });
    await delay(300);
    await page.locator('#t').screenshot({ path });
    if (record) done.push(path);
  } finally { await page.close(); }
}

function drive(executable, argv, { cwd, env }) {
  const pty = requireTool('node-pty');
  const client = pty.spawn(executable, argv, { cwd, env, name: 'xterm-256color', cols: COLS, rows: ROWS });
  let log = '';
  let exited = false;
  client.onData(d => { log += d; });
  client.onExit(() => { exited = true; });
  const plain = () => log.replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\s+/g, '');
  return {
    log: () => log,
    async see(marker, timeout = 30_000) {
      const want = marker.replace(/\s+/g, '');
      const end = Date.now() + timeout;
      while (Date.now() < end && !exited) { if (plain().includes(want)) return; await delay(100); }
      throw new Error(`${executable} did not show "${marker}".\n${plain().slice(-1500)}`);
    },
    async type(text, wait = 500) { client.write(text); await delay(wait); },
    kill() { if (!exited) client.kill(); },
  };
}

function baseEnv(home, extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|TMPDIR|LANG|USER|SHELL|TEMP|TMP|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT)$/i.test(k)));
  return { ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'), XDG_CACHE_HOME: join(home, 'cache'), XDG_STATE_HOME: join(home, 'state'), TERM: 'xterm-256color', COLORTERM: 'truecolor', ...extra };
}

// Requests to the model endpoint are refused; the captures never call a model.
const trap = createServer((_, res) => res.writeHead(503).end());
await new Promise(r => trap.listen(0, '127.0.0.1', r));
const endpoint = 'http://127.0.0.1:' + trap.address().port;

async function claude() {
  const workspace = await fixture('claude');
  const home = join(scratch, 'claude-home');
  const config = join(home, 'claude-config');
  await mkdir(config, { recursive: true });
  const key = 'sk-ant-api03-spectorque-capture-00000000000000000000000000000000';
  await writeFile(join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', customApiKeyResponses: { approved: [key.slice(-20)], rejected: [] }, projects: { [workspace]: { hasTrustDialogAccepted: true } } }));
  const env = baseEnv(home, { CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: key, ANTHROPIC_BASE_URL: endpoint, HTTPS_PROXY: endpoint, HTTP_PROXY: endpoint, NO_PROXY: '127.0.0.1,localhost', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' });
  const ui = drive('claude', ['--plugin-dir', resolve('integrations/claude')], { cwd: workspace, env });
  try {
    await ui.see('❯', 30_000).catch(() => {});
    await delay(1500);
    await ui.type('/spectorque', 1200);
    await ui.type('\r', 2500);
    await ui.see('recognized decision markers');
    await ui.see('Heuristic evidence');
    await delay(1500);
    await terminalImage(ui.log(), 'docs/assets/panels/claude.png');
  } finally { ui.kill(); }
}

async function extractPackage(tgz, name) {
  const dir = join(scratch, name);
  await mkdir(dir, { recursive: true });
  execFileSync('tar', ['-xzf', resolve('artifacts/npm', tgz), '-C', dir]);
  return join(dir, 'package');
}

async function opencode() {
  const workspace = await fixture('opencode');
  const home = join(scratch, 'opencode-home');
  const plugin = await extractPackage(`opencode-spectorque-${version}.tgz`, 'opencode-plugin');
  const env = baseEnv(home, { OPENCODE_PASSWORD: randomBytes(32).toString('hex'), OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_FREE_MODELS: '1', HTTPS_PROXY: endpoint, HTTP_PROXY: endpoint, NO_PROXY: '127.0.0.1,localhost' });
  const configDir = join(home, 'config', 'opencode');
  await mkdir(configDir, { recursive: true });
  await writeFile(join(configDir, 'cli.json'), JSON.stringify({ highlights: false, plugins: [plugin] }));
  await writeFile(join(configDir, 'opencode.json'), JSON.stringify({ autoupdate: false, share: 'disabled' }));
  const service = spawn('opencode', ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const url = await new Promise((ok, fail) => {
      let out = '';
      const timer = setTimeout(() => fail(new Error('OpenCode service did not start\n' + out)), 20_000);
      const read = d => { out += d; const m = /server listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) { clearTimeout(timer); ok(m[1]); } };
      service.stdout.on('data', read); service.stderr.on('data', read);
    });
    const session = JSON.parse(execFileSync('opencode', ['api', '--server', url, 'session.create', '--data', JSON.stringify({ title: 'Room booking review', location: { directory: workspace } })], { cwd: workspace, env, encoding: 'utf8' })).data;
    const ui = drive('opencode', ['--server', url, workspace, '--session', session.id], { cwd: workspace, env });
    try {
      await ui.see('Room booking review');
      await ui.type('/spectorque', 800);
      await ui.see('Open SpecTorque');
      await ui.type('\r', 2500);
      await ui.see('q Close panel');
      await ui.see('Heuristic evidence');
      await delay(1000);
      await terminalImage(ui.log(), 'docs/assets/panels/opencode.png');
    } finally { ui.kill(); }
  } finally { service.kill(); }
}

async function pi() {
  const workspace = await fixture('pi');
  const agent = join(scratch, 'pi-agent');
  await mkdir(agent, { recursive: true });
  const cli = join(tools, 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');
  const pkg = await extractPackage(`pi-spectorque-${version}.tgz`, 'pi-package');
  // The Pi package resolves its own dependencies from its folder, as after `pi install npm:pi-spectorque`.
  execFileSync('npm', ['install', '--omit=dev', '--omit=peer', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: pkg, stdio: 'ignore' });
  // A placeholder key lists a model so Pi starts without its setup warnings; requests go to the refusing trap.
  await writeFile(join(agent, 'settings.json'), JSON.stringify({ quietStartup: 'header' }));
  const env = { ...baseEnv(agent), PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1', PI_TELEMETRY: '0', ANTHROPIC_API_KEY: 'sk-ant-api03-spectorque-capture-0000', ANTHROPIC_BASE_URL: endpoint, HTTPS_PROXY: endpoint, HTTP_PROXY: endpoint, NO_PROXY: '127.0.0.1,localhost' };
  const common = ['--offline', '--no-session', '--no-context-files', '--no-mcp'];
  const install = spawnSync(process.execPath, [cli, 'install', pkg, '--local', '--approve'], { cwd: workspace, env, encoding: 'utf8' });
  if (install.status !== 0) throw new Error('pi install failed\n' + install.stderr + install.stdout);
  const ui = drive(process.execPath, [cli, ...common, '--approve'], { cwd: workspace, env });
  try {
    await delay(3000);
    await ui.type('/spectorque', 800);
    await ui.type('\r', 3000);
    await ui.see('recognized decision markers');
    await delay(1500);
    await terminalImage(ui.log(), 'docs/assets/panels/pi.png');
  } finally { ui.kill(); }
}

// ---------- Workbench listing video and its two stills: review a finding, reject the change, then the planning reports ----------
// Recorded in Chromium at 1440 × 900 with real pauses. Part one follows the listing kit transcript on the
// booking draft; part two opens the synthetic Spec Kit project on its status and roadmap.
async function workbenchVideo() {
  const parts = join(scratch, 'workbench-video');
  const record = async (root, act) => {
    const { server, url } = await startServer(root, 0);
    let context, page;
    try {
      context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: parts, size: { width: 1440, height: 900 } } });
      page = await context.newPage();
      await page.goto(url);
      await act(page);
    } finally {
      await context?.close();
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
    return page.video().path();
  };
  const still = async (page, name) => { const path = `docs/assets/listing/${name}.png`; await page.screenshot({ path }); done.push(path); };
  const booking = await fixture('workbench-video');
  const before = await readFile(join(booking, 'specs/booking/spec.md'));
  const review = await record(booking, async page => {
    await page.getByText('Unbounded wording: “fast”.').first().waitFor();
    await delay(2500);
    await page.getByText('Unbounded wording: “fast”.').first().click();
    await delay(400);
    await still(page, 'booking-evidence');
    const proposed = page.getByRole('textbox', { name: /^Proposed replacement/ });
    await proposed.scrollIntoViewIfNeeded();
    await delay(2500);
    await proposed.fill('FR-001: The system MUST be ');
    await proposed.pressSequentially('[NEEDS CLARIFICATION: define the response-time limit and measurement conditions].', { delay: 35 });
    await delay(1500);
    await page.getByRole('button', { name: 'Review difference', exact: true }).click();
    const reject = page.getByRole('button', { name: 'Reject', exact: true });
    await reject.scrollIntoViewIfNeeded();
    await delay(400);
    await still(page, 'booking-difference');
    await delay(3600);
    await reject.click();
    await delay(2500);
  });
  if (!before.equals(await readFile(join(booking, 'specs/booking/spec.md')))) throw new Error('Reject changed the source');
  const project = join(scratch, 'planning-video', 'room-booking');
  await writePlanningProject(project);
  const plan = await record(await realpath(project), async page => {
    const tab = page.getByRole('button', { name: 'Planning', exact: true });
    await tab.waitFor();
    await delay(1500);
    await tab.click();
    await delay(1500);
    await page.getByRole('button', { name: 'Status', exact: true }).click();
    // The report makes the page tall enough to bring the review tabs to the top.
    await page.getByText('Next step:').first().waitFor();
    await page.evaluate(() => document.querySelector('.work-tabs').scrollIntoView({ behavior: 'smooth' }));
    await delay(5500);
    await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByText('Order from declared dependencies').waitFor();
    await delay(5000);
  });
  // Each part starts on a blank page while the workbench loads: skip that second.
  await encode(['-ss', '1', '-i', review, '-ss', '1', '-i', plan, '-filter_complex', '[0:v]fps=30,setsar=1[a];[1:v]fps=30,setsar=1[b];[a][b]concat=n=2:v=1:a=0,format=yuv420p[out]'], 'docs/assets/listing/booking-review.mp4');
}

// ---------- Pi listing video: the same review, frame by frame ----------
// Four observed screens of one offline session, each held for a few seconds: findings, the editor
// with the proposed line, Before and After, and the source left unchanged after Keep unchanged.
async function piVideo() {
  const workspace = await fixture('pi-video');
  const agent = join(scratch, 'pi-video-agent');
  await mkdir(agent, { recursive: true });
  const cli = join(tools, 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');
  const pkg = await extractPackage(`pi-spectorque-${version}.tgz`, 'pi-video-package');
  execFileSync('npm', ['install', '--omit=dev', '--omit=peer', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: pkg, stdio: 'ignore' });
  await writeFile(join(agent, 'settings.json'), JSON.stringify({ quietStartup: 'header' }));
  const env = { ...baseEnv(agent), PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1', PI_TELEMETRY: '0', ANTHROPIC_API_KEY: 'sk-ant-api03-spectorque-capture-0000', ANTHROPIC_BASE_URL: endpoint, HTTPS_PROXY: endpoint, HTTP_PROXY: endpoint, NO_PROXY: '127.0.0.1,localhost' };
  const install = spawnSync(process.execPath, [cli, 'install', pkg, '--local', '--approve'], { cwd: workspace, env, encoding: 'utf8' });
  if (install.status !== 0) throw new Error('pi install failed\n' + install.stderr + install.stdout);
  const before = await readFile(join(workspace, 'specs/booking/spec.md'));
  const frames = join(scratch, 'pi-frames');
  await mkdir(frames, { recursive: true });
  const ui = drive(process.execPath, [cli, '--offline', '--no-session', '--no-context-files', '--no-mcp', '--approve'], { cwd: workspace, env });
  const frame = async n => { await delay(1200); await terminalImage(ui.log(), join(frames, `${n}.png`), false); };
  try {
    await delay(3000);
    await ui.type('/spectorque', 800);
    await ui.type('\r', 3000);
    await ui.see('recognized decision markers');
    await frame(1);
    await ui.type('\r', 1500);
    await ui.see('Proposed replacement for line 5');
    await ui.type('\x1b[F', 300);
    for (let i = 0; i < 'fast.'.length; i++) await ui.type('\x7f', 60);
    await ui.type('[NEEDS CLARIFICATION: define the response-time limit and measurement conditions].', 800);
    await frame(2);
    await ui.type('\r', 1500);
    await ui.see('Keep unchanged');
    await frame(3);
    await ui.type('\x1b[B', 400);
    await ui.type('\r', 2000);
    await ui.see('Back to findings');
    await frame(4);
  } finally { ui.kill(); }
  if (!before.equals(await readFile(join(workspace, 'specs/booking/spec.md')))) throw new Error('Keep unchanged changed the source');
  await video(frames, 4, 'docs/assets/listing/pi-booking-review.mp4', (ROWS - 4) / ROWS);
}

// Holds each PNG frame for a few seconds on the terminal background, 1440 × 810, H.264 for web players.
// `crop` keeps the top share of each frame: Pi's footer shows the temporary workspace path.
async function video(frames, count, path, crop = 1) {
  const inputs = Array.from({ length: count }, (_, i) => ['-loop', '1', '-t', i === count - 1 ? '7' : '5.5', '-i', join(frames, `${i + 1}.png`)]).flat();
  const scale = Array.from({ length: count }, (_, i) => `[${i}:v]crop=iw:trunc(ih*${crop}/2)*2:0:0,scale=1440:810:force_original_aspect_ratio=decrease,pad=1440:810:(ow-iw)/2:(oh-ih)/2:color=#1e1e1e,setsar=1,fps=30[v${i}]`).join(';');
  const concat = Array.from({ length: count }, (_, i) => `[v${i}]`).join('') + `concat=n=${count}:v=1:a=0,format=yuv420p[out]`;
  await encode([...inputs, '-filter_complex', scale + ';' + concat], path);
}

// H.264, yuv420p, moov first, no metadata. Encodes in the scratch folder so a failed run never truncates the asset.
async function encode(input, path) {
  const temp = join(scratch, 'encode-' + randomBytes(4).toString('hex') + '.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-map', '[out]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', '-map_metadata', '-1', temp]);
  await cp(temp, path);
  done.push(path);
}


// ---------- Hosted MCP demo video: the OpenAI review test cases, called for real ----------
// Calls https://mcp.spectorque.dev/mcp (paced under its rate limit), lays the responses out scene by
// scene in a standalone page, records it in Chromium at 1280 × 720 and encodes MP4, WebM, a poster and an 8 s GIF.
async function demo() {
  const data = await runDemoCalls();
  const { html, total } = buildDemoPage(data);
  const dir = join(scratch, 'demo');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), html);
  const opened = Date.now();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } });
  const page = await context.newPage();
  await page.goto('file://' + join(dir, 'index.html'));
  await delay(1000);
  const start = Date.now();
  await page.evaluate(() => window.startDemo());
  await page.waitForFunction(() => window.demoDone, null, { timeout: (total + 30) * 1000 });
  await delay(500);
  const lead = (Date.now() - start) / 1000;
  const raw = await page.video().path();
  await context.close();
  // Trim the blank page before the demo starts; keep the scripted length.
  const skip = ((start - opened) / 1000).toFixed(2);
  const out = 'docs/assets/demo';
  await mkdir(out, { recursive: true });
  await encode(['-ss', String(skip), '-t', String(Math.min(lead, total + 0.5)), '-i', raw, '-filter_complex', '[0:v]fps=30,setsar=1,format=yuv420p[out]'], `${out}/connect.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${out}/connect.mp4`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', '-row-mt', '1', '-an', '-map_metadata', '-1', `${out}/connect.webm`]);
  // Poster: the analyze scene with its findings shown (title 4 s + connect 6 s + 9 s into case 1).
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '19', '-i', `${out}/connect.mp4`, '-frames:v', '1', '-q:v', '3', `${out}/connect-poster.jpg`]);
  // README GIF: 8 s of case 1, 640 px wide, 10 fps, one shared palette.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '11', '-t', '8', '-i', `${out}/connect.mp4`, '-vf', 'fps=10,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', `${out}/connect.gif`]);
  await writeFile(`${out}/connect-calls.json`, JSON.stringify(data, null, 2) + '\n');
  done.push(`${out}/connect.webm`, `${out}/connect-poster.jpg`, `${out}/connect.gif`, `${out}/connect-calls.json`);
}

// ---------- VS Code (real extension host; the test saves webview-docs.png) ----------
async function vscode() {
  if (!process.env.VSCODE_EXECUTABLE) throw new Error('Set VSCODE_EXECUTABLE to capture VS Code.');
  // At 2× whatever display the editor window opens on, like the other captures.
  const editorArgs = [process.env.SPECTORQUE_VSCODE_ARGS, '--force-device-scale-factor=2'].filter(Boolean).join(' ');
  const run = spawnSync(process.execPath, ['scripts/test-vscode.mjs'], { encoding: 'utf8', env: { ...process.env, SPECTORQUE_VSCODE_ARGS: editorArgs } });
  const evidence = /VS Code evidence: (.+)/.exec(run.stdout)?.[1];
  if (run.status !== 0 || !evidence) throw new Error('VS Code run failed\n' + run.stdout.slice(-2000) + run.stderr.slice(-2000));
  await cp(join(evidence.trim(), 'webview-docs.png'), 'docs/assets/panels/vscode.png');
  done.push('docs/assets/panels/vscode.png');
}

const steps = { workbench, sources, difference, planning, codex, claude, opencode, pi, vscode, 'pi-video': piVideo, 'workbench-video': workbenchVideo, demo };
const failures = [];
try {
  for (const [name, step] of Object.entries(steps)) {
    if (!only.has(name)) continue;
    try { await step(); console.log('✓ ' + name); }
    catch (error) { failures.push(name); console.error('✗ ' + name + ': ' + (error?.stack ?? error)); }
  }
} finally {
  await browser.close();
  trap.close();
  await rm(scratch, { recursive: true, force: true });
}
console.log(done.join('\n'));
if (failures.length) { console.error('Failed: ' + failures.join(', ')); process.exitCode = 1; }
