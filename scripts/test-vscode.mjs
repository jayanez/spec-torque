import { build } from 'esbuild';
import { runTests, resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
const root = resolve(import.meta.dirname, '..');
const vsixName = () => { const m = JSON.parse(readFileSync(join(root, 'integrations/vscode/package.json'), 'utf8')); return `${m.name}-${m.version}.vsix`; };
const restricted = process.argv.includes('--restricted');
// `--locale es` launches the editor in Spanish (VS Code's --locale) over the Spanish fixture: the editor
// and the workbench the extension opens run in Spanish. The extension's own scope prompts for a named
// base ("against another base", "Base branch or revision") are English strings in every language.
const localeAt = process.argv.findIndex(a => a === '--locale' || a.startsWith('--locale='));
const language = localeAt < 0 ? 'en' : (process.argv[localeAt].split('=')[1] ?? process.argv[localeAt + 1]);
if (!['en', 'es'].includes(language)) throw new Error('--locale must be en or es.');
// A misspelt flag must not quietly run the default (English, trusted) case.
const args = process.argv.slice(2);
const unknown = args.filter((a, at) => a !== '--restricted' && a !== `--locale=${language}` && !(a === '--locale' && args[at + 1] === language) && !(args[at - 1] === '--locale' && a === language));
if (unknown.length) throw new Error(`Unknown argument: ${unknown.join(' ')}. Use --restricted and --locale <en|es>.`);
// Extra editor arguments for hosted runners, e.g. SPECTORQUE_VSCODE_ARGS="--no-sandbox --disable-gpu" on Linux.
const extraArgs = (process.env.SPECTORQUE_VSCODE_ARGS ?? '').split(/\s+/u).filter(Boolean);
// VS Code's IPC socket lives in the user-data folder, and macOS limits socket paths to 103
// characters, so the run uses a short temporary root rather than the checkout.
const run = await mkdtemp(join(process.platform === 'win32' ? tmpdir() : '/tmp', 'stq-vscode-'));
const workspace = join(run, 'workspace');
await cp(join(root, `fixtures/${language}-draft`), workspace, { recursive: true });
await mkdir(join(run, 'user-data/User'), { recursive: true });
await writeFile(join(run, 'user-data/User/settings.json'), JSON.stringify({ 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoCheckUpdates': false, 'extensions.autoUpdate': false, 'workbench.startupEditor': 'none', 'chat.disableAIFeatures': true, 'security.workspace.trust.startupPrompt': 'never' }));
const probe = createServer();
await new Promise(done => probe.listen(0, '127.0.0.1', done));
const port = probe.address().port;
await new Promise(done => probe.close(done));
await build({ entryPoints: ['integrations/vscode/tests/host.ts'], bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['vscode'], outfile: join(run, 'host.cjs'),
  // The harness runs outside the checkout, so Playwright is required by its absolute path.
  plugins: [{ name: 'playwright-path', setup(b) { b.onResolve({ filter: /^playwright$/ }, () => ({ path: createRequire(import.meta.url).resolve('playwright'), external: true })); } }] });
const executable = process.env.VSCODE_EXECUTABLE;
if (!executable) throw new Error('Set VSCODE_EXECUTABLE to an installed VS Code executable; this test does not download or change your editor.');
const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable);
// Evidence survives a failed run: the files of this run are copied to the checkout's ignored .spec-torque
// folder on the way out, replacing what an earlier run left there.
const withCodex = Boolean(process.env.CODEX_VSCODE_EXTENSION) && !restricted;
// The coexistence step sets SPECTORQUE_REQUIRE_CODEX so that a missing Codex extension fails it instead of running a plain pass.
if (process.env.SPECTORQUE_REQUIRE_CODEX === '1' && !withCodex) throw new Error('SPECTORQUE_REQUIRE_CODEX is set, but CODEX_VSCODE_EXTENSION is not.');
const evidenceFolder = join(root, '.spec-torque', `vscode-run-${process.platform}-${process.arch}-${language}${restricted ? '-restricted' : ''}${withCodex ? '-codex' : ''}`);
// A run that fails before it can copy anything must not leave an earlier run's passing record behind.
await rm(evidenceFolder, { recursive: true, force: true });
async function copyEvidence(outcome) {
  await rm(evidenceFolder, { recursive: true, force: true });
  await mkdir(evidenceFolder, { recursive: true });
  for (const name of (await readdir(run)).filter(name => /\.(json|png)$/u.test(name))) await cp(join(run, name), join(evidenceFolder, name));
  await writeFile(join(evidenceFolder, 'outcome.json'), JSON.stringify({ passed: outcome === undefined, error: outcome === undefined ? null : String(outcome?.message ?? outcome) }, null, 2));
}
try {
const profileArgs = ['--user-data-dir', join(run, 'user-data'), '--extensions-dir', join(run, 'extensions')];
const installation = spawnSync(cli, [...cliArgs, ...profileArgs, '--install-extension', join(root, 'artifacts', vsixName())], { stdio: 'inherit', shell: process.platform === 'win32' });
if (installation.error) throw installation.error;
if (installation.status !== 0) throw new Error('VSIX installation failed.');
// A display language other than English needs its Microsoft language pack; without it VS Code reports
// `en` whatever --locale says. The pack comes from the Marketplace into the isolated extensions folder.
if (language !== 'en') {
  const pack = spawnSync(cli, [...cliArgs, '--user-data-dir', join(run, 'user-data'), '--extensions-dir', join(run, 'extensions'), '--install-extension', `MS-CEINTL.vscode-language-pack-${language}`], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (pack.error) throw pack.error;
  if (pack.status !== 0) throw new Error(`The ${language} language pack could not be installed.`);
}
const harness = join(run, 'harness');
await mkdir(harness);
await writeFile(join(harness, 'package.json'), JSON.stringify({ name: 'spectorque-qualification-harness', publisher: 'local', version: '0.0.0', engines: { vscode: '^1.100.0' } }));
await mkdir(join(run, 'codex-home'));
await writeFile(join(run, 'codex-home/config.toml'), 'model_provider = "offline"\nmodel = "offline"\n[model_providers.offline]\nname = "Offline qualification"\nbase_url = "http://127.0.0.1:9/v1"\nwire_api = "responses"\n[analytics]\nenabled = false\n[feedback]\nenabled = false\n');
if (language !== 'en') {
  // VS Code writes languagepacks.json, the registry of installed packs, when it first starts, not when the
  // CLI installs a pack; the pack takes effect from the next start. One short launch records it.
  // Each warm-up start records the language the editor reports to extensions.
  const reported = join(run, 'warm-up-language.txt');
  await writeFile(join(run, 'warm-up.cjs'), "exports.run = async () => { require('node:fs').writeFileSync(process.env.SPECTORQUE_WARM_UP_REPORT, require('vscode').env.language); await new Promise(done => setTimeout(done, 4000)); };");
  const warmUp = locale => runTests({ vscodeExecutablePath: executable, extensionDevelopmentPath: harness, extensionTestsPath: join(run, 'warm-up.cjs'), extensionTestsEnv: { SPECTORQUE_WARM_UP_REPORT: reported }, launchArgs: [workspace, '--user-data-dir', join(run, 'user-data'), '--extensions-dir', join(run, 'extensions'), ...(locale ? [`--locale=${language}`] : []), ...extraArgs] });
  await warmUp(false);
  if (!existsSync(join(run, 'user-data/languagepacks.json'))) throw new Error('VS Code did not register the language pack.');
  // The first start in the new language prepares its translations, and on a slow runner (macOS x64) the
  // extensions of that start can still be told `en`. Starts in the language go on until the editor reports
  // it, so the qualification run never meets that first start.
  let seen = '';
  for (let start = 1; start <= 3 && seen !== language; start++) {
    await warmUp(true);
    seen = await readFile(reported, 'utf8');
    console.log(`Warm-up start ${start} in ${language}: the editor reports ${seen}.`);
  }
  if (seen !== language) throw new Error(`VS Code still reports ${seen} to extensions after three starts with --locale=${language}.`);
}
// Copied only after the warm-up: a start in another language removes a folder it has no record of from the
// extensions directory, and the warm-up starts have no use for Codex (nor its isolated CODEX_HOME).
const codexExtension = process.env.CODEX_VSCODE_EXTENSION;
if (withCodex) await cp(codexExtension, join(run, 'extensions', basename(codexExtension)), { recursive: true });
const developmentPaths = [harness, ...(withCodex ? [join(run, 'extensions', basename(codexExtension))] : [])];
const extensionTestsEnv = { SPECTORQUE_CDP_PORT: String(port), SPECTORQUE_EVIDENCE_DIR: run, SPECTORQUE_RESTRICTED: restricted ? '1' : '0', SPECTORQUE_LANGUAGE: language, SPECTORQUE_WITH_CODEX: withCodex ? '1' : '0', CODEX_HOME: join(run, 'codex-home') };
const launchArgs = [workspace, '--user-data-dir', join(run, 'user-data'), '--extensions-dir', join(run, 'extensions'), '--skip-welcome', '--skip-release-notes', `--locale=${language}`, `--remote-debugging-port=${port}`, ...extraArgs];
if (restricted) {
  // test-electron 3.1.0 unconditionally disables trust. Launch the documented
  // extension-test entrypoint directly so this negative test exercises trust.
  await new Promise((done, reject) => {
    const child = spawn(executable, [...launchArgs, `--extensionDevelopmentPath=${harness}`, `--extensionTestsPath=${join(run, 'host.cjs')}`], { env: { ...process.env, ...extensionTestsEnv }, stdio: 'inherit' });
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Restricted Mode test timed out.')); }, 45_000);
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('exit', code => { clearTimeout(timeout); code === 0 ? done() : reject(new Error(`Restricted Mode test failed: ${code}`)); });
  });
} else await runTests({
  vscodeExecutablePath: executable,
  extensionDevelopmentPath: developmentPaths,
  extensionTestsPath: join(run, 'host.cjs'),
  extensionTestsEnv,
  launchArgs,
});
  // An editor that exits 0 without running the tests (for example by handing off to a running instance) is not a pass.
  if (!existsSync(join(run, 'evidence.json'))) throw new Error('The editor exited without writing evidence.json: the tests did not run.');
  // Evidence for scripts/qualification-evidence.mjs (#34): the installed VSIX digest and, for the positive run, a removal check.
  const evidencePath = join(run, 'evidence.json');
  const evidence = JSON.parse(await readFile(evidencePath, 'utf8'));
  evidence.sha256 = createHash('sha256').update(await readFile(join(root, 'artifacts', vsixName()))).digest('hex');
  evidence.vsix = vsixName();
  if (!restricted) {
    const removal = spawnSync(cli, [...cliArgs, ...profileArgs, '--uninstall-extension', 'jayanez.spectorque'], { stdio: 'inherit', shell: process.platform === 'win32' });
    if (removal.error) throw removal.error;
    if (removal.status !== 0) throw new Error('VSIX removal failed.');
    const listing = spawnSync(cli, [...cliArgs, ...profileArgs, '--list-extensions'], { encoding: 'utf8', shell: process.platform === 'win32' });
    if (listing.error) throw listing.error;
    evidence.uninstalled = listing.status === 0 && !/jayanez\.spectorque/i.test(listing.stdout);
    if (!evidence.uninstalled) throw new Error('The extension is still listed after removal.');
  }
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2));
  await copyEvidence();
} catch (error) {
  // Keep the evidence of the failed run without letting a copy problem replace the real failure.
  await copyEvidence(error).catch(copyError => console.error(`Could not keep the evidence: ${copyError.message}`));
  throw error;
} finally {
  // A workflow sets this to keep the evidence files (not the profile) after the run, passed or failed.
  const keep = process.env.SPECTORQUE_VSCODE_EVIDENCE_OUT;
  if (keep) {
    await mkdir(keep, { recursive: true });
    for (const name of await readdir(run)) if (/\.(json|png|zip)$/.test(name)) await cp(join(run, name), join(keep, name));
  }
  console.log(`VS Code evidence: ${run}\nKept: ${evidenceFolder}`);
}
