/**
 * H52d (#52) roots file: the pinned public roots of one or more `fixtures/precision/*-sources.json` files, as the `roots.json` the
 * judge and the packet builder read. A root is a shallow clone at its pinned commit, named `<owner>__<repo>-<first 8 of the commit>`,
 * looked up in each `--dir` in order. `--fetch` fetches the missing ones (`git fetch --depth 1` of the pinned commit, public
 * repositories only) into the first `--dir`; a root that cannot be fetched is listed, never substituted. No file is read here.
 *
 *   h52d-roots.ts --sources <a.json,b.json> --dir <roots-dir> [--dir <more>] --out <roots.json> [--fetch]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { sources: { type: 'string' }, dir: { type: 'string', multiple: true }, out: { type: 'string' }, fetch: { type: 'boolean', default: false } } });
if (!values.sources || !values.dir?.length || !values.out) throw new Error('Use: h52d-roots.ts --sources <a.json,b.json> --dir <roots-dir> [--dir <more>] --out <roots.json> [--fetch]');
type Source = { repository: string; commit: string };
const sources = new Map<string, Source>();
for (const file of values.sources.split(',')) {
  for (const source of (JSON.parse(readFileSync(file, 'utf8')) as { sources: Source[] }).sources) sources.set(`${source.repository}@${source.commit}`, source);
}
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const hasCommit = (path: string, commit: string) => { try { git(path, 'cat-file', '-e', `${commit}^{commit}`); return true; } catch { return false; } };
const roots: { id: string; repository: string; path: string; ref: string; restricted: false }[] = [];
const missing: { repository: string; commit: string; reason: string }[] = [];
for (const { repository, commit } of [...sources.values()].sort((a, b) => a.repository.localeCompare(b.repository))) {
  const match = /^github\.com\/([\w.-]+)\/([\w.-]+)$/u.exec(repository);
  if (!match || !/^[0-9a-f]{40}$/u.test(commit)) { missing.push({ repository, commit, reason: 'not a GitHub repository at a full commit' }); continue; }
  const id = `${match[1]}__${match[2]}-${commit.slice(0, 8)}`;
  let path = values.dir.map(dir => resolve(dir, id)).find(candidate => existsSync(join(candidate, '.git')) && hasCommit(candidate, commit));
  if (!path && values.fetch) {
    const target = resolve(values.dir[0], id);
    try {
      mkdirSync(target, { recursive: true });
      if (!existsSync(join(target, '.git'))) git(target, 'init', '-q');
      git(target, 'fetch', '-q', '--depth', '1', `https://github.com/${match[1]}/${match[2]}.git`, commit);
      if (hasCommit(target, commit)) path = target;
    } catch (error) { missing.push({ repository, commit, reason: `fetch failed: ${String(error).split('\n')[0].slice(0, 120)}` }); continue; }
  }
  if (!path) { missing.push({ repository, commit, reason: 'not fetched' }); continue; }
  roots.push({ id, repository, path, ref: commit, restricted: false });
}
writeFileSync(values.out, JSON.stringify(roots, null, 2) + '\n');
console.log(JSON.stringify({ sources: sources.size, roots: roots.length, missing }, null, 2));
