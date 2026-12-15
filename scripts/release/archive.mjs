// Reads the files inside a release artifact (npm .tgz, host .zip, .vsix) without extracting it to disk.
import { readFile } from 'node:fs/promises';
import { gunzipSync, unzipSync } from 'fflate';

/** Paths inside the artifact mapped to their bytes; directories are left out. */
export async function readArtifact(path) {
  const bytes = new Uint8Array(await readFile(path));
  if (path.endsWith('.tgz') || path.endsWith('.tar.gz')) return readTar(gunzipSync(bytes));
  if (path.endsWith('.zip') || path.endsWith('.vsix')) {
    return new Map(Object.entries(unzipSync(bytes)).filter(([name]) => !name.endsWith('/')));
  }
  throw new Error(`Unsupported artifact type: ${path}`);
}

/** A minimal ustar reader: regular files, with PAX and GNU long names. */
export function readTar(bytes) {
  const files = new Map();
  const text = (start, length) => new TextDecoder().decode(bytes.subarray(start, start + length)).replace(/\0.*$/su, '');
  let offset = 0;
  let longName;
  while (offset + 512 <= bytes.length) {
    if (bytes.subarray(offset, offset + 512).every(byte => byte === 0)) break;
    const size = Number.parseInt(text(offset + 124, 12).trim() || '0', 8);
    // Base-256 sizes (files over 8 GiB) and corrupt headers parse as NaN: fail rather than list a truncated archive.
    if (!Number.isFinite(size)) throw new Error(`Unreadable tar entry size at byte ${offset}.`);
    const type = String.fromCharCode(bytes[offset + 156] || 48);
    // Only ustar headers carry a name prefix; older GNU headers keep other fields there.
    const prefix = text(offset + 257, 5) === 'ustar' ? text(offset + 345, 155) : '';
    const name = longName ?? (prefix ? `${prefix}/${text(offset, 100)}` : text(offset, 100));
    longName = undefined;
    const body = bytes.subarray(offset + 512, offset + 512 + size);
    if (type === 'x') {
      const path = /\d+ path=([^\n]*)\n/u.exec(new TextDecoder().decode(body));
      if (path) longName = path[1];
    } else if (type === 'L') {
      longName = new TextDecoder().decode(body).replace(/\0.*$/su, '');
    } else if (type === '0' || type === '\0' || type === '7') {
      files.set(name, body.slice());
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
