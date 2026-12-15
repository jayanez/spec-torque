// Copies the root package.json version into every product manifest, and the latest released
// version (the newest dated changelog section) into the catalog pins and CITATION.cff.
// Run after changing the root version or dating a release: npm run version:sync
import { RELEASED_TARGETS, VERSION_TARGETS, productVersion, readTarget, releasedVersion, writeTarget } from './versions.mjs';

const version = await productVersion();
const released = await releasedVersion();
const targets = [...VERSION_TARGETS.map(target => [target, version]), ...RELEASED_TARGETS.map(target => [target, released[target.field]])];
for (const [target, value] of targets) {
  const before = await readTarget(target);
  if (before === value) continue;
  await writeTarget(target, value);
  console.log(`${target.path}: ${before} -> ${value}`);
}
console.log(`Product version ${version} in every manifest; catalogs and CITATION.cff at released ${released.version} (${released.date}).`);
