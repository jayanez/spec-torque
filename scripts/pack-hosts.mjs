// Packs the npm packages that the marketplaces install (root CLI plus one per host)
// into artifacts/npm and verifies each tarball from a clean extraction.
// Run after `npm run package:integrations`: npm run pack:hosts
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { access, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { thinkrailProblems } from './thinkrail-manifest.mjs';

const out = resolve('artifacts/npm');
await mkdir(out, { recursive: true });
// Each package must contain these paths; they are what the host loads.
export const PACKAGES = {
  '.': ['dist/cli.js', 'dist/mcp.js', 'web-dist/index.html', 'skills/spec-review/SKILL.md'],
  'integrations/claude': ['.claude-plugin/plugin.json', '.mcp.json', 'hooks/register.js', 'dist/presentation.js', 'dist/mcp.js', 'dist/cli.js', 'web-dist/index.html', 'skills/spec-review/SKILL.md', 'assets/icon.png'],
  'integrations/codex': ['plugin.json', 'setup-workspace.mjs', 'workspace-config.mjs', 'runtime/server.mjs', 'runtime/workbench.mjs', 'runtime/viewer.html', 'assets/icon.png',
    'skills/spec-review/SKILL.md', 'skills/spec-view/SKILL.md', 'skills/spec-view/agents/openai.yaml',
    'skills/spec-workbench/SKILL.md', 'skills/spec-workbench/agents/openai.yaml', 'skills/spec-setup/SKILL.md', 'skills/spec-setup/agents/openai.yaml'],
  'integrations/opencode': ['tui.tsx', 'runtime/integration.js', 'web-dist/index.html', 'assets/icon.png'],
  'integrations/pi': ['index.ts', 'thinkrail.ts', 'runtime/integration.js', 'skills/spec-review/SKILL.md', 'assets/icon.png'],
};
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const tarballs = [];
const codexOnlySkills = await readdir('integrations/codex/skill-src');
for (const [dir, required] of Object.entries(PACKAGES)) {
  const [{ filename, files }] = JSON.parse(execFileSync(npm, ['pack', '--json', '--ignore-scripts', '--pack-destination', out], { cwd: resolve(dir), encoding: 'utf8', shell: process.platform === 'win32' }));
  const listed = new Set(files.map(f => f.path));
  const missing = required.filter(path => !listed.has(path));
  if (missing.length) throw new Error(`${filename} is missing ${missing.join(', ')}. Run npm run package:integrations first.`);
  // Codex-only skills depend on Codex workflows and must not reach the other packages.
  const leaked = dir === 'integrations/codex' ? [] : codexOnlySkills.filter(name => files.some(f => f.path.includes('skills/' + name + '/')));
  if (leaked.length) throw new Error(`${filename} must not carry the Codex-only skill ${leaked.join(', ')}.`);
  if (dir === '.' && files.some(f => f.path.startsWith('integrations/'))) throw new Error(filename + ' must not bundle host integrations.');
  const scratch = await mkdtemp(join(tmpdir(), 'spectorque-pack-'));
  try {
    execFileSync('tar', ['-xzf', join(out, filename), '-C', scratch]);
    await Promise.all(required.map(path => access(join(scratch, 'package', path))));
    if (dir === 'integrations/pi') await verifyPiEntries(join(scratch, 'package'), listed);
  } finally { await rm(scratch, { recursive: true, force: true }); }
  tarballs.push(filename);
  console.log(`${filename}: ${files.length} files`);
}
console.log('Packed ' + tarballs.length + ' packages into ' + out);

// The packed Pi package must satisfy ThinkRail's manifest rules, and both entries must load from the
// extracted files: Pi's `index.ts` and ThinkRail's `thinkrail.ts`, whose descriptor name is the package name.
async function verifyPiEntries(root, listed) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const problems = thinkrailProblems(pkg, listed);
  if (problems.length) throw new Error('pi-spectorque breaks ThinkRail manifest rules:\n- ' + problems.join('\n- '));
  const entry = await import(pathToFileURL(join(root, 'index.ts')).href);
  if (typeof entry.default !== 'function') throw new Error('The packed Pi entry does not export an extension function.');
  const { default: descriptor } = await import(pathToFileURL(join(root, pkg.thinkrail.server)).href);
  if (descriptor?.name !== pkg.name || !Array.isArray(descriptor.extensions) || !descriptor.extensions.length) {
    throw new Error('The packed ThinkRail entry must export a descriptor named ' + pkg.name + ' with extensions.');
  }
}
