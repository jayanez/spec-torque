/**
 * H188 (#188) root set, frozen with the pre-registration (docs/precision-h188.md): the distinct repositories of the earlier
 * Spec Kit sets h6, h6a, h6a-2, h7 and h7-2 (fixtures/precision/*-sources.json), each fetched at its pinned commit, shallow, into
 * the git-ignored `.spec-torque/precision/roots-h188/`, and the roots file the judge reads. Nothing is checked out or run; a
 * repository that cannot be fetched is listed and left out, never replaced.
 *
 *   node --import tsx scripts/precision/h188-roots.ts [--out .spec-torque/precision/h188-roots.json]
 *
 * H367 (#367) fetches its own set the same way: `--sets h367` reads fixtures/precision/h367-sources.json into `roots-h367/`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { repository } from './engines.js';

const SETS = ['h6', 'h6a', 'h6a-2', 'h7', 'h7-2'];
const { values } = parseArgs({ options: { out: { type: 'string' }, sets: { type: 'string' } } });
const sets = values.sets?.split(',') ?? SETS, name = values.sets ?? 'h188';
const out = values.out ?? `.spec-torque/precision/${name}-roots.json`;

const sources = new Map<string, string>();
for (const set of sets) {
  const file = JSON.parse(readFileSync(join(repository, 'fixtures/precision', `${set}-sources.json`), 'utf8')) as { sources: { repository: string; commit: string }[] };
  for (const source of file.sources) if (!sources.has(source.repository)) sources.set(source.repository, source.commit);
}

const base = resolve(repository, `.spec-torque/precision/roots-${name}`);
mkdirSync(base, { recursive: true });
const roots: { id: string; repository: string; path: string; ref: string; restricted: boolean }[] = [];
const missing: string[] = [];
for (const [name, sha] of sources) {
  const [host, owner, repo] = name.split('/');
  const id = `${owner}__${repo}`;
  const path = join(base, id);
  try {
    if (!/^[0-9a-f]{40}$/.test(sha) || host !== 'github.com' || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) throw new Error('unexpected source entry');
    const git = (...args: string[]) => execFileSync('git', ['-C', path, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    mkdirSync(path, { recursive: true });
    if (!(() => { try { git('cat-file', '-e', `${sha}^{commit}`); return true; } catch { return false; } })()) {
      git('init', '-q');
      git('fetch', '-q', '--depth', '1', `https://github.com/${owner}/${repo}.git`, sha);
    }
    roots.push({ id, repository: name, path, ref: sha, restricted: false });
  } catch (error) {
    missing.push(`${name}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
  }
}
writeFileSync(resolve(repository, out), JSON.stringify(roots, null, 2) + '\n');
console.log(JSON.stringify({ distinct: sources.size, fetched: roots.length, missing }, null, 2));
if (missing.length) process.exitCode = 1;
