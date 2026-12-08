// Checks that a packaged VSIX carries the release channel it is meant for, before anything is published.
// The VS Code Marketplace cannot turn a published pre-release version into a stable one, so a stable
// release must not ship a VSIX built with --pre-release (and the other way round).
// Usage: node scripts/verify-vsix.mts <file.vsix> <latest|next> [expected version]
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';

const PRE_RELEASE = /<Property\s+Id="Microsoft\.VisualStudio\.Code\.PreRelease"\s+Value="true"/u;

export function readVsixChannel(bytes: Uint8Array): { version: string; preRelease: boolean } {
  const files = unzipSync(bytes, { filter: file => file.name === 'extension.vsixmanifest' });
  const manifest = files['extension.vsixmanifest'];
  if (!manifest) throw new Error('The VSIX has no extension.vsixmanifest.');
  const xml = strFromU8(manifest);
  const version = /<Identity\b[^>]*\bVersion="([^"]+)"/u.exec(xml)?.[1];
  if (!version) throw new Error('extension.vsixmanifest has no Identity version.');
  return { version, preRelease: PRE_RELEASE.test(xml) };
}

export function assertVsixChannel(bytes: Uint8Array, channel: string, expectedVersion?: string) {
  if (channel !== 'latest' && channel !== 'next') throw new Error(`Unknown channel "${channel}": use latest or next.`);
  const { version, preRelease } = readVsixChannel(bytes);
  if (expectedVersion && version !== expectedVersion) throw new Error(`The VSIX has version ${version}, expected ${expectedVersion}.`);
  if (channel === 'latest' && preRelease) throw new Error('The channel is latest but the VSIX carries the pre-release flag. Build it without --pre-release.');
  if (channel === 'next' && !preRelease) throw new Error('The channel is next but the VSIX has no pre-release flag. Build it with --pre-release.');
  return { version, preRelease };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, channel, version] = process.argv.slice(2);
  if (!file || !channel) { console.error('Usage: node scripts/verify-vsix.mts <file.vsix> <latest|next> [version]'); process.exit(1); }
  try {
    const result = assertVsixChannel(await readFile(file), channel, version);
    console.log(`${file}: version ${result.version}, ${result.preRelease ? 'pre-release' : 'stable'} (channel ${channel}).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
