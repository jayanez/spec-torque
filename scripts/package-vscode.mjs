// Builds the VSIX with the official packager so the VS Code Marketplace and
// Open VSX accept it unchanged. package:vscode runs package:integrations first.
// Pass --pre-release for the prerelease channel (the flag is stored in the VSIX).
// vsce is pinned and fetched on demand to keep release tooling out of the product lockfile.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { assertVsixChannel } from './verify-vsix.mts';

export const VSCE = '@vscode/vsce@4.1.1';
const manifest = JSON.parse(await readFile('integrations/vscode/package.json', 'utf8'));
for (const required of ['extension.cjs', 'runtime/cli.js', 'web-dist/index.html', manifest.icon]) {
  await readFile(resolve('integrations/vscode', required)).catch(() => { throw new Error('Missing VSIX payload: ' + required + '. Run npm run package:integrations first.'); });
}
await mkdir('artifacts', { recursive: true });
const output = resolve(`artifacts/${manifest.name}-${manifest.version}.vsix`);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const unknown = process.argv.slice(2).filter(argument => argument !== '--pre-release');
if (unknown.length) throw new Error('Unknown argument: ' + unknown.join(' ') + '. The only option is --pre-release.');
const preRelease = process.argv.includes('--pre-release') ? ['--pre-release'] : [];
execFileSync(npx, ['--yes', VSCE, 'package', '--no-dependencies', ...preRelease, '--out', output], { cwd: resolve('integrations/vscode'), stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
console.log(output);
// The Marketplace cannot turn a published pre-release version into a stable one: prove the channel before anything uploads the file.
assertVsixChannel(await readFile(output), preRelease.length ? 'next' : 'latest', manifest.version);
