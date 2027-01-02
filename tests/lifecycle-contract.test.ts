import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  captureMilestonesOf, dependenciesUnread, inspectSourceSnapshot, linksOf, LifecycleSnapshotError, milestonesOf, parentOf, parseSourceSnapshot,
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
      assert.deepEqual(milestonesOf(booking), { coverage: 'observed', ids: [raw.milestones.entries[0].id] });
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
  assert.deepEqual(captureMilestonesOf(old), { coverage: 'unknown', entries: [] });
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
  assert.throws(() => parse({ ...old, milestones: { coverage: 'unknown', entries: [] } }), invalid);
  for (const coverage of ['forbidden', 'not-applicable']) {
    const field = (item: Raw) => { item.coverage = 'partial'; item.fields[1] = { id: 'customfield_10032', coverage }; };
    assert.throws(() => parse(withFirst(old, field)), invalid);
    parse(withFirst(next, field));
  }
  for (const member of ['unread', 'milestones']) {
    const without = { ...next };
    delete without[member];
    assert.throws(() => parse(without), invalid, `1.1 without ${member}`);
  }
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
  const whole = { ...next, coverage: 'complete', items: [item], unread: [], milestones: { coverage: 'observed', entries: [] } };
  assert.equal(parse(whole).coverage, 'complete');
  assert.throws(() => parse({ ...whole, unread: next.unread }), invalid);
  // Links and milestones have their own coverage.
  parse({ ...whole, items: [{ ...item, links: { coverage: 'unknown', entries: [] }, milestones: { coverage: 'unknown' } }] });
  for (const entry of [
    { reason: 'other', count: 1, itemIds: [] },
    { reason: 'limit', count: 0, itemIds: [] },
    { reason: 'limit', count: 1, itemIds: ['901', '902'] },
    { reason: 'limit', count: 2, itemIds: ['901', '901'] },
  ]) assert.throws(() => parse({ ...next, unread: [entry] }), invalid);
  parse({ ...next, unread: [{ reason: 'outside-scope', count: 7, itemIds: [] }] });
  // Without `count` there are at least the listed items, and how many more is unknown.
  for (const entry of [{ reason: 'limit', itemIds: [] }, { reason: 'limit', itemIds: ['901'] }]) {
    assert.deepEqual(unreadOf(parse({ ...next, unread: [entry] })), [entry]);
  }
  // Only items that are not in `items`, each one once.
  for (const unread of [
    [{ reason: 'forbidden', count: 1, itemIds: [next.items[0].id] }],
    [{ reason: 'limit', itemIds: ['901'] }, { reason: 'not-received', itemIds: ['901'] }],
  ]) assert.throws(() => parse({ ...next, unread }), invalid);
});

test('the milestones of a 1.1 capture say how much of them was read', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const [milestone] = next.milestones.entries;
  const listed = (coverage: string, entries: unknown[]) => () => parse({ ...next, milestones: { coverage, entries } });
  for (const coverage of ['observed', 'partial']) listed(coverage, [milestone])();
  for (const coverage of ['unknown', 'forbidden']) {
    listed(coverage, [])();
    assert.throws(listed(coverage, [milestone]), invalid);
  }
  for (const broken of [
    listed('absent', []),
    listed('observed', [milestone, milestone]),
    listed('observed', [{ ...milestone, object: 'release' }]),
    listed('observed', [{ ...milestone, due: { coverage: 'observed' } }]),
    listed('observed', [{ ...milestone, state: undefined }]),
    () => parse({ ...next, milestones: [milestone] }),
  ]) assert.throws(broken, invalid);
  // Dates are ISO dates or date-times; the state is the provider's own word.
  const dated = (member: 'start' | 'due' | 'state', value: string) => listed('observed', [{ ...milestone, [member]: { coverage: 'observed', value } }]);
  for (const member of ['start', 'due'] as const) {
    for (const value of ['2026-12-15', '2026-12-15T10:30:00Z', '2026-12-15T10:30:00.000+10:00']) dated(member, value)();
    for (const value of ['soon', '15/12/2026', '2026-13-01', '2026-12-15T10:30', 'December 2026']) assert.throws(dated(member, value), invalid, value);
  }
  dated('state', 'Sprint in flight')();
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
    // One id is one type, whatever it is called.
    types({ type: { name: 'Story', id: '1' }, kind: 'requirement' }, { type: { name: 'Task', id: '1' }, kind: 'task' }),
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

test('a redacted card stays among the items, and is not also listed as unread', async () => {
  for (const language of ['en', 'es']) {
    const snapshot = parse(await read(`github-projects-${language}-1.1.json`));
    const card = snapshot.items.find(item => item.id === 'PVTI_hidden')!;
    assert.equal(card.coverage, 'unknown');
    assert.deepEqual(card.fields, [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }]);
    assert.ok(unreadOf(snapshot)!.every(entry => !entry.itemIds.includes('PVTI_hidden')));
  }
});

test('a parent that 1.0 recorded as something other than an identifier is unknown', async () => {
  const raw: Raw = await read('github-projects-en.json');
  for (const original of [' PVTI_design', 'PVTI_design\n', 'x'.repeat(257)]) {
    raw.items[0].fields.push({ id: 'parent-project-item', coverage: 'observed',
      evidence: { format: 'text', revision: { kind: 'provider', value: '2' }, original, firstLine: 1 } });
    assert.deepEqual(parentOf(parse(raw).items[0]), { coverage: 'unknown' }, original);
    raw.items[0].fields.pop();
  }
});

test('dependencies that may not be read without permission are named as unread', async () => {
  assert.equal(dependenciesUnread({ id: 'dependencies', coverage: 'forbidden' }), true);
  assert.equal(dependenciesUnread({ id: 'body', coverage: 'forbidden' }), false);
});

test('impact reads "not part of this type" as empty, and a 1.0 unknown stays unknown', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const capture = (field: unknown) => {
    const copy = structuredClone(next);
    copy.items[0].coverage = 'partial';
    copy.items[0].fields[1] = field;
    return parse(copy);
  };
  const states = (before: unknown, after: unknown) => lifecycleImpact(capture(after), capture(before)).fields
    .filter(field => field.itemId === '10042').map(field => field.state);
  const gone = { id: 'customfield_10032', coverage: 'not-applicable' };
  const empty = { id: 'customfield_10032', coverage: 'absent' };
  const unknown = { id: 'customfield_10032', coverage: 'unknown' };
  assert.deepEqual(states(gone, empty), []);
  assert.deepEqual(states(empty, gone), []);
  assert.deepEqual(states(gone, next.items[0].fields[1]), ['presence-changed']);
  assert.deepEqual(states(unknown, gone), ['unknown']);
  assert.deepEqual(states(gone, unknown), ['unknown']);
});

test('the text of a capture has one line for each thing that was not read', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  next.unread = [
    { reason: 'type-not-mapped', type: { name: 'Bug', id: '10004' }, count: 1, itemIds: ['901'] },
    { reason: 'outside-scope', count: 7, itemIds: [] },
    { reason: 'not-received', itemIds: ['902', '903'] },
    { reason: 'forbidden', itemIds: ['904'] },
    { reason: 'limit', itemIds: [] },
  ];
  const lines = (language: 'en' | 'es') => snapshotText(inspectSourceSnapshot(parse(next)), language)
    .split('\n').filter(line => line.startsWith(language === 'en' ? 'Not read' : 'Sin leer'));
  assert.deepEqual(lines('en'), [
    'Not read: type not mapped · 1 item · type "Bug" · "901"',
    'Not read: outside the scope · 7 items',
    'Not read: not received · at least 2 items · "902", "903"',
    'Not read: no permission · at least 1 item · "904"',
    'Not read: limit reached · number unknown',
  ]);
  assert.deepEqual(lines('es'), [
    'Sin leer: tipo sin asignar · 1 elemento · tipo "Bug" · "901"',
    'Sin leer: fuera del ámbito · 7 elementos',
    'Sin leer: no recibido · al menos 2 elementos · "902", "903"',
    'Sin leer: sin permiso · al menos 1 elemento · "904"',
    'Sin leer: límite alcanzado · número desconocido',
  ]);
});

test('an unread entry can give the key of its items, each once', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const entry = (keys: unknown) => { next.unread = [{ reason: 'type-not-mapped', count: 2, itemIds: ['901', '902'], keys }]; return next; };
  const good = [{ id: '901', key: 'LAB-901' }];
  assert.deepEqual(parse(entry(good)).unread![0].keys, good);
  for (const bad of [[], [{ id: '904', key: 'LAB-904' }], [good[0], good[0]], [{ id: '901' }],
    // An issue has one key, and two never share it.
    [good[0], { id: '902', key: 'LAB-901' }]]) assert.throws(() => parse(entry(bad)), JSON.stringify(bad));
  next.unread = [{ reason: 'type-not-mapped', itemIds: ['901'], keys: good }, { reason: 'outside-scope', itemIds: ['902'], keys: [{ id: '902', key: 'LAB-901' }] }];
  assert.throws(() => parse(next));
});

test('an unread entry places its items once each, and a file without parents reads as before', async () => {
  const next: Raw = await read('jira-cloud-en-1.1.json');
  const entry = (parents?: unknown) => { next.unread = [{ reason: 'type-not-mapped', count: 3, itemIds: ['901', '902', '903'], ...parents !== undefined && { parents } }]; return next; };
  assert.equal('parents' in parse(entry()).unread![0], false);
  const good = [{ coverage: 'observed', id: '1', itemIds: ['901'] }, { coverage: 'absent', itemIds: ['902'] }];
  assert.deepEqual(parse(entry(good)).unread![0].parents, good);
  for (const bad of [[], [{ coverage: 'observed', itemIds: ['901'] }], [{ coverage: 'absent', id: '1', itemIds: ['901'] }], [{ coverage: 'absent', itemIds: [] }],
    [{ coverage: 'unknown', itemIds: ['901'] }], [{ coverage: 'absent', itemIds: ['904'] }], [good[0], { coverage: 'absent', itemIds: ['901'] }]])
    assert.throws(() => parse(entry(bad)), JSON.stringify(bad));
});
