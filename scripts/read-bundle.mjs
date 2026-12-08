import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { unzipSync } from 'fflate';

// A candidate package as { posix path: bytes }, from a ZIP or from an extracted folder.
export async function readBundle(path) {
  if (!(await stat(path)).isDirectory()) return Object.fromEntries(Object.entries(unzipSync(await readFile(path))).filter(([name]) => !name.endsWith('/')));
  const found = await readdir(path, { recursive: true, withFileTypes: true });
  return Object.fromEntries(await Promise.all(found.filter(entry => entry.isFile()).map(async entry => {
    const file = join(entry.parentPath, entry.name);
    return [relative(path, file).split(sep).join('/'), await readFile(file)];
  })));
}

export const text = bytes => Buffer.from(bytes).toString('utf8').replaceAll('\r\n', '\n');

// Width and height of a PNG from its header.
export function pngSize(bytes) {
  const header = Buffer.from(bytes);
  if (header.length < 24 || header.readUInt32BE(0) !== 0x89504e47 || header.toString('ascii', 12, 16) !== 'IHDR') return undefined;
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}
