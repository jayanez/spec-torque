// Which qualification a release needs: the files changed since the base (normally the last release tag) are mapped
// through qualification/surfaces.json to the CI workflows to dispatch and the interactive rows a person must do.
// A surface whose files did not change keeps its previous qualification; CI `checks` always runs. Changed files that
// no surface covers are listed as unmatched, so a gap in the map is seen instead of silently needing nothing.
// Usage: node scripts/release/qualification-plan.mjs <baseRef> [--json]
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMain, parseArgs, run } from './cli.mjs';

const root = resolve(import.meta.dirname, '../..');

// Paths that need no host qualification: they are not executed by any artifact or by the build that makes one.
// Documentation can still ship (root `files` includes docs and *.md, packages carry their README and notices), but
// it changes no host behavior. Release, capture, qualification and spike scripts only run in development or CI.
const NOT_SHIPPED = /^(docs|tests|qualification|site|tasks|fixtures|\.github|\.claude|\.spec-torque)\/|^integrations\/[^/]+\/tests\/|^integrations\/[^/]+\/(README\.md|LICENSE|NOTICE|THIRD_PARTY_NOTICES)$|^scripts\/(release|precision|spike-58|codex-desktop-probe|codex-binding-spike)\/|^scripts\/(capture|qualify|qualification|spike|corpus|measure|test)-|^scripts\/codex-app-server\.mjs$|^scripts\/pane-field\.(?:mjs|d\.mts)$|^[^/]*\.md$|^(CITATION\.cff|\.gitignore|\.gitattributes|LICENSE|NOTICE)$/u;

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
  const covered = new Set(matched.flatMap(({ files }) => files));
  const workflows = [...new Set(matched.flatMap(({ surface }) => surface.workflows))].sort();
  const interactive = [];
  // A change to a surface's tests still runs its CI workflows, but asks for no interactive row: nothing shipped changed.
  for (const { surface, files } of matched) {
    if (files.every(file => NOT_SHIPPED.test(file))) continue;
    for (const row of surface.interactive) if (!interactive.some(r => r.id === row.id)) interactive.push({ ...row, surface: surface.id });
  }
  return {
    surfaces: matched.map(({ surface, files }) => ({ id: surface.id, title: surface.title, files: files.length })),
    workflows,
    interactive,
    unmatched: changed.filter(file => !covered.has(file) && !NOT_SHIPPED.test(file)),
  };
}

/** True when a unified diff (`-U0`) changes only JSON `"version"` fields, as `npm run version:sync` does. */
export function versionOnly(diff) {
  const changes = diff.split(/\r?\n/u).filter(line => /^[+-]/u.test(line) && !/^(\+\+\+|---) /u.test(line));
  return changes.length > 0 && changes.every(line => /^[+-]\s*"version"\s*:\s*"[^"]*",?\s*$/u.test(line));
}

export function changedSince(baseRef, cwd = root) {
  // -z keeps non-ASCII paths unquoted, so they match the globs.
  const files = run('git', ['diff', '--name-only', '-z', `${baseRef}...HEAD`], { cwd }).split('\0').filter(Boolean);
  // Every release bumps the version in every manifest; that alone changes no surface, so it asks for no qualification.
  return files.filter(file => !(file.endsWith('.json') && versionOnly(run('git', ['diff', '-U0', `${baseRef}...HEAD`, '--', file], { cwd }))));
}

export function toMarkdown(plan, base) {
  const lines = [`Qualification plan since \`${base}\` (${plan.changed} changed files).`, ''];
  lines.push('**Surfaces changed:** ' + (plan.surfaces.map(s => `${s.title} (${s.files})`).join(', ') || 'none'));
  lines.push('', '**CI workflows to dispatch:** ' + (plan.workflows.map(w => `\`${w}\``).join(', ') || 'none beyond `checks`'));
  lines.push('', '**Interactive rows:**' + (plan.interactive.length ? '' : ' none'));
  for (const row of plan.interactive) lines.push(`- [ ] ${row.title} (\`${row.id}\`; record in ${row.record})`);
  if (plan.unmatched?.length) {
    lines.push('', `**Changed files no surface covers** (add them to qualification/surfaces.json or qualify them by hand): ${plan.unmatched.map(f => `\`${f}\``).join(', ')}`);
  }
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
