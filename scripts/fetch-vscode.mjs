// Downloads one pinned VS Code build for a hosted qualification run and prints its executable path.
// @vscode/test-electron verifies the download against the SHA-256 the update service announces.
// This is only for CI: scripts/test-vscode.mjs itself never downloads an editor.
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { resolve } from 'node:path';

const [version, cache] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || !cache) throw new Error('Usage: fetch-vscode.mjs <exact version such as 1.149.0> <cache directory>');
// VSCODE_PLATFORM names a test-electron platform such as win32-arm64-archive; by default it follows this Node.js build.
const platform = process.env.VSCODE_PLATFORM || undefined;
const executable = await downloadAndUnzipVSCode({ version, platform, cachePath: resolve(cache) });
console.log(executable);
