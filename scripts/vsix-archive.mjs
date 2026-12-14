import { unzipSync, zipSync } from 'fflate';

/**
 * Normalize the ZIP order and DOS timestamps while keeping every manifest and payload byte VSCE produced.
 * @param {Uint8Array} bytes
 */
export function normalizeVsix(bytes) {
  const files = unzipSync(bytes);
  const entries = Object.fromEntries(Object.keys(files).sort().map(path => [path, files[path]]));
  return zipSync(entries, { mtime: new Date(2000, 0, 1) });
}
