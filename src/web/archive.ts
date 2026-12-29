import { zipSync, strToU8 } from 'fflate';
import type { ArtifactSet } from '../core/types.js';

const ARCHIVE_ERRORS = {
  unsafePath: 'Unsafe document export path.',
  duplicatePath: 'Duplicate document export path on a portable filesystem.',
  tooLarge: 'The document archive exceeds 20 MB. Export one feature at a time.',
} as const;
export type ArchiveErrorCode = keyof typeof ARCHIVE_ERRORS;
export const isArchiveErrorCode = (value: unknown): value is ArchiveErrorCode => typeof value === 'string' && Object.hasOwn(ARCHIVE_ERRORS, value);

/**
 * An export the archive refuses. The server sends `code` as the error's reason beside the English
 * message, so the workbench can show it in the reader's language; the message stays English.
 */
export class ArchiveError extends Error {
  constructor(readonly code: ArchiveErrorCode) {
    super(ARCHIVE_ERRORS[code]);
    this.name = 'ArchiveError';
  }
}

/** The 20 MB bound on an archive's total size, shared by the server, which checks it while reading. */
export const ARCHIVE_LIMIT = 20_000_000;

/** An export must not create unsafe extraction paths or collapse feature directories. */
export function artifactArchive(set: ArtifactSet): ArrayBuffer {
  function* entries() {
    for (const artifact of set.artifacts) yield { path: artifact.path, bytes: strToU8(artifact.content) };
  }
  return zipArtifactBytes(entries());
}

export function zipArtifactBytes(artifacts: Iterable<{ path: string; bytes: Uint8Array }>): ArrayBuffer {
  const files: Record<string, Uint8Array> = Object.create(null);
  let size = 0;
  const portablePaths = new Set<string>();
  for (const artifact of artifacts) {
    const path = artifact.path.replaceAll('\\', '/');
    if (/^(?:\/|[A-Za-z]:)/.test(path) || /[\x00-\x1f<>:\"|?*]/.test(path) || path.split('/').some(p => !p || /[. ]$/.test(p) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p.normalize('NFKC')))) throw new ArchiveError('unsafePath');
    const normalized = path.normalize('NFKC');
    const portable = [normalized.toLowerCase(), normalized.toUpperCase()];
    if (portable.some(key => portablePaths.has(key))) throw new ArchiveError('duplicatePath');
    portable.forEach(key => portablePaths.add(key));
    const bytes = artifact.bytes;
    size += bytes.length;
    if (size > ARCHIVE_LIMIT) throw new ArchiveError('tooLarge');
    files[path] = bytes;
  }
  return new Uint8Array(zipSync(files, { level: 0 })).buffer;
}
