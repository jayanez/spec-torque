import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { strToU8 } from 'fflate';
import { stringify } from 'yaml';
import { writeArchive } from './package-archive.mjs';
import { productVersion } from './versions.mjs';

const version = await productVersion();
const dir = 'integrations/speckit/';
const name = 'speckit.spectorque.review';
const file = 'commands/' + name + '.md';
const description = 'Review saved planning evidence and unresolved dependencies with SpecTorque';
const manifest = {
  schema_version: '1.0',
  extension: {
    id: 'spectorque',
    name: 'SpecTorque',
    version,
    description,
    author: 'jayanez',
    repository: 'https://github.com/jayanez/spec-torque',
    license: 'Apache-2.0',
  },
  requires: { speckit_version: '>=1.2.0', tools: [{ name: 'spectorque', required: true, version: '>=' + version }] },
  provides: { commands: [{ name, file, description }] },
  tags: ['review', 'visibility'],
};
// Instructions only: the extension never bundles the user's project.
const files = { 'extension.yml': strToU8(stringify(manifest)) };
for (const path of [file, 'README.md', 'LICENSE', 'NOTICE'])
  files[path] = await readFile((path.endsWith('.md') ? dir : '') + path);
const { archive, sha256 } = await writeArchive('speckit', version, files);
await writeFile(archive + '.sha256', sha256 + '  ' + basename(archive) + '\n');
console.log(basename(archive));
