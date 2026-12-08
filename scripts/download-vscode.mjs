import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Downloads one pinned VS Code build for the hosted qualification (CI only; the local runbook uses an
// installed editor through VSCODE_EXECUTABLE). Usage: node scripts/download-vscode.mjs <version | stable>
// Prints the executable and, under GitHub Actions, exports it as VSCODE_EXECUTABLE for later steps.
const version = process.argv[2];
if (!version || !/^(?:stable|insiders|\d+\.\d+\.\d+)$/u.test(version)) throw new Error('Usage: download-vscode.mjs <x.y.z | stable | insiders>');
const executable = await downloadAndUnzipVSCode({ version, cachePath: resolve(import.meta.dirname, '../.spec-torque/vscode-download') });
console.log(executable);
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `VSCODE_EXECUTABLE=${executable}\n`);
