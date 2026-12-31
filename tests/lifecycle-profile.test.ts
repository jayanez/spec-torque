import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { checkFeatures } from '../src/core/lifecycle-features.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { checkSourceProfile, parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { readLifecycleFile, readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

const currentFile = 'fixtures/lifecycle/jira-cloud-en.json';
const profileFile = 'fixtures/lifecycle/jira-profile.json';
const readProfile = async () => parseSourceProfile(await readLifecycleFile(profileFile));
const exec = promisify(execFile);

test('profiles resolve renamed Jira keys by stable ID and use mode-specific default authority', async () => {
  const snapshot = await readSourceSnapshot(currentFile);
  const profile = await readProfile();
  const report = checkSourceProfile(profile, snapshot);
  assert.deepEqual(report.bindings[0], {
    itemId: '10042', previousKeys: ['OLD-42'], currentKey: 'BOOK-42', state: 'matched',
  });
  assert.equal(report.bindings[2].state, 'unknown');
  assert.equal(report.fields.find(field => field.role === 'design')?.authority, 'external');
  assert.equal(report.bindings[1].state, 'matched');
  const hybrid = checkSourceProfile({ ...profile, mode: 'hybrid' }, { ...snapshot, mode: 'hybrid' });
  assert.equal(hybrid.fields.find(field => field.role === 'design')?.authority, 'local');
  assert.equal(hybrid.fields.find(field => field.role === 'criteria')?.authority, 'external');
  const override = checkSourceProfile({ ...profile, mode: 'hybrid',
    fields: [{ itemKind: 'specification', fieldId: 'design', role: 'design', authority: 'external' }],
  }, { ...snapshot, mode: 'hybrid' });
  assert.equal(override.fields[0].authority, 'external');
});

test('same IDs, duplicate associations and lost coverage cannot silently rebind a profile', async () => {
  const snapshot = await readSourceSnapshot(currentFile);
  const profile = await readProfile();
  for (const source of [
    { ...snapshot.source, projectId: 'another-project' },
    { ...snapshot.source, origin: 'https://other.atlassian.net' },
    { ...snapshot.source, provider: 'github-projects' as const },
  ]) assert.throws(() => checkSourceProfile(profile, { ...snapshot, source }), /profile-scope-mismatch/);
  assert.throws(() => checkSourceProfile(profile, { ...snapshot, scope: 'different' }), /profile-scope-mismatch/);
  const same = checkSourceProfile({ ...profile, mode: 'hybrid', bindings: [
    { itemId: '10042', localPath: 'specs/a.md' },
    { itemId: '10043', localPath: 'specs/a.md' },
    { itemId: '10042', localPath: 'specs/b.md' },
    { itemId: 'BOOK-42' },
  ] }, { ...snapshot, mode: 'hybrid' });
  assert.deepEqual(same.bindings.map(entry => entry.state), ['ambiguous', 'ambiguous', 'ambiguous', 'unknown']);
  const noItems = checkSourceProfile(profile, { ...snapshot, coverage: 'complete', items: [] });
  assert.equal(noItems.bindings[0].state, 'unknown');
});

test('an item absent from a complete capture is missing only when the capture is a whole GitHub Project', async () => {
  const snapshot = await readSourceSnapshot(currentFile);
  const profile = await readProfile();
  for (const [provider, scope, state] of [
    ['jira-cloud', snapshot.scope, 'unknown'],
    ['azure-devops', snapshot.scope, 'unknown'],
    ['github-projects', 'owner#1 is:open', 'unknown'],
    ['github-projects', 'owner#1', 'missing'],
  ] as const) {
    const source = { ...snapshot.source, provider };
    const capture = { ...snapshot, source, scope, coverage: 'complete' as const, items: [] };
    const chosen = { ...profile, source, scope,
      features: [{ id: '10042', items: ['10043'], plan: { from: 'item' as const, itemId: '10093' } }] };
    assert.equal(checkSourceProfile(chosen, capture).bindings[0].state, state, `${provider} ${scope}`);
    const [feature] = checkFeatures(chosen, capture);
    assert.deepEqual([feature.state, feature.items?.[0].state, feature.plan && 'state' in feature.plan && feature.plan.state],
      [state, state, state], `${provider} ${scope}`);
  }
});

test('runtime profiles refuse embedded credentials, multi-source configuration and non-portable paths', async () => {
  const profile = await readProfile();
  for (const value of [
    { ...profile, token: 'secret' },
    { ...profile, source: [profile.source, profile.source] },
    { ...profile, source: { ...profile.source, actor: 'someone' } },
    { ...profile, fields: [...profile.fields, profile.fields[0]] },
    { ...profile, fields: [{ ...profile.fields[0], authority: 'local' }] },
    ...['/outside.md', '../outside.md', 'a/../outside.md', 'C:/outside.md', 'a\\b.md'].map(localPath =>
      ({ ...profile, mode: 'hybrid', bindings: [{ itemId: '10042', localPath }] })),
  ]) assert.throws(() => parseSourceProfile(JSON.stringify(value)), /^Error: profile-invalid$/);
});

async function observations() {
  return {
    current: await readSourceSnapshot(currentFile),
    base: await readSourceSnapshot('fixtures/lifecycle/jira-cloud-base.json'),
  };
}

test('remote-only revision change traverses observed dependants and stops at cycles', async () => {
  const { current, base } = await observations();
  current.items[0].dependencies.push('10052');
  base.items[0].dependencies.push('10052');
  const report = lifecycleImpact(current, base, '10042');
  assert.deepEqual(report.affected, [{ itemId: '10052', origin: '10042', via: '10042',
    evidence: { itemId: '10052', index: 0, revision: current.revision } }]);
  assert.equal(report.fields[0].state, 'changed');
  assert.equal(report.links.find(link => link.to === '10093')?.coverage, 'unknown');
  const available = report.fields[0].before;
  assert.ok(available?.coverage === 'observed' && available.evidence.original.includes('30 minutes'));
  assert.ok(lifecycleImpact(current, base).fields.every(field => field.before === undefined && field.after === undefined));
  assert.throws(() => lifecycleImpact(current, { ...base, origin: 'export' }, '10042'), /profile-scope-mismatch/);
});

test('unknowns and vanished rows do not seed impact, while explicit field absence does', async () => {
  const { current, base } = await observations();
  const item = current.items[0];
  const fieldId = 'customfield_10032';
  item.coverage = 'partial';
  item.fields[1] = { id: fieldId, coverage: 'unknown' };
  current.items = current.items.filter(row => row.id !== '10043');
  const report = lifecycleImpact(current, base);
  assert.ok(report.itemsUnavailable.includes('10043'));
  assert.equal(report.fields[0].state, 'unknown');
  assert.deepEqual(report.affected, []);
  item.fields[1] = { id: fieldId, coverage: 'absent' };
  assert.equal(lifecycleImpact(current, base).fields[0].state, 'presence-changed');
  assert.equal(lifecycleImpact(current, base).affected[0].itemId, '10052');
});

test('CLI entrypoint exposes portable mappings and bounded impact through snapshot arguments', async t => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-impact-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const { base } = await observations();
  const basePath = join(root, 'base.json');
  await writeFile(basePath, JSON.stringify(base));
  const args = ['--import', 'tsx', 'src/cli.ts', 'lifecycle-snapshot', currentFile,
    '--item', '10042', '--profile', profileFile, '--base-snapshot', basePath];
  const json = JSON.parse((await exec(process.execPath, [...args, '--json'])).stdout);
  assert.equal(json.profile.bindings[0].state, 'matched');
  assert.equal(json.impact.affected[0].itemId, '10052');
  assert.equal(json.impact.links.find((link: { to: string }) => link.to === '10093').coverage, 'unknown');
  const spanish = (await exec(process.execPath, [...args, '--language', 'es'])).stdout;
  assert.match(spanish, /Impacto potencial/);
  await assert.rejects(exec(process.execPath, [...args, '--item', 'unrelated']), { code: 1 });
});
