import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import { stringify } from 'yaml';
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
const files = { 'extension.yml': strToU8(stringify(manifest)) };
for (const path of [file, 'README.md', 'LICENSE', 'NOTICE'])
  files[path] = await readFile((path.endsWith('.md') ? dir : '') + path);
const data = zipSync(files, { mtime: new Date(2000, 0, 1) });
const archive = 'spectorque-speckit-' + version + '.zip';
await mkdir('artifacts', { recursive: true });
await writeFile('artifacts/' + archive, data);
await writeFile('artifacts/' + archive + '.sha256', createHash('sha256').update(data).digest('hex') + '  ' + archive + '\n');
console.log(archive);
