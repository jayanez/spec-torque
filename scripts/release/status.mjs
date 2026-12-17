// Where a release stands and what happens next, read from GitHub only (branches, PRs, runs, tags, the tracking
// issue), so any person or agent can resume a release without the context of whoever started it.
// Usage: node scripts/release/status.mjs <version> [--json]   (needs an authenticated `gh`)
import { isMain, parseArgs, REPOSITORY, run, VERSION_PATTERN } from './cli.mjs';

const gh = args => JSON.parse(run('gh', [...args]) || 'null');
// Only "does not exist" means absent. Any other failure (no auth, offline, rate limit) must stop the script, or a
// release in the middle of publication would be reported as not started.
export const isNotFound = error => /\bnot found\b|HTTP 404/iu.test(`${error?.stderr ?? ''}\n${error?.message ?? ''}`);
const ghOrNull = args => {
  try { return gh(args); } catch (error) { if (isNotFound(error)) return null; throw error; }
};

/** The state `phase` needs, read with `gh`. */
export function readState(version) {
  const branch = `release/v${version}`;
  const tag = `v${version}`;
  const prs = ghOrNull(['pr', 'list', '-R', REPOSITORY, '--head', branch, '--base', 'main', '--state', 'all', '--json', 'number,state,url,mergedAt']) ?? [];
  const runs = workflow => ghOrNull(['run', 'list', '-R', REPOSITORY, '--workflow', workflow, '--branch', workflow === 'release-candidate.yml' ? branch : tag, '--limit', '1', '--json', 'databaseId,status,conclusion,url']) ?? [];
  const issues = ghOrNull(['issue', 'list', '-R', REPOSITORY, '--label', 'release', '--state', 'all', '--search', `"release: v${version}" in:title`, '--json', 'number,state,url,body,labels']) ?? [];
  const directories = ghOrNull(['issue', 'list', '-R', REPOSITORY, '--label', 'directories', '--state', 'all', '--search', `"directories: v${version}" in:title`, '--json', 'number,state,url,body,title']) ?? [];
  const tagRef = ghOrNull(['api', `repos/${REPOSITORY}/git/ref/tags/${tag}`]);
  const branchRef = ghOrNull(['api', `repos/${REPOSITORY}/git/ref/heads/${branch}`]);
  const release = ghOrNull(['release', 'view', tag, '-R', REPOSITORY, '--json', 'url,isDraft,isPrerelease']);
  const pending = tagRef && runs('release.yml')[0]?.status === 'waiting';
  return {
    version,
    branch: Boolean(branchRef),
    pr: prs[0] ?? null,
    candidate: runs('release-candidate.yml')[0] ?? null,
    tag: Boolean(tagRef),
    releaseRun: runs('release.yml')[0] ?? null,
    releaseWaiting: Boolean(pending),
    release,
    postRelease: runs('post-release.yml')[0] ?? null,
    issue: issues[0] ?? null,
    // The per-release issue of the owner's directory steps; absent until post-release.yml opens it.
    directories: directories.find(issue => issue.title === `directories: v${version}`) ?? null,
  };
}

/** Unticked rows of the issue's "## Qualification" section; other checkboxes (a form's phase list) do not count. */
export const openRows = body => {
  const lines = (body ?? '').split(/\r?\n/u);
  const start = lines.findIndex(line => /^##\s+Qualification\b/u.test(line));
  if (start < 0) return 0;
  const end = lines.findIndex((line, i) => i > start && /^##\s/u.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter(line => /^\s*- \[ \]/u.test(line)).length;
};

/** Unticked boxes of the per-release directories issue, or null when the issue does not exist. A closed issue is done, whatever its boxes say. */
export const directoryRows = issue => (issue ? (issue.state === 'CLOSED' ? 0 : (issue.body ?? '').split(/\r?\n/u).filter(line => /^\s*- \[ \]/u.test(line)).length) : null);

/** The current phase and the next action, from a state read by `readState` (pure, so it can be tested). */
export function phase(s) {
  const owner = 'Owner';
  const anyone = 'Any operator';
  if (s.issue?.state === 'CLOSED' && s.release) {
    const open = directoryRows(s.directories);
    const reminders = 'listing-reminders.yml opens the +7 and +30 day measurement issues.';
    if (open) return { phase: 'follow-up', who: owner, next: `${open} directory step(s) open in ${s.directories.url}. ${reminders}` };
    if (open === 0) return { phase: 'follow-up', who: 'Automation', next: `Released; directory steps done. ${reminders}` };
    return { phase: 'follow-up', who: 'Automation', next: 'Released. listing-reminders.yml opens the +7 and +30 day measurement issues.' };
  }
  if (s.release) {
    if (s.issue?.labels?.some(l => l.name === 'release-blocked')) return { phase: 'verify', who: anyone, next: `Post-release verification failed; see the tracking issue ${s.issue.url} and the recovery playbook in docs/release-runbook.md.` };
    return { phase: 'verify', who: 'Automation', next: `post-release.yml verifies the channels and opens the main → develop PR${s.postRelease ? ` (${s.postRelease.status}/${s.postRelease.conclusion || '…'})` : ''}.` };
  }
  if (s.tag) {
    if (s.releaseWaiting) return { phase: 'publish', who: owner, next: `Approve the \`release\` environment on ${s.releaseRun.url}.` };
    if (s.releaseRun?.conclusion === 'failure') return { phase: 'publish', who: anyone, next: `release.yml failed (${s.releaseRun.url}); re-run the failed jobs, but never a successful mcp-registry job.` };
    return { phase: 'publish', who: 'Automation', next: `release.yml is publishing${s.releaseRun ? ` (${s.releaseRun.url})` : ''}.` };
  }
  if (s.pr?.state === 'MERGED') return { phase: 'publish', who: 'Automation', next: 'release-tag.yml creates the tag on the merge commit; if it refused, its log says which condition failed.' };
  if (s.pr?.state === 'CLOSED') return { phase: 'prepare', who: anyone, next: `The release PR ${s.pr.url} was closed without merging; reopen it or open a new PR from release/v${s.version} to main.` };
  if (!s.branch) return { phase: 'prepare', who: anyone, next: `Run \`npm run release:prepare -- ${s.version}\` from an up-to-date develop.` };
  if (!s.pr) return { phase: 'prepare', who: anyone, next: `Open the PR ${`release/v${s.version}`} → main (release:prepare does this).` };
  if (!s.candidate || s.candidate.status !== 'completed') return { phase: 'candidate', who: 'Automation', next: `release-candidate.yml is building the candidate${s.candidate ? ` (${s.candidate.url})` : ''}.` };
  if (s.candidate.conclusion !== 'success') return { phase: 'candidate', who: anyone, next: `The candidate failed (${s.candidate.url}); fix it on release/v${s.version} and push.` };
  const rows = openRows(s.issue?.body);
  if (rows) return { phase: 'qualify', who: owner, next: `${rows} interactive qualification row(s) are open in ${s.issue.url}.` };
  return { phase: 'approve', who: owner, next: `Review and merge ${s.pr.url} into main; the tag and publication follow automatically.` };
}

if (isMain(import.meta.url)) {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (positional.length !== 1 || !VERSION_PATTERN.test(positional[0])) {
    console.error('Usage: npm run release:status -- <version> [--json]');
    process.exit(2);
  }
  try {
    const state = readState(positional[0]);
    const result = phase(state);
    if (flags.has('json')) console.log(JSON.stringify({ ...result, state: { ...state, issue: state.issue && { ...state.issue, body: undefined }, directories: state.directories && { ...state.directories, body: undefined } } }, null, 2));
    else console.log(`${positional[0]}: ${result.phase}. Next (${result.who}): ${result.next}`);
  } catch (error) {
    console.error(`Could not read the release state from GitHub: ${String(error.stderr || error.message).trim()}`);
    process.exitCode = 1;
  }
}
