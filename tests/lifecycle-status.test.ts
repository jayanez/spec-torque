import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { promisify } from 'node:util';
import { parseSourceSnapshot } from '../src/core/lifecycle.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { inspectLifecycle, lifecycleInspectionText } from '../src/core/lifecycle-inspection.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { lifecycleStatus } from '../src/core/lifecycle-status.js';

type Raw = Record<string, any>;
const read = async (file: string): Promise<Raw> => JSON.parse(await readFile('fixtures/lifecycle/' + file, 'utf8'));
const parse = (value: unknown) => parseSourceSnapshot(JSON.stringify(value));
const github = () => read('github-projects-en-1.1.json');
const entry = (report: ReturnType<typeof lifecycleStatus>, id: string) => report.items.find(item => item.id === id)!;
const field = (id: string, original: string) => ({ id, coverage: 'observed',
  evidence: { format: 'text', revision: { kind: 'provider', value: '2' }, original, firstLine: 1 } });
const item = (id: string, extra: Raw = {}): Raw => ({
  id, kind: 'task', coverage: 'observed', fields: [], dependencies: [], type: { name: 'Task' }, parent: { coverage: 'absent' },
  links: { coverage: 'observed', entries: [] }, stateCategory: 'open', milestones: { coverage: 'unknown' }, ...extra,
});
const capture = async (items: Raw[], extra: Raw = {}) => parse({
  ...await github(), coverage: 'partial', items, unread: [], milestones: { coverage: 'unknown', entries: [] }, ...extra,
});
const under = (id: string) => ({ parent: { coverage: 'observed', id } });

test('a cycle of parents is named on each of its items, and none of them is ordered', async () => {
  const snapshot = await capture([
    item('a', under('b')),
    item('b', under('c')),
    item('c', { ...under('a'), links: { coverage: 'observed', entries: [{ kind: 'child', name: 'child', target: 'b' }] } }),
    item('d'),
  ]);
  const report = lifecycleStatus(snapshot, 'roadmap');
  for (const id of ['a', 'b', 'c']) {
    assert.ok(entry(report, id).issues.includes('parent-cycle'), id);
    assert.equal(entry(report, id).next, 'reconcile');
  }
  assert.deepEqual(entry(report, 'd').issues, []);
  assert.deepEqual(report.groups, [['d']]);
});

test('an unmet dependency blocks only when it is proven, and a cycle of them is named', async () => {
  const snapshot = await capture([
    item('open'),
    item('waits', { dependencies: ['open'] }),
    item('done', { stateCategory: 'closed' }),
    item('ready', { dependencies: ['done'] }),
    item('unsure', { dependencies: ['gone', 'quiet'] }),
    item('quiet', { stateCategory: 'unknown' }),
    item('blocker', { links: { coverage: 'observed', entries: [{ kind: 'blocks', name: 'blocks', target: 'blocked' }] } }),
    item('blocked'),
    item('x', { dependencies: ['y'] }),
    item('y', { dependencies: ['x'] }),
  ]);
  const report = lifecycleStatus(snapshot, 'roadmap');
  assert.deepEqual(entry(report, 'waits').blockedBy, ['open']);
  assert.deepEqual(entry(report, 'waits').unknownBlockers, []);
  assert.deepEqual([entry(report, 'waits').review, entry(report, 'waits').next], ['blocked', 'resolve-dependency']);
  assert.deepEqual(entry(report, 'ready').dependencies, ['done']);
  assert.deepEqual([entry(report, 'ready').review, entry(report, 'ready').next], ['prerequisites-recorded', 'review-evidence']);
  assert.deepEqual(entry(report, 'unsure').blockedBy, []);
  assert.deepEqual(entry(report, 'unsure').unknownBlockers, ['gone', 'quiet']);
  assert.deepEqual([entry(report, 'unsure').review, entry(report, 'unsure').next], ['review', 'review-evidence']);
  assert.deepEqual(entry(report, 'blocked').blockedBy, ['blocker']);
  assert.ok(entry(report, 'x').issues.includes('requires-cycle'));
  assert.ok(entry(report, 'y').issues.includes('requires-cycle'));
  assert.deepEqual(report.groups, [['blocker', 'open', 'quiet', 'ready'], ['blocked', 'waits']]);
});

test('a target that the capture does not hold stays visible and proves nothing', async () => {
  const snapshot = await capture([
    item('story', { dependencies: ['dep'], ...under('epic'),
      links: { coverage: 'observed', entries: [{ kind: 'child', name: 'child', target: 'sub' },
        { kind: 'related', name: 'relates to', target: 'other' },
        { kind: 'pull-request', name: 'Pull Request', target: 'https://example.com/pr/1' }] } }),
  ]);
  const report = lifecycleStatus(snapshot, 'status');
  assert.deepEqual(report.unseen.map(entry => `${entry.relation}:${entry.target}`),
    ['depends-on:dep', 'parent:epic', 'child:sub', 'related:other']);
  assert.deepEqual(entry(report, 'story').progress, { closed: 0, total: 1, unknown: 1, removed: 0, atLeast: true });
  const text = lifecycleInspectionText(inspectLifecycle(snapshot, undefined, undefined, undefined, 'status'), 'en');
  assert.match(text, /Not in this capture: "epic"/);
  assert.match(text, /pull-request "Pull Request" "https:\/\/example.com\/pr\/1"/);
  assert.match(text, /do not verify implementation/);
});

test('the state of an issue against the state of its Project', async () => {
  const project = (status: string) => field('project-field:PVTSSF_1', JSON.stringify({ name: 'Status', value: status }));
  const snapshot = await capture([
    item('closed-early', { stateCategory: 'closed', fields: [field('state', 'CLOSED'), project('In Progress')] }),
    item('left-open', { fields: [field('state', 'OPEN'), project('Done')] }),
    item('agreed', { stateCategory: 'closed', fields: [field('state', 'CLOSED'), project('Done')] }),
    item('stopped', { fields: [project('Blocked')] }),
  ]);
  const report = lifecycleStatus(snapshot, 'status');
  assert.deepEqual(entry(report, 'closed-early').issues, ['issue-closed']);
  assert.deepEqual(entry(report, 'left-open').issues, ['issue-open']);
  assert.deepEqual(entry(report, 'agreed').issues, []);
  assert.deepEqual(entry(report, 'closed-early').states, [{ fieldId: 'state', value: 'CLOSED', revision: '2', line: 1 },
    { fieldId: 'project-field:PVTSSF_1', value: 'In Progress', revision: '2', line: 1 }]);
  assert.equal(entry(report, 'stopped').review, 'blocked');
  // A disagreement is not a closed item.
  assert.deepEqual(report.progress, { closed: 1, total: 4, unknown: 2, removed: 0, atLeast: false });
});

test('progress counts closed, total and unknown apart, with what was not read', async () => {
  const snapshot = await capture([
    item('epic', { kind: 'specification', stateCategory: 'closed' }),
    item('a', { ...under('epic'), stateCategory: 'closed' }),
    item('b', under('epic')),
    item('c', { ...under('epic'), stateCategory: 'unknown' }),
    item('d', { ...under('epic'), stateCategory: 'removed' }),
  ], { unread: [{ reason: 'outside-scope', count: 3, itemIds: [] }] });
  const report = lifecycleStatus(snapshot, 'status');
  assert.deepEqual(report.progress, { closed: 2, total: 7, unknown: 4, removed: 1, atLeast: false });
  assert.deepEqual(entry(report, 'epic').progress, { closed: 1, total: 3, unknown: 1, removed: 1, atLeast: true });
  assert.deepEqual(entry(report, 'epic').issues, ['open-tasks']);
  const uncounted = await capture([item('a')], { unread: [{ reason: 'limit', itemIds: [] }] });
  assert.equal(lifecycleStatus(uncounted, 'status').progress.atLeast, true);
});

test('a 1.0 capture says what it does not know', async () => {
  const report = lifecycleStatus(parse(await read('jira-cloud-en.json')), 'status');
  assert.equal(report.progress.closed, 0);
  assert.equal(report.progress.unknown, report.progress.total);
  assert.equal(report.progress.atLeast, true);
  assert.ok(report.items.every(item => item.category === 'unknown' && item.blockedBy.length === 0));
});

test('the roadmap groups the captured milestones', async () => {
  const snapshot = parse(await github());
  const report = lifecycleStatus(snapshot, 'roadmap');
  assert.equal(report.milestones?.entries[0].id, 'MI_fixture');
  assert.deepEqual(report.milestones?.entries[0].items, ['PVTI_booking']);
  assert.deepEqual(report.milestones?.entries[0].progress, { closed: 1, total: 1, unknown: 0, removed: 0, atLeast: true });
  assert.equal(report.milestones?.unknownItems, 4);
  assert.equal(lifecycleStatus(snapshot, 'status').milestones, undefined);
  const profile = parseSourceProfile(JSON.stringify({ schemaVersion: '1.1', mode: 'external-only', source: snapshot.source,
    scope: snapshot.scope, fields: [], bindings: [], milestone: 'version' }));
  assert.deepEqual(lifecycleStatus(snapshot, 'roadmap', undefined, profile).milestones?.entries, []);
});

test('a change made only at the provider is reported through the recorded links', async () => {
  const items = [
    item('epic', { kind: 'specification', fields: [field('body', 'one')] }),
    item('story', under('epic')),
    item('source', { fields: [field('body', 'one')],
      links: { coverage: 'observed', entries: [{ kind: 'blocks', name: 'blocks', target: 'target' }] } }),
    item('target'),
    item('moved', under('epic')),
    item('linked'),
  ];
  const base = await capture(items);
  const next = structuredClone(items);
  next[0].fields = [field('body', 'two')];
  next[2].fields = [field('body', 'two')];
  next[4].parent = { coverage: 'absent' };
  next[5].links.entries = [{ kind: 'commit', name: 'commit', target: 'abc' }];
  const impact = lifecycleImpact(await capture(next), base);
  assert.deepEqual(impact.parentChanges, [{ itemId: 'moved', before: 'epic', after: null }]);
  assert.deepEqual(impact.linkChanges, [{ itemId: 'linked', added: [{ kind: 'commit', name: 'commit', target: 'abc' }], removed: [] }]);
  assert.deepEqual(impact.affected.map(entry => [entry.itemId, entry.via, entry.evidence.through]), [
    ['story', 'epic', 'parent'], ['target', 'source', 'blocks'],
  ]);
  const members = lifecycleImpact(parse(await read('jira-cloud-en.json')), parse(await read('jira-cloud-base.json')));
  assert.ok(!('parentChanges' in members) && !('linkChanges' in members));
});

test('both languages read the same report, and --view is a choice of status or roadmap', async () => {
  const cli = (...args: string[]) => promisify(execFile)(process.execPath,
    ['--import', 'tsx', 'src/cli.ts', 'lifecycle-snapshot', 'fixtures/lifecycle/github-projects-en-1.1.json', ...args]);
  const { stdout } = await cli('--view', 'roadmap');
  assert.match(stdout, /Milestone "Milestone 1"/);
  assert.match(stdout, /Document dependency level 1/);
  const spanish = await cli('--view', 'status', '--language', 'es');
  assert.match(spanish.stdout, /no verifican la implementación/);
  assert.doesNotMatch(stdout + spanish.stdout, /undefined|\{\{/);
  const json = JSON.parse((await cli('--view', 'status', '--item', 'PVTI_task', '--json')).stdout);
  assert.deepEqual(json.status.items.map((entry: Raw) => entry.id), ['PVTI_task']);
  assert.ok(!('status' in JSON.parse((await cli('--json')).stdout)));
  await assert.rejects(cli('--view', 'impact'), /--view takes status or roadmap/);
});
