import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitWorkTree, within } from '../../src/node/scope.js';

/**
 * The experimental capability a Codex host reads to send the chat's working directory with every tool
 * call (`_meta["codex/sandbox-state"].sandboxCwd`). It is documented only in the open-source host
 * (codex-rs/codex-mcp/README.md), so it is a hint for a warning and never a root: see
 * docs/codex-binding-spike.md. A host that does not know it simply sends nothing.
 */
export const SANDBOX_STATE_CAPABILITY = 'codex/sandbox-state';

const TURN_METADATA = 'x-codex-turn-metadata';
// A report names the chat's own directory; a larger one is not read in full.
const MAX_WORKSPACES = 16;
const MAX_PATH = 4096;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A local absolute directory from a `file:` URI or a path; anything else (another host, a relative path) names nothing here. */
function localPath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_PATH) return undefined;
  if (value.startsWith('file:')) {
    try { return fileURLToPath(value); } catch { return undefined; }
  }
  return isAbsolute(value) ? value : undefined;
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
  for (const key of workspaces.slice(0, MAX_WORKSPACES)) {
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
 * the host (see docs/codex-binding-spike.md).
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
    const tree = await gitWorkTree(candidate);
    if (boundTree && tree ? tree.toplevel === boundTree.toplevel : within(bound, candidate) || within(candidate, bound)) return false;
  }
  return true;
}
