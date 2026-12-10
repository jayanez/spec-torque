import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { qualifyTerminal } from './qualify-pi-terminal.mjs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { analyze, discoverWorkspace, featureLabel, findingChoice, hostIndex, reviewWorkspace, selectFeature, summaryLine, terminalSummary, DISCLAIMER } from '../dist/integration.js';

const [cli, option, packagePath, terminalOption, ptyPath, ...extra] = process.argv.slice(2);
if (!cli || extra.length || (option !== undefined && (!['--installed-package', '--installed-archive'].includes(option) || !packagePath)) ||
  (terminalOption !== undefined && (terminalOption !== '--terminal-driver' || !ptyPath))) {
  throw new Error('Usage: qualify:pi -- <pi-cli.js> [--installed-package <folder> | --installed-archive <ZIP>] [--terminal-driver <node-pty-folder>]');
}
const client = resolve(cli);
const pty = ptyPath && createRequire(import.meta.url)(resolve(ptyPath));
const scratch = await mkdtemp(join(tmpdir(), 'spectorque-pi-'));
// Native evidence for scripts/qualification-evidence.mjs (#34): one case per verified step.
const native = { node: process.version, platform: `${process.platform}/${process.arch}`, package: {}, cases: [], result: 'failed' };
const record = (name, details = {}) => { native.cases.push({ name, ...details }); console.log((details.status === 'skipped' ? '- ' : '✓ ') + name); };

function isolatedEnv(agent) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|TERM|LANG)$/i.test(name)));
  Object.assign(env, {
    HOME: agent, USERPROFILE: agent, XDG_CONFIG_HOME: agent,
    PI_CODING_AGENT_DIR: agent, PI_OFFLINE: '1', PI_TELEMETRY: '0', TERM: 'xterm-256color',
  });
  return env;
}

function runPi(workspace, agent, args, input) {
  const result = spawnSync(process.execPath, [client, ...args], {
    cwd: workspace, env: isolatedEnv(agent), input, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

// Pi 1.6 and later warn on stderr when no model is configured, which every offline qualification run is. That Pi notice (the
// "Warning: No models available" line and its indented documentation paths) is not SpecTorque output; any other stderr still fails.
const noModelWarning = /^Warning: No models available\.[^\n]*\r?\n(?:[ \t]+[^\n]*\r?\n)*/;
const common = ['--offline', '--no-session', '--no-context-files', '--no-mcp'];
const skills = ['spec-author', 'spec-refine', 'spec-review'];
const resources = ['spectorque', ...skills.map(name => 'skill:' + name)];

function verifyDiscovery(workspace, agent, trust, installed, artifact) {
  const { stdout } = runPi(workspace, agent, [...common, trust, '--mode', 'rpc'],
    JSON.stringify({ type: 'get_commands' }) + '\n');
  const response = stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    .find(event => event.type === 'response' && event.command === 'get_commands');
  assert.equal(response?.success, true, stdout);
  const discovered = response.data.commands.filter(command => resources.includes(command.name));
  assert.deepEqual(discovered.map(command => command.name).sort(), installed ? [...resources].sort() : []);
  for (const command of discovered) {
    assert.equal(command.source, command.name === 'spectorque' ? 'extension' : 'skill');
    const path = command.sourceInfo?.path ?? command.path;
    assert.ok(path, 'Pi must report resource provenance');
    const fromArtifact = relative(artifact, path);
    assert.ok(fromArtifact && !isAbsolute(fromArtifact) && !fromArtifact.startsWith('..'), path);
    console.log(`discovered ${command.name} from ${fromArtifact}`);
  }
}

// RPC hosts (for example desktop shells) render dialogs through the extension UI
// protocol. Choose one feature and cancel at evidence selection, so nothing is written.
// With `stale`, the source changes after the analysis: choosing a finding must report it and open no editor.
async function verifyRpcScope(workspace, agent, load, feature, stale) {
  const child = spawn(process.execPath, [client, ...common, ...load, '--mode', 'rpc'], {
    cwd: workspace, env: isolatedEnv(agent), stdio: ['pipe', 'pipe', 'pipe'],
  });
  const seen = { scopes: undefined, widget: undefined, evidence: undefined, notice: undefined };
  let buffer = '';
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  const done = new Promise((resolveDone, rejectDone) => {
    const timer = setTimeout(() => fail(new Error('RPC scope check timed out')), 60_000);
    const fail = error => { clearTimeout(timer); rejectDone(new Error(error.message + '\n' + stderr)); };
    child.on('error', fail);
    child.on('exit', code => fail(new Error('Pi exited before evidence selection: ' + code)));
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let event;
        try { event = JSON.parse(line); } catch { fail(new Error('Unexpected RPC output: ' + line)); return; }
        if (event.type === 'agent_start') fail(new Error('No model turn may start'));
        if (event.type !== 'extension_ui_request') continue;
        if (event.method === 'setWidget' && event.widgetKey === 'spectorque') seen.widget = event.widgetLines;
        if (stale && event.method === 'editor') fail(new Error('A stale source must not open the editor'));
        if (stale && event.method === 'notify') { seen.notice = event.message; clearTimeout(timer); resolveDone(); }
        if (event.method !== 'select') continue;
        if (event.title === 'SpecTorque · Select scope') {
          seen.scopes = event.options;
          child.stdin.write(JSON.stringify({ type: 'extension_ui_response', id: event.id, value: feature }) + '\n');
        } else if (event.title === 'SpecTorque · Select finding') {
          seen.evidence = event.options;
          if (stale) {
            appendFileSync(stale, '\nExternal edit after the analysis.\n');
            child.stdin.write(JSON.stringify({ type: 'extension_ui_response', id: event.id, value: event.options[0] }) + '\n');
            continue;
          }
          child.stdin.write(JSON.stringify({ type: 'extension_ui_response', id: event.id, cancelled: true }) + '\n');
          clearTimeout(timer);
          resolveDone();
        }
      }
    });
  });
  child.stdin.write(JSON.stringify({ id: 'scope', type: 'prompt', message: '/spectorque' }) + '\n');
  try { await done; } finally { child.kill(); }
  return seen;
}

async function extractPiArchive(archivePath, artifact) {
  const bytes = await readFile(archivePath);
  const files = Object.entries(unzipSync(bytes));
  for (const [path, content] of files) {
    assert.ok(path.split('/').every(part => /^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) && !part.endsWith('.')),
      'Unexpected path in Pi archive: ' + path);
    const target = join(artifact, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, { flag: 'wx' });
  }
  native.package.sha256 = createHash('sha256').update(bytes).digest('hex');
  console.log('Package ZIP SHA-256: ' + native.package.sha256);
}

try {
  let artifact;
  if (packagePath) {
    artifact = join(scratch, 'pi-spectorque');
    if (option === '--installed-archive') await extractPiArchive(packagePath, artifact);
    else await cp(resolve(packagePath), artifact, { recursive: true, filter: path => !path.split(/[\\/]/).includes('node_modules') });
    const manifest = JSON.parse(await readFile(join(artifact, 'package.json'), 'utf8'));
    assert.equal(manifest.name, 'pi-spectorque');
    for (const path of ['index.ts', 'runtime/integration.js', 'runtime/cli.js', 'web-dist/index.html',
      'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES', ...skills.map(name => `skills/${name}/SKILL.md`)]) {
      await access(join(artifact, path));
    }
    const digest = createHash('sha256');
    const files = await readdir(artifact, { recursive: true, withFileTypes: true });
    const paths = files.filter(entry => entry.isFile())
      .map(entry => relative(artifact, join(entry.parentPath, entry.name)).split('\\').join('/')).sort();
    for (const path of paths) {
      const hash = createHash('sha256').update(await readFile(join(artifact, path))).digest('hex');
      digest.update(JSON.stringify([path, hash]) + '\n');
    }
    console.log(`Package file digest (SHA-256): ${digest.digest('hex')}`);
    native.pi = runPi(scratch, scratch, ['--version']).stdout.trim();
    native.package.name = manifest.name;
    native.package.version = manifest.version;
    console.log(`Pi ${native.pi} / ${manifest.name}@${manifest.version} / Node ${process.version} / ${process.platform}/${process.arch}`);
  }
  for (const language of ['en', 'es']) {
    const workspace = join(scratch, language);
    const agent = join(scratch, language + '-agent');
    await mkdir(agent);
    await cp(resolve('fixtures/' + language + '-draft'), workspace, { recursive: true });
    const source = join(workspace, 'specs/booking/spec.md');
    const before = await readFile(source);
    const expected = terminalSummary(await reviewWorkspace(workspace)).join('\n');
    if (artifact) {
      runPi(workspace, agent, ['install', artifact, '--local', '--approve']);
      const settings = JSON.parse(await readFile(join(workspace, '.pi', 'settings.json'), 'utf8'));
      assert.equal(settings.packages.length, 1);
      await assert.rejects(access(join(agent, 'settings.json')), { code: 'ENOENT' });
      verifyDiscovery(workspace, agent, '--no-approve', false, artifact);
      verifyDiscovery(workspace, agent, '--approve', true, artifact);
      record(`${language}: project-local install; untrusted discovers nothing, trusted discovers the extension and three skills; the agent directory keeps no settings`);
    }
    for (const mode of ['text', 'json']) {
      const load = artifact ? ['--approve'] : [
        '--no-extensions', '--no-skills', '--extension', resolve('integrations/pi/index.ts'),
      ];
      const result = runPi(workspace, agent, [...common, ...load, '--mode', mode, '-p', '/spectorque']);
      assert.equal(result.stderr.replace(noModelWarning, ''), '');
      if (mode === 'text') assert.equal(result.stdout, expected + '\n');
      else {
        const events = result.stdout.trim().split('\n').map(line => JSON.parse(line));
        const messages = events.filter(event => event.type === 'message_end').map(event => event.message);
        assert.equal(messages.length, 1);
        assert.equal(messages[0].role, 'custom');
        assert.equal(messages[0].customType, 'spectorque');
        assert.equal(messages[0].content, expected);
        assert.ok(!events.some(event => event.type === 'agent_start'), 'No model turn may start');
      }
      assert.deepEqual(await readFile(source), before);
      record(`${language}/${mode}: exact summary, source unchanged, no model turn`);
    }
    {
      const load = artifact ? ['--approve'] : [
        '--no-extensions', '--no-skills', '--extension', resolve('integrations/pi/index.ts'),
      ];
      const other = join(workspace, 'specs/other');
      await cp(resolve('fixtures/en-complete/specs/booking'), other, { recursive: true });
      const scoped = await analyze(selectFeature(await discoverWorkspace(workspace), 'specs/booking'));
      // H176 (#176): the scope picker shows each feature by its shared label (`Other · ` when it has no known layout).
      const labels = Object.fromEntries((await hostIndex(workspace)).features.map(f => [f.id, featureLabel(f)]));
      const seen = await verifyRpcScope(workspace, agent, load, labels['specs/booking']);
      // The shared scope labels and order, the scope on its own line, the summary and the closing note.
      assert.deepEqual(seen.scopes, ['All documents', 'Changed on this branch', labels['specs/booking'], labels['specs/other']]);
      assert.deepEqual(seen.widget?.slice(0, 3), [terminalSummary(scoped)[0], 'Scope: specs/booking', summaryLine(scoped)]);
      assert.equal(seen.widget?.at(-1), DISCLAIMER);
      assert.deepEqual(seen.evidence, scoped.findings.map((f, i) => `${findingChoice(scoped, i)} · ${f.message}`));
      assert.deepEqual(await readFile(source), before);
      // Proposals are bound to the assessed source: a later edit is reported before any editor opens.
      const target = join(workspace, scoped.findings[0].evidence[0].path);
      const original = await readFile(target);
      const staleRun = await verifyRpcScope(workspace, agent, load, labels['specs/booking'], target);
      assert.match(String(staleRun.notice), /Source changed since this assessment/);
      await writeFile(target, original);
      await rm(other, { recursive: true });
      record(`${language}/rpc: feature scope offered and applied, stale source reported before proposing, source unchanged`);
    }
    if (artifact) {
      if (pty) {
        await qualifyTerminal(pty, {
          client, args: [...common, '--approve'], env: isolatedEnv(agent), workspace, language,
        });
        record(`${language}/terminal: scope picker, reject, apply, refresh, JSON/ZIP handoff and stale-source preservation in a pseudo-terminal`);
      } else record(`${language}/terminal`, { status: 'skipped', reason: 'no --terminal-driver was supplied' });
      runPi(workspace, agent, ['remove', artifact, '--local', '--approve']);
      verifyDiscovery(workspace, agent, '--approve', false, artifact);
      record(`${language}: removal leaves no extension or skill discoverable`);
    }
  }
  native.result = 'passed';
} catch (error) {
  native.error = String(error?.stack ?? error);
  throw error;
} finally {
  // A stable path, so that a workflow step can read it after a failure too.
  const evidence = process.env.SPECTORQUE_PI_EVIDENCE ?? resolve('.spec-torque/pi-evidence.json');
  await mkdir(dirname(evidence), { recursive: true });
  await writeFile(evidence, JSON.stringify(native, null, 2));
  await rm(scratch, { recursive: true, force: true });
}
