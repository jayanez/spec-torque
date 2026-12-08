/**
 * H171b (#171) fresh-source selection, frozen with docs/precision-h171b.md before it is run and before the candidate.
 * It reads repository metadata and code-search hits (repository names and paths), never file content.
 *
 *   node --import tsx scripts/precision/h171b-sources.ts --out fixtures/precision/h171b-sources.json
 *   node --import tsx scripts/precision/h171b-sources.ts --out fixtures/precision/h171b-sources.json --reserve <k>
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

export const QUERIES = ['"RF-001" "El sistema permite" filename:spec.md', '"RF-05" "El sistema" filename:spec.md', '"RNF-001" "El sistema" filename:spec.md', '"RF-006" "El usuario" extension:md'];
export const RESERVE = ['"RF-01" "permite" filename:requirements.md', '"RNF-04" "El sistema" extension:md', '"RF-010" "El sistema" path:docs'];
export const PER_QUERY = 5;
const MAINTAINER = 'jayanez';
const LICENSES = new Set(['MIT', 'Apache-2.0']);

const { values } = parseArgs({ options: { out: { type: 'string' }, reserve: { type: 'string', default: '0' } } });
if (!values.out) throw new Error('Use: h171b-sources.ts --out <sources.json> [--reserve <n>]');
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
for (const file of readdirSync(folder).filter(f => /-sources(?:-\d+)?\.json$/u.test(f) && !f.startsWith('h171b-'))) {
  for (const [, owner, name] of readFileSync(join(folder, file), 'utf8').matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)/gu)) {
    earlier.add(`${owner}/${name}`.toLowerCase());
    owners.add(owner.toLowerCase());
  }
}

const gh = (...args: string[]) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
type Incomplete = { query: string; page: number; attempts: number; settled: boolean };
/** A `gh api` call retried up to three times; a final failure throws. */
function ghRetry(...args: string[]) {
  for (let attempt = 1; ; attempt++) {
    try { return gh(...args); } catch (error) { if (attempt === 3) throw error; pause(10_000); }
  }
}
const incomplete: Incomplete[] = [];
const kept: Kept[] = [...previous?.sources ?? []], unfilled: Unfilled[] = [...previous?.unfilled ?? []], skipped: Record<string, string> = {};
for (const k of kept) owners.add(k.repository.split('/')[1].toLowerCase());

const out = values.out;
const write = () => writeFileSync(out, JSON.stringify({
  version: 1, selectedAt: new Date().toISOString().slice(0, 10),
  purpose: 'Fresh H171b set (#171: admission of RF- and RNF- definitions). Selected by scripts/precision/h171b-sources.ts as frozen in docs/precision-h171b.md, before the candidate, from repository metadata and code-search hits only: no file content was read.',
  queries: [...previous?.queries ?? [], ...queries],
  rule: `GitHub REST code search, queries in order, search order, up to ${PER_QUERY} repositories per query; public, non-fork, not archived, MIT or Apache-2.0; every repository and owner in an earlier fixtures/precision/*-sources.json file (the H94, H152, H152a, H171 and H171a fresh sets included) and the maintainer as owner excluded; one repository per owner across the set; pinned to the default-branch head SHA.`,
  unfilled, incompleteResults: incomplete, skippedRepositories: skipped, sources: kept,
}, null, 2) + '\n');

for (const query of queries) {
  let found = 0, rank = 0, total = 0;
  pages: for (let page = 1; page <= 10; page++) {
    // Code search allows 10 requests a minute. A page flagged `incomplete_results` is fetched again (three times at most) and recorded.
    let result: { total_count: number; incomplete_results?: boolean; items: { repository: { full_name: string } }[] };
    for (let attempt = 1; ; attempt++) {
      pause(7_000);
      result = ghRetry('-X', 'GET', 'search/code', '-f', `q=${query}`, '-f', 'per_page=100', '-f', `page=${page}`);
      if (!result.incomplete_results) break;
      incomplete.push({ query, page, attempts: attempt, settled: attempt === 3 });
      if (attempt === 3) break;
    }
    total = result.total_count;
    for (const item of result.items as { repository: { full_name: string } }[]) {
      rank++;
      const full = item.repository.full_name, key = full.toLowerCase(), owner = key.split('/')[0];
      if (skipped[key] || kept.some(k => k.repository.toLowerCase() === `github.com/${key}`)) continue;
      if (earlier.has(key) || owners.has(owner)) { skipped[key] = 'earlier source or owner'; continue; }
      let repo, sha: string;
      try {
        repo = gh(`repos/${full}`);
        if (repo.private || repo.fork || repo.archived || !LICENSES.has(repo.license?.spdx_id ?? '')) {
          skipped[key] = `ineligible (${[repo.private && 'private', repo.fork && 'fork', repo.archived && 'archived', !LICENSES.has(repo.license?.spdx_id ?? '') && `license ${repo.license?.spdx_id || 'none'}`].filter(Boolean).join(', ')})`;
          continue;
        }
        sha = gh(`repos/${full}/commits/${encodeURIComponent(repo.default_branch)}`).sha as string;
      } catch (error) { skipped[key] = `gh failed: ${String(error).split('\n')[0].slice(0, 120)}`; continue; }
      const license = repo.license.spdx_id as string;
      kept.push({ family: 'spec', repository: `github.com/${repo.full_name}`, commit: sha, license, query, rank });
      owners.add(owner);
      if (++found === PER_QUERY) break pages;
    }
    // A short page is not the last one: the walk ends on an empty page or when every result was seen (code search returns at most 1000).
    if (!result.items.length || rank >= Math.min(total, 1000)) break;
  }
  if (found < PER_QUERY) unfilled.push({ query, found, note: `${total} code results in total; ${found} eligible repositories after the exclusions. Recorded as short and not replaced.` });
  write(); // progress survives a later failure
}

console.log(JSON.stringify({ kept: kept.length, unfilled, excludedRepositories: earlier.size, excludedOwners: owners.size }, null, 2));
