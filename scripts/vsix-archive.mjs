import { unzipSync } from 'fflate';
import { deterministicZip } from './package-archive.mjs';

/**
 * Normalize the ZIP order and DOS timestamps while keeping every manifest and payload byte VSCE produced.
 * @param {Uint8Array} bytes
 */
export function normalizeVsix(bytes) {
  const files = unzipSync(bytes);
  return deterministicZip(Object.fromEntries(Object.keys(files).sort().map(path => [path, files[path]])));
}
