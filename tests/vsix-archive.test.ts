import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, unzipSync, zipSync } from 'fflate';
// @ts-expect-error plain ESM script executed by the release workflow
import { normalizeVsix } from '../scripts/vsix-archive.mjs';

/** The DOS time and date of every local header and central directory record of a ZIP. */
function zipTimes(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const times: [number, number][] = [];
  for (let i = 0; i + 4 <= bytes.length; i++) {
    const signature = view.getUint32(i, true);
    if (signature === 0x04034b50) times.push([view.getUint16(i + 10, true), view.getUint16(i + 12, true)]);
    else if (signature === 0x02014b50) times.push([view.getUint16(i + 12, true), view.getUint16(i + 14, true)]);
  }
  return times;
}

test('VSIX normalization is reproducible and preserves payload and channel manifests', () => {
  const manifest = (preRelease: boolean) => strToU8(
    '<PackageManifest><Metadata><Properties>' +
    (preRelease ? '<Property Id="Microsoft.VisualStudio.Code.PreRelease" Value="true"/>' : '') +
    '</Properties></Metadata></PackageManifest>',
  );
  const payload = {
    'extension/runtime/cli.js': strToU8('console.log("SpecTorque");'),
    'extension/resources/icon.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255]),
    '[Content_Types].xml': strToU8('<Types/>'),
  };
  const normalizeChannel = (preRelease: boolean) => {
    const files = { ...payload, 'extension.vsixmanifest': manifest(preRelease) };
    const reversed = Object.fromEntries(Object.entries(files).reverse());
    const first = zipSync(files, { mtime: new Date(2024, 0, 2) });
    const second = zipSync(reversed, { mtime: new Date(2025, 1, 3) });
    assert.notDeepEqual(first, second);
    const normalized = normalizeVsix(first);
    assert.deepEqual(normalized, normalizeVsix(second));
    const unpacked = unzipSync(normalized);
    assert.deepEqual(unpacked, files);
    assert.deepEqual(Object.keys(unpacked), Object.keys(files).sort());
    // Every record carries the fixed 2000-01-01 00:00 local time, never the build time: DOS time 0, date (20 << 9) | (1 << 5) | 1.
    const times = zipTimes(normalized);
    assert.equal(times.length, 2 * Object.keys(files).length);
    for (const time of times) assert.deepEqual(time, [0, (20 << 9) | (1 << 5) | 1]);
  };
  normalizeChannel(false);
  normalizeChannel(true);
});
