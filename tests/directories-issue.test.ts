import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { directoriesIssue, directoriesTitle, LABEL } from '../scripts/release/directories-issue.mjs';
import { directoryRows } from '../scripts/release/status.mjs';
import type { Result } from '../scripts/release/directory-artifacts.mjs';

const claude = (extra: Partial<NonNullable<Result['claude']>> = {}): NonNullable<Result['claude']> => ({
  asset: 'spectorque-claude-0.5.2.zip', sha256: 'a'.repeat(64), commit: 'b'.repeat(40), tag: 'claude-plugin/v0.5.2', branchParent: 'c'.repeat(40), state: 'created',
  holds: [], files: 19, tree: 'd'.repeat(40), clientValidated: true, remote: 'pushed', published: true, pushed: true, ...extra,
});
const result = (extra: Partial<Result> = {}): Pick<Result, 'version' | 'claude' | 'codexSkills'> => ({
  version: '0.5.2', claude: claude(), codexSkills: { asset: 'spectorque-codex-skills-0.5.2.zip', sha256: 'e'.repeat(64), ok: true }, ...extra,
});
const boxes = (body: string) => body.split('\n').filter(line => /^- \[ \]/u.test(line));

test('the issue has the title and label release:status reads, and a box per owner step', () => {
  const { title, body } = directoriesIssue(result());
  assert.equal(title, 'directories: v0.5.2');
  assert.equal(directoriesTitle('0.5.2'), title);
  assert.equal(LABEL, 'directories');
  const steps = [/^The portal's scan of `claude-plugin`/u, /^Publish update in the Anthropic portal/u, /^Upload the ZIP at the OpenAI/u, /^The portal scans finished/u, /^Submit the version/u, /^Publish after approval/u, /^Record Submitted, Validation/u];
  assert.equal(boxes(body).length, steps.length);
  steps.forEach((step, i) => assert.match(boxes(body)[i].slice(6), step));
  assert.match(body, /branch `claude-plugin` at \[`bbbbbbbbbbbb`\]\(https:\/\/github\.com\/jayanez\/spec-torque\/commit\/b{40}\), tag \[`claude-plugin\/v0\.5\.2`\]\(https:\/\/github\.com\/jayanez\/spec-torque\/tree\/claude-plugin\/v0\.5\.2\)/u);
  assert.match(body, /spectorque-claude-0\.5\.2\.zip`\]?\(?.*sha256 `a{64}`/u);
  assert.match(body, /\[`spectorque-codex-skills-0\.5\.2\.zip`\]\(https:\/\/github\.com\/jayanez\/spec-torque\/releases\/download\/v0\.5\.2\/spectorque-codex-skills-0\.5\.2\.zip\), sha256 `e{64}`/u);
  assert.match(body, /\(https:\/\/github\.com\/jayanez\/spec-torque\/blob\/develop\/docs\/directory-candidates\.md#directory-observations\)/u);
  assert.doesNotMatch(body, /First submission only/u, 'a later release has no one-time setup');
});

test('the first commit on the branch adds the one-time setup box and holds are listed without boxes', () => {
  const { body } = directoriesIssue(result({ claude: claude({ branchParent: null, holds: ['dist/cli.js: 900.0 KiB (256 KiB or more)', 'more than 512 files (600)'] }) }));
  assert.equal(boxes(body).length, 8);
  assert.match(boxes(body)[0], /^- \[ \] First submission only: .*directory-candidates\.md#first-submission-to-anthropic-owner/u);
  assert.match(body, /\n- dist\/cli\.js: 900\.0 KiB \(256 KiB or more\)\n- more than 512 files \(600\)\n/u);
  assert.ok(!boxes(body).some(line => line.includes('dist/cli.js')), 'a hold is information, not an owner step');
});

test('without the Anthropic ref, or with a ref the remote lacks or a ZIP that failed, no step is promised that cannot be done', () => {
  const skipped = directoriesIssue(result({ claude: null })).body;
  assert.match(skipped, /Not prepared in this run \(`--only openai`\)/u);
  assert.equal(boxes(skipped).length, 5);
  const local = directoriesIssue(result({ claude: claude({ published: false, remote: 'not-pushed' }) })).body;
  assert.match(local, /not on the remote yet/u);
  assert.match(local, /there is nothing to scan/u);
  assert.equal(boxes(local).length, 5);
  const failed = directoriesIssue(result({ codexSkills: { asset: 'spectorque-codex-skills-0.5.2.zip', sha256: 'e'.repeat(64), ok: false, problem: 'bad ``` fence\nsecond line' } })).body;
  assert.match(failed, /do not upload it/u);
  assert.match(failed, /````\nbad ``` fence\nsecond line\n````/u, 'the problem text cannot close its fence');
  assert.equal(boxes(failed).length, 3);
  assert.ok(!boxes(failed).some(line => /Upload the ZIP|Submit the version|Publish after/u.test(line)));
});

test('release:status counts exactly the unticked boxes of the issue and nothing after the owner ticks them', () => {
  const { body } = directoriesIssue(result());
  const issue = { state: 'OPEN', body };
  assert.equal(directoryRows(issue), 7);
  assert.equal(directoryRows({ state: 'OPEN', body: body.replace('- [ ] Submit the version', '- [x] Submit the version') }), 6);
  assert.equal(directoryRows({ state: 'OPEN', body: body.replaceAll('- [ ]', '- [x]') }), 0);
});

test('the command line prints the title and body as JSON, and refuses a missing file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'directories-issue-'));
  try {
    const file = join(dir, 'directories.json');
    await writeFile(file, JSON.stringify({ ...result(), observations: [] }));
    const ok = spawnSync(process.execPath, [resolve('scripts/release/directories-issue.mjs'), file], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(ok.stdout).title, 'directories: v0.5.2');
    assert.equal(spawnSync(process.execPath, [resolve('scripts/release/directories-issue.mjs')], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [resolve('scripts/release/directories-issue.mjs'), join(dir, 'none.json')], { encoding: 'utf8' }).status, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
