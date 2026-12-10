/**
 * H171 (#171) fresh-source selection, frozen with docs/precision-h171.md before it is run and before the candidate.
 * It reads repository metadata and code-search hits (repository names and paths), never file content.
 *
 *   node --import tsx scripts/precision/h171-sources.ts --out fixtures/precision/h171-sources.json
 *   node --import tsx scripts/precision/h171-sources.ts --out fixtures/precision/h171-sources.json --reserve <k>
 *
 * The first form runs the four queries. The second, used only when the pre-candidate power check falls short, appends
 * reserve query k (1, then 2, then 3) to the file the first form wrote, keeping everything already selected. For each
 * query it walks the REST code-search
 * results page by page in search order and keeps a repository when it is public, not a fork, not archived, MIT or
 * Apache-2.0, and neither it nor its owner appears in any fixtures/precision/*-sources.json file, the maintainer is not
 * its owner, and no repository of its owner was already kept. Up to PER_QUERY per query; a short query is recorded,
 * not replaced. Each kept repository is pinned to the head SHA of its default branch.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { repository } from './engines.js';

export const QUERIES = ['"RF-001" "El sistema" path:specs', '"RNF-001" "El sistema" path:specs', '"RF-01" "El sistema" filename:spec.md', '"RNF-01" "El sistema" filename:spec.md'];
export const RESERVE = ['"RF-001" "El sistema" filename:requirements.md', '"RF-001" "El sistema" filename:tasks.md', '"RNF-001" "El sistema" extension:md'];
export const PER_QUERY = 5;
const MAINTAINER = 'jayanez';
const LICENSES = new Set(['MIT', 'Apache-2.0']);

const { values } = parseArgs({ options: { out: { type: 'string' }, reserve: { type: 'string', default: '0' } } });
if (!values.out) throw new Error('Use: h171-sources.ts --out <sources.json> [--reserve <n>]');
const reserve = Number(values.reserve);
if (!Number.isInteger(reserve) || reserve < 0 || reserve > RESERVE.length) throw new Error(`--reserve must be 0 to ${RESERVE.length}.`);
type Kept = { family: 'spec'; repository: string; commit: string; license: string; query: string; rank: number };
type Unfilled = { query: string; found: number; note: string };
const previous = reserve ? JSON.parse(readFileSync(values.out, 'utf8')) as { queries: string[]; unfilled: Unfilled[]; sources: Kept[] } : undefined;
// Reserve queries are appended in order, each once.
if (previous && JSON.stringify(previous.queries) !== JSON.stringify([...QUERIES, ...RESERVE.slice(0, reserve - 1)])) throw new Error(`Reserve ${reserve} must follow the queries already run: ${previous.queries.join('; ')}.`);
const queries = reserve ? [RESERVE[reserve - 1]] : QUERIES;

// Every repository named in an earlier sources file, and its owner.
const folder = join(repository, 'fixtures/precision');
const earlier = new Set<string>(), owners = new Set<string>([MAINTAINER]);
for (const file of readdirSync(folder).filter(f => /-sources(?:-\d+)?\.json$/u.test(f) && !f.startsWith('h171-'))) {
  for (const [, owner, name] of readFileSync(join(folder, file), 'utf8').matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)/gu)) {
    earlier.add(`${owner}/${name}`.toLowerCase());
    owners.add(owner.toLowerCase());
  }
}

const gh = (...args: string[]) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const kept: Kept[] = [...previous?.sources ?? []], unfilled: Unfilled[] = [...previous?.unfilled ?? []], skipped: Record<string, string> = {};
for (const k of kept) owners.add(k.repository.split('/')[1].toLowerCase());

for (const query of queries) {
  let found = 0, rank = 0, total = 0;
  pages: for (let page = 1; page <= 10; page++) {
    pause(7_000); // code search allows 10 requests a minute
    const result = gh('-X', 'GET', 'search/code', '-f', `q=${query}`, '-f', 'per_page=100', '-f', `page=${page}`);
    total = result.total_count;
    for (const item of result.items as { repository: { full_name: string } }[]) {
      rank++;
      const full = item.repository.full_name, key = full.toLowerCase(), owner = key.split('/')[0];
      if (skipped[key] || kept.some(k => k.repository.toLowerCase() === `github.com/${key}`)) continue;
      if (earlier.has(key) || owners.has(owner)) { skipped[key] = 'earlier source or owner'; continue; }
      const repo = gh(`repos/${full}`);
      const license = repo.license?.spdx_id ?? '';
      if (repo.private || repo.fork || repo.archived || !LICENSES.has(license)) { skipped[key] = `ineligible (${[repo.private && 'private', repo.fork && 'fork', repo.archived && 'archived', !LICENSES.has(license) && `license ${license || 'none'}`].filter(Boolean).join(', ')})`; continue; }
      const sha = gh(`repos/${full}/commits/${encodeURIComponent(repo.default_branch)}`).sha as string;
      kept.push({ family: 'spec', repository: `github.com/${repo.full_name}`, commit: sha, license, query, rank });
      owners.add(owner);
      if (++found === PER_QUERY) break pages;
    }
    if (result.items.length < 100) break;
  }
  if (found < PER_QUERY) unfilled.push({ query, found, note: `${total} code results in total; ${found} eligible repositories after the exclusions. Recorded as short and not replaced.` });
}

writeFileSync(values.out, JSON.stringify({
  version: 1, selectedAt: new Date().toISOString().slice(0, 10),
  purpose: 'Fresh H171 set (#171: the Spanish requirement IDs RF- and RNF-). Selected by scripts/precision/h171-sources.ts as frozen in docs/precision-h171.md, before the candidate, from repository metadata and code-search hits only: no file content was read.',
  queries: [...previous?.queries ?? [], ...queries],
  rule: `GitHub REST code search, queries in order, search order, up to ${PER_QUERY} repositories per query; public, non-fork, not archived, MIT or Apache-2.0; every repository and owner in an earlier fixtures/precision/*-sources.json file (the H94, H152 and H152a fresh sets included) and the maintainer as owner excluded; one repository per owner across the set; pinned to the default-branch head SHA.`,
  unfilled, sources: kept,
}, null, 2) + '\n');
console.log(JSON.stringify({ kept: kept.length, unfilled, excludedRepositories: earlier.size, excludedOwners: owners.size }, null, 2));
