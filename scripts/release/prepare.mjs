// Cuts a release candidate from develop: branch release/v<version>, the CHANGELOG section dated with the freeze
// date, every version copy synced, readiness checked, then the branch pushed with its PR to main and the tracking
// issue. It stops before committing when readiness fails, so documentation is fixed on develop first.
// Any failure before the commit undoes the branch; a failure after it is resumed with --resume.
// Usage: node scripts/release/prepare.mjs <version> [--date YYYY-MM-DD] [--no-push] [--resume]
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { changedSince, loadSurfaces, planFor, toMarkdown as planMarkdown } from './qualification-plan.mjs';
import { evaluate, gather, latestTag } from './readiness.mjs';
import { escapeRegExp, isMain, parseArgs, REPOSITORY, run, VERSION_PATTERN } from './cli.mjs';

const root = resolve(import.meta.dirname, '../..');
const git = (...args) => run('git', args, { cwd: root });
const IDENTITY = { name: 'jayanez', email: '7823750+jayanez@users.noreply.github.com' };

/** Dates the version's undated CHANGELOG heading (`## x.y.z — Unreleased` or `## x.y.z`). */
export function dateChangelog(text, version, date) {
  const heading = new RegExp(`^## ${escapeRegExp(version)}(?: — Unreleased)?(?=\\r?$)`, 'mu');
  if (!heading.test(text)) throw new Error(`CHANGELOG.md needs a "## ${version} — Unreleased" section to date.`);
  return text.replace(heading, `## ${version} — ${date}`);
}

/** The tracking issue body: the runbook phases with the qualification rows of this release. */
export function issueBody(version, plan, base) {
  return [
    `Tracking issue for SpecTorque ${version}. State is read with \`npm run release:status -- ${version}\`; the process is [docs/release-runbook.md](https://github.com/${REPOSITORY}/blob/develop/docs/release-runbook.md).`,
    '',
    '## Phases',
    `- [x] prepare: \`release/v${version}\` cut from develop with the freeze date`,
    '- candidate: `release-candidate.yml` comments the build, digests, delta and readiness here',
    '- approve: the owner merges the release PR into main',
    '- publish: `release-tag.yml` tags the merge commit; the owner approves the `release` environment once',
    '- verify: `post-release.yml` checks every channel, merges main back into develop and closes this issue',
    '',
    '## Qualification',
    planMarkdown(plan, base),
  ].join('\n');
}

const ensureLabel = () => {
  try {
    run('gh', ['label', 'create', 'release', '-R', REPOSITORY, '--color', '0E8A16', '--description', 'Release tracking issue']);
  } catch (error) {
    if (!/already exists/iu.test(`${error.stderr ?? ''}${error.message}`)) throw error;
  }
};

/** A real calendar date in YYYY-MM-DD form (2026-13-45 is refused). */
export const isDate = text => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === text;
};

async function cut(version, date, branch) {
  if (git('status', '--porcelain')) throw new Error('The working tree has changes; commit or set them aside first.');
  git('fetch', '--quiet', 'origin', 'develop', '--tags');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/develop')) throw new Error('Check out an up-to-date develop (HEAD must equal origin/develop).');
  const base = latestTag(root);
  if (!base) throw new Error('No v* release tag is reachable from develop; fetch the tags (`git fetch --tags`) and run again.');
  git('switch', '--quiet', '-c', branch);

  // The tree was clean before, so every change from here to the commit is ours: on any failure, undo them and leave
  // the operator on develop, so the same command can simply run again.
  try {
    const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
    if (pkg.version !== version) run('npm', ['version', version, '--no-git-tag-version', '--ignore-scripts'], { cwd: root, shell: process.platform === 'win32' });
    const changelog = resolve(root, 'CHANGELOG.md');
    await writeFile(changelog, dateChangelog(await readFile(changelog, 'utf8'), version, date));
    run(process.execPath, ['scripts/sync-versions.mjs'], { cwd: root });

    // Readiness judges the freeze date against the real date, so a future --date is refused.
    const checks = evaluate(await gather({ base }));
    for (const c of checks) console.log(`${c.ok ? 'ok  ' : c.level === 'error' ? 'FAIL' : 'warn'} ${c.id}: ${c.detail}`);
    if (checks.some(c => !c.ok && c.level === 'error')) throw new Error('Readiness failed. Fix the errors above on develop, then run this again.');

    const env = { ...process.env, GIT_AUTHOR_NAME: IDENTITY.name, GIT_AUTHOR_EMAIL: IDENTITY.email, GIT_COMMITTER_NAME: IDENTITY.name, GIT_COMMITTER_EMAIL: IDENTITY.email };
    run('git', ['commit', '--quiet', '-am', `release: prepare ${version}`], { cwd: root, env });
  } catch (error) {
    git('reset', '--quiet', '--hard');
    git('switch', '--quiet', 'develop');
    git('branch', '--quiet', '-D', branch);
    throw new Error(`${error.message}\nNothing was committed and develop is checked out again.`);
  }
  return base;
}

/** Pushes the branch and opens (or finds) the tracking issue and the PR; safe to run again. */
async function publish(version, date, branch, base) {
  const changed = changedSince(base, root);
  const plan = { base, changed: changed.length, ...planFor(changed, await loadSurfaces()) };
  git('push', '--quiet', '-u', 'origin', branch);
  ensureLabel();
  const title = `release: v${version}`;
  const existing = JSON.parse(run('gh', ['issue', 'list', '-R', REPOSITORY, '--label', 'release', '--state', 'open', '--search', `"${title}" in:title`, '--json', 'number,url,title']))
    .filter(issue => issue.title === title);
  const issue = existing[0]?.url ?? run('gh', ['issue', 'create', '-R', REPOSITORY, '--title', title, '--label', 'release', '--body', issueBody(version, plan, base)]);
  const openPr = JSON.parse(run('gh', ['pr', 'list', '-R', REPOSITORY, '--head', branch, '--base', 'main', '--state', 'open', '--json', 'url']));
  const pr = openPr[0]?.url ?? run('gh', ['pr', 'create', '-R', REPOSITORY, '--base', 'main', '--head', branch, '--title', title,
    '--body', `Release candidate for ${version}, frozen on ${date}. Tracking issue: ${issue}.\n\nMerging this PR into main tags \`v${version}\` and starts publication (docs/release-runbook.md).`]);
  console.log(`Branch ${branch} pushed. PR: ${pr}. Tracking issue: ${issue}.`);
}

async function prepare(version, { date, push, resume }) {
  const branch = `release/v${version}`;
  let base;
  if (resume) {
    // Picks up after a failed push, issue or PR step: the prepare commit already exists on the branch.
    if (git('branch', '--show-current') !== branch) throw new Error(`--resume needs ${branch} checked out.`);
    if (git('status', '--porcelain')) throw new Error('The working tree has changes; commit or set them aside first.');
    if (git('log', '-1', '--format=%s') !== `release: prepare ${version}`) throw new Error(`The last commit on ${branch} is not "release: prepare ${version}".`);
    base = latestTag(root);
    if (!base) throw new Error('No v* release tag is reachable; fetch the tags (`git fetch --tags`) and run again.');
  } else {
    base = await cut(version, date, branch);
  }
  if (!push) { console.log(`Committed on ${branch}; run again with --resume (without --no-push) to push, open the PR and the tracking issue.`); return; }
  try {
    await publish(version, date, branch, base);
  } catch (error) {
    throw new Error(`${error.message}\nThe release commit is on ${branch}; fix the cause and run \`npm run release:prepare -- ${version} --resume\`.`);
  }
}

if (isMain(import.meta.url)) {
  const { positional, flags, values } = parseArgs(process.argv.slice(2), ['date']);
  const date = values.date ?? new Date().toISOString().slice(0, 10);
  if (positional.length !== 1 || !VERSION_PATTERN.test(positional[0]) || !isDate(date)) {
    console.error('Usage: npm run release:prepare -- <version> [--date YYYY-MM-DD] [--no-push] [--resume]');
    process.exit(2);
  }
  try {
    await prepare(positional[0], { date, push: !flags.has('no-push'), resume: flags.has('resume') });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
