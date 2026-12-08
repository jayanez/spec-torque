import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { assertVsixChannel, readVsixChannel } from '../scripts/verify-vsix.mjs';

// Shape copied from a VSIX built by @vscode/vsce 4.1.1 on 2026-12-08, with and without --pre-release.
const manifest = (version: string, preRelease: boolean) => `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
	<Metadata>
			<Identity Language="en-US" Id="spectorque" Version="${version}" Publisher="jayanez" />
			<DisplayName>SpecTorque</DisplayName>
			<Properties>
				<Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.100.0" />${preRelease ? '\n\t\t\t\t<Property Id="Microsoft.VisualStudio.Code.PreRelease" Value="true" />' : ''}
			</Properties>
	</Metadata>
</PackageManifest>`;
const vsix = (xml: string | null) => zipSync({ '[Content_Types].xml': strToU8('<Types/>'), ...(xml === null ? {} : { 'extension.vsixmanifest': strToU8(xml) }) });

test('the channel and version are read from the packaged manifest', () => {
  assert.deepEqual(readVsixChannel(vsix(manifest('0.3.3', false))), { version: '0.3.3', preRelease: false });
  assert.deepEqual(readVsixChannel(vsix(manifest('0.3.2', true))), { version: '0.3.2', preRelease: true });
});

test('a stable release rejects a pre-release VSIX and a prerelease channel rejects a stable one', () => {
  assertVsixChannel(vsix(manifest('0.3.3', false)), 'latest', '0.3.3');
  assertVsixChannel(vsix(manifest('0.3.3', true)), 'next', '0.3.3');
  assert.throws(() => assertVsixChannel(vsix(manifest('0.3.3', true)), 'latest', '0.3.3'), /pre-release flag/);
  assert.throws(() => assertVsixChannel(vsix(manifest('0.3.3', false)), 'next', '0.3.3'), /no pre-release flag/);
});

test('a version mismatch, a missing manifest and an unknown channel are errors', () => {
  assert.throws(() => assertVsixChannel(vsix(manifest('0.3.2', false)), 'latest', '0.3.3'), /version 0\.3\.2.*0\.3\.3/);
  assert.throws(() => readVsixChannel(vsix(null)), /extension\.vsixmanifest/);
  assert.throws(() => readVsixChannel(vsix('<PackageManifest/>')), /Identity/);
  assert.throws(() => assertVsixChannel(vsix(manifest('0.3.3', false)), 'stable', '0.3.3'), /channel/);
  assert.throws(() => readVsixChannel(new Uint8Array([1, 2, 3])), /not a ZIP|zip|invalid/i);
});
