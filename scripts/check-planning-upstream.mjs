// Download data only. No upstream scripts, no updates to local pins.
import assert from 'node:assert/strict';
import { classifyArtifact } from '../src/core/artifacts.ts';
import { nativeInventory } from '../src/core/planning-native.ts';
import { planningReport } from '../src/core/planning.ts';

const current = process.argv.includes('--current');
async function sample(repo, pin, path, local = path) {
  const ref = current ? 'HEAD' : pin;
  const response = await fetch('https://raw.githubusercontent.com/' + repo + '/' + ref + '/' + path, {
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, repo + ' ' + path);
  const text = await response.text();
  assert.ok(text.length < 1_000_000);
  return classifyArtifact(local, text);
}
const report = (files) => planningReport(nativeInventory(files), 'roadmap');
for (const tag of current ? ['HEAD'] : ['v7.2.0', 'v7.2.1']) {
  const files = await Promise.all(
    ['tickets.toml', 'story-apple-pay.md', 'story-receipt.md'].map((name) =>
      sample(
        'bmad-code-org/BMAD-METHOD',
        tag,
        'evals/core-tools/bmad/files/states/blocked/tickets/' + name,
        '_bmad-output/epic-checkout/tickets/' + name,
      ),
    ),
  );
  const { units } = report(files);
  assert.deepEqual(
    units.map((u) => u.states[0]?.value),
    ['blocked', 'ready-for-dev'],
  );
  assert.equal(units[0].review, 'blocked');
  console.log('BMAD', tag, 'blocked checkout');
}
const kitty = await Promise.all(
  ['tasks/WP01-release-validation-tooling.md', 'status.events.jsonl', 'status.json'].map((name) =>
    sample(
      'spec-kitty/spec-kitty',
      '73da819c8fdf9c93efaee809d8b0be0ccc42b46f',
      'kitty-specs/002-lightweight-pypi-release/' + name,
    ),
  ),
);
const wp = report(kitty).units.find((u) => u.id.endsWith('#WP01'));
assert.equal(wp.states[0].value, 'done');
assert.ok(!wp.issues.some((i) => i.code === 'drift'));
console.log('Spec Kitty WP01 agrees with snapshot');
const road = await sample(
  'tosin2013/spec-status',
  '76079b9112d04ca45d315a311e4033666d6cc1ce',
  'testdata/example-roadmap/.specify/memory/roadmap.md',
  '.specify/memory/roadmap.md',
);
assert.ok(report([road]).units[2].issues.some((i) => i.code === 'review-replacement'));
console.log('Spec Status supersession');
const change = await sample(
  'Fission-AI/OpenSpec',
  '051247716d725b5752d00274990cdafc6e5d6322',
  'openspec/changes/add-presets/tasks.md',
);
assert.ok(report([change]).units[0].tasks.length);
const zee = await sample('vishalmysore/zeespec', '81e7bc6fb370362b6ef0042aaa69f87669a9a944', '.spec/what.md');
assert.equal(report([zee]).units[0].framework, 'zeespec');
console.log('OpenSpec tasks and ZeeSpec layout');
