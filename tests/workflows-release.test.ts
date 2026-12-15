import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

// Invariants of the unattended release pipeline (.github/workflows/release*.yml, post-release.yml,
// ci-rerun-cancelled.yml, listing-reminders.yml). The inline Node scripts of the workflows are run here
// against fixtures, so the CHANGELOG and listing-table parsing is tested as shipped.

type Step = { name?: string; uses?: string; run?: string; shell?: string; if?: string; with?: Record<string, unknown>; env?: Record<string, unknown> };
type Job = { uses?: string; if?: string; env?: Record<string, unknown>; needs?: string | string[]; environment?: unknown; permissions?: Record<string, string>; steps?: Step[]; with?: Record<string, unknown>; 'timeout-minutes'?: number };
type Workflow = { name: string; on: Record<string, any>; env?: Record<string, unknown>; jobs: Record<string, Job> };

const directory = resolve(import.meta.dirname, '../.github/workflows');
const load = (file: string): Workflow => parse(readFileSync(join(directory, file), 'utf8'));
const release = load('release.yml');
const candidate = load('release-candidate.yml');
const tag = load('release-tag.yml');
const post = load('post-release.yml');
const smoke = load('release-smoke.yml');
const rerun = load('ci-rerun-cancelled.yml');
const reminders = load('listing-reminders.yml');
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
  const scripts = [step(release, 'preflight', 'Check the dated CHANGELOG section'), step(tag, 'tag', 'Check the dated CHANGELOG section')];
  assert.equal(scripts[0].run, scripts[1].run, 'release.yml and release-tag.yml share one script');
  const changelog = fixture('CHANGELOG.md', '# Changelog\n\n## 0.6.0 — 2026-12-20\n\n- New.\n\n## 0.5.0 — 2026-12-15\n\n- Old.\n\n## 0.7.0\n\n- Undated.\n');
  const check = (version: string, today: string) => runNode(scripts[0], { VERSION: version, TODAY: today, CHANGELOG: changelog });
  assert.equal(check('0.6.0', '2026-12-20').status, 0, 'dated today');
  assert.equal(check('0.6.0', '2026-12-24').status, 0, 'frozen before today');
  assert.equal(check('0.5.0', '2026-12-24').status, 0, 'any dated section, not only the newest');
  assert.match(check('0.6.0', '2026-12-19').stderr, /after today/u);
  assert.match(check('0.7.0', '2026-12-24').stderr, /no dated 0\.7\.0 section/u);
  assert.match(check('0.6.1', '2026-12-24').stderr, /no dated 0\.6\.1 section/u);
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

test('a release candidate builds twice, compares, plans and dispatches qualification without an environment', () => {
  assert.deepEqual(candidate.on.push.branches, ['release/**']);
  assert.ok('workflow_dispatch' in candidate.on);
  for (const [id, job] of Object.entries(candidate.jobs)) assert.equal(job.environment, undefined, id);
  const builds = [candidate.jobs['build-a'], candidate.jobs['build-b']];
  for (const build of builds) assert.equal(build.uses, './.github/workflows/release-build.yml');
  assert.notEqual(builds[0].with!.artifact, builds[1].with!.artifact);
  const compare = candidate.jobs.compare;
  assert.deepEqual(needs(compare).sort(), ['build-a', 'build-b']);
  assert.equal(compare.permissions?.actions, 'write');
  assert.equal(compare.permissions?.issues, 'write');
  const commands = text(compare);
  for (const pattern of [
    /diff -u candidate-a\/SHA256SUMS candidate-b\/SHA256SUMS/u,
    /gh release download "\$tag"/u,
    /npm run --silent release:delta -- base candidate-a/u,
    /npm run --silent release:readiness -- --json/u,
    /npm run --silent release:qualification-plan -- "\$BASE" --json/u,
    /gh workflow run "\$workflow" --repo "\$GITHUB_REPOSITORY" --ref "\$GITHUB_REF_NAME"/u,
    /gh issue comment "\$issue"/u,
    /- \[ \] \$\{row\.id\} — \$\{row\.title\}/u,
  ]) assert.match(commands, pattern);
});

test('the release tag is created only for a qualified release merge, with the App token', () => {
  assert.deepEqual(tag.on.push.branches, ['main']);
  assert.equal(tag.on.workflow_dispatch.inputs.dry_run.default, true);
  const job = tag.jobs.tag;
  const commands = text(job);
  assert.match(commands, /repos\/\$GITHUB_REPOSITORY\/commits\/\$GITHUB_SHA\/pulls/u);
  assert.match(commands, /release\/v\$version/u);
  assert.match(commands, /--workflow release-candidate\.yml --branch "\$branch"\s+\\\s+--status success/u);
  assert.match(commands, /\^\{tree\}/u);
  const app = job.steps!.find(s => s.uses?.startsWith('actions/create-github-app-token@'))!;
  assert.deepEqual(app.with, { 'app-id': '${{ secrets.RELEASE_APP_ID }}', 'private-key': '${{ secrets.RELEASE_APP_KEY }}' });
  const push = step(tag, 'tag', 'Create and push the tag');
  assert.match(push.if!, /env\.DRY_RUN != 'true'/u);
  assert.match(push.run!, /user\.name=jayanez -c user\.email=7823750\+jayanez@users\.noreply\.github\.com/u);
  assert.match(push.run!, /tag -a "v\$VERSION" "\$GITHUB_SHA"/u);
  assert.match(push.run!, /x-access-token:\$APP_TOKEN@github\.com/u);
});

test('post-release follows a successful tag run of release, forward-ports and confirms default installs', () => {
  assert.deepEqual(post.on.workflow_run, { workflows: ['release'], types: ['completed'] });
  assert.deepEqual(Object.keys(post.on.workflow_dispatch.inputs).sort(), ['verify_only', 'version']);
  const gate = post.jobs.resolve.if!;
  assert.match(gate, /github\.event\.workflow_run\.conclusion == 'success'/u);
  assert.match(gate, /startsWith\(github\.event\.workflow_run\.head_branch, 'v'\)/u);
  assert.match(text(post.jobs.verify), /npm run release:verify-published -- "\$VERSION" --write-measurements/u);
  assert.match(text(post.jobs.verify), /channels-sweep\.mts --expected-version "\$VERSION"/u);
  assert.equal(post.jobs.smoke.uses, './.github/workflows/release-smoke.yml');
  const forward = post.jobs['forward-port'];
  assert.equal(forward.if, "needs.resolve.outputs.verify_only != 'true'");
  assert.match(text(forward), /actions\/create-github-app-token@/u);
  assert.match(text(forward), /gh pr merge "\$BRANCH" --repo "\$GITHUB_REPOSITORY" --auto --merge/u);
  assert.match(String(forward.env?.BRANCH), /^chore\/forward-port-/u);
  const defaults = post.jobs['default-installs'];
  assert.deepEqual(needs(defaults), ['resolve', 'forward-port']);
  assert.deepEqual(JSON.parse(String(defaults.with!.clients)), ['claude', 'codex']);
  assert.equal(defaults.with!.marketplace_ref, undefined, 'the default installs read the default branch');
  const report = text(post.jobs.report);
  assert.match(report, /--add-label release-blocked/u);
  assert.match(report, /gh issue close "\$issue"/u);
});

test('the public install smoke uses the clients pinned by the qualification workflows', () => {
  const routes = load('qualify-mcp-routes.yml').env!;
  for (const key of ['CLAUDE_VERSION', 'OPENCODE_VERSION', 'CODEX_VERSION']) assert.equal(smoke.env![key], routes[key], key);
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

test('cancelled release-path runs of checks and every qualify-* workflow are rerun up to the third attempt', () => {
  const qualify = readdirSync(directory).filter(file => /^qualify-.+\.yml$/u.test(file)).map(file => load(file).name);
  assert.deepEqual([...rerun.on.workflow_run.workflows].sort(), ['checks', ...qualify].sort());
  assert.equal(load('check.yml').name, 'checks');
  const job = rerun.jobs.rerun;
  for (const pattern of [/conclusion == 'cancelled'/u, /'release\/'/u, /head_branch == 'main'/u, /'chore\/forward-port-'/u]) assert.match(job.if!, pattern);
  const [app, again, exhausted] = job.steps!;
  assert.match(app.uses!, /^actions\/create-github-app-token@/u);
  assert.equal(again.if, 'github.event.workflow_run.run_attempt < 3');
  assert.equal(again.env?.GH_TOKEN, '${{ steps.app.outputs.token }}', 'a GITHUB_TOKEN rerun might not emit workflow_run');
  assert.match(again.run!, /gh run rerun "\$RUN_ID" --repo "\$GITHUB_REPOSITORY" --failed/u);
  assert.equal(exhausted.if, 'github.event.workflow_run.run_attempt >= 3');
  assert.match(exhausted.run!, /gh issue comment "\$issue"/u);
});

test('listing reminders find the +7 and +30 day measurements due today', () => {
  assert.ok(reminders.on.schedule[0].cron);
  const find = step(reminders, 'remind', 'Find the measurements due today');
  const doc = fixture('listing.md', [
    '# Listing', '', '| Surface | Listing/version | Published at (local time and UTC) | Publication observation | +7 days | +30 days |',
    '|---|---|---|---|---|---|',
    '| GitHub About | Topics; software release remains 0.3.2 | 2026-12-05 | Captured | 2026-12-12 00:02:22 CET | 2027-01-04 00:02:22 CET |',
    '| npm packages | 0.5.0: `spectorque` | 2026-12-15 | Pending | 2026-12-22 | 2027-01-14 |',
    '| Open VSX | `jayanez/spectorque` 0.5.0 | 2026-12-15 | Pending | 2026-12-22 | 2027-01-14 |',
    '| ThinkRail gallery | Pending | Pending | Pending | Pending | Pending |', '', '| Query | Position |', '|---|---|', '| `SpecTorque` | 2026-12-22 |',
  ].join('\n'));
  const due = (today: string) => {
    const out = join(mkdtempSync(join(tmpdir(), 'due-')), 'due.json');
    const result = runNode(find, { DOC: doc, DUE: out, TODAY: today });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(readFileSync(out, 'utf8'));
  };
  assert.deepEqual(due('2026-12-22'), [{ title: 'listing measurements +7d v0.5.0', kind: '+7d', version: '0.5.0', surfaces: ['npm packages', 'Open VSX'] }]);
  assert.deepEqual(due('2027-01-04'), [{ title: 'listing measurements +30d v0.3.2', kind: '+30d', version: '0.3.2', surfaces: ['GitHub About'] }]);
  const week = [{ title: 'listing measurements +7d v0.5.0', kind: '+7d', version: '0.5.0', surfaces: ['npm packages', 'Open VSX'] }];
  assert.deepEqual(due('2026-12-28'), week, 'a skipped scheduled run is caught up within the week');
  assert.deepEqual(due('2026-12-29'), []);
  assert.deepEqual(due('2026-12-21'), [], 'never before the date');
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
