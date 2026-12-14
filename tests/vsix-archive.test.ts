import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, unzipSync, zipSync } from 'fflate';
// @ts-expect-error plain ESM script executed by the release workflow
import { normalizeVsix } from '../scripts/vsix-archive.mjs';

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
    return normalized;
  };
  assert.notDeepEqual(normalizeChannel(false), normalizeChannel(true));
});
