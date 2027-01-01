/**
 * H367 (#367) fresh Kiro set, frozen with docs/precision-h367.md before it is run and before the candidate, with the selection rule of
 * H218. It reads repository metadata and code-search hits (repository names and paths), never file content.
 *
 *   node --import tsx scripts/precision/h367-sources.ts --out fixtures/precision/h367-sources.json
 *
 * For each query it walks the REST code-search results page by page in search order and keeps a repository when it is public, not a
 * fork, not archived, MIT or Apache-2.0, and neither it nor its owner appears in an earlier fixtures/precision/*-sources.json file, the
 * maintainer is not its owner, and no repository of its owner was already kept. Up to `most` per query; a short query is recorded, not
 * replaced. Each kept repository is pinned to the head SHA of its default branch.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { repository } from './engines.js';

export const QUERIES = [
  { query: '"_Requirements:" path:.kiro/specs filename:tasks.md', most: 30 },
  { query: '"Criterios de aceptación" path:.kiro/specs filename:requirements.md', most: 10 },
];
const MAINTAINER = 'jayanez';
const LICENSES = new Set(['MIT', 'Apache-2.0']);

const { values } = parseArgs({ options: { out: { type: 'string' } } });
if (!values.out) throw new Error('Use: h367-sources.ts --out <sources.json>');
type Kept = { family: 'spec'; repository: string; commit: string; license: string; query: string; rank: number };
type Unfilled = { query: string; found: number; note: string };

// Every repository named in an earlier sources file, and its owner.
const folder = join(repository, 'fixtures/precision');
const earlier = new Set<string>(), owners = new Set<string>([MAINTAINER]);
for (const file of readdirSync(folder).filter(f => /-sources(?:-\d+)?\.json$/u.test(f) && !f.startsWith('h367-'))) {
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
const kept: Kept[] = [], unfilled: Unfilled[] = [], skipped: Record<string, string> = {};

const out = values.out;
const write = () => writeFileSync(out, JSON.stringify({
  version: 1, selectedAt: new Date().toISOString().slice(0, 10),
  purpose: 'Fresh Kiro set of H367 (#367). Selected by scripts/precision/h367-sources.ts as frozen in docs/precision-h367.md, before the candidate, from repository metadata and code-search hits only: no file content was read.',
  queries: QUERIES.map(q => q.query),
  rule: `GitHub REST code search, queries in order, search order, up to ${QUERIES.map(q => q.most).join(' and ')} repositories for them; public, non-fork, not archived, MIT or Apache-2.0; every repository and owner in an earlier fixtures/precision/*-sources.json file and the maintainer as owner excluded; one repository per owner across the set; pinned to the default-branch head SHA.`,
  unfilled, incompleteResults: incomplete, skippedRepositories: skipped, sources: kept,
}, null, 2) + '\n');

for (const { query, most } of QUERIES) {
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
      if (++found === most) break pages;
    }
    // A short page is not the last one: the walk ends on an empty page or when every result was seen (code search returns at most 1000).
    if (!result.items.length || rank >= Math.min(total, 1000)) break;
  }
  if (found < most) unfilled.push({ query, found, note: `${total} code results in total; ${found} eligible repositories after the exclusions. Recorded as short and not replaced.` });
  write(); // progress survives a later failure
}

console.log(JSON.stringify({ kept: kept.length, unfilled, excludedRepositories: earlier.size, excludedOwners: owners.size }, null, 2));
