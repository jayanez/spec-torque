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
  assert.deepEqual(codes(r, roadmap + '#3'), ['invalid:6']);
  assert.equal(by(r, roadmap), undefined);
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

test('a Spec dir adds the spec tasks to the roadmap item, so an open item task keeps it unfinished', () => {
  const r = read({
    'roadmap.md': '### 1 — A [status: done]\n- Spec dir: specs/001-a\n#### Tasks\n- [ ] deploy to prod\n### 2 — B [status: planned]\n- Depends on: 1',
    'specs/001-a/spec.md': 'Status: done',
    'specs/001-a/tasks.md': '- [x] T001 build',
  });
  const item = by(r, 'roadmap.md#1');
  assert.deepEqual(item.tasks.map((t) => t.path + ':' + t.line + ':' + t.checked), ['roadmap.md:4:false', 'specs/001-a/tasks.md:1:true']);
  assert.deepEqual(codes(r, 'roadmap.md#1'), ['open-tasks:4']);
  assert.equal(by(r, 'roadmap.md#2').review, 'blocked');
  assert.deepEqual(r.groups, []);
});

test('a Spec dir accepts accented names, spaces and backslashes, and reports a malformed value on its item', () => {
  const r = read({
    'roadmap.md': [
      '### 1 — Facturación [estado: hecho]',
      '- Spec dir: specs/002-facturación',
      '### 2 — Reservas [estado: hecho]',
      '- Spec dir: specs\\003-reservas\\',
      '### 3 — Pagos [estado: hecho]',
      '- Spec dir: specs/004 pagos',
      '### 4 — Fuera [estado: hecho]',
      '- Spec dir: /etc',
      '### 5 — Vacío [estado: hecho]',
      '- Spec dir: specs//x',
      '### 6 — Siguiente [estado: planificado]',
      '- Depende de: 1, 2, 3',
      '### 7 — Versión [estado: hecho]',
      '- Spec dir: "specs/005-a (v2)"',
      '### 8 — Relleno [estado: hecho]',
      '- Spec dir: specs/ 006',
      '### 9 — Ausente [estado: hecho]',
      '- Spec dir: specs/007',
    ].join('\n'),
    'specs/002-facturación/spec.md': 'Estado: planificado',
    'specs/003-reservas/spec.md': 'Estado: hecho',
    'specs/004 pagos/spec.md': 'Estado: hecho',
    'specs/005-a (v2)/spec.md': 'Estado: hecho',
  });
  assert.deepEqual(codes(r, 'roadmap.md#1'), ['conflict:1']);
  assert.ok(by(r, 'roadmap.md#2').evidence.some((s) => s.path === 'specs/003-reservas/spec.md'));
  assert.deepEqual(codes(r, 'roadmap.md#2'), []);
  assert.deepEqual(codes(r, 'roadmap.md#3'), []);
  assert.deepEqual(codes(r, 'roadmap.md#4'), ['invalid:8']);
  assert.deepEqual(codes(r, 'roadmap.md#5'), ['invalid:10']);
  assert.deepEqual(codes(r, 'roadmap.md#7'), []);
  assert.ok(by(r, 'roadmap.md#7').evidence.some((s) => s.path === 'specs/005-a (v2)/spec.md'));
  assert.deepEqual(codes(r, 'roadmap.md#8'), ['invalid:16']);
  assert.deepEqual(codes(r, 'roadmap.md#9'), ['unresolved:18']);
  // Item 1 conflicts, so item 6 is not scheduled after it.
  assert.ok(!r.groups.flat().includes('roadmap.md#6'));
});

test('native metadata of a linked feature reaches its roadmap item, readable or not', () => {
  const r = read({
    'roadmap.md': '### 1 — A [status: done]\n- Spec dir: openspec/changes/x\n### 2 — B [status: planned]\n- Depends on: 1',
    'openspec/changes/x/proposal.md': '# Proposal',
    'openspec/changes/x/.openspec.yaml': 'schema: spec-driven',
  });
  assert.equal(by(r, 'openspec/changes/x'), undefined, 'no orphan unit for the change');
  const item = by(r, 'roadmap.md#1');
  assert.deepEqual(item.artifacts?.map((a) => a.id + ':' + a.status), ['proposal:done', 'specs:ready', 'design:ready', 'tasks:blocked']);
  assert.ok(item.issues.some((i) => i.code === 'not-observed'));
  assert.equal(by(r, 'roadmap.md#2').review, 'review');
  assert.deepEqual(r.groups, []);
  const unreadable = read({
    'roadmap.md': '### 1 — A [status: done]\n- Spec dir: openspec/changes/x',
    'openspec/changes/x/proposal.md': '# Proposal',
    'openspec/changes/x/.openspec.yaml': 'schema: [',
  });
  assert.deepEqual(codes(unreadable, 'roadmap.md#1'), ['invalid:1']);
});

test('a byte order mark does not hide front matter, JSON or TOML', () => {
  const bom = '\uFEFF';
  const k = 'kitty-specs/f/';
  const r = read({
    [k + 'tasks/WP01-a.md']: bom + '---\ndependencies: [WP02]\n---\n',
    [k + 'tasks/WP02-b.md']: '---\ndependencies: []\n---\n',
    [k + 'status.events.jsonl']: bom + [event('WP01', 'done', 'a'), event('WP02', 'planned', 'b')].join('\n'),
    [k + 'status.json']: bom + '{"work_packages": {"WP01": {"lane": "done"}, "WP02": {"lane": "planned"}}}',
    'epic-x/tickets/tickets.toml': bom + '[[entry]]\nid = 1\nstatus = "done"\n',
  });
  assert.deepEqual(codes(r, k + 'tasks/WP01-a.md'), undefined);
  assert.deepEqual(codes(r, k + 'WP01'), undefined);
  assert.deepEqual(codes(r, 'kitty-specs/f#WP01'), ['inconsistent-dependency:2']);
  assert.deepEqual(codes(r, k + 'status.json'), undefined);
  assert.deepEqual(codes(r, 'epic-x#1'), []);
  assert.ok(!r.units.some((u) => u.issues.some((i) => i.code === 'invalid')), JSON.stringify(r.units.map((u) => u.issues)));
});

test('an unreadable event log leaves every work package of its feature with the problem', () => {
  const k = 'kitty-specs/f/';
  const r = read({
    [k + 'tasks/WP01-a.md']: '---\ndependencies: []\n---\n',
    [k + 'tasks/WP02-b.md']: '---\ndependencies: [WP01]\n---\n',
    'kitty-specs/g/tasks/WP01-a.md': '---\ndependencies: []\n---\n',
    [k + 'status.events.jsonl']: [event('WP01', 'done', 'a'), event('WP02', 'in_progress', 'b'), '{"wp_id": "WP0'].join('\n'),
  });
  assert.deepEqual(codes(r, 'kitty-specs/f#WP01'), ['invalid:3']);
  assert.deepEqual(codes(r, 'kitty-specs/f#WP02'), ['invalid:3']);
  assert.deepEqual(codes(r, 'kitty-specs/g#WP01'), []);
  assert.deepEqual(r.groups, [['kitty-specs/g#WP01']]);
});

test('two BMAD stories for one ticket are a duplicate, and only the first by path is applied, in any file order', () => {
  const files: [string, string][] = [
    ['epic-x/tickets/tickets.toml', '[[entry]]\nid = 1\nafter = []\n'],
    ['epic-x/tickets/story-b.md', '---\nid: 1\nrefined: false\n---\n'],
    ['epic-x/tickets/story-a.md', '---\nid: 1\nrefined: true\n---\n'],
  ];
  for (const order of [files, [...files].reverse()]) {
    const u = by(read(Object.fromEntries(order)), 'epic-x#1');
    assert.deepEqual(u.issues.map((i) => i.code + ':' + i.path + ':' + i.line), ['duplicate:epic-x/tickets/story-b.md:2']);
    assert.equal(u.refined, true);
  }
});

test('lines inside an HTML comment are not fields, as fenced lines are not', () => {
  const r = read({
    'a/spec.md': 'Status: planned\n<!--\nStatus: done\n```\nDepends on: b\n-->\n<!-- Status: done -->\n```md\n<!--\n```\n<!-->\nMilestone: M1\n<!--->\nUpstream: c',
  });
  assert.deepEqual(r.units[0].states.map((s) => s.value), ['planned']);
  assert.deepEqual(r.units[0].links.map((l) => l.kind + ':' + l.target), ['upstream:c']);
  assert.equal(r.units[0].milestone, 'M1');
});

test('English and Spanish status words close, keep open and retire alike', () => {
  const pairs = [
    ['parked', 'aparcado'], ['undecided', 'sin decidir'], ['needs info', 'necesita información'],
    ['approved', 'aprobado'], ['for review', 'para revisión'], ['review', 'revisión'], ['claimed', 'asignado'],
    ['doing', 'haciendo'], ['ready for dev', 'listo para desarrollo'], ['backlog', 'por hacer'],
  ];
  const review = (state: string) => by(read({ 'a/spec.md': 'Status: ' + state + '\nDepends on: none' }), 'a').review;
  for (const [en, es] of pairs) assert.equal(review(es), review(en), en + ' / ' + es);
});

test('impact counts OpenSpec metadata and snapshot drift as changes to their unit', () => {
  const units = nativeInventory(
    Object.entries({
      'openspec/changes/x/proposal.md': '# Proposal',
      'openspec/changes/x/specs/a.md': '# A',
      'openspec/changes/x/design.md': '# D',
      'openspec/changes/x/tasks.md': '- [ ] T1',
      'openspec/changes/x/.openspec.yaml': 'schema: spec-driven',
      'kitty-specs/f/tasks/WP01-a.md': '---\ndependencies: []\n---\n',
      'kitty-specs/f/status.events.jsonl': event('WP01', 'done', 'a'),
      'kitty-specs/f/status.json': '{"work_packages": {"WP01": {"lane": "planned"}}}',
    }).map(([p, c]) => classifyArtifact(p, c)),
  );
  const affected = (path: string) => planningReport(units, 'impact', undefined, new Set([path])).affected.map((a) => a.id + '@' + a.source.path);
  assert.deepEqual(affected('openspec/changes/x/.openspec.yaml'), ['openspec/changes/x@openspec/changes/x/.openspec.yaml']);
  assert.deepEqual(affected('kitty-specs/f/status.json'), ['kitty-specs/f#WP01@kitty-specs/f/status.json']);
});

test('the work packages of a feature a roadmap item takes over name the item as their parent', () => {
  const r = read({
    'roadmap.md': '### 1 — F [status: planned]\n- Spec dir: kitty-specs/f',
    'kitty-specs/f/spec.md': '# F',
    'kitty-specs/f/tasks/WP01-a.md': '# One',
  });
  assert.equal(by(r, 'kitty-specs/f'), undefined);
  assert.equal(by(r, 'kitty-specs/f#WP01').parent, 'roadmap.md#1');
  assert.ok(planningText(r).includes('  ↳ roadmap.md#1'));
});
