// Compares two sets of release artifacts file by file and sorts every difference into runtime or documentation, so a
// reviewer sees at a glance whether a new candidate changes what runs. Only an explicit list of documentation files
// counts as "other"; manifests, hooks, MCP configuration, skills and anything unknown count as runtime.
// Usage: node scripts/release/delta.mjs <baseDir> <headDir> [--allow-runtime] [--json]
// Exit 0 when no runtime file differs (or with --allow-runtime), 1 when one does, 2 on unreadable input.
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readArtifact } from './archive.mjs';
import { isMain, parseArgs } from './cli.mjs';

const ARTIFACT = /\.(tgz|zip|vsix)$/u;
// Files that cannot change behaviour: notices, READMEs, changelogs, anything under docs/, and images. Other Markdown
// (SKILL.md, Spec Kit commands, agent prompts) is instructions an agent runs, so it counts as runtime.
const DOCUMENTATION = /(^|\/)((LICEN[CS]E|NOTICE|THIRD[-_]PARTY[^/]*|CHANGELOG|README)(\.[^/]*)?|docs\/.*|[^/]*\.(png|jpe?g|gif|svg|webp))$/iu;

export const artifactKey = name => name.replace(/\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?/u, '<version>');

export const isRuntimePath = path => !DOCUMENTATION.test(path);

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

/** Per-file differences between two artifacts' contents. */
export function diffFiles(base, head) {
  const changes = [];
  for (const [path, bytes] of head) {
    if (!base.has(path)) changes.push({ path, change: 'added' });
    else if (digest(base.get(path)) !== digest(bytes)) changes.push({ path, change: 'changed' });
  }
  for (const path of base.keys()) if (!head.has(path)) changes.push({ path, change: 'removed' });
  return changes
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(entry => ({ ...entry, kind: isRuntimePath(entry.path) ? 'runtime' : 'other' }));
}

export async function delta(baseDir, headDir) {
  const list = async dir => {
    const byKey = new Map();
    for (const name of (await readdir(dir)).filter(entry => ARTIFACT.test(entry)).sort()) {
      const key = artifactKey(name);
      if (byKey.has(key)) throw new Error(`${dir} holds two builds of the same artifact: ${byKey.get(key)} and ${name}.`);
      byKey.set(key, name);
    }
    return byKey;
  };
  const base = await list(baseDir);
  const head = await list(headDir);
  if (!base.size || !head.size) throw new Error(`No release artifacts in ${!base.size ? baseDir : headDir}.`);
  const artifacts = [];
  for (const key of [...new Set([...base.keys(), ...head.keys()])].sort()) {
    if (!head.has(key)) { artifacts.push({ artifact: base.get(key), status: 'removed', files: diffFiles(await readArtifact(join(baseDir, base.get(key))), new Map()) }); continue; }
    if (!base.has(key)) { artifacts.push({ artifact: head.get(key), status: 'added', files: diffFiles(new Map(), await readArtifact(join(headDir, head.get(key)))) }); continue; }
    const files = diffFiles(await readArtifact(join(baseDir, base.get(key))), await readArtifact(join(headDir, head.get(key))));
    artifacts.push({ artifact: head.get(key), status: files.length ? 'changed' : 'identical', files });
  }
  const runtimeChanged = artifacts.some(a => a.files.some(f => f.kind === 'runtime'));
  return { artifacts, runtimeChanged };
}

export function toMarkdown({ artifacts, runtimeChanged }) {
  const rows = artifacts.map(({ artifact, status, files }) => {
    const runtime = files.filter(f => f.kind === 'runtime').map(f => `\`${f.path}\``);
    const other = files.filter(f => f.kind === 'other').map(f => `\`${f.path}\``);
    const cell = list => (list.length > 8 ? `${list.slice(0, 8).join(', ')} and ${list.length - 8} more` : list.join(', ')) || '—';
    return `| \`${artifact}\` | ${status} | ${cell(runtime)} | ${cell(other)} |`;
  });
  return [
    `Runtime changed: **${runtimeChanged ? 'yes' : 'no'}**`,
    '',
    '| Artifact | Status | Runtime files | Other files |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n');
}

if (isMain(import.meta.url)) {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (positional.length !== 2) {
    console.error('Usage: npm run release:delta -- <baseDir> <headDir> [--allow-runtime] [--json]');
    process.exit(2);
  }
  try {
    const result = await delta(positional[0], positional[1]);
    console.log(flags.has('json') ? JSON.stringify(result, null, 2) : toMarkdown(result));
    process.exitCode = result.runtimeChanged && !flags.has('allow-runtime') ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
