import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { checkFeatures } from '../src/core/lifecycle-features.js';
import { inspectLifecycle, lifecycleInspectionText } from '../src/core/lifecycle-inspection.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { checkSourceProfile, parseSourceProfile, rebindProfile, type SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { profileFileStates } from '../src/node/lifecycle-profile-files.js';
import { readLifecycleFile, readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

const exec = promisify(execFile);
const snapshotFile = 'fixtures/lifecycle/jira-cloud-en-1.1.json';
const profileFile = 'fixtures/lifecycle/jira-profile-1.1.json';
const read = async () => ({
  snapshot: await readSourceSnapshot(snapshotFile),
  profile: parseSourceProfile(await readLifecycleFile(profileFile)),
});
const hybridProfile = (profile: SourceProfileV1): SourceProfileV1 => ({
  ...profile, mode: 'hybrid',
  bindings: [{ itemId: '10042', previousKeys: ['OLD-42'], localPath: 'specs/booking/spec.md' }],
});
async function workspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-rebind-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, 'specs/booking'), { recursive: true });
  return root;
}

test('item 42 of two projects stays two items: rebinding to another project removes bindings and features', async () => {
  const { snapshot, profile } = await read();
  const other = { ...snapshot, source: { ...snapshot.source, projectId: 'another-project' } };
  assert.throws(() => checkSourceProfile(profile, other), /profile-scope-mismatch/);
  const result = rebindProfile(profile, other);
  assert.equal(result.change, 'project');
  assert.deepEqual(result.previous, { source: profile.source, scope: profile.scope });
  assert.deepEqual(result.next, { source: other.source, scope: other.scope });
  assert.deepEqual(result.profile.bindings, []);
  assert.equal(result.profile.features, undefined);
  assert.deepEqual(result.profile.fields, profile.fields);
  assert.deepEqual(result.dropped, { bindings: 3, features: 2, mappings: 0 });
  // The proposal is a valid profile that matches the new source, and the given one is not changed.
  checkSourceProfile(parseSourceProfile(JSON.stringify(result.profile)), other);
  assert.equal(profile.bindings.length, 3);
});

test('a provider switch also removes the mappings, which use the names of the previous provider', async () => {
  const { profile } = await read();
  const other = await readSourceSnapshot('fixtures/lifecycle/github-projects-en-1.1.json');
  const result = rebindProfile(profile, other);
  assert.equal(result.change, 'provider');
  assert.deepEqual(result.profile.fields, []);
  assert.deepEqual(result.profile.bindings, []);
  for (const key of ['types', 'features', 'milestone'] as const) assert.equal(result.profile[key], undefined);
  assert.deepEqual(result.dropped, { bindings: 3, features: 2, mappings: 7 });
  checkSourceProfile(parseSourceProfile(JSON.stringify(result.profile)), other);
});

test('a new domain or scope of the same project keeps the bindings', async () => {
  const { snapshot, profile } = await read();
  const moved = { ...snapshot, source: { ...snapshot.source, origin: 'https://renamed.atlassian.net' } };
  const domain = rebindProfile(profile, moved);
  assert.equal(domain.change, 'origin');
  assert.deepEqual(domain.profile.bindings, profile.bindings);
  assert.deepEqual(domain.profile.features, profile.features);
  assert.equal(domain.profile.source.origin, 'https://renamed.atlassian.net');
  const scope = rebindProfile(profile, { ...snapshot, scope: 'another-scope' });
  assert.equal(scope.change, 'scope');
  assert.deepEqual(scope.profile.bindings, profile.bindings);
  assert.equal(rebindProfile(profile, snapshot).change, 'none');
  // The storage mode is a choice of the profile, not an identity to adopt from a capture.
  assert.throws(() => rebindProfile(profile, { ...snapshot, mode: 'hybrid' }), /profile-scope-mismatch/);
});

test('a renamed Jira key keeps its binding by ID, and a former key alone does not bind', async () => {
  const { snapshot, profile } = await read();
  const renamed = { ...snapshot, items: snapshot.items.map(item => item.id === '10042' ? { ...item, key: 'RENAMED-7' } : item) };
  const report = checkSourceProfile(profile, renamed);
  assert.deepEqual(report.bindings[0], { itemId: '10042', previousKeys: ['OLD-42'], currentKey: 'RENAMED-7', state: 'matched' });
  const byKey = checkSourceProfile({ ...profile, bindings: [{ itemId: 'RENAMED-7' }] }, renamed);
  assert.equal(byKey.bindings[0].state, 'unknown');
});

test('a converted draft is the same card with other content', async () => {
  const current = await readSourceSnapshot('fixtures/lifecycle/github-projects-en-1.1.json');
  const base = structuredClone(current);
  const card = base.items[0];
  delete card.key;
  card.type = { name: 'DraftIssue' };
  const body = card.fields.find(field => field.id === 'body');
  assert.ok(body?.coverage === 'observed');
  body.evidence.original = 'A draft note.';
  const profile: SourceProfileV1 = {
    schemaVersion: '1.1', mode: 'external-only', source: current.source, scope: current.scope, fields: [],
    bindings: [{ itemId: card.id }],
  };
  assert.equal(checkSourceProfile(profile, base).bindings[0].state, 'matched');
  assert.deepEqual(checkSourceProfile(profile, current).bindings[0], { itemId: card.id, currentKey: 'booking#42', state: 'matched' });
  assert.ok(lifecycleImpact(current, base).fields.some(field => field.itemId === card.id && field.fieldId === 'body' && field.state === 'changed'));
});

test('mapped files are reported as found, missing or not checkable, and only under the given folder', async t => {
  const { snapshot, profile } = await read();
  const root = await workspace(t);
  const hybrid = hybridProfile(profile);
  const capture = { ...snapshot, mode: 'hybrid' as const };
  const spec = join(root, 'specs/booking/spec.md');
  const state = async () => checkSourceProfile(hybrid, capture, await profileFileStates(root, hybrid)).bindings[0];
  // The branch that holds the files, then one that does not: the association stays.
  await writeFile(spec, '# Booking\n');
  await writeFile(join(root, 'specs/booking/plan.md'), '# Plan\n');
  assert.deepEqual([(await state()).state, (await state()).file], ['matched', 'present']);
  await rm(spec);
  assert.deepEqual([(await state()).state, (await state()).file], ['matched', 'missing']);
  const outside = await mkdtemp(join(tmpdir(), 'spectorque-outside-'));
  t.after(() => rm(outside, { force: true, recursive: true }));
  await writeFile(join(outside, 'spec.md'), 'outside');
  await symlink(join(outside, 'spec.md'), spec);
  assert.equal((await state()).file, 'unreadable');
  await rm(spec);
  await mkdir(spec);
  assert.equal((await state()).file, 'unreadable');
  // Without a folder, no path is opened and the report has no file state.
  assert.equal('file' in checkSourceProfile(hybrid, capture).bindings[0], false);
  await assert.rejects(profileFileStates(join(root, 'nowhere'), hybrid), /root-unreadable/);
});

test('chosen features report items in two features, absent items and a plan that does not exist', async () => {
  const { snapshot, profile } = await read();
  const items = new Set(snapshot.items.map(item => item.id));
  assert.ok(items.has('10042') && items.has('10043') && !items.has('99999'));
  const chosen: SourceProfileV1 = { ...profile, features: [
    { id: '10042', items: ['10042', '10043'], plan: { from: 'item', itemId: '99999' } },
    { id: '99999', items: ['10043'], plan: { from: 'repository', path: 'specs/booking/plan.md' } },
    { id: '10052' },
  ] };
  const complete = { ...snapshot, coverage: 'complete' as const };
  const [first, second, third] = checkFeatures(chosen, complete, new Map([['specs/booking/plan.md', 'missing']]));
  assert.equal(first.state, 'matched');
  assert.deepEqual(first.items, [{ itemId: '10042', state: 'matched' }, { itemId: '10043', state: 'shared' }]);
  assert.deepEqual(first.plan, { from: 'item', itemId: '99999', state: 'missing' });
  assert.equal(second.state, 'missing');
  assert.deepEqual(second.items, [{ itemId: '10043', state: 'shared' }]);
  assert.deepEqual(second.plan, { from: 'repository', path: 'specs/booking/plan.md', file: 'missing' });
  // The default members of a feature belong to #488: none are inferred here.
  assert.equal(third.items, undefined);
  assert.equal(third.plan, undefined);
  // A partial capture cannot tell that an item is gone, and an unchosen folder leaves the plan file unchecked.
  const partial = checkFeatures(chosen, { ...snapshot, coverage: 'partial' });
  assert.equal(partial[0].plan && 'state' in partial[0].plan && partial[0].plan.state, 'unknown');
  assert.equal(partial[1].plan && 'file' in partial[1].plan && partial[1].plan.file, 'unchecked');
});

test('the inspection lists the chosen features in both languages, and only those of a selected item', async () => {
  const { snapshot, profile } = await read();
  const view = inspectLifecycle(snapshot, undefined, profile);
  assert.equal(view.profile?.features?.length, 2);
  assert.match(lifecycleInspectionText(view, 'en'), /Chosen features\n- Feature "10015"/);
  assert.match(lifecycleInspectionText(view, 'es'), /Features elegidas\n- Feature "10015"/);
  assert.deepEqual(inspectLifecycle(snapshot, '10043', profile).profile?.features?.map(entry => entry.id), ['10015']);
  const plain = parseSourceProfile(await readLifecycleFile('fixtures/lifecycle/jira-profile.json'));
  const old = inspectLifecycle(await readSourceSnapshot('fixtures/lifecycle/jira-cloud-en.json'), undefined, plain);
  assert.equal('features' in old.profile!, false);
});

test('CLI proposes a rebinding without writing, and checks mapped files only with --root', async t => {
  const { snapshot, profile } = await read();
  const root = await workspace(t);
  const moved = join(root, 'moved.json'), mapped = join(root, 'profile.json'), hybrid = join(root, 'hybrid.json');
  const capture = join(root, 'hybrid-capture.json');
  await writeFile(moved, JSON.stringify({ ...snapshot, source: { ...snapshot.source, projectId: 'another-project' } }));
  const text = await readFile(profileFile, 'utf8');
  await writeFile(mapped, text);
  await writeFile(hybrid, JSON.stringify(hybridProfile(profile)));
  await writeFile(capture, JSON.stringify({ ...snapshot, mode: 'hybrid' }));
  const run = (...args: string[]) => exec(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args]);

  const json = JSON.parse((await run('lifecycle-rebind', moved, '--profile', mapped, '--json')).stdout);
  assert.equal(json.change, 'project');
  assert.equal(json.profile.source.projectId, 'another-project');
  const spanish = (await run('lifecycle-rebind', moved, '--profile', mapped, '--language', 'es')).stdout;
  assert.match(spanish, /Identidad anterior/);
  assert.match(spanish, /No se ha escrito nada/);
  parseSourceProfile(spanish.slice(spanish.indexOf('{\n')));
  assert.equal(await readFile(mapped, 'utf8'), text);
  assert.match((await run('lifecycle-rebind', snapshotFile, '--profile', mapped)).stdout, /Nothing to rebind/);
  await assert.rejects(run('lifecycle-rebind', moved), { code: 1 });
  await assert.rejects(run('lifecycle-rebind', moved, '--profile', mapped, '--root', root), { code: 1 });

  const checked = (await run('lifecycle-snapshot', capture, '--profile', hybrid, '--root', root)).stdout;
  assert.match(checked, /specs\/booking\/spec\.md.*file not found/);
  assert.doesNotMatch((await run('lifecycle-snapshot', capture, '--profile', hybrid)).stdout, /file not found/);
  await assert.rejects(run('lifecycle-snapshot', capture, '--root', root), { code: 1 });
});
