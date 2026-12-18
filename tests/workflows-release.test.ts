import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

// Invariants of the unattended release pipeline (.github/workflows/release*.yml, post-release.yml,
// ci-rerun-cancelled.yml, listing-reminders.yml). The inline Node scripts of the workflows are run here
// against fixtures, so the CHANGELOG and listing-table parsing is tested as shipped.

type Step = { name?: string; uses?: string; run?: string; shell?: string; if?: string; with?: Record<string, unknown>; env?: Record<string, unknown> };
type Job = { uses?: string; if?: string; env?: Record<string, unknown>; needs?: string | string[]; environment?: unknown; permissions?: Record<string, string>; steps?: Step[]; with?: Record<string, unknown>; 'timeout-minutes'?: number };
type Workflow = { name: string; on: Record<string, any>; env?: Record<string, unknown>; permissions?: Record<string, string>; jobs: Record<string, Job> };

const directory = resolve(import.meta.dirname, '../.github/workflows');
const load = (file: string): Workflow => parse(readFileSync(join(directory, file), 'utf8'));
const release = load('release.yml');
const candidate = load('release-candidate.yml');
const tag = load('release-tag.yml');
const post = load('post-release.yml');
const smoke = load('release-smoke.yml');
const rerun = load('ci-rerun-cancelled.yml');
const reminders = load('listing-reminders.yml');
const deploy = load('deploy-remote-mcp.yml');
const pipeline = ['release.yml', 'release-build.yml', 'release-candidate.yml', 'release-tag.yml', 'release-smoke.yml', 'post-release.yml', 'ci-rerun-cancelled.yml', 'listing-reminders.yml'];

const needs = (job: Job) => [job.needs ?? []].flat();
const text = (job: Job) => (job.steps ?? []).map(step => `${step.uses ?? ''}\n${step.run ?? ''}`).join('\n');
function step(workflow: Workflow, job: string, name: string): Step {
  const found = workflow.jobs[job]?.steps?.find(candidate => candidate.name === name);
  assert.ok(found, `${workflow.name}: job ${job} has no step "${name}"`);
  return found;
}
/** Runs a `shell: node {0}` step script as CommonJS with the given environment. */
function runNode(script: Step, env: Record<string, string>) {
  assert.equal(script.shell, 'node {0}');
  const file = join(mkdtempSync(join(tmpdir(), 'workflow-step-')), 'step.cjs');
  writeFileSync(file, script.run!);
  return spawnSync(process.execPath, [file], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
}
function fixture(name: string, content: string) {
  const file = join(mkdtempSync(join(tmpdir(), 'workflow-fixture-')), name);
  writeFileSync(file, content);
  return file;
}

// A `gh` stand-in for the bash steps: it logs every call and answers from JSON files named after the call
// (`pulls`, `tags`, `runs-<workflow>`, `run-view`, `issues`), applying the step's own --jq filter with jq.
const GH_STUB = `#!/bin/bash
printf '%s\\n' "$*" >> "$GH_FIXTURES/calls.log"
expr=''; workflow=''; dir=''; prev=''
for arg in "$@"; do
  case "$prev" in --jq) expr="$arg" ;; --workflow) workflow="$arg" ;; --dir) dir="$arg" ;; esac
  prev="$arg"
done
case "$1 $2" in
  'run download') [ -f "$GH_FIXTURES/plan.json" ] || exit 1; mkdir -p "$dir"; cp "$GH_FIXTURES/plan.json" "$dir/"; exit 0 ;;
  'run list') key="runs-$workflow" ;;
  'run view') key=run-view ;;
  'issue list') case "$*" in *'directories: '*) key=issues-directories ;; *) key=issues ;; esac ;;
  'issue comment'*|'issue edit'*|'issue close'*|'label create') exit 0 ;;
  'api '*/pulls) key=pulls ;;
  'api '*/matching-refs/*) key=tags ;;
  *) echo "unexpected gh $*" >&2; exit 64 ;;
esac
file="$GH_FIXTURES/$key.json"
[ -f "$file" ] || file="$GH_FIXTURES/empty.json"
if [ -n "$expr" ]; then jq -r "$expr" "$file"; else cat "$file"; fi
`;
type Bash = { status: number | null; stdout: string; stderr: string; output: Record<string, string>; calls: string };
/** Runs a `shell: bash` step as GitHub does (bash --noprofile --norc -eo pipefail) with `gh` stubbed by fixtures. */
function runBash(script: Step, env: Record<string, string>, fixtures: Record<string, unknown>, cwd?: string): Bash {
  assert.equal(script.shell, 'bash');
  const dir = mkdtempSync(join(tmpdir(), 'workflow-bash-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), GH_STUB, { mode: 0o755 });
  const data = join(dir, 'fixtures');
  mkdirSync(data);
  writeFileSync(join(data, 'empty.json'), '[]');
  writeFileSync(join(data, 'calls.log'), '');
  for (const [name, value] of Object.entries(fixtures)) writeFileSync(join(data, `${name}.json`), JSON.stringify(value));
  writeFileSync(join(dir, 'step.sh'), script.run!);
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], {
    cwd: cwd ?? dir, encoding: 'utf8',
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: dir, GH_FIXTURES: data, RUNNER_TEMP: dir, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(dir, 'summary'), GITHUB_REPOSITORY: 'jayanez/spec-torque', ...env },
  });
  const pairs = readFileSync(output, 'utf8').split('\n').filter(Boolean).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: Object.fromEntries(pairs), calls: readFileSync(join(data, 'calls.log'), 'utf8') };
}
const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

test('every job of the release pipeline has a timeout, except calls of reusable workflows', () => {
  for (const file of pipeline) {
    for (const [id, job] of Object.entries(load(file).jobs)) {
      if (job.uses) assert.match(job.uses, /^\.\/\.github\/workflows\/release-(build|smoke)\.yml$/u, `${file}: ${id}`);
      else assert.ok(Number.isInteger(job['timeout-minutes']) && job['timeout-minutes']! > 0, `${file}: job ${id} has no timeout-minutes`);
    }
  }
});

test('a release dry run starts no job of the release environment and validates every asset', () => {
  assert.equal(release.on.workflow_dispatch.inputs.dry_run.default, true);
  const gate = "github.event_name == 'push' || inputs.dry_run == false";
  const gated = Object.entries(release.jobs).filter(([, job]) => job.environment !== undefined);
  assert.deepEqual(gated.map(([id]) => id).sort(), ['editors', 'mcp-registry', 'npm', 'openvsx']);
  for (const [id, job] of gated) {
    assert.equal(job.environment, 'release', id);
    assert.equal(job.if, gate, `${id} must be skipped by a dry run`);
  }
  // The GitHub release publishes too: it is gated even without an environment.
  assert.equal(release.jobs.github.if, gate);
  for (const id of ['npm', 'editors', 'openvsx']) assert.ok(needs(release.jobs[id]).includes('validate'), `${id} waits for validate`);
  const validate = release.jobs.validate;
  assert.equal(validate.environment, undefined);
  assert.equal(validate.if, undefined);
  assert.match(text(validate), /npm publish "\$tgz" --dry-run/u);
  assert.match(text(validate), /generate-manifest --packagePath/u);
  assert.match(text(validate), /\.\/mcp-publisher validate server\.json/u);
  assert.equal(release.jobs.build.uses, './.github/workflows/release-build.yml');
});

test('the changelog date check accepts a freeze date up to today and nothing later', () => {
  const scripts = [step(release, 'preflight', 'Check the dated CHANGELOG section'), step(tag, 'decide', 'Check the dated CHANGELOG section')];
  assert.equal(scripts[0].run, scripts[1].run, 'release.yml and release-tag.yml share one script');
  const changelog = fixture('CHANGELOG.md', '# Changelog\n\n## 0.6.0 — 2026-12-20\n\n- New.\n\n## 0.5.0 — 2026-12-15\n\n- Old.\n\n## 0.7.0\n\n- Undated.\n');
  const check = (version: string, today: string) => runNode(scripts[0], { VERSION: version, TODAY: today, CHANGELOG: changelog });
  assert.equal(check('0.6.0', '2026-12-20').status, 0, 'dated today');
  assert.equal(check('0.6.0', '2026-12-24').status, 0, 'frozen before today');
  assert.equal(check('0.5.0', '2026-12-24').status, 0, 'any dated section, not only the newest');
  assert.match(check('0.6.0', '2026-12-19').stderr, /after today/u);
  assert.match(check('0.7.0', '2026-12-24').stderr, /no dated 0\.7\.0 section/u);
  assert.match(check('0.6.1', '2026-12-24').stderr, /no dated 0\.6\.1 section/u);
  const dots = fixture('CHANGELOG.md', '# Changelog\n\n## 0x6y0 — 2026-12-20\n');
  assert.match(runNode(scripts[0], { VERSION: '0.6.0', TODAY: '2026-12-24', CHANGELOG: dots }).stderr, /no dated 0\.6\.0 section/u, 'a dot in the version matches only a dot');
});

test('the GitHub release notes are the CHANGELOG section of the version', () => {
  const extract = step(release, 'github', 'Extract the release notes from CHANGELOG.md');
  assert.match(text(release.jobs.github), /--notes-file "\$RUNNER_TEMP\/release-notes\.md"/u);
  const changelog = fixture('CHANGELOG.md', '# Changelog\n\n## 0.6.0 — 2026-12-20\n\nIntro.\n\n### Added\n\n- New.\n\n## 0.5.0 — 2026-12-15\n\n- Old.\n');
  const notes = join(mkdtempSync(join(tmpdir(), 'notes-')), 'notes.md');
  const result = runNode(extract, { VERSION: '0.6.0', CHANGELOG: changelog, NOTES: notes });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(notes, 'utf8'), 'Intro.\n\n### Added\n\n- New.\n');
  const last = runNode(extract, { VERSION: '0.5.0', CHANGELOG: changelog, NOTES: notes });
  assert.equal(last.status, 0, last.stderr);
  assert.equal(readFileSync(notes, 'utf8'), '- Old.\n');
  assert.match(runNode(extract, { VERSION: '0.4.0', CHANGELOG: changelog, NOTES: notes }).stderr, /no dated 0\.4\.0 section/u);
});

test('a release candidate checks its branch first, builds twice, compares, plans and dispatches qualification without an environment', () => {
  assert.deepEqual(candidate.on.push.branches, ['release/**']);
  assert.ok('workflow_dispatch' in candidate.on);
  for (const [id, job] of Object.entries(candidate.jobs)) assert.equal(job.environment, undefined, id);
  const builds = [candidate.jobs['build-a'], candidate.jobs['build-b']];
  for (const build of builds) {
    assert.equal(build.uses, './.github/workflows/release-build.yml');
    assert.deepEqual(needs(build), ['branch'], 'the 45-minute builds wait for the branch check');
  }
  assert.notEqual(builds[0].with!.artifact, builds[1].with!.artifact);
  const compare = candidate.jobs.compare;
  assert.deepEqual(needs(compare).sort(), ['branch', 'build-a', 'build-b']);
  assert.equal(compare.permissions?.actions, 'write');
  assert.equal(compare.permissions?.issues, 'write');
  const commands = text(compare);
  for (const pattern of [
    /diff -u candidate-a\/SHA256SUMS candidate-b\/SHA256SUMS/u,
    /gh release download "\$tag"/u,
    /npm run --silent release:delta -- base candidate-a --allow-runtime/u,
    /npm run --silent release:readiness -- --json/u,
    /npm run --silent release:qualification-plan -- "\$BASE" --json/u,
    /gh workflow run "\$workflow" --repo "\$GITHUB_REPOSITORY" --ref "\$GITHUB_REF_NAME"/u,
    /gh issue comment "\$issue"/u,
    /- \[ \] \$\{row\.id\} — \$\{row\.title\}/u,
    /plan\.unmatched/u,
  ]) assert.match(commands, pattern);
  const upload = compare.steps!.find(s => s.uses?.startsWith('actions/upload-artifact@'))!;
  assert.equal(upload.with!.name, 'qualification-plan', 'release-tag.yml reads the plan from this artifact');
  // A failed build is reported too: the report is its own job after every other one.
  const report = candidate.jobs['report-failure'];
  assert.deepEqual(needs(report).sort(), ['branch', 'build-a', 'build-b', 'compare']);
  assert.match(report.if!, /^failure\(\) && /u);
  assert.match(text(report), /gh issue comment "\$issue"/u);
});

test('a release candidate refuses any branch but release/v<package.json version>', { skip: process.platform === 'win32' }, () => {
  const check = step(candidate, 'branch', 'Require the branch release/v<package.json version>');
  const cwd = mkdtempSync(join(tmpdir(), 'candidate-branch-'));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ version: '0.6.0' }));
  const run = (type: string, name: string) => runBash(check, { GITHUB_REF_TYPE: type, GITHUB_REF_NAME: name }, {}, cwd);
  const ok = run('branch', 'release/v0.6.0');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.output.version, '0.6.0');
  assert.match(run('branch', 'release/v0.5.9').stderr, /qualifies release\/v0\.6\.0/u);
  assert.equal(run('branch', 'develop').status, 1);
  assert.equal(run('tag', 'release/v0.6.0').status, 1);
});

test('the release tag is created only for a qualified release merge, with a scoped App token behind an environment', () => {
  assert.deepEqual(tag.on.push.branches, ['main']);
  assert.equal(tag.on.workflow_dispatch.inputs.dry_run.default, true);
  assert.equal(tag.on.workflow_dispatch.inputs.sha.default, '');
  assert.equal(tag.env!.SHA, '${{ inputs.sha || github.sha }}');
  const decide = tag.jobs.decide;
  assert.equal(decide.environment, undefined, 'deciding needs no secret');
  const commands = text(decide);
  assert.match(commands, /repos\/\$GITHUB_REPOSITORY\/commits\/\$SHA\/pulls/u);
  assert.match(commands, /\.head\.repo\.full_name == env\.GITHUB_REPOSITORY/u);
  assert.match(commands, /--workflow release-candidate\.yml --branch "\$branch" \\\s+--limit 1 --json databaseId,headSha,status,conclusion/u);
  assert.doesNotMatch(commands, /--status success/u, 'the newest run decides, not the newest successful one');
  assert.match(commands, /--name qualification-plan/u);
  const job = tag.jobs.tag;
  assert.deepEqual(needs(job), ['decide']);
  assert.equal(job.environment, 'release-automation');
  const push = step(tag, 'tag', 'Create and push the tag');
  assert.match(push.run!, /user\.name=jayanez -c user\.email=7823750\+jayanez@users\.noreply\.github\.com/u);
  assert.match(push.run!, /tag -a "v\$VERSION" "\$SHA"/u);
  assert.match(push.run!, /x-access-token:\$APP_TOKEN@github\.com/u);
  assert.match(job.if!, /!inputs\.dry_run/u);
  const report = tag.jobs.report;
  assert.match(report.if!, /^always\(\) && /u);
  assert.match(text(report), /Refused to tag/u);
  assert.match(text(report), /gh issue comment "\$issue"/u);
});

test('the release tag decision runs on the real step scripts', { skip: process.platform === 'win32' }, () => {
  const repo = mkdtempSync(join(tmpdir(), 'release-tag-repo-'));
  git(repo, 'init', '-q');
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ version: '0.6.0' }));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'release');
  const merge = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'update-ref', 'refs/remotes/origin/main', merge);
  const sameTree = git(repo, 'commit-tree', `${merge}^{tree}`, '-p', merge, '-m', 'candidate');
  writeFileSync(join(repo, 'extra'), 'x');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'other');
  const otherTree = git(repo, 'rev-parse', 'HEAD');
  const pr = (owner: string) => [{ merged_at: '2026-12-20T00:00:00Z', merge_commit_sha: merge, base: { ref: 'main' }, head: { ref: 'release/v0.6.0', repo: { full_name: `${owner}/spec-torque` } } }];

  const mergeStep = step(tag, 'decide', 'Is this the merge of the release PR?');
  const decide = (owner: string, tags: unknown[] = []) => runBash(mergeStep, { SHA: merge }, { pulls: pr(owner), tags }, repo);
  const yes = decide('jayanez');
  assert.equal(yes.status, 0, yes.stderr);
  assert.deepEqual([yes.output.create, yes.output.version], ['true', '0.6.0']);
  const fork = decide('someone');
  assert.equal(fork.status, 0, fork.stderr);
  assert.equal(fork.output.create, 'false', 'a fork branch named release/v0.6.0 is not a release merge');
  assert.equal(decide('jayanez', [{ ref: 'refs/tags/v0.6.0' }]).output.create, 'false', 'an existing tag is not recreated');

  const gate = step(tag, 'decide', 'Require a qualified candidate with the same tree');
  const run = (candidate: Record<string, unknown>, qualify: Record<string, unknown> = { headSha: candidate.headSha, conclusion: 'success', url: 'u' }) =>
    runBash(gate, { SHA: merge, VERSION: '0.6.0', WAIT_ATTEMPTS: '1', WAIT_SECONDS: '0' }, {
      'runs-release-candidate.yml': [{ databaseId: 7, status: 'completed', ...candidate }],
      plan: { workflows: ['qualify-pi.yml'] },
      'runs-qualify-pi.yml': [qualify],
    }, repo);
  const ok = run({ headSha: sameTree, conclusion: 'success' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.calls, /run list --repo jayanez\/spec-torque --workflow qualify-pi\.yml --branch release\/v0\.6\.0 --status completed/u);
  const refusals: Array<[Bash, RegExp]> = [
    [run({ headSha: sameTree, conclusion: 'failure' }), /newest release-candidate\.yml run on release\/v0\.6\.0 \(7, [0-9a-f]+\) concluded failure/u],
    [run({ headSha: otherTree, conclusion: 'success' }), /^Merge tree [0-9a-f]+ differs/u],
    [run({ headSha: sameTree, conclusion: 'success' }, { headSha: sameTree, conclusion: 'failure', url: 'u' }), /newest completed qualify-pi\.yml run on release\/v0\.6\.0 concluded failure/u],
    [run({ headSha: sameTree, conclusion: 'success' }, { headSha: otherTree, conclusion: 'success', url: 'u' }), /qualify-pi\.yml run on release\/v0\.6\.0 qualified [0-9a-f]+, not the candidate/u],
    [run({ headSha: sameTree, status: 'in_progress', conclusion: '' }), /still in_progress after 0 min/u],
  ];
  for (const [result, reason] of refusals) {
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.output.reason, reason);
  }
});

test('post-release follows every tag run of release, forward-ports idempotently and confirms default installs', () => {
  assert.deepEqual(post.on.workflow_run, { workflows: ['release'], types: ['completed'] });
  assert.deepEqual(post.on.pull_request, { types: ['closed'], branches: ['develop'] });
  assert.deepEqual(Object.keys(post.on.workflow_dispatch.inputs).sort(), ['directories_only', 'directories_skip_claude', 'verify_only', 'version']);
  const gate = post.jobs.resolve.if!;
  assert.match(gate, /github\.event\.workflow_run\.conclusion == 'success' \|\| github\.event\.workflow_run\.conclusion == 'failure'/u);
  assert.match(gate, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/u);
  assert.match(gate, /startsWith\(github\.event\.workflow_run\.head_branch, 'v'\)/u);
  assert.match(gate, /github\.event\.pull_request\.merged/u);
  assert.match(text(post.jobs.verify), /npm run release:verify-published -- "\$VERSION" --write-measurements/u);
  assert.match(text(post.jobs.verify), /channels-sweep\.mts --expected-version "\$VERSION"/u);
  assert.equal(post.jobs.smoke.uses, './.github/workflows/release-smoke.yml');
  assert.equal(post.jobs.smoke.if, "needs.resolve.outputs.directories_only != 'true'");
  assert.match(post.jobs.verify.if!, /needs\.resolve\.outputs\.directories_only != 'true'/u);
  const forward = post.jobs['forward-port'];
  assert.deepEqual(needs(forward), ['resolve', 'verify', 'smoke', 'directories']);
  assert.match(forward.if!, /^!cancelled\(\) && needs\.verify\.result == 'success' && needs\.smoke\.result == 'success' &&/u, 'a failed directories job does not stop the forward-port');
  for (const condition of ["needs.resolve.outputs.mode == 'release'", "needs.resolve.outputs.verify_only != 'true'", "needs.resolve.outputs.directories_only != 'true'"]) assert.ok(forward.if!.includes(condition), `no forward-port without ${condition}`);
  assert.match(text(forward), /directories\/observations\.patch/u, 'the forward-port commits the observation rows');
  assert.match(text(forward), /git apply --3way "\$observations"/u);
  assert.match(text(forward), /git apply --check --reverse "\$observations"/u, 'rows already on a reused branch are not applied twice');
  assert.match(text(forward), /node scripts\/release\/directory-artifacts\.mjs "\$VERSION" --observations-present/u, 'the idempotence check runs in the tested script');
  assert.doesNotMatch(text(forward), /cut -d/u);
  assert.ok(forward.steps!.some(s => s.run === 'npm ci --ignore-scripts'), 'the script needs its dependencies');
  assert.equal(forward.environment, 'release-automation');
  assert.equal(forward.env!.MAIN_SHA, '${{ needs.verify.outputs.main_sha }}');
  assert.equal(forward.steps!.find(s => s.uses?.startsWith('actions/checkout@'))!.with!.ref, '${{ needs.verify.outputs.main_sha }}');
  assert.match(text(forward), /git merge-base --is-ancestor "\$MAIN_SHA" origin\/develop/u);
  assert.match(text(forward), /gh pr merge "\$pr" --repo "\$GITHUB_REPOSITORY" --auto --merge --match-head-commit "\$head"/u);
  assert.match(text(forward), /gh pr list --repo "\$GITHUB_REPOSITORY" --head "\$BRANCH" --base develop --state open/u);
  assert.match(String(forward.env?.BRANCH), /^chore\/forward-port-/u);
  const defaults = post.jobs['default-installs'];
  assert.deepEqual(needs(defaults), ['resolve', 'forward-port']);
  assert.match(defaults.if!, /needs\.forward-port\.outputs\.merged == 'true' \|\| needs\.resolve\.outputs\.mode == 'forward-port-merged'/u);
  assert.deepEqual(JSON.parse(String(defaults.with!.clients)), ['claude', 'codex']);
  assert.equal(defaults.with!.marketplace_ref, undefined, 'the default installs read the default branch');
});

test('post-release prepares the directory artifacts in a least-privilege job that pushes through the release App token', () => {
  const job = post.jobs.directories;
  assert.deepEqual(needs(job), ['resolve', 'verify']);
  assert.equal(job.environment, 'release-automation');
  assert.deepEqual(job.permissions, { contents: 'read', issues: 'write' });
  for (const condition of ["needs.resolve.outputs.mode == 'release'", "needs.resolve.outputs.verify_only != 'true'", "needs.verify.result == 'success'", "needs.resolve.outputs.directories_only == 'true'"]) assert.ok(job.if!.includes(condition), condition);
  assert.match(job.if!, /^!cancelled\(\) && /u, 'a cancelled run starts no push');
  assert.doesNotMatch(job.if!, /always\(\)/u);
  const steps = job.steps!;
  assert.equal(steps.findIndex(s => s.uses?.startsWith('actions/create-github-app-token@')) + 1, steps.findIndex(s => s.name === 'Prepare, verify and push the directory artifacts'), 'the App token is minted right before the step that uses it');
  const app = job.steps!.find(s => s.uses?.startsWith('actions/create-github-app-token@'))!;
  assert.deepEqual(Object.keys(app.with!).filter(key => key.startsWith('permission-')), ['permission-contents']);
  const checkout = job.steps!.find(s => s.uses?.startsWith('actions/checkout@'))!;
  assert.equal(checkout.with!.ref, 'refs/tags/v${{ needs.resolve.outputs.version }}', 'the verifiers need the checkout of the release tag');
  assert.equal(checkout.with!['persist-credentials'], false);
  assert.ok(job.steps!.some(s => s.uses === './.github/actions/install-claude-code'));
  const prepare = step(post, 'directories', 'Prepare, verify and push the directory artifacts');
  assert.match(prepare.run!, /add-mask::\$APP_TOKEN/u);
  assert.match(prepare.run!, /DIRECTORY_PUSH_URL="https:\/\/x-access-token:\$\{APP_TOKEN\}@github\.com\/\$\{GITHUB_REPOSITORY\}\.git"/u);
  assert.match(prepare.run!, /release:directory-artifacts -- "\$VERSION" "\$\{args\[@\]\}"/u);
  assert.match(prepare.run!, /args=\(--push --json --write-observations\)/u);
  assert.match(prepare.run!, /--only openai/u);
  assert.equal(prepare.env!.APP_TOKEN, '${{ steps.app.outputs.token }}');
  assert.equal(job.env!.SKIP_CLAUDE, '${{ needs.resolve.outputs.skip_claude }}');
  const issue = step(post, 'directories', 'Open or reuse the issue directories v<version>');
  assert.equal(issue.env!.GH_TOKEN, '${{ github.token }}', 'the issue uses GITHUB_TOKEN, never the App token');
  assert.match(issue.run!, /select\(\.title == \$title\)/u);
  assert.match(issue.run!, /--label directories --state all --search "\\"\$title\\" in:title"/u);
  assert.doesNotMatch(issue.run!, /--limit/u);
  assert.equal(JSON.stringify(job).split('steps.app.outputs.token').length - 1, 1, 'the App token reaches one step only');
  const upload = job.steps!.at(-1)!;
  assert.match(upload.uses!, /^actions\/upload-artifact@/u);
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with!.name, 'post-release-directories');
  assert.deepEqual(needs(post.jobs.report), ['resolve', 'verify', 'smoke', 'directories', 'forward-port', 'default-installs']);
});

test('post-release dispatch input directories_only skips the sweep, smoke, forward-port and default installs', { skip: process.platform === 'win32' }, () => {
  const resolveStep = step(post, 'resolve', 'Resolve the version and the mode');
  const resolve = (env: Record<string, string>) => runBash(resolveStep, { EVENT: 'workflow_dispatch', INPUT_VERSION: '0.5.2', VERIFY_ONLY: 'false', DIRECTORIES_ONLY: 'false', SKIP_CLAUDE: 'false', ...env }, {});
  const only = resolve({ DIRECTORIES_ONLY: 'true', SKIP_CLAUDE: 'true' });
  assert.deepEqual([only.output.mode, only.output.directories_only, only.output.skip_claude], ['release', 'true', 'true']);
  assert.equal(resolve({ DIRECTORIES_ONLY: 'true', VERIFY_ONLY: 'true' }).status, 1, 'verify_only excludes directories_only');
  assert.equal(resolve({ SKIP_CLAUDE: 'true' }).status, 1, 'skip_claude needs directories_only');
  assert.equal(resolve({}).output.directories_only, 'false');
  const old = resolve({ DIRECTORIES_ONLY: 'true', INPUT_VERSION: '0.5.1' });
  assert.equal(old.status, 1, 'the tag v0.5.1 predates the directories tooling');
  assert.match(old.stderr, /directories_only needs a version from 0\.5\.2 on/u);
  assert.equal(resolve({ DIRECTORIES_ONLY: 'true', INPUT_VERSION: '0.10.0' }).status, 0, 'versions compare numerically');
  assert.equal(resolve({ INPUT_VERSION: '0.5.1' }).status, 0, 'a full run of an older version is not restricted');
  assert.match(post.jobs['default-installs'].if!, /needs\.forward-port\.outputs\.merged == 'true'/u, 'a skipped forward-port never merges');
});

test('post-release resolves its mode and reports a failed release, a waiting forward-port and its merge', { skip: process.platform === 'win32' }, () => {
  const resolveStep = step(post, 'resolve', 'Resolve the version and the mode');
  const resolve = (env: Record<string, string>) => runBash(resolveStep, { VERIFY_ONLY: 'false', DIRECTORIES_ONLY: 'false', SKIP_CLAUDE: 'false', ...env }, {});
  assert.equal(resolve({ EVENT: 'workflow_run', HEAD_BRANCH: 'v0.6.0', RELEASE_CONCLUSION: 'failure' }).output.mode, 'release-failed');
  assert.equal(resolve({ EVENT: 'workflow_run', HEAD_BRANCH: 'v0.6.0', RELEASE_CONCLUSION: 'success' }).output.mode, 'release');
  const merged = resolve({ EVENT: 'pull_request', PR_HEAD: 'chore/forward-port-0.6.0' });
  assert.deepEqual([merged.output.mode, merged.output.version], ['forward-port-merged', '0.6.0']);
  assert.equal(resolve({ EVENT: 'pull_request', PR_HEAD: 'chore/forward-port-x' }).status, 1);

  const reportStep = step(post, 'report', 'Comment the evidence and close or block the tracking issue');
  assert.match(post.jobs.report.if!, /^always\(\) && /u);
  const report = (env: Record<string, string>) => runBash(reportStep, { VERSION: '0.6.0', VERIFY_ONLY: 'false', DIRECTORIES_ONLY: 'false', DIRECTORIES: 'success', DIRECTORIES_ISSUE: 'https://issue/7', RUN_URL: 'run', ...env }, {
    issues: [{ number: 12, title: 'release: v0.6.0' }],
    'run-view': { jobs: [{ name: 'openvsx', conclusion: 'failure' }, { name: 'npm', conclusion: 'success' }] },
  });
  const failed = report({ MODE: 'release-failed', RELEASE_RUN_ID: '5', RELEASE_RUN_URL: 'release-run', VERIFY: 'failure', SMOKE: 'skipped', FORWARD_PORT: 'skipped', DEFAULT_INSTALLS: 'skipped' });
  assert.equal(failed.status, 1);
  assert.match(failed.calls, /issue comment 12 .*failed: openvsx \(failure\)/su);
  assert.match(failed.calls, /issue edit 12 --repo jayanez\/spec-torque --add-label release-blocked/u);
  assert.doesNotMatch(failed.calls, /issue close/u);
  const waiting = report({ MODE: 'release', VERIFY: 'success', SMOKE: 'success', FORWARD_PORT: 'success', MERGED: 'false', PR: 'https://pr/9', DEFAULT_INSTALLS: 'skipped' });
  assert.equal(waiting.status, 0, waiting.stderr);
  assert.match(waiting.calls, /waiting for review\/merge of https:\/\/pr\/9/u);
  assert.doesNotMatch(waiting.calls, /issue close|release-blocked/u);
  const noDirectories = report({ MODE: 'release', VERIFY: 'success', SMOKE: 'success', FORWARD_PORT: 'success', MERGED: 'true', DEFAULT_INSTALLS: 'success', DIRECTORIES: 'failure', DIRECTORIES_ISSUE: '' });
  assert.equal(noDirectories.status, 1, 'a failed directories job blocks the tracking issue');
  assert.match(noDirectories.calls, /Directory artifacts \(Anthropic ref, OpenAI ZIP\) \| failure/u);
  assert.match(noDirectories.calls, /--add-label release-blocked/u);
  assert.doesNotMatch(noDirectories.calls, /issue close/u);
  const linked = report({ MODE: 'release', VERIFY: 'success', SMOKE: 'success', FORWARD_PORT: 'success', MERGED: 'true', DEFAULT_INSTALLS: 'success' });
  assert.match(linked.calls, /Directory artifacts \(Anthropic ref, OpenAI ZIP\) \| success \(https:\/\/issue\/7\)/u);
  const backfill = report({ MODE: 'release', DIRECTORIES_ONLY: 'true', VERIFY: 'skipped', SMOKE: 'skipped', FORWARD_PORT: 'skipped', DEFAULT_INSTALLS: 'skipped' });
  assert.equal(backfill.status, 0, backfill.stderr);
  assert.match(backfill.calls, /post-release-directories/u);
  assert.doesNotMatch(backfill.calls, /issue close|release-blocked|Forward-port/u, 'a backfill never closes the release issue');
  assert.match(backfill.calls, /issue comment https:\/\/issue\/7 /u, 'the evidence goes to the directories issue');
  assert.doesNotMatch(backfill.calls, /issue comment 12/u);
  const closedRelease = (env: Record<string, string>) => report({ MODE: 'release', DIRECTORIES_ONLY: 'true', VERIFY: 'skipped', SMOKE: 'skipped', FORWARD_PORT: 'skipped', DEFAULT_INSTALLS: 'skipped', ...env });
  const noIssues = runBash(reportStep, { VERSION: '0.6.0', VERIFY_ONLY: 'false', DIRECTORIES_ONLY: 'true', MODE: 'release', DIRECTORIES: 'success', DIRECTORIES_ISSUE: '', RUN_URL: 'run' }, {});
  assert.equal(noIssues.status, 0, 'a missing or closed release issue and no directories issue do not fail a rerun');
  assert.doesNotMatch(noIssues.calls, /issue (comment|edit|close)/u);
  const red = closedRelease({ DIRECTORIES: 'failure' });
  assert.equal(red.status, 1, 'a failed directories job keeps the run red');
  assert.doesNotMatch(red.calls, /release-blocked|issue edit|issue close|issue comment 12/u, 'the release issue is never labelled by a rerun');
  const directoriesIssue = { 'issues-directories': [{ title: 'directories: v0.6.0', url: 'https://issue/7' }] };
  const merge = (env: Record<string, string>, fixtures: Record<string, unknown>) => runBash(reportStep, { VERSION: '0.6.0', VERIFY_ONLY: 'false', DIRECTORIES_ONLY: 'false', MODE: 'forward-port-merged', DEFAULT_INSTALLS: 'success', RUN_URL: 'run', ...env }, fixtures);
  const done = merge({}, { issues: [{ number: 12, title: 'release: v0.6.0', labels: [] }], ...directoriesIssue });
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.calls, /issue close 12/u);
  assert.match(done.calls, /--search "directories: v0\.6\.0" in:title/u, 'the lookup searches by title, with no 200 limit');
  const missing = merge({}, { issues: [{ number: 12, title: 'release: v0.6.0', labels: [] }] });
  assert.equal(missing.status, 1, 'no directories issue: the release issue is not closed');
  assert.match(missing.calls, /Directories issue .* missing/u);
  assert.match(missing.calls, /--add-label release-blocked/u);
  assert.doesNotMatch(missing.calls, /issue close/u);
  const labelled = merge({}, { issues: [{ number: 12, title: 'release: v0.6.0', labels: [{ name: 'release-blocked' }] }], ...directoriesIssue });
  assert.equal(labelled.status, 1, 'an issue blocked by an earlier run stays open');
  assert.doesNotMatch(labelled.calls, /issue close/u);
  const lookalike = merge({}, { issues: [{ number: 12, title: 'release: v0.6.0', labels: [] }], 'issues-directories': [{ title: 'directories: v0.6.01', url: 'https://issue/8' }] });
  assert.equal(lookalike.status, 1, 'only the exact title counts');
  const passed = report({ MODE: 'release', VERIFY: 'success', SMOKE: 'success', FORWARD_PORT: 'success', MERGED: 'true', DEFAULT_INSTALLS: 'success' });
  assert.match(passed.calls, /issue close 12/u);
});

test('the public install smoke uses the clients pinned by the qualification workflows', () => {
  const routes = load('qualify-mcp-routes.yml').env!;
  for (const key of ['OPENCODE_VERSION', 'CODEX_VERSION']) assert.equal(smoke.env![key], routes[key], key);
  const vscode = /inputs\.vscode \|\| '(\d+\.\d+\.\d+)'/u.exec(readFileSync(join(directory, 'qualify-vscode.yml'), 'utf8'))?.[1];
  assert.equal(smoke.env!.VSCODE_VERSION, vscode);
  const commands = text(smoke.jobs.install);
  for (const pattern of [
    /npx -y "spectorque@\$VERSION"/u,
    /names\.length !== 8/u,
    /CLAUDE_CONFIG_DIR=/u, /plugin marketplace add "\$source"/u, /plugin install spectorque@spectorque/u,
    /CODEX_HOME=/u, /plugin add spectorque@spectorque --json/u,
    /XDG_CONFIG_HOME=.*XDG_DATA_HOME=/su, /plugin add "opencode-spectorque@\$VERSION"/u,
    /--install-extension "jayanez\.spectorque@\$VERSION"/u, /--user-data-dir/u,
  ]) assert.match(commands, pattern);
});

test('Claude Code is pinned once, in the composite action every workflow installs it through', () => {
  const action = parse(readFileSync(resolve(import.meta.dirname, '../.github/actions/install-claude-code/action.yml'), 'utf8')) as { inputs: Record<string, { default: string }>; runs: { using: string; steps: Step[] } };
  assert.equal(action.runs.using, 'composite');
  const pin = action.inputs.version.default;
  assert.match(pin, /^\d+\.\d+\.\d+$/u);
  assert.match(action.runs.steps[0].run!, /npm pack --quiet --ignore-scripts .*@anthropic-ai\/claude-code-\$CLAUDE_VARIANT@\$CLAUDE_VERSION/u);
  assert.match(action.runs.steps[0].run!, /\$GITHUB_PATH/u);
  const users: string[] = [];
  for (const file of readdirSync(directory).filter(name => name.endsWith('.yml'))) {
    const source = readFileSync(join(directory, file), 'utf8');
    assert.doesNotMatch(source, /@anthropic-ai\/claude-code/u, `${file} must install Claude Code through the action`);
    assert.doesNotMatch(source, /CLAUDE_VERSION:\s*\d/u, `${file} has its own Claude Code pin`);
    assert.ok(!source.includes(pin), `${file} repeats the pin ${pin}`);
    if (source.includes('./.github/actions/install-claude-code')) users.push(file);
  }
  assert.deepEqual(users, ['post-release.yml', 'qualify-claude.yml', 'qualify-mcp-routes.yml', 'release-smoke.yml']);
});

test('cancelled release-path runs of checks and every qualify-* workflow are rerun up to the third attempt', () => {
  const qualify = readdirSync(directory).filter(file => /^qualify-.+\.yml$/u.test(file)).map(file => load(file).name);
  assert.deepEqual([...rerun.on.workflow_run.workflows].sort(), ['checks', ...qualify].sort());
  assert.equal(load('check.yml').name, 'checks');
  const { rerun: again, exhausted } = rerun.jobs;
  for (const job of [again, exhausted]) {
    for (const pattern of [
      /conclusion == 'cancelled'/u, /'release\/'/u, /head_branch == 'main'/u, /'chore\/forward-port-'/u,
      /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/u,
      /github\.event\.workflow_run\.event != 'pull_request'/u,
    ]) assert.match(job.if!, pattern);
  }
  assert.match(again.if!, /run_attempt < 3$/u);
  assert.match(exhausted.if!, /run_attempt >= 3$/u);
  assert.equal(again.environment, 'release-automation');
  assert.equal(exhausted.environment, undefined);
  const [app, rerunStep] = again.steps!;
  assert.match(app.uses!, /^actions\/create-github-app-token@/u);
  assert.equal(rerunStep.env?.GH_TOKEN, '${{ steps.app.outputs.token }}', 'a GITHUB_TOKEN rerun might not emit workflow_run');
  assert.match(rerunStep.run!, /gh run rerun "\$RUN_ID" --repo "\$GITHUB_REPOSITORY" --failed/u);
  const report = text(exhausted);
  assert.match(report, /\^\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$/u);
  assert.match(report, /jq -r --arg title "release: v\$version"/u);
  assert.match(report, /gh issue comment "\$issue"/u);
});

test('every job that mints the release App token runs in release-automation with explicit permissions', () => {
  const expected: Record<string, string[]> = {
    'release-tag.yml/tag': ['permission-contents'],
    'post-release.yml/directories': ['permission-contents'],
    'post-release.yml/forward-port': ['permission-contents', 'permission-pull-requests', 'permission-workflows'],
    'ci-rerun-cancelled.yml/rerun': ['permission-actions', 'permission-issues'],
  };
  const found: Record<string, string[]> = {};
  for (const file of pipeline) {
    for (const [id, job] of Object.entries(load(file).jobs)) {
      const app = job.steps?.find(s => s.uses?.startsWith('actions/create-github-app-token@'));
      if (!app) continue;
      assert.equal(job.environment, 'release-automation', `${file}: ${id}`);
      for (const [key, value] of Object.entries(app.with!)) if (key.startsWith('permission-')) assert.equal(value, 'write', `${file}: ${id} ${key}`);
      found[`${file}/${id}`] = Object.keys(app.with!).filter(key => key.startsWith('permission-')).sort();
    }
  }
  assert.deepEqual(found, expected);
});

test('every action of the release pipeline and the checks is pinned to a commit with its version', () => {
  for (const file of [...pipeline, 'check.yml', 'deploy-remote-mcp.yml']) {
    for (const [, action] of readFileSync(join(directory, file), 'utf8').matchAll(/^\s*(?:-\s+)?uses:\s*(.+)$/gmu)) {
      if (action.startsWith('./.github/workflows/') || action.startsWith('./.github/actions/')) continue;
      assert.match(action, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+(\.\d+){0,2}$/u, `${file}: ${action}`);
    }
  }
});

test('listing reminders find the +7 and +30 day measurements due, only for listings that name a release', () => {
  assert.ok(reminders.on.schedule[0].cron);
  const find = step(reminders, 'remind', 'Find the measurements due today');
  const doc = fixture('listing.md', [
    '# Listing', '', '| Surface | Listing/version | Published at (local time and UTC) | Publication observation | +7 days | +30 days |',
    '|---|---|---|---|---|---|',
    '| GitHub About | Topics; software release remains 0.3.2 | 2026-12-05 | Captured | 2026-12-12 00:02:22 CET | 2027-01-04 00:02:22 CET |',
    '| npm packages | 0.5.0: `spectorque` | 2026-12-15 | Pending | 2026-12-22 | 2027-01-14 |',
    '| Codex repository catalog | 0.5.0 (`main` at `b7442c3`) | 2026-12-15 | Pending | 2026-12-22 | 2027-01-14 |',
    '| Open VSX | `jayanez/spectorque` 0.5.0 | 2026-12-15 | Pending | 2026-12-22 | 2027-01-14 |',
    '| ThinkRail gallery | Pending | Pending | Pending | Pending | Pending |', '', '| Query | Position |', '|---|---|', '| `SpecTorque` | 2026-12-22 |',
  ].join('\n'));
  const due = (today: string) => {
    const out = join(mkdtempSync(join(tmpdir(), 'due-')), 'due.json');
    const result = runNode(find, { DOC: doc, DUE: out, TODAY: today });
    assert.equal(result.status, 0, result.stderr);
    return { due: JSON.parse(readFileSync(out, 'utf8')), stdout: result.stdout };
  };
  const week = [{ title: 'listing measurements +7d v0.5.0', kind: '+7d', version: '0.5.0', surfaces: ['npm packages', 'Codex repository catalog', 'Open VSX'] }];
  assert.deepEqual(due('2026-12-22').due, week);
  const about = due('2027-01-04');
  assert.deepEqual(about.due, [], 'a listing cell that is not about a release names no version');
  assert.match(about.stdout, /::warning::GitHub About is due \+30d but its listing cell names no release version/u);
  assert.deepEqual(due('2026-12-28').due, week, 'a skipped scheduled run is caught up within the week');
  assert.deepEqual(due('2026-12-29').due, []);
  assert.deepEqual(due('2026-12-21').due, [], 'never before the date');
  const open = step(reminders, 'remind', 'Open the reminder issues').run!;
  assert.match(open, /--state all/u);
  assert.match(open, /grep -qxF -- "\$title"/u);
  assert.match(open, /gh issue create/u);
});

test('a failing readiness check is recorded, so the summary and the failure step still run', { skip: process.platform === 'win32' }, () => {
  const readiness = step(candidate, 'compare', 'Release readiness');
  assert.equal(readiness.shell, 'bash');
  const dir = mkdtempSync(join(tmpdir(), 'readiness-'));
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\necho \'{"ready":false}\'\nexit 1\n', { mode: 0o755 });
  writeFileSync(join(dir, 'step.sh'), readiness.run!);
  const output = join(dir, 'output');
  // GitHub runs `shell: bash` as bash --noprofile --norc -eo pipefail {0}.
  const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], {
    env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GITHUB_OUTPUT: output }, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(output, 'utf8'), 'status=1\n');
  assert.equal(step(candidate, 'compare', 'Fail when the candidate is not ready').if, "steps.readiness.outputs.status != '0'");
});

test('the hosted MCP deploy is manual, from an existing tag only, in its own environment and with read-only permissions', () => {
  assert.deepEqual(Object.keys(deploy.on), ['workflow_dispatch']);
  assert.equal(deploy.on.workflow_dispatch.inputs.tag.required, true);
  assert.deepEqual(deploy.permissions, { contents: 'read' });
  const job = deploy.jobs.deploy;
  assert.equal(job.environment, 'remote-mcp');
  assert.deepEqual(job.permissions, { contents: 'read' });
  assert.ok(Number.isInteger(job['timeout-minutes']) && job['timeout-minutes']! > 0);
  const source = readFileSync(join(directory, 'deploy-remote-mcp.yml'), 'utf8');
  // The tag is checked as v* (a tag ref that does not exist fails the checkout), passed through the environment (never interpolated into a script), and checked out as a tag ref.
  assert.match(step(deploy, 'deploy', 'Check the tag name (the checkout below fails when the tag does not exist)').run!, /\^v\[0-9\]\+/u);
  for (const s of job.steps!) assert.doesNotMatch(s.run ?? '', /\$\{\{\s*inputs\./u, `${s.name ?? s.run}: input interpolated into a script`);
  const checkout = job.steps!.find(s => s.uses?.startsWith('actions/checkout@'))!;
  assert.equal(checkout.with!.ref, 'refs/tags/${{ inputs.tag }}');
  assert.equal(checkout.with!['persist-credentials'], false);
  const runs = job.steps!.map(s => s.run ?? '');
  assert.match(step(deploy, 'deploy', 'Check the tag is on main').run!, /merge-base --is-ancestor HEAD origin\/main/u);
  assert.equal(checkout.with!['fetch-depth'], 0);
  assert.ok(!job.steps!.some(s => s.with?.cache), 'no dependency cache in a job that holds secrets');
  assert.ok(runs.indexOf('npm ci --ignore-scripts') > job.steps!.findIndex(s => s.name === 'Check the tag is on main'));
  assert.ok(runs.includes('npm ci --ignore-scripts'));
  assert.ok(runs.includes('npm run build:remote'));
  // The wrangler version is the one the config and the design note name; the secrets reach only the deploy step.
  const pinned = readFileSync(resolve(import.meta.dirname, '../integrations/remote/wrangler.toml'), 'utf8').match(/wrangler@(\d+\.\d+\.\d+)/u)![1];
  assert.equal(String(job.env!.WRANGLER_VERSION), pinned);
  const deployStep = step(deploy, 'deploy', 'Deploy the Worker');
  assert.match(deployStep.run!, /wrangler@\$WRANGLER_VERSION" deploy --config integrations\/remote\/wrangler\.toml/u);
  assert.deepEqual(deployStep.env, { CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}', CLOUDFLARE_ACCOUNT_ID: '${{ secrets.CLOUDFLARE_ACCOUNT_ID }}' });
  assert.doesNotMatch(source, /echo[^\n]*(TOKEN|secrets)/u);
  const record = step(deploy, 'deploy', 'Record the deployment').run!;
  for (const needle of ['$TAG', 'git rev-parse HEAD', '$WRANGLER_VERSION', 'GITHUB_STEP_SUMMARY']) assert.ok(record.includes(needle), needle);
});
