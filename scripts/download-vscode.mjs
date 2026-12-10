import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron';
import { spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Downloads one pinned VS Code build for the hosted qualification (CI only; the local runbook uses an
// installed editor through VSCODE_EXECUTABLE).
//   node scripts/download-vscode.mjs <x.y.z | stable | insiders> [--codex]
// Prints the executable and, under GitHub Actions, exports it as VSCODE_EXECUTABLE for later steps.
// --codex also installs the Codex extension (openai.chatgpt) from the Marketplace into its own folder and
// exports CODEX_VSCODE_EXTENSION, so test:vscode can check coexistence with its sidebar (no sign-in, no turn).
const [version, ...flags] = process.argv.slice(2);
if (flags.some(flag => flag !== '--codex')) throw new Error(`Unknown argument: ${flags.filter(flag => flag !== '--codex').join(' ')}. Usage: download-vscode.mjs <x.y.z | stable | insiders> [--codex]`);
if (!version || !/^(?:stable|insiders|\d+\.\d+\.\d+)$/u.test(version)) throw new Error('Usage: download-vscode.mjs <x.y.z | stable | insiders> [--codex]');
const cache = resolve(import.meta.dirname, '../.spec-torque/vscode-download');
await mkdir(cache, { recursive: true });
const executable = await downloadAndUnzipVSCode({ version, cachePath: cache });
const exported = { VSCODE_EXECUTABLE: executable };
console.log(executable);
if (flags.includes('--codex')) {
  const extensions = join(cache, 'codex-extensions');
  const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable);
  const install = spawnSync(cli, [...cliArgs, '--user-data-dir', join(cache, 'codex-user-data'), '--extensions-dir', extensions, '--install-extension', 'openai.chatgpt'], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (install.error) throw install.error;
  if (install.status !== 0) throw new Error('The Codex extension could not be installed.');
  const folders = readdirSync(extensions).filter(name => name.startsWith('openai.chatgpt-'));
  if (folders.length !== 1) throw new Error(`Expected one Codex extension folder, found ${folders.length}: remove ${extensions} and retry.`);
  const [folder] = folders;
  exported.CODEX_VSCODE_EXTENSION = join(extensions, folder);
  console.log(exported.CODEX_VSCODE_EXTENSION);
}
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, Object.entries(exported).map(([key, value]) => `${key}=${value}\n`).join(''));
