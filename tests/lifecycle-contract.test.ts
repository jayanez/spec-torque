import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  captureMilestonesOf, inspectSourceSnapshot, linksOf, LifecycleSnapshotError, milestonesOf, parentOf, parseSourceSnapshot,
  snapshotText, stateCategoryOf, typeOf, unreadOf,
} from '../src/core/lifecycle.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { reconcileSnapshots } from '../src/core/lifecycle-reconciliation.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';

const read = async (file: string) => JSON.parse(await readFile('fixtures/lifecycle/' + file, 'utf8'));
const parse = (value: unknown) => parseSourceSnapshot(JSON.stringify(value));
const profile = (value: unknown) => parseSourceProfile(JSON.stringify(value));
const invalid = (error: unknown) => error instanceof LifecycleSnapshotError && error.code === 'snapshot-invalid';
const itemMembers = ['type', 'parent', 'links', 'stateCategory', 'milestones'] as const;
type Raw = Record<string, any>;

test('1.1 captures of the three providers are read whole, in both languages', async () => {
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) {
    for (const language of ['en', 'es']) {
      const raw = await read(`${provider}-${language}-1.1.json`);
      const snapshot = parse(raw);
      assert.deepEqual(snapshot, raw);
      const [booking] = snapshot.items;
      assert.deepEqual(parentOf(booking), { coverage: 'observed', id: snapshot.items[4].id });
      assert.equal(typeOf(booking)?.name, raw.items[0].type.name);
      assert.deepEqual(unreadOf(snapshot), raw.unread);
      assert.deepEqual(captureMilestonesOf(snapshot), raw.milestones);
      assert.deepEqual(milestonesOf(booking), { coverage: 'observed', ids: [raw.milestones[0].id] });
      for (const output of ['en', 'es'] as const) {
        assert.doesNotMatch(snapshotText(inspectSourceSnapshot(snapshot, snapshot.items[3].id), output), /undefined/);
      }
    }
  }
});

test('a capture without the new members answers "unknown", and keeps the GitHub parent it recorded', async () => {
  const old = parse(await read('jira-cloud-en.json'));
  const [booking] = old.items;
  assert.equal(unreadOf(old), undefined);
  assert.equal(captureMilestonesOf(old), undefined);
  assert.equal(typeOf(booking), undefined);
  assert.deepEqual(parentOf(booking), { coverage: 'unknown' });
  assert.deepEqual(linksOf(booking), { coverage: 'unknown', entries: [] });
  assert.equal(stateCategoryOf(booking), 'unknown');
  assert.deepEqual(milestonesOf(booking), { coverage: 'unknown' });
  const github = parse(await read('github-projects-en.json'));
  const card = github.items[0];
  card.fields.push({ id: 'parent-project-item', coverage: 'observed',
    evidence: { format: 'text', revision: { kind: 'provider', value: '2' }, original: 'PVTI_design', firstLine: 1 } });
  assert.deepEqual(parentOf(parse(github).items[0]), { coverage: 'observed', id: 'PVTI_design' });
});

test('1.0 refuses every member and coverage of 1.1, and 1.1 requires them', async () => {
  const old: Raw = await read('jira-cloud-en.json');
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const withFirst = (raw: Raw, change: (item: Raw) => void) => {
    const copy = structuredClone(raw);
    change(copy.items[0]);
    return copy;
  };
  for (const member of itemMembers) {
    assert.throws(() => parse(withFirst(old, item => { item[member] = next.items[0][member]; })), invalid, `1.0 ${member}`);
    assert.throws(() => parse(withFirst(next, item => { delete item[member]; })), invalid, `1.1 without ${member}`);
  }
  assert.throws(() => parse({ ...old, unread: [] }), invalid);
  assert.throws(() => parse({ ...old, milestones: [] }), invalid);
  for (const coverage of ['forbidden', 'not-applicable']) {
    const field = (item: Raw) => { item.coverage = 'partial'; item.fields[1] = { id: 'customfield_10032', coverage }; };
    assert.throws(() => parse(withFirst(old, field)), invalid);
    parse(withFirst(next, field));
  }
  const { unread, ...without } = next;
  assert.throws(() => parse(without), invalid);
});

test('1.1 item coverage follows text fields, parent and dependencies, and no other new member', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const first = (change: (item: Raw) => void) => {
    const copy = structuredClone(next);
    change(copy.items[0]);
    return () => parse(copy);
  };
  for (const coverage of ['unknown', 'forbidden']) assert.throws(first(item => { item.parent = { coverage }; }), invalid);
  first(item => { item.parent = { coverage: 'absent' }; })();
  first(item => { item.fields[1] = { id: 'customfield_10032', coverage: 'not-applicable' }; })();
  assert.throws(first(item => { item.fields[1] = { id: 'customfield_10032', coverage: 'forbidden' }; }), invalid);
  first(item => { item.links = { coverage: 'unknown', entries: [] }; item.milestones = { coverage: 'forbidden' }; })();
  // A redacted card: nothing was read, and the provider said why.
  first(item => {
    item.coverage = 'unknown';
    item.parent = { coverage: 'forbidden' };
    item.fields = [{ id: 'body', coverage: 'forbidden' }];
  })();
  for (const broken of [
    (item: Raw) => { item.parent = { coverage: 'observed' }; },
    (item: Raw) => { item.parent = { coverage: 'absent', id: '1' }; },
    (item: Raw) => { item.type = { id: '1' }; },
    (item: Raw) => { item.stateCategory = 'Done'; },
    (item: Raw) => { item.links = { coverage: 'observed', entries: [{ kind: 'depends-on', name: 'x', target: '1' }] }; },
    (item: Raw) => { item.links = { coverage: 'unknown', entries: [{ kind: 'related', name: 'x', target: '1' }] }; },
    (item: Raw) => { item.links = { coverage: 'partial', entries: Array(101).fill({ kind: 'other', name: 'x', target: '1' }) }; },
    (item: Raw) => { item.milestones = { coverage: 'observed', ids: ['a', 'a'] }; },
    (item: Raw) => { item.milestones = { coverage: 'absent' }; },
  ]) assert.throws(first(broken), invalid, String(broken));
});

test('a 1.1 capture cannot be complete while something was not read', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const item = { ...next.items[1], parent: { coverage: 'absent' } };
  const whole = { ...next, coverage: 'complete', items: [item], unread: [], milestones: [] };
  assert.equal(parse(whole).coverage, 'complete');
  assert.throws(() => parse({ ...whole, unread: next.unread }), invalid);
  // Links and milestones have their own coverage.
  parse({ ...whole, items: [{ ...item, links: { coverage: 'unknown', entries: [] }, milestones: { coverage: 'unknown' } }] });
  for (const entry of [
    { reason: 'other', count: 1, itemIds: [] },
    { reason: 'limit', count: 0, itemIds: [] },
    { reason: 'limit', count: 1, itemIds: ['1', '2'] },
    { reason: 'limit', count: 2, itemIds: ['1', '1'] },
  ]) assert.throws(() => parse({ ...next, unread: [entry] }), invalid);
  parse({ ...next, unread: [{ reason: 'outside-scope', count: 7, itemIds: [] }] });
  const [milestone] = next.milestones;
  for (const milestones of [
    [milestone, milestone],
    [{ ...milestone, object: 'release' }],
    [{ ...milestone, due: { coverage: 'observed' } }],
    [{ ...milestone, state: undefined }],
  ]) assert.throws(() => parse({ ...next, milestones }), invalid);
});

test('two types with the same name stay apart by their id', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  next.items[0].type = { name: 'Story', id: '1' };
  next.items[1].type = { name: 'Story', id: '2' };
  assert.deepEqual(parse(next).items.slice(0, 2).map(item => typeOf(item)?.id), ['1', '2']);
  const mapped: Raw = await read('jira-profile-1.1.json');
  const types = (...entries: unknown[]) => () => profile({ ...mapped, types: entries });
  assert.equal(types({ type: { name: 'Story', id: '1' }, kind: 'requirement' }, { type: { name: 'Story', id: '2' }, kind: 'task' })().types?.length, 2);
  for (const broken of [
    types({ type: { name: 'Story', id: '1' }, kind: 'requirement' }, { type: { name: 'Story', id: '1' }, kind: 'task' }),
    types({ type: { name: 'Story', id: '1' }, kind: 'requirement' }, { type: { name: 'Story' }, kind: 'task' }),
    types({ type: { name: 'Story' }, kind: 'story' }),
  ]) assert.throws(broken, /^Error: profile-invalid$/);
});

test('a 1.1 profile keeps the chosen features, their plan and the milestone object, also without local files', async () => {
  const mapped: Raw = await read('jira-profile-1.1.json');
  assert.deepEqual(profile(mapped), mapped);
  assert.equal(profile(mapped).mode, 'external-only');
  const plan = (value: unknown) => ({ ...mapped, features: [{ id: '10015', plan: value }] });
  profile(plan({ from: 'item', itemId: '10052' }));
  for (const broken of [
    plan({ from: 'repository', path: '../plan.md' }),
    plan({ from: 'repository' }),
    plan({ from: 'item', path: 'plan.md' }),
    { ...mapped, features: [{ id: '1' }, { id: '1' }] },
    { ...mapped, features: [{ id: '1', items: [] }] },
    { ...mapped, features: [{ id: '1', items: ['2', '2'] }] },
    { ...mapped, milestone: 'release' },
    { ...mapped, token: 'secret' },
  ]) assert.throws(() => profile(broken), /^Error: profile-invalid$/);
  const old = await read('jira-profile.json');
  for (const member of ['types', 'features', 'milestone']) {
    assert.throws(() => profile({ ...old, [member]: mapped[member] }), /^Error: profile-invalid$/);
  }
});

test('comparing 1.0 with 1.1 reports nothing as changed, and synchronization keeps working from a 1.0 base', async () => {
  const base = parse(await read('jira-cloud-en.json'));
  const raw: Raw = await read('jira-cloud-en.json');
  const next: Raw = await read('jira-cloud-en-1.1.json');
  // The same observation, read by a 1.1 reader.
  const current = parse({ ...next, revision: raw.revision, items: next.items.map((item: Raw, index: number) =>
    ({ ...item, fields: raw.items[index].fields, coverage: item.coverage === 'observed' && item.parent.coverage !== 'unknown' ? 'observed' : item.coverage === 'unknown' ? 'unknown' : 'partial' })) });
  const impact = lifecycleImpact(current, base);
  assert.deepEqual(impact.fields.filter(field => field.state !== 'unknown'), []);
  assert.deepEqual(impact.dependencyChanges, []);
  assert.deepEqual(impact.affected, []);
  const hybrid = profile({ schemaVersion: '1.1', mode: 'hybrid', source: base.source, scope: base.scope,
    fields: [{ itemKind: 'requirement', fieldId: 'customfield_10032', role: 'criteria' }],
    bindings: [{ itemId: '10043', localPath: 'specs/billing.md' }] });
  const local = structuredClone(current);
  local.mode = 'hybrid';
  const field = local.items[1].fields[1];
  assert.equal(field.coverage, 'observed');
  field.evidence.original = field.evidence.original.replace('pending', 'open');
  assert.equal(reconcileSnapshots(hybrid, local, current, base).items[0].fields[0].state, 'local-change');
  const plan = await planFieldUpdates(hybrid, local, current, { ...base, mode: 'hybrid' }, { accountId: 'a', workspace: '/w' });
  assert.equal(plan.operations.length, 1);
});

test('a field that its type does not have is no change between two reads', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  next.items[0].fields[1] = { id: 'customfield_10032', coverage: 'not-applicable' };
  const capture = parse(next);
  assert.deepEqual(lifecycleImpact(capture, capture).fields.filter(field => field.itemId === '10042'), []);
});
