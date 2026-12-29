import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { contentHash } from '../core/artifacts.js';
import { addConfirmation, createConfirmation, creditFor, CONFIRMATION_SCHEMA, ConfirmationError, type Confirmation, type ConfirmationFile, type Credit } from '../core/confirmation.js';
import type { Assessment } from '../core/types.js';
import { confirmationFileSchema, type confirmRequestSchema } from './schemas.js';
import { readWorkspaceArtifact } from './workspace.js';
import { indexWorkspace, within } from './scope.js';

/** Confirmations live in the work tree, so they are versioned with the specifications they confirm (#216). */
export const CONFIRMATIONS_PATH = '.spectorque/confirmations.json';
const LIMIT = 1_000_000;

/** The file as a person would fix it: which file, and why it was refused. */
export class ConfirmationFileError extends Error {
  constructor(reason: string) { super(`${CONFIRMATIONS_PATH} ${reason}`); this.name = 'ConfirmationFileError'; }
}

async function location(root: string) {
  const canonical = await realpath(root);
  return { canonical, file: join(canonical, CONFIRMATIONS_PATH) };
}
/** The stored confirmations, validated; none when the file does not exist. A symbolic link, a large file or invalid content is refused. */
export async function readConfirmations(root: string): Promise<Confirmation[]> {
  const { canonical, file } = await location(root);
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!info) return [];
  if (!info.isFile()) throw new ConfirmationFileError('is not a regular file.');
  if (!within(canonical, await realpath(file))) throw new ConfirmationFileError('resolves outside the work tree.');
  if (info.size > LIMIT) throw new ConfirmationFileError('exceeds 1 MB.');
  let value: unknown;
  try { value = JSON.parse(await readFile(file, 'utf8')); } catch { throw new ConfirmationFileError('is not valid JSON.'); }
  const parsed = confirmationFileSchema.safeParse(value);
  if (!parsed.success) throw new ConfirmationFileError(`is not a version ${CONFIRMATION_SCHEMA} confirmation file: ${parsed.error.issues[0]?.path.join('.') || 'file'} ${parsed.error.issues[0]?.message ?? 'is invalid'}.`);
  return parsed.data.confirmations;
}

/** Credit for an assessment of this work tree. A confirmation file that cannot be read leaves the automatic credit and says why. */
export async function loadCredit(root: string, assessment: Assessment): Promise<Credit> {
  try { return creditFor(assessment, await readConfirmations(root)); }
  catch (error) { return { ...creditFor(assessment, []), problem: error instanceof Error ? error.message : 'The confirmations could not be read.' }; }
}

// One write at a time per process: the file is read, changed and replaced as a unit.
let writing: Promise<unknown> = Promise.resolve();
const serialized = <T>(action: () => Promise<T>): Promise<T> => { const run = writing.then(action, action); writing = run.catch(() => {}); return run; };

/**
 * Records a reviewer's confirmation. The cited text and the artifact hashes are read from the work tree, never taken from
 * the request; the request's hashes must match them, so a reviewer cannot confirm text they did not see (an unsaved edit,
 * a file changed on disk). The write is atomic and replaces an earlier confirmation of the same practice for the same documents.
 */
export function confirmPractice(root: string, request: Omit<z.infer<typeof confirmRequestSchema>, 'approved'>, now: Date = new Date()): Promise<Confirmation> {
  return serialized(async () => {
    const paths = [...new Set(request.evidence.map(e => e.path))];
    // Only a document discovery lists can be cited: the record copies the cited line into a file that is committed, so a
    // line of any other file of the work tree (a secret in `.env`, say) must never reach it.
    const listed = new Set((await indexWorkspace(root)).entries.map(entry => entry.path));
    const unlisted = paths.find(path => !listed.has(path));
    if (unlisted !== undefined) throw new ConfirmationError('missingLine', `${unlisted} is not a specification document of this work tree.`);
    const artifacts = await Promise.all(paths.map(async path => ({ path, content: await readWorkspaceArtifact(root, path).catch(() => { throw new ConfirmationError('missingLine', `${path} is not a document of this work tree.`); }) })));
    for (const { path, content } of artifacts) {
      const seen = request.artifacts.find(a => a.path === path);
      if (!seen || seen.hash !== await contentHash(content)) throw new Error(`${path} changed since it was assessed. Refresh the workspace and confirm again.`);
    }
    const confirmation = await createConfirmation(artifacts, { ...request, confirmedAt: now.toISOString() });
    const stored = addConfirmation(await readConfirmations(root), confirmation);
    await writeConfirmations(root, { schemaVersion: CONFIRMATION_SCHEMA, confirmations: stored });
    return confirmation;
  });
}

async function writeConfirmations(root: string, file: ConfirmationFile): Promise<void> {
  const { canonical, file: target } = await location(root);
  const folder = dirname(target);
  const info = await lstat(folder).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (info && !info.isDirectory()) throw new ConfirmationFileError('cannot be written: .spectorque is not a folder.');
  if (!info) await mkdir(folder);
  if (!within(canonical, await realpath(folder))) throw new ConfirmationFileError('cannot be written: .spectorque resolves outside the work tree.');
  const temp = join(folder, `confirmations.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(file, null, 2) + '\n', { flag: 'wx' });
    await rename(temp, target);
  } finally { await unlink(temp).catch(() => {}); }
}
