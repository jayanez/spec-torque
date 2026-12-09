/**
 * H218 (#218) fresh roots, frozen with docs/precision-h218.md: shallow-fetches every repository of
 * `fixtures/precision/h218-sources.json` at its pinned commit into the git-ignored `.spec-torque/precision/roots-h218/` and writes
 * the roots file `h218-measure.ts` reads. A repository that cannot be fetched is listed and left out, never replaced.
 *
 *   node --import tsx scripts/precision/h218-roots.ts [--out .spec-torque/precision/h218-roots.json]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { repository } from './engines.js';

const { values } = parseArgs({ options: { out: { type: 'string', default: '.spec-torque/precision/h218-roots.json' } } });
const { sources } = JSON.parse(readFileSync(join(repository, 'fixtures/precision/h218-sources.json'), 'utf8')) as { sources: { repository: string; commit: string }[] };
const base = resolve(repository, '.spec-torque/precision/roots-h218');
mkdirSync(base, { recursive: true });
const roots: { id: string; repository: string; path: string; ref: string; restricted: boolean }[] = [];
const missing: string[] = [];
for (const { repository: name, commit: sha } of sources) {
  const [host, owner, repo] = name.split('/');
  const id = `${owner}__${repo}`, path = join(base, id);
  try {
    if (!/^[0-9a-f]{40}$/.test(sha) || host !== 'github.com' || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) throw new Error('unexpected source entry');
    const git = (...args: string[]) => execFileSync('git', ['-C', path, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    mkdirSync(path, { recursive: true });
    try { git('cat-file', '-e', `${sha}^{commit}`); } catch { git('init', '-q'); git('fetch', '-q', '--depth', '1', `https://github.com/${owner}/${repo}.git`, sha); }
    roots.push({ id, repository: name, path, ref: sha, restricted: false });
  } catch (error) {
    missing.push(`${name}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
  }
}
writeFileSync(resolve(repository, values.out!), JSON.stringify(roots, null, 2) + '\n');
console.log(JSON.stringify({ selected: sources.length, fetched: roots.length, missing }, null, 2));
if (missing.length) process.exitCode = 1;
