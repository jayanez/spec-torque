import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { assessmentGaps } from '../src/core/lifecycle-report.js';
import { chooseFeature, choiceSignature, composeProfile, featureIds, passageOf, runAssessment, sameCapture, type Edits } from '../src/web/assess-model.js';
import { booking, capture, PLAN } from './assessment-captures.js';

const providers = ['jira-cloud', 'azure-devops', 'github-projects'] as const;
const none = new Map<string, string>();
const PATH = 'specs/booking/plan.md';
const files = new Map([[PATH, PLAN]]);

test('without a change there is no profile, and a change is a profile that the CLI accepts', () => {
  const { snapshot, spec, plan } = booking('jira-cloud');
  assert.equal(composeProfile(snapshot, undefined, {}), undefined);
  assert.equal(composeProfile(snapshot, undefined, { [spec]: {} }), undefined);
  const profile = composeProfile(snapshot, undefined, { [spec]: { plan: { from: 'item', itemId: plan }, items: [spec] } })!;
  assert.deepEqual(parseSourceProfile(JSON.stringify(profile)), profile);
  assert.deepEqual(profile.features?.find(entry => entry.id === spec), { id: spec, items: [spec], plan: { from: 'item', itemId: plan } });
  assert.deepEqual(featureIds(snapshot, profile), featureIds(snapshot));
  const back = composeProfile(snapshot, profile, { [spec]: { plan: null, items: null } })!;
  assert.deepEqual(back.features?.find(entry => entry.id === spec), { id: spec });
});

test('a result is out of date when the choice, the file of the plan or the capture changes', () => {
  const { snapshot, spec } = booking('azure-devops');
  const edits: Edits = { [spec]: { plan: { from: 'repository', path: PATH } } };
  const profile = composeProfile(snapshot, undefined, edits);
  const signature = choiceSignature(snapshot, profile, spec, files);
  assert.equal(signature, choiceSignature(snapshot, composeProfile(snapshot, undefined, edits), spec, files));
  assert.notEqual(signature, choiceSignature(snapshot, undefined, spec, files));
  assert.notEqual(signature, choiceSignature(snapshot, profile, spec, new Map([[PATH, PLAN + '\nMore.']])));
  assert.equal(sameCapture(snapshot, structuredClone(snapshot)), true);
  assert.equal(sameCapture(snapshot, { ...snapshot, capturedAt: '2026-12-31T09:15:00Z' }), false);
});

test('each provider is assessed and each cited line has a passage', async () => {
  for (const provider of providers) {
    const { snapshot, spec, plan } = booking(provider);
    assert.deepEqual(parseSourceSnapshot(JSON.stringify(snapshot)), snapshot);
    assert.equal((await runAssessment(snapshot, undefined, spec, none)).result.assessment.summary.score, null);
    const run = await runAssessment(snapshot, composeProfile(snapshot, undefined, { [spec]: { plan: { from: 'item', itemId: plan } } }), spec, none);
    assert.equal(typeof run.result.assessment.summary.score, 'number', provider);
    const cited = [...run.result.assessment.findings, ...run.result.assessment.practices].flatMap(entry => entry.evidence);
    assert.ok(cited.length);
    for (const at of cited) {
      const passage = passageOf(snapshot, run.result, at);
      assert.ok(passage.source || passage.itemId, `${provider} ${at.path}:${at.line}`);
      if (passage.source) assert.ok(passage.source.text.includes(passage.line), `${passage.line} not in ${passage.source.text}`);
    }
  }
});

// HTML is read with the parser of a browser: the browser tests cover it.
test('the passage of ADF text is the block as read, with the value as received', async () => {
  const original = JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The confirmation page should be fast.' }] }] });
  const snapshot = capture('jira-cloud', [{ id: '900', kind: 'specification', title: 'Confirmation', body: original }]);
  const body = snapshot.items[0].fields.find(field => field.id === 'body')!;
  if (body.coverage === 'observed') body.evidence.format = 'adf-json';
  const { result } = await runAssessment(snapshot, undefined, '900', none);
  const finding = result.assessment.findings.find(entry => entry.practiceId === 'E1.2')!;
  const { source } = passageOf(snapshot, result, finding.evidence[0]);
  assert.equal(source?.text, 'The confirmation page should be fast.');
  assert.match(source?.received ?? '', /^\{/);
});

test('a plan of the repository is read from the open repository, and its passage is the line of the file', async () => {
  const { snapshot, spec } = booking('github-projects');
  const profile = composeProfile(snapshot, undefined, { [spec]: { plan: { from: 'repository', path: PATH } } });
  assert.equal(chooseFeature(snapshot, profile, spec, none).features[0].id, spec);
  assert.equal((await runAssessment(snapshot, profile, spec, none)).result.repositoryPlan, undefined);
  const { result } = await runAssessment(snapshot, profile, spec, files);
  assert.equal(result.repositoryPlan?.path, PATH);
  assert.deepEqual(passageOf(snapshot, result, { path: PATH, line: 3 }).file, { path: PATH, line: 3 });
});

test('the CLI and the Workbench give the same result for the same capture', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'spectorque-parity-'));
  try {
    for (const provider of providers) {
      const { snapshot, spec, plan } = booking(provider);
      for (const edits of [{}, { [spec]: { plan: { from: 'item' as const, itemId: plan } } }, { [spec]: { plan: { from: 'repository' as const, path: PATH } } }]) {
        const profile = composeProfile(snapshot, undefined, edits);
        const { result } = await runAssessment(snapshot, profile, spec, files);
        await writeFile(join(folder, 'capture.json'), JSON.stringify(snapshot));
        await writeFile(join(folder, 'profile.json'), JSON.stringify(profile ?? null));
        await mkdir(dirname(join(folder, PATH)), { recursive: true });
        await writeFile(join(folder, PATH), PLAN);
        const done = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'lifecycle-assess', 'capture.json', '--feature', spec, '--json',
          ...profile ? ['--profile', 'profile.json'] : [], ...result.repositoryPlan ? ['--plan-file', PATH] : []], { cwd: folder, encoding: 'utf8', timeout: 60_000 });
        assert.equal(done.status, 0, done.stderr);
        const [cli] = JSON.parse(done.stdout).features;
        assert.equal(cli.assessment.id, result.assessment.id);
        assert.deepEqual(cli.assessment.summary, JSON.parse(JSON.stringify(result.assessment.summary)));
        assert.deepEqual(cli.assessment.findings, JSON.parse(JSON.stringify(result.assessment.findings)));
        assert.deepEqual(cli.gaps, JSON.parse(JSON.stringify(assessmentGaps(result, 'en'))));
      }
    }
  } finally { await rm(folder, { recursive: true, force: true }); }
});
