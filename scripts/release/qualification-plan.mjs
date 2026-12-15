// Which qualification a release needs: the files changed since the base (normally the last release tag) are mapped
// through qualification/surfaces.json to the CI workflows to dispatch and the interactive rows a person must do.
// A surface whose files did not change keeps its previous qualification; CI `checks` always runs.
// Usage: node scripts/release/qualification-plan.mjs <baseRef> [--json]
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMain, parseArgs, run } from './cli.mjs';

const root = resolve(import.meta.dirname, '../..');

/** A glob (`**` any depth, `*` one segment) as an anchored regular expression. */
export function globToRegExp(glob) {
  const token = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' };
  const source = glob
    .split(/(\*\*\/?|\*)/u)
    .map(part => token[part] ?? part.replace(/[.+?^${}()|[\]\\]/gu, '\\$&'))
    .join('');
  return new RegExp(`^${source}$`, 'u');
}

export async function loadSurfaces(path = resolve(root, 'qualification/surfaces.json')) {
  return JSON.parse(await readFile(path, 'utf8')).surfaces;
}

/** The plan for a list of changed paths. */
export function planFor(changed, surfaces) {
  const matched = surfaces
    .map(surface => {
      const patterns = surface.paths.map(globToRegExp);
      return { surface, files: changed.filter(file => patterns.some(pattern => pattern.test(file))) };
    })
    .filter(({ files }) => files.length);
  const workflows = [...new Set(matched.flatMap(({ surface }) => surface.workflows))].sort();
  const interactive = [];
  for (const { surface } of matched) {
    for (const row of surface.interactive) if (!interactive.some(r => r.id === row.id)) interactive.push({ ...row, surface: surface.id });
  }
  return {
    surfaces: matched.map(({ surface, files }) => ({ id: surface.id, title: surface.title, files: files.length })),
    workflows,
    interactive,
  };
}

export function changedSince(baseRef, cwd = root) {
  const out = run('git', ['diff', '--name-only', `${baseRef}...HEAD`], { cwd });
  return out ? out.split(/\r?\n/u) : [];
}

export function toMarkdown(plan, base) {
  const lines = [`Qualification plan since \`${base}\` (${plan.changed} changed files).`, ''];
  lines.push('**Surfaces changed:** ' + (plan.surfaces.map(s => `${s.title} (${s.files})`).join(', ') || 'none'));
  lines.push('', '**CI workflows to dispatch:** ' + (plan.workflows.map(w => `\`${w}\``).join(', ') || 'none beyond `checks`'));
  lines.push('', '**Interactive rows:**' + (plan.interactive.length ? '' : ' none'));
  for (const row of plan.interactive) lines.push(`- [ ] ${row.title} (\`${row.id}\`; record in ${row.record})`);
  return lines.join('\n');
}

if (isMain(import.meta.url)) {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (positional.length !== 1) {
    console.error('Usage: npm run release:qualification-plan -- <baseRef> [--json]');
    process.exit(2);
  }
  try {
    const changed = changedSince(positional[0]);
    const plan = { base: positional[0], changed: changed.length, ...planFor(changed, await loadSurfaces()) };
    console.log(flags.has('json') ? JSON.stringify(plan, null, 2) : toMarkdown(plan, positional[0]));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
