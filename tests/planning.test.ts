import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { classifyArtifact } from '../src/core/artifacts.js';
import { nativeInventory, readPlanning } from '../src/node/planning.js';
import { inventory, planningReport, planningText } from '../src/core/planning.js';
import projects from './fixtures/planning/projects.json' with { type: 'json' };

async function workspace(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'st-planning-'));
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
  }
  return root;
}
const read = (files: Record<string, string>) =>
  planningReport(nativeInventory(Object.entries(files).map(([p, c]) => classifyArtifact(p, c))), 'roadmap');
for (const [family, docs] of Object.entries(projects))
  test('planning: ' + family, async (t) => {
    const root = await workspace(docs);
    t.after(() => rm(root, { recursive: true, force: true }));
    const report = await readPlanning(root, 'roadmap');
    assert.ok(
      report.units.some((u) => u.framework === family),
      JSON.stringify(report),
    );
    assert.ok(report.units.every((u) => u.evidence.length));
    if (family !== 'bmad') {
      const tasks = report.units.flatMap((u) => u.tasks);
      assert.deepEqual(
        tasks.map((t) => t.checked),
        [true, false],
      );
    }
    if (family === 'bmad') {
      assert.equal(report.units.length, 3);
      assert.equal(report.units[2].links[0].target, report.units[1].id);
      assert.equal(report.units[2].human, true);
    }
    if (family === 'spec-kit') {
      assert.equal(report.units.length, 2);
      assert.equal(report.units[0].issues[0].code, 'open-tasks');
      assert.equal(report.units[1].review, 'blocked');
    }
    if (family === 'spec-kitty') assert.equal(report.units.find((u) => u.id.endsWith('#WP01'))?.states[0].value, 'done');
    if (family === 'zeespec') assert.equal(report.units[0].links[0].kind, 'upstream');
    if (family === 'openspec') assert.ok(report.units[0].links[0].target.endsWith('/design.md'));
    if (family === 'generic') {
      assert.deepEqual(report.groups, [['booking'], ['billing']]);
      assert.match(planningText(report, 'es'), /Casillas marcadas 1\/2/);
    }
  });
test('cycles, contradictory states and broken data never establish readiness', () => {
  const report = read({
    'a/spec.md': 'Depends on: b\nStatus: done',
    'b/spec.md': 'Depends on: a\nStatus: done',
    'c/tasks.md': 'Status: planned\nStatus: done',
    'archive/tasks.md': '- [x] old',
    'kitty-specs/x/status.events.jsonl': '{}',
    'epic-x/tickets/tickets.toml': '[bad',
  });
  assert.equal(report.units.length, 5);
  assert.equal(report.units.flatMap((u) => u.issues).filter((i) => i.code === 'invalid').length, 2);
  assert.ok(report.units.some((u) => u.issues.some((i) => i.code === 'requires-cycle')));
  assert.ok(report.units.some((u) => u.issues.some((i) => i.code === 'conflict')));
  assert.deepEqual(report.groups, []);
});
test('legacy BMAD state and custom OpenSpec schemas remain unverified', () => {
  const r = read({
    '_bmad-output/implementation-artifacts/sprint-status.yaml': 'development_status: {}',
    'openspec/changes/x/.openspec.yaml': 'schema: custom',
  });
  assert.deepEqual(r.units.flatMap((u) => u.issues.map((i) => i.code)).sort(), ['custom-schema', 'legacy-bmad']);
});
test('impact follows explicit references across features and preserves changes', async (t) => {
  const root = await workspace({
    'a/spec.md': 'FR-001: The system MUST wait 1 second.',
    'b/spec.md': 'Depends on: a',
    'c/spec.md': 'Depends on: b',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base');
  await writeFile(join(root, 'a/spec.md'), 'FR-001: The system MUST wait 2 seconds.');
  const report = await readPlanning(root, 'impact', { base: 'HEAD' });
  assert.equal(report.changes?.definitions[0].id, 'FR-001');
  assert.deepEqual(
    report.affected.map((a) => a.id),
    ['a', 'b', 'c'],
  );
});
test('external links and oversized inputs', { skip: process.platform === 'win32' }, async (t) => {
  const root = await workspace({ 'spec.md': '# A' });
  t.after(() => rm(root, { recursive: true, force: true }));
  await symlink('/etc/hosts', join(root, 'roadmap.md'));
  assert.equal((await readPlanning(root, 'status')).units.length, 1);
  await writeFile(join(root, 'tasks.md'), 'x'.repeat(1000001));
  await assert.rejects(readPlanning(root, 'status'), /1 MB/);
});

test('issue snapshots are explicit, local and never leak unrelated issue fields', async (t) => {
  const root = await workspace({
    'spec.md': 'Status: verified\nIssues: #2, #5',
    'issues.json': '[{"number":2,"state":"OPEN","title":"private title"}]',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal((await readPlanning(root, 'status')).units[0].trackers?.[0].state, undefined);
  const report = await readPlanning(root, 'status', { issues: true });
  assert.equal(report.units[0].trackers?.[0].state, 'open');
  assert.deepEqual(
    report.units[0].issues.map((i) => i.code),
    ['issue-open', 'issue-not-observed'],
  );
  assert.ok(!JSON.stringify(report).includes('private title'));
});
test('absent targets remain unresolved, retired items stay out of proposed groups', () => {
  const r = read({ 'a/spec.md': 'Depends on: absent', 'b/spec.md': 'Status: dropped\nDepends on: none' });
  assert.equal(r.units[0].review, 'review');
  assert.deepEqual(r.groups, []);
});
test('roadmap table is unsupported and an explicit empty section has no invented items', () => {
  assert.equal(read({ 'roadmap.md': '## Planned Specs' }).units.length, 0);
  assert.equal(read({ 'roadmap.md': '## Planned Specs\n| 001 | Entry |' }).units[0].issues[0].code, 'unrecognized-roadmap');
});
test('mixed workspaces keep independent IDs and ignore JSONL annotations', () => {
  const files = { ...projects['spec-kitty'], ...projects['spec-kit'], ...projects.kiro };
  files['kitty-specs/booking/status.events.jsonl'] += '\n{"kind":"annotation","delta":{"subtasks":{"T002":"done"}}}';
  const r = read(files);
  assert.equal(r.units.find((u) => u.id === 'kitty-specs/booking#WP01')?.states[0].value, 'done');
  assert.equal(r.units.find((u) => u.id === '.kiro/specs/booking')?.states.length, 0);
  assert.equal(r.units.find((u) => u.id.endsWith('#001'))?.states[0].value, 'verified');
});
test('BMAD cross-epic IDs resolve within the initiative, independently of discovery order', () => {
  const base = '_bmad-output/initiative-store/tickets/';
  const r = read({
    [base + 'epic-second/tickets/tickets.toml']: '[[entry]]\nid=1\nafter=["1.2"]',
    [base + 'epic-first/tickets/tickets.toml']: '[[entry]]\nid=2\nafter=[]',
    [base + 'tickets.toml']: '[[epic]]\nid=1\nslug="epic-first"\n[[epic]]\nid=2\nslug="epic-second"',
  });
  assert.equal(r.units.find((u) => u.id.endsWith('epic-second#1'))?.links[0].target, base + 'epic-first#2');
});

test('a prerequisite without evidence of progress is a question, not a blocking fact', () => {
  const report = read({ 'one/spec.md': '# A', 'two/spec.md': 'Depends on: one' });
  assert.equal(report.units.find((u) => u.id === 'two')?.review, 'review');
  assert.deepEqual(report.groups, []);
});

test('project-local OpenSpec 1 schemas resolve document prerequisites and ignore templates', async (t) => {
  const root = await workspace({
    'openspec/schemas/lean/schema.yaml':
      'name: lean\nversion: 1\nartifacts:\n  - {id: brief, generates: brief.md, requires: []}\n  - {id: checks, generates: "checks/**/*.md", requires: [brief]}\n  - {id: tasks, generates: tasks.md, requires: [checks]}',
    'openspec/schemas/lean/templates/tasks.md': '- [x] hidden',
    'openspec/changes/booking/.openspec.yaml': 'schema: lean',
    'openspec/changes/booking/brief.md': '# Goal',
    'openspec/changes/booking/spec.md': '# Booking',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const scope of [{}, { feature: 'openspec/changes/booking' }]) {
    const report = await readPlanning(root, 'roadmap', scope);
    assert.equal(report.units.length, 1);
    assert.deepEqual(
      report.units[0].artifacts?.map((a) => a.status),
      ['done', 'ready', 'blocked'],
    );
    assert.deepEqual(report.units[0].artifacts?.[2].missing, ['checks']);
    assert.equal(report.units[0].tasks.length, 0);
  }
  await mkdir(join(root, 'openspec/changes/booking/checks'));
  await writeFile(join(root, 'openspec/changes/booking/checks/refund.md'), '# Refund');
  const r = await readPlanning(root, 'status');
  assert.deepEqual(
    r.units[0].artifacts?.map((a) => a.status),
    ['done', 'done', 'ready'],
  );
});

test('unsupported and cyclic OpenSpec schemas stay unverified', () => {
  for (const artifact of ['{id: a, generates: ../outside.md, requires: []}', '{id: a, generates: a.md, requires: [a]}']) {
    const r = read({
      'openspec/changes/book/.openspec.yaml': 'schema: lean',
      'openspec/schemas/lean/schema.yaml': 'name: lean\nversion: 1\nartifacts:\n  - ' + artifact,
    });
    assert.equal(r.units[0].issues[0].code, 'custom-schema');
    assert.equal(r.units[0].artifacts, undefined);
  }
});

test('OpenSpec shared evidence stays present for both rules and prompts review', () => {
  const report = read({
    'openspec/schemas/lean/schema.yaml':
      'name: lean\nversion: 1\nartifacts:\n  - {id: brief, generates: brief.md, requires: []}\n  - {id: checks, generates: "**/*.md", requires: [brief]}',
    'openspec/changes/booking/.openspec.yaml': 'schema: lean',
    'openspec/changes/booking/brief.md': '# Only document',
  });
  assert.deepEqual(report.units[0].artifacts?.map(a => a.status), ['done', 'done']);
  assert.equal(report.units[0].issues[0].code, 'shared-artifact');
  assert.match(planningText(report,'es'), /un documento satisface varias reglas/);
});

test('English and Spanish status words carry the same weight in every check', () => {
  const dependent = (state: string) =>
    read({ 'a/spec.md': 'Status: ' + state, 'b/spec.md': 'Depends on: a' }).units.find((u) => u.id === 'b')?.review;
  for (const state of ['planned', 'planificado', 'planificada', 'In progress', 'in_progress', 'en progreso', 'en curso'])
    assert.equal(dependent(state), 'blocked', state);
  for (const state of ['blocked', 'bloqueado', 'bloqueada']) assert.equal(dependent(state), 'blocked', state);
  for (const state of ['done', 'hecho', 'hecha', 'completado', 'Verified '])
    assert.equal(dependent(state), 'prerequisites-recorded', state);
  const tracked = (state: string, observed: 'open' | 'closed') => {
    const units = inventory([classifyArtifact('a/spec.md', 'Status: ' + state + '\nIssues: #7')]);
    for (const ref of units.get('a')!.trackers!)
      Object.assign(ref, { state: observed, snapshot: { path: 'issues.json', line: 1 } });
    return planningReport(units, 'status').units[0].issues.map((i) => i.code);
  };
  for (const state of ['done', 'hecho', 'completada']) assert.deepEqual(tracked(state, 'open'), ['issue-open'], state);
  for (const state of ['planned', 'pending', 'backlog', 'pendiente', 'en curso', 'bloqueada'])
    assert.deepEqual(tracked(state, 'closed'), ['issue-closed'], state);
});

test('a status written with padding or another separator is the same state', () => {
  const r = read({ 'roadmap.md': '### S1 — One [status: done ]\n### S2 — Two [status: planned]\n- Depends on: S1' });
  assert.deepEqual(
    r.units.map((u) => u.issues.length),
    [0, 0],
  );
  assert.deepEqual(r.groups, [['roadmap.md#S2']]);
  assert.deepEqual(read({ 'a/spec.md': 'Status: In progress\nEstado: in_progress' }).units[0].issues, []);
});

test('technical prose is not planning data: Dependencies is read from front matter only', () => {
  const r = read({ 'a/plan.md': '# Plan\nDependencies: express, zod\n', 'a/spec.md': '# Spec' });
  assert.deepEqual(r.units[0].links, []);
  assert.equal(r.units[0].explicitDependencies, undefined);
  assert.equal(r.units[0].next, 'review-evidence');
  const fenced = read({ 'a/spec.md': '```md\nDepends on: x\nStatus: done\n```\n' });
  assert.deepEqual(fenced.units[0].links, []);
  assert.deepEqual(fenced.units[0].states, []);
});

test('Spanish supersession fields mirror the English ones', () => {
  const r = read({
    'roadmap.md': '### 1 — Old [estado: verificado]\n- Sustituido por: 2\n### 2 — New [estado: planificado]\n- Sustituye a: 1',
  });
  const kinds = (id: string) => r.units.find((u) => u.id === id)!.links.map((l) => l.kind);
  assert.deepEqual(kinds('roadmap.md#1'), ['replaced-by']);
  assert.deepEqual(kinds('roadmap.md#2'), ['replaces', 'replaces']);
});
