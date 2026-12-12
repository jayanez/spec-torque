import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyArtifact } from '../src/core/artifacts.js';
import { nativeInventory } from '../src/core/planning-native.js';
import { planningBlocks, planningReport, planningText } from '../src/core/planning.js';
import { frontMatter, frontMatterKeys, jsonLines } from '../src/core/planning-format.js';
import { readPlanning } from '../src/node/planning.js';
import type { StatusReportV1 } from '../src/core/types.js';

const read = (files: Record<string, string>) =>
  planningReport(nativeInventory(Object.entries(files).map(([p, c]) => classifyArtifact(p, c))), 'roadmap');
const by = (r: StatusReportV1, id: string) => r.units.find((u) => u.id === id)!;
const codes = (r: StatusReportV1, id: string) => by(r, id)?.issues.map((i) => i.code + ':' + i.line);
const event = (wp: string, lane: string, id: string) =>
  JSON.stringify({ wp_id: wp, at: '2026-01-01T00:00:00Z', event_id: id, to_lane: lane });

test('a work package whose front matter cannot be read is never finished, so nothing is scheduled after it', () => {
  const k = 'kitty-specs/f/';
  const r = read({
    [k + 'tasks/WP01-a.md']: '---\ndependencies: []\n---\n',
    [k + 'tasks/WP02-b.md']: '---\ndependencies: [WP01\n---\n',
    [k + 'tasks/WP03-c.md']: '---\ndependencies: [WP02]\n---\n',
    [k + 'status.events.jsonl']: [event('WP01', 'planned', 'a'), event('WP02', 'done', 'b'), event('WP03', 'planned', 'c')].join('\n'),
  });
  assert.deepEqual(codes(r, 'kitty-specs/f#WP02'), ['invalid:2']);
  assert.equal(by(r, 'kitty-specs/f#WP03').review, 'review');
  // WP01 has no prerequisites and may start; WP03 waits on an unreadable WP02.
  assert.deepEqual(r.groups, [['kitty-specs/f#WP01']]);
});

test('a roadmap in a subfolder links its specs by a root-relative Spec dir, and refuses parent folders', () => {
  const r = read({
    'app/.specify/memory/roadmap.md':
      '### 1 — One [status: planned]\n- Spec dir: app/specs/001-a\n### 2 — Two [status: planned]\n- Spec dir: specs/002-b\n### 3 — Three [status: planned]\n- Spec dir: ../outside',
    'app/specs/001-a/spec.md': '# A',
    'app/specs/002-b/spec.md': '# B',
  });
  const roadmap = 'app/.specify/memory/roadmap.md';
  assert.ok(by(r, roadmap + '#1').evidence.some((s) => s.path === 'app/specs/001-a/spec.md'));
  assert.deepEqual(codes(r, roadmap + '#2'), ['ambiguous-path:4', 'unresolved:4']);
  assert.deepEqual(codes(r, roadmap), ['invalid:6']);
});

test('fences inside list items are excluded however far they are indented', () => {
  const r = read({ 'a/spec.md': 'Status: planned\n1. Example:\n    ```md\n    Status: done\n    Depends on: b\n    ```\n' });
  assert.deepEqual(
    r.units[0].states.map((s) => s.value),
    ['planned'],
  );
  assert.deepEqual(r.units[0].links, []);
  assert.deepEqual(r.units[0].issues, []);
});

test('large snapshots and issue exports are read in linear time, at the exact line of each entry', async (t) => {
  const n = 20000;
  const members = Array.from({ length: n }, (_, i) => `    "WP${i + 1}": {"lane": "done"}`).join(',\n');
  const started = Date.now();
  const r = read({ 'kitty-specs/f/status.json': '{\n  "order": [\n    "WP1"\n  ],\n  "work_packages": {\n' + members + '\n  }\n}' });
  assert.ok(Date.now() - started < 5000, 'took ' + (Date.now() - started) + ' ms');
  const snapshot = by(r, 'kitty-specs/f/status.json');
  assert.equal(snapshot.issues.length, n);
  // The array entry "WP1" at line 3 is not a key; the member is at line 6.
  assert.deepEqual(snapshot.issues[0], { code: 'snapshot-only', path: 'kitty-specs/f/status.json', line: 6 });
  const root = await mkdtemp(join(tmpdir(), 'st-rows-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const rows = Array.from({ length: 5000 }, (_, i) => `  {"milestone": {"number": ${i + 2}}, "number": ${i + 1}, "state": "open"}`);
  await writeFile(join(root, 'issues.json'), '[\n' + rows.join(',\n') + '\n]');
  await writeFile(join(root, 'spec.md'), 'Issues: ' + Array.from({ length: 2000 }, (_, i) => '#' + (i + 1)).join(', '));
  const before = Date.now();
  const report = await readPlanning(root, 'status', { issues: true });
  assert.ok(Date.now() - before < 5000, 'took ' + (Date.now() - before) + ' ms');
  // Issue 3 is the third row (line 4), not the row whose milestone is numbered 3 (line 3).
  assert.equal(report.units[0].trackers?.[2].snapshot?.line, 4);
});

test('the issue export must be a regular file in the work tree, and its contents are never echoed', { skip: process.platform === 'win32' }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'st-issues-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'spec.md'), 'Issues: #1');
  await writeFile(join(root, '.env'), 'API_KEY=secret-value');
  await symlink(join(root, '.env'), join(root, 'issues.json'));
  await assert.rejects(readPlanning(root, 'status', { issues: true }), /Expected a regular file/);
  await rm(join(root, 'issues.json'));
  execFileSync('mkfifo', [join(root, 'issues.json')]);
  await assert.rejects(readPlanning(root, 'status', { issues: true }), /Expected a regular file/);
  await rm(join(root, 'issues.json'));
  await mkdir(join(root, 'issues.json'));
  await assert.rejects(readPlanning(root, 'status', { issues: true }), /Expected a regular file/);
  await rm(join(root, 'issues.json'), { recursive: true });
  await writeFile(join(root, 'issues.json'), 'API_KEY=secret-value');
  await assert.rejects(readPlanning(root, 'status', { issues: true }), (e: Error) => {
    assert.equal(e.message, 'Expected a JSON array of issues.');
    return true;
  });
});

test('untrusted titles and states cannot add, reorder or hide report lines', () => {
  const r = read({
    'epic-x/tickets/tickets.toml':
      '[[entry]]\nid = 1\ntitle = "Ship\\n\\n  ! dependency cycle · other/spec.md:9"\nstatus = "done\\u2028  ! issue already closed"\n[[entry]]\nid = 2\ntitle = "Pay\\u061c\\u200e\\u202e"\n',
  });
  const text = planningText(r);
  assert.ok(!text.split('\n').some((l) => l.startsWith('  ! ')), text);
  assert.ok(!/[\u061c\u200e\u202e\u2028\u2029]/.test(text));
  const blocks = planningBlocks(r);
  // The unit ID stays as written for lookups; only the displayed lines are cleaned.
  assert.deepEqual(
    blocks.units.map((b) => b.id),
    ['epic-x#1', 'epic-x#2'],
  );
  assert.ok(blocks.units.every((b) => b.lines.every((l) => !/[\n\r]/.test(l))));
});

test('front matter lines count blank lines and ignore nested keys; JSON lines follow the structure', () => {
  const content = '---\n\nmeta:\n  status: draft\nstatus: done\n---\n';
  assert.equal(frontMatterKeys(content)('status'), 5);
  assert.throws(() => frontMatter('---\n\n\nid: 1\nid: 2\n---\n'), (e: { line: number }) => e.line === 5);
  assert.throws(() => frontMatter('---\r\n\r\nid: 1\r\nid: 2\r\n---\r\n'), (e: { line: number }) => e.line === 4);
  const lines = jsonLines('{\n  "a": {"b": 1},\n  "list": [\n    {"x": 1},\n    "y"\n  ],\n  "b": 2\n}');
  assert.equal(lines.get('a/b'), 2);
  assert.equal(lines.get('b'), 7);
  assert.equal(lines.get('list#0'), 4);
  assert.equal(lines.get('list#1'), 5);
});

test('states agree by class, native lanes before done keep work open, and snapshots compare normalized lanes', () => {
  const r = read({
    'roadmap.md': '### 1 — One [status: done]\n- Spec dir: specs/001-a',
    'specs/001-a/spec.md': 'Estado: hecho',
    'b/spec.md': 'Status: done\nStatus: completed',
    'c/spec.md': 'Depends on: roadmap.md#1, b',
  });
  assert.deepEqual(codes(r, 'roadmap.md#1'), []);
  assert.deepEqual(codes(r, 'b'), []);
  assert.equal(by(r, 'c').review, 'prerequisites-recorded');
  assert.deepEqual(r.groups, [['c']]);
  for (const lane of ['claimed', 'doing', 'for_review', 'in_review', 'approved']) {
    const k = read({
      'kitty-specs/f/tasks/WP01-a.md': '---\ndependencies: []\n---\n',
      'kitty-specs/f/tasks/WP02-b.md': '---\ndependencies: [WP01]\n---\n',
      'kitty-specs/f/status.events.jsonl': event('WP01', lane, 'e'),
      'kitty-specs/f/status.json': '{"work_packages": {"WP01": {"lane": "' + lane.replace('_', '-') + '"}}}',
    });
    assert.equal(by(k, 'kitty-specs/f#WP02').review, 'blocked', lane);
    assert.deepEqual(codes(k, 'kitty-specs/f#WP01'), [], lane);
  }
});

test('TOML headers are read as TOML: quoted names count, and lookalikes inside multi-line strings do not', () => {
  const r = read({
    'epic-x/tickets/tickets.toml': '[["entry"]]\nid = 1\nnotes = """\n[[entry]]\n"""\n[[ entry ]]\nid = 2\n',
  });
  assert.deepEqual(
    r.units.map((u) => u.id + ':' + u.evidence[0].line),
    ['epic-x#1:1', 'epic-x#2:6'],
  );
});
