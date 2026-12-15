// Shared helpers for the release scripts: argument parsing, entry-point detection and command execution.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** `--flag` and `--key value` options; everything else is positional. */
export function parseArgs(argv, valued = []) {
  const positional = [];
  const flags = new Set();
  const values = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const name = arg.slice(2);
    if (valued.includes(name)) {
      if (i + 1 >= argv.length) throw new Error(`--${name} needs a value.`);
      values[name] = argv[++i];
    } else flags.add(name);
  }
  return { positional, flags, values };
}

/** True when the module is the script node was started with. */
export const isMain = url => {
  try { return realpathSync(process.argv[1] ?? '') === realpathSync(fileURLToPath(url)); } catch { return false; }
};

/** Runs a command without a shell and returns its trimmed standard output. */
export const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...options }).trim();

export const VERSION_PATTERN = /^\d+\.\d+\.\d+$/u;
export const REPOSITORY = 'jayanez/spec-torque';
export const NPM_PACKAGES = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'];

/** Escapes every regular-expression metacharacter, so a value from the command line or a file matches literally. */
export const escapeRegExp = text => String(text).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
