import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { writeArchive } from './package-archive.mjs';

const manifestPath = '.codex-plugin/plugin.json';
const template = JSON.parse(await readFile('integrations/codex-directory/' + manifestPath, 'utf8'));
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const readText = async path => Buffer.from((await readFile(path, 'utf8')).replaceAll('\r\n', '\n'));
const entries = {
  [manifestPath]: Buffer.from(JSON.stringify({ ...template, version }, null, 2) + '\n'),
  '.mcp.json': await readText('integrations/codex-directory/.mcp.json'),
  LICENSE: await readText('LICENSE'),
  NOTICE: await readText('NOTICE'),
  'assets/icon.png': await readFile('docs/assets/brand/icon-256.png'),
  'skills/spec-author/SKILL.md': await readText('skills/spec-author/SKILL.md'),
  'skills/spec-refine/SKILL.md': await readText('skills/spec-refine/SKILL.md'),
  'skills/spec-review/SKILL.md': await readText('skills/spec-review/SKILL.md'),
};
const { archive, sha256 } = await writeArchive('codex-skills', version, entries);
await writeFile(archive + '.sha256', sha256 + '  ' + basename(archive) + '\n');
console.log(archive + '\nSHA-256 ' + sha256);
