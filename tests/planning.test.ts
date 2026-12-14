import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { classifyArtifact } from '../src/core/artifacts.js';
import { readPlanning } from '../src/node/planning.js';
import { nativeInventory } from '../src/core/planning-native.js';
import { addDecisions, markdownInventory, planningReport, planningReportWithActions, planningText } from '../src/core/planning.js';
import { t as translate, type MessageKey } from '../src/core/i18n.js';
import type { z } from 'zod';
import { statusReportSchema } from '../src/node/schemas.js';
import { PLANNING_ISSUES, PLANNING_NEXT, PLANNING_RELATIONS, PLANNING_REVIEW, type StatusReportV1 } from '../src/core/types.js';
import en from '../src/locales/en.json' with { type: 'json' };
import projects from './fixtures/planning/projects.json' with { type: 'json' };

async function workspace(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'st-planning-'));
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
  }
  return root;
}
/** Every report a test reads must also satisfy the published contract. */
const valid = <T extends StatusReportV1>(report: T) => {
  statusReportSchema.parse(JSON.parse(JSON.stringify(report)));
  return report;
};
const plan = async (...args: Parameters<typeof readPlanning>) => valid(await readPlanning(...args));
const read = (files: Record<string, string>) =>
  valid(planningReport(nativeInventory(Object.entries(files).map(([p, c]) => classifyArtifact(p, c))), 'roadmap'));
for (const [family, docs] of Object.entries(projects))
  test('planning: ' + family, async (t) => {
    const root = await workspace(docs);
    t.after(() => rm(root, { recursive: true, force: true }));
    const report = await plan(root, 'roadmap');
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
  const report = await plan(root, 'impact', { base: 'HEAD' });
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
  const linked = await plan(root, 'status');
  assert.equal(linked.units.length, 1);
  // The link leaves the work tree, so nothing it points at is read or cited.
  assert.ok(
    linked.units.every((u) => [...u.evidence, ...u.issues].every((s) => s.path !== 'roadmap.md')),
    JSON.stringify(linked.units),
  );
  await writeFile(join(root, 'tasks.md'), 'x'.repeat(1000001));
  await assert.rejects(plan(root, 'status'), /1 MB/);
});

test('issue snapshots are explicit, local and never leak unrelated issue fields', async (t) => {
  const root = await workspace({
    'spec.md': 'Status: verified\nIssues: #2, #5',
    'issues.json': '[{"number":2,"state":"OPEN","title":"private title"}]',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal((await plan(root, 'status')).units[0].trackers?.[0].state, undefined);
  const report = await plan(root, 'status', { issues: true });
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
    const report = await plan(root, 'roadmap', scope);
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
  const r = await plan(root, 'status');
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
    const units = markdownInventory([classifyArtifact('a/spec.md', 'Status: ' + state + '\nIssues: #7')]);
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

const codes = (r: { units: { id: string; issues: { code: string; line: number }[] }[] }, id: string) =>
  r.units.find((u) => u.id === id)?.issues.map((i) => i.code + ':' + i.line);

test('an unreadable document invalidates its own unit, never the rest of the scope', () => {
  const r = read({
    'a/spec.md': 'Status: done',
    'b/spec.md': '# B\n' + 'x'.repeat(17000),
    'roadmap.md': '### 1 — One [status: planned]\n' + 'y'.repeat(17000),
  });
  assert.deepEqual(codes(r, 'a'), []);
  assert.deepEqual(codes(r, 'b'), ['invalid:2']);
  assert.deepEqual(codes(r, 'roadmap.md'), ['invalid:2']);
  assert.equal(r.units.find((u) => u.id === 'b')?.review, 'review');
});

test('a decision belongs to the roadmap item it is written under', () => {
  const units = markdownInventory([
    classifyArtifact('roadmap.md', 'Intro\n### S1 — One [status: planned]\nTBD\n### S2 — Two [status: planned]\n'),
  ]);
  addDecisions(units, [
    { path: 'roadmap.md', line: 3 },
    { path: 'roadmap.md', line: 1 },
  ]);
  const r = planningReport(units, 'status');
  assert.deepEqual(codes(r, 'roadmap.md#S1'), ['decision:3']);
  assert.deepEqual(codes(r, 'roadmap.md#S2'), []);
  assert.deepEqual(codes(r, 'roadmap.md'), ['decision:1']);
  // addDecisions is public: the owner is chosen by line, not by the order a host built the map in.
  const reversed = new Map([...units].reverse());
  addDecisions(reversed, [{ path: 'roadmap.md', line: 5 }]);
  assert.deepEqual(
    reversed.get('roadmap.md#S2')!.issues.map((i) => i.code + ':' + i.line),
    ['decision:5'],
  );
});

test('format readers accept valid variants and cite the line of each problem', () => {
  const kitty = 'kitty-specs/f/';
  const r = read({
    [kitty + 'spec.md']: '# F',
    [kitty + 'tasks/WP01-setup.md']: '---\nwork_package_id: WP01\ndependencies: []\n---\n- [ ] a',
    [kitty + 'tasks/wp02.md']: '---\ntitle: Two\ndependencies: [wp01]\n---\n- [ ] b',
    [kitty + 'tasks/WP03-broken.md']: '---\ntitle: Three\ndependencies: a: b\n---\n',
    [kitty + 'tasks/WP04_notes.md']: '---\ntitle: Not a work package file\n---\n',
    [kitty + 'status.json']: '{\n  "work_packages": {\n    "WP01": {"lane": "done"},\n    "WP09": "planned"\n  }\n}',
    [kitty + 'status.events.jsonl']:
      '{"wp_id":"WP01","at":"2026-01-01T00:00:00Z","event_id":"e1","to_lane":"planned"}',
    'epic-x/tickets/tickets.toml': 'schema = 1\n[[ entry ]]\nid = 1\ntitle = "Spaced header"\n',
    'epic-y/tickets/tickets.toml': 'schema = 1\n[[entry]]\nid = 1\n[[entry]]\nid = = 2\n',
  });
  const feature = kitty.slice(0, -1);
  assert.deepEqual(
    r.units.filter((u) => u.id.startsWith(feature)).map((u) => u.id),
    [feature, kitty + 'status.json', feature + '#WP01', feature + '#WP02', feature + '#WP03'],
  );
  assert.equal(r.units.find((u) => u.id === feature + '#WP02')?.links[0].target, feature + '#WP01');
  // An unreadable work package is itself unverified, at the line of the problem: its dependencies are unknown.
  assert.deepEqual(codes(r, feature + '#WP03'), ['invalid:3']);
  assert.equal(r.units.find((u) => u.id === feature + '#WP03')?.review, 'review');
  assert.deepEqual(codes(r, feature + '#WP01'), ['drift:3']);
  assert.deepEqual(codes(r, kitty + 'status.json'), ['snapshot-only:4']);
  assert.equal(r.units.find((u) => u.id === 'epic-x#1')?.title, 'Spaced header');
  assert.deepEqual(codes(r, 'epic-y/tickets/tickets.toml'), ['invalid:5']);
});

test('BMAD story front matter is compared with the index as the index resolved it', () => {
  const base = '_bmad-output/initiative-a/tickets/epic-pay/tickets/';
  const r = read({
    [base + 'tickets.toml']: '[[entry]]\nid = 1\nhitl = false\nafter = ["epic-ship", "2"]\n[[entry]]\nid = 2\n',
    [base + 'story-one.md']: '---\nid: 1\nstatus: blocked\nrefined: false\nhitl: true\nafter: [epic-ship, 2]\n---\n# One',
    [base + 'story-two.md']: '---\nid: 2\nafter: [1]\nunknown: true\n---\n# Two',
    [base + 'story-ghost.md']: '---\ntitle: Ghost\nid: 9\n---\n',
    [base + 'story-bad.md']: '---\nid: [\n---\n',
  });
  const one = r.units.find((u) => u.id === base.slice(0, -'/tickets/'.length) + '#1')!;
  assert.equal(one.refined, false);
  assert.equal(one.human, true);
  assert.equal(one.states[0].line, 3);
  // epic-ship is outside the scope, so it stays unresolved; the story and the index agree, so there is no drift.
  assert.deepEqual(
    one.issues.map((i) => i.code + ':' + i.line),
    ['drift:5', 'unresolved:1'],
  );
  assert.deepEqual(codes(r, base.slice(0, -'/tickets/'.length) + '#2'), ['question:4', 'drift:3']);
  assert.deepEqual(codes(r, base + 'story-ghost.md'), ['unresolved:3']);
  assert.deepEqual(codes(r, base + 'story-bad.md'), ['invalid:2']);
});

test('paths with a slash resolve from the workspace root; a roadmap-relative match is named, not used', () => {
  const root = read({
    'docs/roadmap.md': '### 1 — One [status: planned]\n- Spec dir: specs/001-a\n### 2 — Two [status: planned]\n- Spec dir: specs/002-b',
    'specs/001-a/spec.md': '# A\n' + 'x'.repeat(17000),
    'docs/specs/002-b/spec.md': '# B',
    'docs/specs/c/spec.md': 'Depends on: specs/002-b',
  });
  const one = root.units.find((u) => u.id === 'docs/roadmap.md#1')!;
  assert.ok(one.evidence.some((s) => s.path === 'specs/001-a/spec.md'));
  // A merged definition keeps its own problems.
  assert.deepEqual(codes(root, 'docs/roadmap.md#1'), ['invalid:2']);
  assert.deepEqual(codes(root, 'docs/roadmap.md#2'), ['ambiguous-path:4', 'unresolved:4']);
  assert.deepEqual(codes(root, 'docs/specs/c'), ['ambiguous-path:1', 'unresolved:1']);
  const memory = read({ '.specify/memory/roadmap.md': '### 1 — One [status: planned]\n- Spec dir: specs/001-a', 'specs/001-a/spec.md': '# A' });
  assert.deepEqual(
    memory.units.map((u) => u.id),
    ['.specify/memory/roadmap.md#1'],
  );
});

test('every surface reads the same units: in-memory documents and saved files agree', async (t) => {
  for (const [family, docs] of Object.entries(projects)) {
    const root = await workspace(docs);
    t.after(() => rm(root, { recursive: true, force: true }));
    const shape = (r: { units: { id: string; states: { value: string }[]; links: { target: string }[]; issues: { code: string }[] }[] }) =>
      r.units.map((u) => [u.id, u.states.map((s) => s.value), u.links.map((l) => l.target), u.issues.map((i) => i.code)]);
    assert.deepEqual(shape(read(docs)), shape(await plan(root, 'roadmap')), family);
  }
});

test('impact over changed features, ignored issue exports and the host focus use one set of rules', async (t) => {
  const root = await workspace({
    'a/spec.md': 'FR-001: The system MUST wait 1 second.\nIssues: #4',
    'b/spec.md': 'Depends on: a',
    'c/spec.md': '# C',
    '.gitignore': 'issues.json\n',
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base');
  await writeFile(join(root, 'a/spec.md'), 'FR-001: The system MUST wait 2 seconds.\nIssues: #4');
  await writeFile(join(root, 'issues.json'), '[\n  {"number": 3, "state": "open"},\n  {"number": 4, "state": "closed"}\n]');
  const impact = await plan(root, 'impact', { changed: true, base: 'HEAD', issues: true });
  // b is outside the changed feature but depends on it, so it is affected and listed; c is neither.
  assert.deepEqual(
    impact.units.map((u) => u.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    impact.affected.map((a) => a.id + (a.via ? '<' + a.via : '')),
    ['a', 'b<a'],
  );
  assert.deepEqual(impact.units[0].trackers?.[0], {
    path: 'a/spec.md',
    line: 2,
    number: 4,
    state: 'closed',
    snapshot: { path: 'issues.json', line: 3 },
  });
  const focused = await plan(root, 'status', { focus: 'b' });
  assert.deepEqual(
    focused.units.map((u) => u.id),
    ['b'],
  );
  assert.deepEqual((await plan(root, 'status', { focus: 'b', feature: 'c' })).units.map((u) => u.id), ['c']);
  await rm(join(root, 'issues.json'));
  await assert.rejects(plan(root, 'status', { issues: true }), /Expected a local issues.json/);
  await assert.rejects(plan(root, 'impact', {}), /requires --base/);
});

test('OpenSpec evidence cites the schema rule and the metadata line', () => {
  const r = read({
    'openspec/changes/a/.openspec.yaml': '# metadata\nschema: lean',
    'openspec/schemas/lean/schema.yaml':
      'name: lean\nversion: 1\nartifacts:\n  - id: brief\n    generates: brief.md\n    requires: []\n  - id: plan\n    generates: plan.md\n    requires: [brief]',
    'openspec/changes/b/.openspec.yaml': 'schema: other',
  });
  const a = r.units.find((u) => u.id === 'openspec/changes/a')!;
  assert.deepEqual(
    a.artifacts?.map((x) => x.id + ':' + x.line),
    ['brief:4', 'plan:7'],
  );
  assert.deepEqual(codes(r, 'openspec/changes/b'), ['custom-schema:1']);
  const c = read({ 'openspec/changes/c/.openspec.yaml': 'note: x\nschema: [unclosed' });
  assert.deepEqual(codes(c, 'openspec/changes/c/.openspec.yaml'), ['invalid:2']);
});

test('every planning code has its own label in English and Spanish, and nothing else is labelled', () => {
  const PLANNING_LABELS = [...PLANNING_RELATIONS, ...PLANNING_REVIEW, ...PLANNING_NEXT, ...PLANNING_ISSUES];
  assert.deepEqual(Object.keys(en.planning.label).sort(), [...PLANNING_LABELS].sort());
  for (const code of PLANNING_LABELS) {
    // Under node --test a missing key throws, so each call also proves the key exists.
    const [english, spanish] = (['en', 'es'] as const).map((l) => translate(l, ('planning.label.' + code) as MessageKey));
    assert.notEqual(english, spanish, code);
    // A problem is described in English too, as in Spanish, rather than echoed as its code.
    if ((PLANNING_ISSUES as readonly string[]).includes(code))
      assert.notEqual(english, code.replaceAll('-', ' '), 'English echoes ' + code);
  }
});

test('English and Spanish reports carry the same lines, and untrusted text cannot reorder them', () => {
  const r = read({
    'roadmap.md':
      '### 1 — Pay \u202eyaP [status: planned]\n- Milestone: M1\n- Depends on: 2, absent\n### 2 — Ship\u200b [status: done]\n- [ ] open',
    'a/tasks.md': '## Phase 1\n- [x] one\n- [ ] two',
  });
  const [english, spanish] = (['en', 'es'] as const).map((l) => planningText(r, l).split('\n'));
  assert.equal(english.length, spanish.length);
  assert.ok(!/[\u200b\u202e]/.test(english.join('\n')));
  assert.ok(english.includes('  ! reference not resolved in scope · roadmap.md:3'));
  assert.ok(spanish.includes('  ! referencia sin resolver en el alcance · roadmap.md:3'));
});

const unitsOf = (files: Record<string, string>) =>
  nativeInventory(Object.entries(files).map(([p, c]) => classifyArtifact(p, c)));
const by = (r: StatusReportV1, id: string) => r.units.find((u) => u.id === id)!;

test('each review state and next step follows from the cited evidence', () => {
  const base = '_bmad-output/epic-pay/tickets/';
  const units = unitsOf({
    'a/spec.md': 'Status: planned',
    'b/spec.md': '# B\nDepends on: a\nDepends on: e\nDepends on: h',
    'h/spec.md': 'Status: blocked',
    'c/spec.md': 'Depends on: none',
    'd/spec.md': 'Depends on: missing',
    'e/spec.md': '# E',
    'f/spec.md': '# F\nDepends on: none\nStatus: blocked',
    [base + 'tickets.toml']: '[[entry]]\nid = 1\nafter = []\n',
    [base + 'story-one.md']: '---\nid: 1\nrefined: false\n---\n',
  });
  addDecisions(units, [{ path: 'e/spec.md', line: 1 }]);
  const { report: r, actionSources: actions } = planningReportWithActions(units, 'roadmap');
  valid(r);
  assert.deepEqual(r, planningReport(units, 'roadmap'));
  const state = (id: string) => by(r, id).review + ' ' + by(r, id).next;
  assert.equal(state('a'), 'unknown review-evidence');
  assert.equal(state('b'), 'blocked resolve-dependency');
  assert.equal(state('c'), 'prerequisites-recorded review-evidence');
  assert.equal(state('d'), 'review reconcile');
  assert.equal(state('e'), 'review clarify');
  assert.equal(state('f'), 'blocked resolve-dependency');
  assert.equal(state('_bmad-output/epic-pay#1'), 'review refine');
  assert.deepEqual(actions.get('b'), [{ path: 'b/spec.md', line: 2 }, { path: 'b/spec.md', line: 4 }]);
  assert.deepEqual(actions.get('f'), [{ path: 'f/spec.md', line: 3 }]);
  assert.deepEqual(actions.get('_bmad-output/epic-pay#1'), [{ path: base + 'story-one.md', line: 3 }]);
  assert.deepEqual(actions.get('c'), [{ path: 'c/spec.md', line: 1 }]);
  // Only items whose declared prerequisites are complete form a level; stopped and unrefined items wait.
  assert.deepEqual(r.groups, [['c']]);
});

test('a finished item that depends on unfinished work, or sits in a cycle, is never complete', () => {
  const r = read({
    'a/spec.md': 'Status: planned',
    'b/spec.md': 'Status: done\nDepends on: a',
    'c/spec.md': 'Status: done\nDepends on: b',
    'x/spec.md': 'Status: done\nDepends on: y',
    'y/spec.md': 'Status: done\nDepends on: x',
    'z/spec.md': 'Depends on: x',
  });
  assert.deepEqual(codes(r, 'b'), ['inconsistent-dependency:2']);
  assert.deepEqual(codes(r, 'c'), ['inconsistent-dependency:2']);
  // The search names the item that closes the cycle; its partner then rests on an unfinished prerequisite.
  assert.deepEqual(codes(r, 'y'), ['requires-cycle:2']);
  assert.deepEqual(codes(r, 'x'), ['inconsistent-dependency:2']);
  // x claims done but is in a cycle: z's prerequisite is not established, so z is reviewed, not scheduled.
  assert.equal(by(r, 'z').review, 'review');
  assert.deepEqual(r.groups, []);
});

test('supersession links both ways, flags dependants of a replaced item and detects cycles', () => {
  const r = read({
    'roadmap.md':
      '### 001 — Old [status: implemented]\n- superseded-by: 002\n### 002 — New [status: verified]\n### 003 — Follow [status: planned]\n- Depends on: 001',
    'p/spec.md': 'Supersedes: q',
    'q/spec.md': 'Supersedes: p',
  });
  assert.deepEqual(
    by(r, 'roadmap.md#001').links.map((l) => l.kind + '→' + l.target),
    ['replaced-by→roadmap.md#002'],
  );
  assert.deepEqual(
    by(r, 'roadmap.md#002').links.map((l) => l.kind + '→' + l.target + ':' + l.line),
    ['replaces→roadmap.md#001:2'],
  );
  assert.deepEqual(codes(r, 'roadmap.md#003'), ['review-replacement:5']);
  assert.deepEqual(codes(r, 'q'), ['replaces-cycle:1']);
});

test('impact follows requires and upstream back to dependants, and downstream forward, naming the path taken', () => {
  const units = unitsOf({
    'a/spec.md': '# A',
    'b/spec.md': 'Depends on: a',
    'c/spec.md': 'Upstream: b',
    'd/spec.md': 'Downstream: e',
    'e/spec.md': '# E',
    'f/spec.md': 'Depends on: d',
  });
  const impact = (changed: string[]) =>
    valid(planningReport(units, 'impact', undefined, new Set(changed))).affected.map(
      (a) => a.id + (a.via ? '<' + a.via : '') + '@' + a.source.path + ':' + a.source.line,
    );
  assert.deepEqual(impact(['a/spec.md']), ['a@a/spec.md:1', 'b<a@b/spec.md:1', 'c<b@c/spec.md:1']);
  assert.deepEqual(impact(['d/spec.md']), ['d@d/spec.md:1', 'e<d@d/spec.md:1', 'f<d@f/spec.md:1']);
  assert.deepEqual(impact(['e/spec.md']), ['e@e/spec.md:1']);
});

test('Spec Kitty breaks equal timestamps by event ID, whatever the order of the log', () => {
  const event = (id: string, lane: string) =>
    JSON.stringify({ wp_id: 'WP01', at: '2026-01-01T00:00:00Z', event_id: id, to_lane: lane });
  for (const log of [[event('e2', 'done'), event('e1', 'planned')], [event('e1', 'planned'), event('e2', 'done')]]) {
    const r = read({
      'kitty-specs/f/tasks/WP01-a.md': '---\ndependencies: []\n---\n',
      'kitty-specs/f/status.events.jsonl': log.join('\n'),
    });
    assert.deepEqual(
      by(r, 'kitty-specs/f#WP01').states.map((s) => s.value + ':' + s.line),
      ['done:' + (log[0].includes('e2') ? 1 : 2)],
    );
  }
});

// The published type and the runtime schema describe one contract: each must be assignable to the other at compile
// time (the change report has its own contract and is accepted as any object by the schema).
type SchemaReport = Omit<z.infer<typeof statusReportSchema>, 'changes'>;
type TypeReport = Omit<StatusReportV1, 'changes'>;
export const contractMatches: [(r: TypeReport) => SchemaReport, (r: SchemaReport) => TypeReport] = [(r) => r, (r) => r];
