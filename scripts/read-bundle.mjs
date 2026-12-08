import { readdir, readFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join, relative, sep } from 'node:path';

// Canonical sources live in the checkout this script belongs to, whatever the working directory.
export const checkoutPath = path => join(import.meta.dirname, '..', path);
import { unzipSync } from 'fflate';

// A candidate package as { posix path: bytes }, from a ZIP or from an extracted folder.
export async function readBundle(path) {
  if (!(await stat(path)).isDirectory()) {
    const entries = Object.entries(unzipSync(await readFile(path))).filter(([name]) => !name.endsWith('/'));
    // Callers extract these names to disk, so an unsafe one is a failure, not a path to skip.
    for (const [name] of entries) if (name.startsWith('/') || /[:\\]/u.test(name) || name.split('/').includes('..')) throw new Error('Unsafe archive entry: ' + name);
    return Object.fromEntries(entries);
  }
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

// The skills every public listing carries; Codex-only skills stay out of directory packages.
export const PUBLIC_SKILLS = ['spec-author', 'spec-refine', 'spec-review'];

export function assertSquareIcon(bytes, label) {
  const size = pngSize(bytes);
  assert.ok(size && size.width === size.height && size.width >= 128, label + ' must be a square PNG of at least 128 px.');
}

// A bundled skill must match the canonical one in this checkout, apart from line endings.
export async function assertCanonicalSkill(entries, name) {
  const path = `skills/${name}/SKILL.md`;
  assert.ok(Object.hasOwn(entries, path), path + ' is not in the bundle.');
  assert.equal(text(entries[path]), text(await readFile(checkoutPath(path))), name + ' differs from the canonical skill.');
}
