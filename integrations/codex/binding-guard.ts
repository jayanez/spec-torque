import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitWorkTree, within } from '../../src/node/scope.js';

/**
 * The experimental capability a Codex host reads to send the chat's working directory with every tool
 * call (`_meta["codex/sandbox-state"].sandboxCwd`). It is documented only in the open-source host
 * (codex-rs/codex-mcp/README.md), so it is a hint for a warning and never a root: see
 * docs/codex-binding.md. A host that does not know it simply sends nothing.
 */
export const SANDBOX_STATE_CAPABILITY = 'codex/sandbox-state';

const TURN_METADATA = 'x-codex-turn-metadata';
// A report names the chat's own directory; a larger one is not read in full.
const MAX_WORKSPACES = 16;
const MAX_PATH = 4096;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A local absolute directory from a `file:` URI or a path; anything else (another host, a network share, a
 * relative path) names nothing here. A UNC or device path is refused before any file system call, because
 * resolving it on Windows would contact a host chosen by the metadata.
 */
function localPath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_PATH) return undefined;
  let path = value;
  if (value.startsWith('file:')) {
    try {
      const { hostname } = new URL(value);
      if (hostname !== '' && hostname !== 'localhost') return undefined;
      path = fileURLToPath(value);
    } catch { return undefined; }
  }
  if (/^[\\/]{2}/u.test(path)) return undefined;
  return isAbsolute(path) ? path : undefined;
}

/**
 * The directories the host says this chat works in: the sandbox state's `sandboxCwd` and the git roots
 * of the turn metadata's `workspaces`. Both are written by the host, not by the model or the tool
 * arguments; the second is best effort (empty on some calls), so neither one is required.
 */
export function hostWorkspaces(meta: unknown): string[] {
  if (!isRecord(meta)) return [];
  const found: string[] = [];
  const state = meta[SANDBOX_STATE_CAPABILITY];
  const cwd = isRecord(state) ? localPath(state.sandboxCwd) : undefined;
  if (cwd) found.push(cwd);
  const turn = meta[TURN_METADATA];
  const workspaces = isRecord(turn) && isRecord(turn.workspaces) ? Object.keys(turn.workspaces) : [];
  // Bound the keys read, not only the paths kept: an oversized report is not scanned in full.
  for (const key of workspaces.slice(0, MAX_WORKSPACES * 4)) {
    const path = localPath(key);
    if (path) found.push(path);
  }
  return [...new Set(found)].slice(0, MAX_WORKSPACES);
}

/**
 * Whether the host places this chat in another work tree than the bound root. Two folders are the same
 * tree when they share a git toplevel, so a linked worktree that lives inside the bound folder is
 * still another tree; outside git, when one contains the other. Unknown is not a mismatch: no report,
 * or no report that resolves to a directory, returns false. This only warns; the root is never taken from
 * the host (see docs/codex-binding.md).
 */
export async function bindingMismatch(root: string, meta: unknown): Promise<boolean> {
  const candidates: string[] = [];
  for (const path of hostWorkspaces(meta)) {
    try { candidates.push(await realpath(path)); } catch { /* a directory that does not resolve says nothing */ }
  }
  if (!candidates.length) return false;
  const bound = await realpath(root);
  const boundTree = await gitWorkTree(bound);
  for (const candidate of candidates) {
    if (await sameTree(bound, boundTree, candidate)) return false;
  }
  return true;
}

type WorkTree = Awaited<ReturnType<typeof gitWorkTree>>;

async function sameTree(bound: string, boundTree: WorkTree, candidate: string): Promise<boolean> {
  const tree = await gitWorkTree(candidate);
  if (!boundTree || !tree) return within(bound, candidate) || within(candidate, bound);
  if (tree.toplevel === boundTree.toplevel) return true;
  // A submodule is part of the tree that contains it; a linked worktree inside the bound folder is not.
  return (within(boundTree.toplevel, tree.toplevel) && await isSubmodule(tree.toplevel)) ||
    (within(tree.toplevel, boundTree.toplevel) && await isSubmodule(boundTree.toplevel));
}

/** A submodule's `.git` is a file that points into the superproject's `.git/modules`; a linked worktree's points into `.git/worktrees`. */
async function isSubmodule(toplevel: string): Promise<boolean> {
  try { return /^gitdir:\s*(?:.*[\\/])?\.git[\\/]modules[\\/]/u.test(await readFile(join(toplevel, '.git'), 'utf8')); } catch { return false; }
}
