import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyArtifact } from '../src/core/artifacts.js';
import { nativeInventory } from '../src/core/planning-native.js';
import { planningReport, planningReportWithActions } from '../src/core/planning.js';
import type { ChangeReport, StatusReportV1 } from '../src/core/types.js';
import { readPlanning } from '../src/node/planning.js';
import { selectProjectFolder } from '../src/web/import-selection.js';

// Each test pins one decision of the planning engine that a mutation could otherwise remove unnoticed.
const units = (files: Record<string, string>) => nativeInventory(Object.entries(files).map(([p, c]) => classifyArtifact(p, c)));
const read = (files: Record<string, string>) => planningReport(units(files), 'roadmap');
const by = (r: StatusReportV1, id: string) => r.units.find((u) => u.id === id)!;
const codes = (r: StatusReportV1, id: string) => by(r, id)?.issues.map((i) => i.code + ':' + i.line);
const event = (wp: string, lane: string, id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ wp_id: wp, at: '2026-01-01T00:00:00Z', event_id: id, to_lane: lane, ...extra });

test('completion: an unresolved dependency or a replacement keeps a done item open, so its dependants wait', () => {
  const r = read({
    'a/spec.md': 'Status: done\nDepends on: ghost',
    'b/spec.md': 'Status: done\nSuperseded-by: c',
    'c/spec.md': 'Status: planned',
    'd/spec.md': 'Status: planned\nDepends on: a, b',
    'e/spec.md': 'Status: planned\nDepends on: b',
  });
  assert.deepEqual(codes(r, 'a'), ['unresolved:2']);
  assert.deepEqual(codes(r, 'b'), []);
  assert.equal(by(r, 'd').review, 'review');
  assert.equal(by(r, 'e').review, 'review');
  assert.deepEqual(codes(r, 'e'), ['review-replacement:2']);
  assert.deepEqual(r.groups, []);
});

test('completion: only requires propagates an unfinished dependency; upstream does not', () => {
  const r = read({
    'a/spec.md': 'Status: planned',
    'b/spec.md': 'Status: done\nUpstream: a',
    'c/spec.md': 'Status: done\nDepends on: a',
  });
  assert.deepEqual(codes(r, 'b'), []);
  assert.deepEqual(codes(r, 'c'), ['inconsistent-dependency:2']);
});

test('review: a human checkpoint and a retired state hold an item for review, and neither enters the levels', () => {
  const r = read({
    'epic-x/tickets/tickets.toml': '[[entry]]\nid = 1\nafter = []\nhitl = true\n[[entry]]\nid = 2\nafter = []\nstatus = "parked"\n[[entry]]\nid = 3\nafter = []\n',
  });
  assert.equal(by(r, 'epic-x#1').review, 'review');
  assert.equal(by(r, 'epic-x#2').review, 'review');
  assert.equal(by(r, 'epic-x#3').review, 'prerequisites-recorded');
  assert.deepEqual(r.groups, [['epic-x#3']]);
});

test('levels: a replaced item and an unrefined item are kept out of the dependency order', () => {
  const r = read({
    'a/spec.md': 'Status: planned\nDepends on: none\nSuperseded-by: b',
    'b/spec.md': 'Status: planned\nDepends on: none',
    'epic-x/tickets/tickets.toml': '[[entry]]\nid = 1\nafter = []\n',
    'epic-x/tickets/story-1.md': '---\nid: 1\nrefined: false\n---\n',
  });
  assert.equal(by(r, 'epic-x#1').next, 'refine');
  assert.deepEqual(r.groups, [['b']]);
});

test('impact: a deleted definition still reaches its dependants, and a changed feature is named by its roadmap item', () => {
  const inventory = units({
    'roadmap.md': '### 1 — A [status: planned]\n- Spec dir: specs/a',
    'specs/a/spec.md': '# A',
    'b/spec.md': 'Depends on: gone',
  });
  const changes = (feature: string, path: string) =>
    ({ definitions: [{ feature, base: { path, line: 3 } }], checks: [], base: { commit: 'abc' } }) as unknown as ChangeReport;
  const affected = (c: ChangeReport) => planningReport(inventory, 'impact', c).affected.map((a) => a.id + (a.via ? '<' + a.via : '') + '@' + a.source.line);
  assert.deepEqual(affected(changes('gone', 'gone/spec.md')), ['gone@3', 'b<gone@1']);
  assert.deepEqual(affected(changes('specs/a', 'specs/a/spec.md')), ['roadmap.md#1@3']);
});

test('Markdown: code spans, checkboxes outside task sections and duplicate work packages are handled as written', () => {
  const r = read({
    'a/spec.md': '`Status: done`\nStatus: planned\n- [ ] not a task\n## Tasks\n- [x] a task',
    'kitty-specs/f/tasks/WP01-a.md': '# One',
    'kitty-specs/f/tasks/wp01.md': '# Again',
  });
  assert.deepEqual(by(r, 'a').states.map((s) => s.value), ['planned']);
  assert.deepEqual(by(r, 'a').tasks.map((t) => t.line), [5]);
  assert.deepEqual(codes(r, 'kitty-specs/f#WP01'), ['duplicate:1']);
});

test('roadmap: a duplicate item is named and its lines are not credited to the first; an empty roadmap is unrecognized', () => {
  const r = read({ 'roadmap.md': '### 1 — A [status: planned]\n### 1 — Again [status: done]\n- Depends on: 9\n' });
  assert.deepEqual(codes(r, 'roadmap.md#1'), ['duplicate:2']);
  assert.deepEqual(by(r, 'roadmap.md#1').links, []);
  assert.deepEqual(codes(read({ 'roadmap.md': '# Roadmap\n\nNothing yet.' }), 'roadmap.md'), ['unrecognized-roadmap:1']);
  assert.equal(by(read({ 'roadmap.md': '# Roadmap\n\n## Planned Specs\n' }), 'roadmap.md'), undefined);
});

test('Spec Kitty: events need a definition, annotations need a delta, event IDs are unique, front matter replaces links', () => {
  const k = 'kitty-specs/f/';
  const missing = read({ [k + 'status.events.jsonl']: event('WP09', 'done', 'a') });
  assert.deepEqual(codes(missing, 'kitty-specs/f#WP09'), ['missing-definition:1']);
  for (const log of [JSON.stringify({ kind: 'annotation' }), [event('WP01', 'done', 'a'), event('WP01', 'done', 'a')].join('\n')]) {
    const r = read({ [k + 'tasks/WP01-a.md']: '# One', [k + 'status.events.jsonl']: log });
    assert.ok(codes(r, 'kitty-specs/f#WP01').some((c) => c.startsWith('invalid:')), log);
  }
  const annotated = read({
    [k + 'tasks/WP01-a.md']: '# One',
    [k + 'status.events.jsonl']: [event('WP01', 'done', 'a'), JSON.stringify({ kind: 'annotation', delta: {} })].join('\n'),
  });
  assert.deepEqual(codes(annotated, 'kitty-specs/f#WP01'), []);
  const r = read({
    [k + 'tasks/WP01-a.md']: '---\nwork_package_id: WP07\ndependencies: [WP02]\n---\nDepends on: WP03',
    [k + 'tasks/WP02-b.md']: '# Two',
    [k + 'tasks/WP03-c.md']: '# Three',
  });
  assert.deepEqual(by(r, 'kitty-specs/f#WP01').links.map((l) => l.kind + ':' + l.target), ['requires:kitty-specs/f#WP02']);
  assert.deepEqual(codes(r, 'kitty-specs/f#WP01'), ['drift:2']);
});

test('BMAD: ticket rows are validated, duplicates named, after must be a list and unknown raises a question', () => {
  const tree = (body: string) => read({ 'epic-x/tickets/tickets.toml': body });
  for (const body of [
    'schema = 2\n[[entry]]\nid = 1\n',
    '[[entry]]\nid = "1"\n',
    '[[entry]]\nid = 1\n[[entry]]\nid = 1\n',
    '[[entry]]\nid = 1\nafter = "2"\n',
    '[[epic]]\nid = 1\nslug = "story-x"\n',
  ])
    assert.ok(tree(body).units.some((u) => u.issues.some((i) => i.code === 'invalid')), body);
  assert.deepEqual(codes(tree('[[entry]]\nid = 1\nunknown = "who pays?"\n'), 'epic-x#1'), ['question:1']);
  const twice = read({
    'program-p/tickets/tickets.toml': '[[entry]]\nid = 1\n',
    'initiative-p/tickets/tickets.toml': '[[entry]]\nid = 1\n',
  });
  assert.equal(twice.units.length, 2);
});

test('OpenSpec schemas: names, versions, rule IDs, single-level globs and skip_specs are checked', () => {
  const change = (schema: string, docs: Record<string, string> = {}, meta = 'schema: lean') =>
    read({
      'openspec/schemas/lean/schema.yaml': schema,
      'openspec/changes/x/.openspec.yaml': meta,
      'openspec/changes/x/proposal.md': '# P',
      ...Object.fromEntries(Object.entries(docs).map(([p, c]) => ['openspec/changes/x/' + p, c])),
    });
  const artifact = (r: StatusReportV1) => by(r, 'openspec/changes/x').artifacts?.map((a) => a.id + ':' + a.status);
  const issues = (r: StatusReportV1) => codes(r, 'openspec/changes/x');
  const rule = 'artifacts:\n  - id: proposal\n    generates: proposal.md\n    requires: []\n';
  assert.deepEqual(issues(change('name: other\nversion: 1\n' + rule)), ['custom-schema:1']);
  assert.deepEqual(issues(change('name: lean\nversion: 2\n' + rule)), ['custom-schema:1']);
  assert.ok(issues(change('name: lean\nversion: 1\n' + rule + '  - id: proposal\n    generates: p.md\n    requires: []\n'))[0].startsWith('custom-schema:'));
  assert.deepEqual(issues(change('name: lean\nversion: 1\n' + rule, {}, 'schema: "../x"')), ['custom-schema:1']);
  const glob = 'name: lean\nversion: 1\nartifacts:\n  - id: notes\n    generates: notes/*.md\n    requires: []\n';
  assert.deepEqual(artifact(change(glob, { 'notes/deep/a.md': '# A' })), ['notes:ready']);
  assert.deepEqual(artifact(change(glob, { 'notes/a.md': '# A' })), ['notes:done']);
  const skipped = read({
    'openspec/changes/x/.openspec.yaml': 'schema: spec-driven\nskip_specs: true',
    'openspec/changes/x/proposal.md': '# P',
    'openspec/changes/x/design.md': '# D',
  });
  assert.deepEqual(artifact(skipped), ['proposal:done', 'specs:skipped', 'design:done', 'tasks:ready']);
});

test('surfaces: the report echoes the base it used, and an oversized issue export is refused', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'st-decisions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'spec.md'), 'Issues: #1');
  await writeFile(join(root, 'issues.json'), '[' + ' '.repeat(1_000_001) + ']');
  await assert.rejects(readPlanning(root, 'status', { issues: true }), /too large|exceeds|1 MB|limit/i);
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-q', '--allow-empty', '-m', 'base'], { cwd: root });
  assert.equal((await readPlanning(root, 'impact', { base: 'HEAD' })).scope?.base, 'HEAD');
});

test('folder import skips framework templates among planning files and paths that leave the folder', () => {
  const file = (path: string) => {
    const f = new File([], path.split('/').at(-1)!);
    Object.defineProperties(f, { size: { value: 1 }, webkitRelativePath: { value: path } });
    return f;
  };
  const { selected } = selectProjectFolder([
    file('project/specs/a/spec.md'),
    file('project/.specify/templates/roadmap.md'),
    file('project/specs/../roadmap.md'),
    file('project//roadmap.md'),
    file('elsewhere/specs/b/spec.md'),
  ]);
  assert.deepEqual(selected.map((s) => s.path), ['specs/a/spec.md']);
});

test('a roadmap item that takes over an unrefined ticket cites where refinement was recorded', () => {
  const { report, actionSources } = planningReportWithActions(
    units({
      'roadmap.md': '### 1 — Ticket [status: planned]\n- Spec dir: epic-x#1',
      'epic-x/tickets/tickets.toml': '[[entry]]\nid = 1\nafter = []\n',
      'epic-x/tickets/story-1.md': '---\nid: 1\nrefined: false\n---\n',
    }),
    'roadmap',
  );
  assert.equal(by(report, 'roadmap.md#1').next, 'refine');
  assert.deepEqual(actionSources.get('roadmap.md#1'), [{ path: 'epic-x/tickets/story-1.md', line: 3 }]);
  assert.ok(report.units.every((u) => !('refinedAt' in u)), 'reader bookkeeping stays out of the report');
});
