/**
 * H63 (#63) fresh-source selection, frozen with docs/precision-h63.md (Amendment H63-0) before it is run and before the
 * candidate. It reads repository metadata and code-search hits (repository names and paths), never file content.
 *
 *   node --import tsx scripts/precision/h63-sources.ts --out fixtures/precision/h63-sources.json
 *
 * For each query, in order, it walks the REST code-search results page by page in search order and keeps a repository
 * when it is public, not a fork, not archived, MIT or Apache-2.0, neither it nor its owner appears in any
 * fixtures/precision/*-sources.json file, the maintainer (the pilot repository owner) is not its owner, and no repository
 * of its owner was already kept. A kept repository takes the language of its query. A language stops at its cap
 * (300 EN, 600 ES); a short language is recorded, not refilled. Each kept repository is pinned to the head SHA of its
 * default branch.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { repository } from './engines.js';

type Language = 'en' | 'es';
export const QUERIES: readonly { language: Language; query: string }[] = [
  { language: 'en', query: '"#### Scenario:" "**THEN**" path:openspec/specs' },
  { language: 'en', query: '"### Scenario:" "THEN" filename:spec.md' },
  { language: 'es', query: '"#### Escenario:" filename:spec.md' },
  { language: 'es', query: '"**CUANDO**" "**ENTONCES**" filename:spec.md' },
  { language: 'es', query: '"#### Scenario:" "**ENTONCES**"' },
  { language: 'es', query: '"### Escenario:" filename:spec.md' },
  { language: 'es', query: '"**DADO**" "**ENTONCES**" filename:spec.md' },
  { language: 'es', query: '"Escenario:" "ENTONCES" path:specs' },
];
export const CAP: Record<Language, number> = { en: 300, es: 600 };
const MAINTAINER = 'jayanez';
const LICENSES = new Set(['MIT', 'Apache-2.0']);

const { values } = parseArgs({ options: { out: { type: 'string' } } });
if (!values.out) throw new Error('Use: h63-sources.ts --out <sources.json>');
const out = values.out;

// Every repository named in an earlier sources file, and its owner.
const folder = join(repository, 'fixtures/precision');
const earlier = new Set<string>(), owners = new Set<string>([MAINTAINER]);
for (const file of readdirSync(folder).filter(f => /-sources(?:-\d+)?\.json$/u.test(f) && f !== 'h63-sources.json')) {
  for (const [, owner, name] of readFileSync(join(folder, file), 'utf8').matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)/gu)) {
    earlier.add(`${owner}/${name}`.toLowerCase());
    owners.add(owner.toLowerCase());
  }
}
const earlierOwners = new Set(owners), excludedOwners = owners.size;

const gh = (...args: string[]) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** A `gh api` call retried up to three times; a final failure throws. */
function ghRetry(...args: string[]) {
  for (let attempt = 1; ; attempt++) {
    try { return gh(...args); } catch (error) { if (attempt === 3) throw error; pause(15_000); }
  }
}

type Kept = { language: Language; repository: string; commit: string; license: string; query: string; rank: number };
type QueryRecord = { language: Language; query: string; totalCount: number; seen: number; kept: number; stoppedAtCap: boolean };
type Incomplete = { query: string; page: number; attempts: number; settled: boolean };
const kept: Kept[] = [], queries: QueryRecord[] = [], incomplete: Incomplete[] = [], skipped: Record<string, string> = {};
const count = (language: Language) => kept.filter(k => k.language === language).length;

const write = () => writeFileSync(out, JSON.stringify({
  version: 1, selectedAt: new Date().toISOString().slice(0, 10),
  purpose: 'Fresh H63 set (#63: exceptional scenarios for E3.3). Selected by scripts/precision/h63-sources.ts as frozen in docs/precision-h63.md (Amendment H63-0), before the candidate, from repository metadata and code-search hits only: no file content was read.',
  rule: `GitHub REST code search, queries in order, search order; a kept repository takes its query's language; caps ${CAP.en} EN and ${CAP.es} ES; public, non-fork, not archived, MIT or Apache-2.0; every repository and owner in an earlier fixtures/precision/*-sources.json file and the maintainer as owner excluded; one repository per owner across the set; pinned to the default-branch head SHA. A short language is recorded, not refilled.`,
  caps: CAP, counts: { en: count('en'), es: count('es') }, queries, incompleteResults: incomplete, skippedRepositories: skipped, sources: kept,
}, null, 2) + '\n');

for (const { language, query } of QUERIES) {
  const record: QueryRecord = { language, query, totalCount: 0, seen: 0, kept: 0, stoppedAtCap: false };
  queries.push(record);
  if (count(language) >= CAP[language]) { record.stoppedAtCap = true; write(); continue; }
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
    record.totalCount = result.total_count;
    for (const item of result.items) {
      record.seen++;
      const full = item.repository.full_name, key = full.toLowerCase(), owner = key.split('/')[0];
      // A repository already judged is not judged again; one whose metadata call failed is retried.
      if ((skipped[key] && !skipped[key].startsWith('gh failed')) || kept.some(k => k.repository.toLowerCase() === `github.com/${key}`)) continue;
      if (earlier.has(key) || earlierOwners.has(owner)) { skipped[key] = 'earlier source or owner'; continue; }
      if (owners.has(owner)) { skipped[key] = 'owner already kept'; continue; }
      let repo, sha: string;
      try {
        repo = ghRetry(`repos/${full}`);
        if (repo.private || repo.fork || repo.archived || !LICENSES.has(repo.license?.spdx_id ?? '')) {
          skipped[key] = `ineligible (${[repo.private && 'private', repo.fork && 'fork', repo.archived && 'archived', !LICENSES.has(repo.license?.spdx_id ?? '') && `license ${repo.license?.spdx_id || 'none'}`].filter(Boolean).join(', ')})`;
          continue;
        }
        sha = ghRetry(`repos/${full}/commits/${encodeURIComponent(repo.default_branch)}`).sha as string;
      } catch (error) { skipped[key] = `gh failed: ${String(error).split('\n')[0].slice(0, 120)}`; continue; }
      delete skipped[key]; // a repository kept on a retry is no longer a failure
      kept.push({ language, repository: `github.com/${repo.full_name}`, commit: sha, license: repo.license.spdx_id as string, query, rank: record.seen });
      owners.add(owner);
      record.kept++;
      if (count(language) >= CAP[language]) { record.stoppedAtCap = true; break pages; }
    }
    // A short page is not the last one: the walk ends on an empty page or when every result was seen (code search returns at most 1000).
    if (!result.items.length || record.seen >= Math.min(record.totalCount, 1000)) break;
  }
  write(); // progress survives a later failure
}

const failed = Object.entries(skipped).filter(([, reason]) => reason.startsWith('gh failed')).map(([key]) => key);
console.log(JSON.stringify({ counts: { en: count('en'), es: count('es') }, queries, excludedRepositories: earlier.size, excludedOwners, metadataFailures: failed }, null, 2));
// A failed metadata call can change which repository is kept, so the run is not a clean selection.
if (failed.length) { console.error(`${failed.length} metadata call(s) failed; the selection is not clean.`); process.exitCode = 1; }
