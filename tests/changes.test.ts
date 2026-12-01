// Change report (#130): `readChanges` / `compareChanges`, CLI `spectorque changes` and MCP `verify_changes`.
// Contract: docs/architecture.md, public contracts ("Change report").
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { indexWorkspace, ScopeError } from '../src/node/scope.js';
import { readChanges, type ChangeRequest } from '../src/node/workspace.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import { CHANGE_LIMIT, CHANGED_ONLY_LIMIT, changeReportText, compareChanges, partialLimit } from '../src/core/changes.js';
import type { ArtifactSet, ChangeCheck, ChangeReport, Citation } from '../src/core/types.js';

// ---- Fixtures: one feature (spec, plan, tasks, validation plan) plus a second spec for SPEC-002 citations ----
const exec = promisify(execFile);
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
const cli = (cwd: string, ...args: string[]) => exec(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), ...args], { cwd });
const BOOKING = 'specs/001-booking';
const PAYMENTS = 'specs/002-payments';
const SPEC = `${BOOKING}/spec.md`, PLAN = `${BOOKING}/plan.md`, TASKS = `${BOOKING}/tasks.md`, VALIDATION = `${BOOKING}/validation-plan.md`;

type Language = 'en' | 'es';
// Twin fixtures: same IDs on the same lines, so every report position matches across languages.
const FILES: Record<Language, Record<string, string>> = {
  en: {
    [SPEC]: [
      '# Room booking', '', '## Requirements', '',
      '- FR-001: The system MUST be fast.',
      '- FR-002: The system MUST export bookings as CSV.',
      '- FR-003: The system MUST send a reminder 24 hours before a booking.',
      '', '## Success criteria', '',
      '- SC-001: 95% of bookings are confirmed within 2 seconds.',
      '- SC-002: An export of 1,000 bookings completes within 10 seconds.',
      '- SC-003: 99% of reminders are delivered.',
    ].join('\n') + '\n',
    [PLAN]: [
      '# Plan', '',
      'The booking service implements FR-001 and FR-003.',
      'The export module implements FR-002.',
      'Success is measured by SC-001 to SC-003.',
      'Refunds reuse SPEC-002 FR-001.',
    ].join('\n') + '\n',
    [TASKS]: [
      '# Tasks', '',
      '- [ ] T001 Implement booking confirmation (FR-001).',
      '- [ ] T002 Implement the CSV export (FR-002).',
      '  - Dependencies: T001',
      '- [ ] T003 Implement reminders (FR-003).',
    ].join('\n') + '\n',
    [VALIDATION]: [
      '# Validation plan', '',
      '| ID | Check | Test |', '|---|---|---|',
      '| FR-001 | Confirmation latency | tests/booking.test.ts |',
      '| SC-002 | Export duration | tests/export.test.ts |',
    ].join('\n') + '\n',
    [`${PAYMENTS}/spec.md`]: '# Payments\n\n- FR-001: The system MUST charge the card when a booking is confirmed.\n',
  },
  es: {
    [SPEC]: [
      '# Reserva de salas', '', '## Requisitos', '',
      '- FR-001: El sistema DEBE ser rápido.',
      '- FR-002: El sistema DEBE exportar las reservas en CSV.',
      '- FR-003: El sistema DEBE enviar un recordatorio 24 horas antes de una reserva.',
      '', '## Criterios de éxito', '',
      '- SC-001: El 95% de las reservas se confirma en menos de 2 segundos.',
      '- SC-002: Una exportación de 1.000 reservas termina en menos de 10 segundos.',
      '- SC-003: Se entrega el 99% de los recordatorios.',
    ].join('\n') + '\n',
    [PLAN]: [
      '# Plan', '',
      'El servicio de reservas implementa FR-001 y FR-003.',
      'El módulo de exportación implementa FR-002.',
      'El éxito se mide con SC-001 a SC-003.',
      'Los reembolsos reutilizan SPEC-002 FR-001.',
    ].join('\n') + '\n',
    [TASKS]: [
      '# Tareas', '',
      '- [ ] T001 Implementar la confirmación de reservas (FR-001).',
      '- [ ] T002 Implementar la exportación CSV (FR-002).',
      '  - Dependencias: T001',
      '- [ ] T003 Implementar los recordatorios (FR-003).',
    ].join('\n') + '\n',
    [VALIDATION]: [
      '# Plan de validación', '',
      '| ID | Comprobación | Prueba |', '|---|---|---|',
      '| FR-001 | Latencia de confirmación | tests/booking.test.ts |',
      '| SC-002 | Duración de la exportación | tests/export.test.ts |',
    ].join('\n') + '\n',
    [`${PAYMENTS}/spec.md`]: '# Pagos\n\n- FR-001: El sistema DEBE cobrar la tarjeta cuando se confirma una reserva.\n',
  },
};
const fixtureLines = (language: Language, path: string) => FILES[language][path].split('\n').slice(0, -1);

// One edit per case, written for both languages. [file, from, to]
type Edit = [string, string, string];
const EDITS: Record<string, Record<Language, Edit>> = {
  fr002: {
    en: [SPEC, '- FR-002: The system MUST export bookings as CSV.', '- FR-002: The system MUST export bookings as CSV or JSON.'],
    es: [SPEC, '- FR-002: El sistema DEBE exportar las reservas en CSV.', '- FR-002: El sistema DEBE exportar las reservas en CSV o JSON.'],
  },
  sc002: {
    en: [SPEC, 'completes within 10 seconds.', 'completes within 5 seconds.'],
    es: [SPEC, 'termina en menos de 10 segundos.', 'termina en menos de 5 segundos.'],
  },
  t001: {
    en: [TASKS, 'T001 Implement booking confirmation (FR-001).', 'T001 Implement booking confirmation and its audit entry (FR-001).'],
    es: [TASKS, 'T001 Implementar la confirmación de reservas (FR-001).', 'T001 Implementar la confirmación de reservas y su registro de auditoría (FR-001).'],
  },
  // Removes the E1.2 finding on "fast"/"rápido" and adds an E2.1 finding (two obligations on one line).
  fix: {
    en: [SPEC, '- FR-001: The system MUST be fast.', '- FR-001: The system MUST confirm a booking within 2 seconds and the system MUST email a receipt.'],
    es: [SPEC, '- FR-001: El sistema DEBE ser rápido.', '- FR-001: El sistema DEBE confirmar una reserva en menos de 2 segundos y el sistema DEBE enviar un recibo.'],
  },
  payments: {
    en: [`${PAYMENTS}/spec.md`, 'charge the card when', 'charge the card and record the receipt when'],
    es: [`${PAYMENTS}/spec.md`, 'cobrar la tarjeta cuando', 'cobrar la tarjeta y registrar el recibo cuando'],
  },
};

async function put(root: string, path: string, content: string) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
/** Replaces exact text and fails if it is absent, so a fixture typo cannot turn an edit into a no-op. */
async function edit(root: string, [path, from, to]: Edit) {
  const text = await readFile(join(root, path), 'utf8');
  assert.ok(text.includes(from), `fixture edit not found in ${path}: ${from}`);
  await writeFile(join(root, path), text.replace(from, to));
}
async function commit(root: string, message: string) { await git(root, 'add', '-A'); await git(root, 'commit', '-qm', message); return (await git(root, 'rev-parse', 'HEAD')).stdout.trim(); }

/** A git work tree holding the fixture at a baseline commit. */
async function repository(language: Language = 'en') {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-changes-'));
  await git(root, 'init', '-q');
  for (const [path, content] of Object.entries(FILES[language])) await put(root, path, content);
  const base = await commit(root, 'baseline');
  return { root, base };
}
/** Adds files to the work tree (or appends lines with `+` keys) and commits them as a new base. */
async function extend(root: string, files: Record<string, string>) {
  for (const [key, content] of Object.entries(files)) {
    if (key.startsWith('+')) await writeFile(join(root, key.slice(1)), await readFile(join(root, key.slice(1)), 'utf8') + content);
    else await put(root, key, content);
  }
  return commit(root, 'extend base');
}
async function withRepository(language: Language, fn: (repo: { root: string; base: string }) => Promise<void>) {
  const repo = await repository(language);
  try { await fn(repo); } finally { await rm(repo.root, { recursive: true, force: true }); }
}
async function report(root: string, request: ChangeRequest) {
  return readChanges(await indexWorkspace(root), request);
}
const at = (path: string, line: number, cites: Citation[]) => ({ path, line, cites });
const positions = (checks: ChangeCheck[]) => checks.map(({ path, line, cites }) => ({ path, line, cites }));
const direct = (id: string, feature = BOOKING): Citation => ({ id, feature, form: 'direct' });

// ---- Done when (#130) ----

test('a changed definition turns each untouched line that cites it into a check', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.fr002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions, [{
      id: 'FR-002', feature: BOOKING, kind: 'modified',
      base: { path: SPEC, line: 6, text: ['- FR-002: The system MUST export bookings as CSV.'] },
      head: { path: SPEC, line: 6, text: ['- FR-002: The system MUST export bookings as CSV or JSON.'] },
    }]);
    assert.deepEqual(result.checks, [
      { path: PLAN, line: 4, text: 'The export module implements FR-002.', cites: [direct('FR-002')] },
      { path: TASKS, line: 4, text: '- [ ] T002 Implement the CSV export (FR-002).', cites: [direct('FR-002')] },
    ]);
    assert.deepEqual(result.lines, { total: 31, changed: 1, impacted: 2 });
    assert.equal(result.limit, CHANGE_LIMIT);
    assert.match(result.limit, /unchanged text that cites no changed ID is not verified/);
  });
});

test('renumbering reports the reused ID as modified, the vanished ID as removed, and checks citations of both', async () => {
  await withRepository('en', async ({ root, base }) => {
    // FR-002 is deleted and FR-003 takes its number; plan and tasks are not touched.
    const spec = await readFile(join(root, SPEC), 'utf8');
    await writeFile(join(root, SPEC), spec
      .replace('- FR-002: The system MUST export bookings as CSV.\n', '')
      .replace('- FR-003: The system MUST send', '- FR-002: The system MUST send'));
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind, d.base?.line ?? null, d.head?.line ?? null]), [['FR-002', 'modified', 6, 6], ['FR-003', 'removed', 7, null]]);
    assert.deepEqual(result.definitions[0].head?.text, ['- FR-002: The system MUST send a reminder 24 hours before a booking.']);
    assert.deepEqual(positions(result.checks), [
      at(PLAN, 3, [direct('FR-003')]),
      at(PLAN, 4, [direct('FR-002')]),
      at(TASKS, 4, [direct('FR-002')]),
      at(TASKS, 6, [direct('FR-003')]),
    ]);
  });
});

test('a range that contains a changed ID is a check citing only that ID, as a range', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.sc002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind]), [['SC-002', 'modified']]);
    const range = result.checks.find(c => c.path === PLAN);
    assert.deepEqual(range, { path: PLAN, line: 5, text: 'Success is measured by SC-001 to SC-003.', cites: [{ id: 'SC-002', feature: BOOKING, form: 'range' }] });
  });
});

test('a cross-spec citation is a qualified check when its target feature is in scope', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.payments.en);
    const result = await report(root, { base, paths: ['specs'] });
    assert.deepEqual(result.scope, { mode: 'paths', features: [BOOKING, PAYMENTS], paths: ['specs'] });
    assert.deepEqual(result.definitions.map(d => [d.feature, d.id, d.kind]), [[PAYMENTS, 'FR-001', 'modified']]);
    // Only the qualified line: the booking feature's own FR-001 did not change.
    assert.deepEqual(result.checks, [{ path: PLAN, line: 6, text: 'Refunds reuse SPEC-002 FR-001.', cites: [{ id: 'FR-001', feature: PAYMENTS, form: 'qualified' }] }]);
    assert.deepEqual(result.outOfScope, []);
  });
});

test('a cross-spec citation of a changed feature outside the scope is listed as out of scope, not as a check', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.payments.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.scope, { mode: 'feature', features: [BOOKING], paths: null });
    assert.deepEqual(result.definitions, []);
    assert.deepEqual(result.checks, []);
    assert.deepEqual(result.outOfScope, [{ path: PLAN, line: 6, text: 'Refunds reuse SPEC-002 FR-001.', cites: [{ id: 'FR-001', feature: PAYMENTS, form: 'qualified' }] }]);
  });
});

test('without feature or paths, the whole work tree is read when each side fits one read, so an unchanged feature citing a changed one is checked', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.payments.en);
    const result = await report(root, { base });
    assert.deepEqual(result.scope, { mode: 'all', features: [BOOKING, PAYMENTS], paths: null });
    assert.deepEqual(result.definitions.map(d => [d.feature, d.id, d.kind]), [[PAYMENTS, 'FR-001', 'modified']]);
    // The booking feature did not change, and its SPEC-002 citation is still read.
    assert.deepEqual(positions(result.checks), [at(PLAN, 6, [{ id: 'FR-001', feature: PAYMENTS, form: 'qualified' }])]);
    assert.equal(result.limit, CHANGE_LIMIT);
  });
});

test('without feature or paths, a side over 500 documents reads only the changed features and says what it did not verify', async () => {
  await withRepository('en', async ({ root }) => {
    const notes: Record<string, string> = { 'specs/003-notes/spec.md': '# Notes\n\n- FR-001: The system MUST keep notes.\n' };
    for (let i = 0; i < 500; i++) notes[`specs/003-notes/notes/spec-${String(i).padStart(3, '0')}.md`] = `# Note ${i}\n`;
    const base = await extend(root, notes);
    await edit(root, EDITS.payments.en);
    const result = await report(root, { base });
    assert.deepEqual(result.scope, { mode: 'changed', features: [PAYMENTS], paths: null });
    assert.deepEqual(result.checks, [], 'the booking plan was not read');
    assert.equal(result.limit, `${CHANGE_LIMIT} ${CHANGED_ONLY_LIMIT}`);
    assert.match(result.limit, /SPEC-<n> citation of them from an unchanged feature is not verified/);
  });
});

test('a Dependencies field that cites a changed task is a check', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.t001.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind, d.base?.path, d.base?.line]), [['T001', 'modified', TASKS, 3]]);
    // The field is an indented line of T002, which did not change, so it is a check of T001.
    assert.deepEqual(result.checks, [{ path: TASKS, line: 5, text: '  - Dependencies: T001', cites: [direct('T001')] }]);
  });
});

test('a validation-plan table row that cites a changed ID is a check', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.sc002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(positions(result.checks), [at(PLAN, 5, [{ id: 'SC-002', feature: BOOKING, form: 'range' }]), at(VALIDATION, 6, [direct('SC-002')])]);
    assert.equal(result.checks[1].text, '| SC-002 | Export duration | tests/export.test.ts |');
  });
});

test('a fix that adds a finding reports it as added and the fixed one as removed, matched without finding IDs', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.fix.en);
    const result = await report(root, { base, feature: BOOKING });
    const [, before, after] = EDITS.fix.en;
    assert.deepEqual(result.findings.added.map(f => [f.practiceId, f.evidence[0].path, f.evidence[0].line, f.evidence[0].text]), [['E2.1', SPEC, 5, after]]);
    assert.deepEqual(result.findings.removed.map(f => [f.practiceId, f.evidence[0].path, f.evidence[0].line, f.evidence[0].text]), [['E1.2', SPEC, 5, before]]);
    // SPEC-002 FR-001 names the payments requirement, which did not change: not a check.
    assert.deepEqual(positions(result.checks), [at(PLAN, 3, [direct('FR-001')]), at(TASKS, 3, [direct('FR-001')]), at(VALIDATION, 5, [direct('FR-001')])]);
  });
});

test('lines that only moved change no definition, need no check and move no finding', async () => {
  await withRepository('en', async ({ root, base }) => {
    const spec = fixtureLines('en', SPEC);
    [spec[4], spec[6]] = [spec[6], spec[4]];
    await writeFile(join(root, SPEC), spec.join('\n') + '\n');
    const plan = fixtureLines('en', PLAN);
    [plan[2], plan[3]] = [plan[3], plan[2]];
    await writeFile(join(root, PLAN), plan.join('\n') + '\n');
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions, []);
    assert.deepEqual(result.checks, []);
    assert.deepEqual(result.findings, { added: [], removed: [] });
    assert.deepEqual(result.lines, { total: 31, changed: 0, impacted: 0 });
    assert.notEqual(result.base.assessment, result.head.assessment, 'the text did change, so the assessments differ');
  });
});

test('no change at all gives an empty report and equal assessment IDs', async () => {
  await withRepository('en', async ({ root, base }) => {
    const scoped = await report(root, { base, feature: BOOKING });
    assert.deepEqual(scoped.definitions, []);
    assert.deepEqual(scoped.checks, []);
    assert.deepEqual(scoped.outOfScope, []);
    assert.deepEqual(scoped.findings, { added: [], removed: [] });
    assert.deepEqual(scoped.lines, { total: 31, changed: 0, impacted: 0 });
    assert.equal(scoped.base.assessment, scoped.head.assessment);
    assert.equal(scoped.head.uncommitted, false);
    // Unlike readScope({ changed: true }), no change is an answer, not an error.
    const everything = await report(root, { base });
    assert.deepEqual(everything.scope, { mode: 'all', features: [BOOKING, PAYMENTS], paths: null });
    assert.deepEqual([everything.definitions, everything.checks], [[], []]);
    assert.equal(everything.base.assessment, everything.head.assessment);
  });
});

test('an uncommitted edit is compared from disk and marked uncommitted; once committed it is not', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.fr002.en);
    const dirty = await report(root, { base: 'HEAD', feature: BOOKING });
    assert.deepEqual(dirty.base, { requested: 'HEAD', commit: base, assessment: dirty.base.assessment });
    assert.equal(dirty.head.uncommitted, true);
    assert.deepEqual(dirty.definitions.map(d => [d.id, d.kind]), [['FR-002', 'modified']]);
    await commit(root, 'export formats');
    const clean = await report(root, { base, feature: BOOKING });
    assert.equal(clean.head.uncommitted, false);
    assert.deepEqual(clean.definitions, dirty.definitions);
    assert.equal(clean.head.assessment, dirty.head.assessment, 'same text on disk, same assessment');
  });
});

test('an untracked document in scope marks the work tree as uncommitted', async () => {
  await withRepository('en', async ({ root, base }) => {
    await put(root, `${BOOKING}/data-model.md`, '# Data model\n\nA booking has a room and a time.\n');
    const result = await report(root, { base, feature: BOOKING });
    assert.equal(result.head.uncommitted, true);
    assert.deepEqual(result.definitions, []);
  });
});

test('an invalid, unknown or unrelated base is a base error that names no path', async () => {
  await withRepository('en', async ({ root }) => {
    await git(root, 'checkout', '-q', '--orphan', 'elsewhere');
    await git(root, 'rm', '-rq', '--cached', '.');
    await put(root, 'other.md', '# Other\n');
    await git(root, 'add', 'other.md');
    await git(root, 'commit', '-qm', 'unrelated');
    const unrelated = (await git(root, 'rev-parse', 'HEAD')).stdout.trim();
    await git(root, 'checkout', '-qf', 'main');
    await git(root, 'clean', '-fdq');
    for (const base of ['-x', 'HEAD;rm', '--output=x', '0'.repeat(40), 'no-such-branch', unrelated]) {
      await assert.rejects(report(root, { base, feature: BOOKING }), (error: any) => {
        assert.ok(error instanceof ScopeError, `${base}: ${error}`);
        assert.equal(error.reason, 'base', base);
        assert.ok(!error.message.includes(root), `${base}: message names a path`);
        return true;
      });
    }
  });
});

test('outside a git work tree the change report is a git error', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-changes-walk-'));
  try {
    for (const [path, content] of Object.entries(FILES.en)) await put(root, path, content);
    await assert.rejects(report(root, { base: 'HEAD', feature: BOOKING }), (error: any) => error instanceof ScopeError && error.reason === 'git');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the English fixture and its Spanish twin give the same report positions', async () => {
  const project = (result: ChangeReport) => ({
    definitions: result.definitions.map(d => [d.feature, d.id, d.kind, d.base?.path, d.base?.line, d.head?.path, d.head?.line]),
    checks: positions(result.checks), outOfScope: positions(result.outOfScope), lines: result.lines,
    added: result.findings.added.map(f => [f.practiceId, f.evidence[0].path, f.evidence[0].line]),
    removed: result.findings.removed.map(f => [f.practiceId, f.evidence[0].path, f.evidence[0].line]),
  });
  const results: Record<Language, ReturnType<typeof project>> = {} as never;
  for (const language of ['en', 'es'] as const) {
    await withRepository(language, async ({ root, base }) => {
      for (const name of ['fr002', 'sc002', 't001', 'fix', 'payments']) await edit(root, EDITS[name][language]);
      results[language] = project(await report(root, { base, feature: BOOKING }));
    });
  }
  assert.deepEqual(results.es, results.en);
  // Not trivially equal: the shared projection covers definitions, every citation form and the finding delta.
  assert.deepEqual(results.en.definitions.map(d => d[1]), ['FR-001', 'FR-002', 'SC-002', 'T001']);
  assert.ok(results.en.checks.some(c => c.cites.some(x => x.form === 'range')), 'the Spanish "SC-001 a SC-003" must read as a range');
  assert.equal(results.en.outOfScope.length, 1);
  assert.deepEqual(results.en.added.map(a => a[0]), ['E2.1']);
});

// ---- Ownership, families and citation forms (design rules the Done-when cases do not reach) ----

const NFR = `${BOOKING}/nfr-spec.md`;
/** A base with heading definitions (NFR-001, REQ-001) and a plan line citing FR-004 before it exists. */
const headingBase = (root: string) => extend(root, {
  [NFR]: '# Non-functional requirements\n\n### NFR-001 Availability\n\nThe service MUST be available 99.9% of the month.\n\n### REQ-001 Audit\n\nEvery export MUST be logged.\n',
  ['+' + PLAN]: 'Operations cover NFR-001 and REQ-001.\nArchiving follows FR-004.\n',
});

test('a heading definition owns its body: a body edit modifies it and its unchanged heading line is a check', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await headingBase(root);
    await edit(root, [NFR, '99.9% of the month', '99.95% of the month']);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind, d.base?.path, d.base?.line, d.head?.line]), [['NFR-001', 'modified', NFR, 3, 3]]);
    const owned = result.definitions[0].head!.text;
    assert.equal(owned[0], '### NFR-001 Availability');
    assert.ok(owned.includes('The service MUST be available 99.95% of the month.'));
    assert.ok(!owned.includes('### REQ-001 Audit'), 'a heading of the same level ends the definition');
    // The plan line cites REQ-001 too, which did not change.
    assert.deepEqual(positions(result.checks), [at(NFR, 3, [direct('NFR-001')]), at(PLAN, 7, [direct('NFR-001')])]);
  });
});

test('a new definition is added, and an unchanged line that already cited it is a check', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await headingBase(root);
    const reminder = '- FR-003: The system MUST send a reminder 24 hours before a booking.\n';
    await edit(root, [SPEC, reminder, reminder + '- FR-004: The system MUST archive bookings after one year.\n']);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions, [{ id: 'FR-004', feature: BOOKING, kind: 'added', base: null, head: { path: SPEC, line: 8, text: ['- FR-004: The system MUST archive bookings after one year.'] } }]);
    assert.deepEqual(positions(result.checks), [at(PLAN, 8, [direct('FR-004')])]);
    assert.equal(result.lines.changed, 1, 'the lines below the insertion only moved');
  });
});

test('an edit to an indented continuation line modifies the definition that owns it', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, [TASKS, '  - Dependencies: T001', '  - Dependencies: T001, T003']);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions, [{
      id: 'T002', feature: BOOKING, kind: 'modified',
      base: { path: TASKS, line: 4, text: ['- [ ] T002 Implement the CSV export (FR-002).', '  - Dependencies: T001'] },
      head: { path: TASKS, line: 4, text: ['- [ ] T002 Implement the CSV export (FR-002).', '  - Dependencies: T001, T003'] },
    }]);
    // The unchanged defining line of a changed definition is a check, as in the #128 spike (heading or list item alike).
    assert.deepEqual(result.checks, [{ path: TASKS, line: 4, text: '- [ ] T002 Implement the CSV export (FR-002).', cites: [direct('T002')] }]);
  });
});

test('range and qualifier forms: dots, bare en dash, hyphen, own SPEC-<n>, and a number that is not a range', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await extend(root, { ['+' + PLAN]: [
      'Booking flow covers FR-001..FR-003.',      // 7
      'Export flow covers FR-001–003.',           // 8
      'Delivery order: T001-T003.',               // 9
      'Scale FR-001 to 3 nodes.',                 // 10: not a range, cites FR-001 only
      'This feature, SPEC-001 FR-002, is local.', // 11: its own SPEC number, so direct
    ].join('\n') + '\n' });
    await edit(root, EDITS.fr002.en);
    await edit(root, [TASKS, 'T002 Implement the CSV export (FR-002).', 'T002 Implement the CSV and JSON export (FR-002).']);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind]), [['FR-002', 'modified'], ['T002', 'modified']]);
    const range = (id: string): Citation => ({ id, feature: BOOKING, form: 'range' });
    assert.deepEqual(positions(result.checks), [
      at(PLAN, 4, [direct('FR-002')]),
      at(PLAN, 7, [range('FR-002')]),
      at(PLAN, 8, [range('FR-002')]),
      at(PLAN, 9, [range('T002')]),
      at(PLAN, 11, [direct('FR-002')]),
    ]);
  });
});

test('a SPEC-<n> qualifier shared by two features in scope cites each feature whose ID changed', async () => {
  await withRepository('en', async ({ root }) => {
    const BILLING = 'billing/specs/002-billing';
    const base = await extend(root, { [`${BILLING}/spec.md`]: '# Billing\n\n- FR-001: The system MUST issue an invoice for each payment.\n' });
    await edit(root, EDITS.payments.en);
    await edit(root, [`${BILLING}/spec.md`, 'issue an invoice', 'issue a signed invoice']);
    const result = await report(root, { base, paths: ['specs', 'billing'] });
    assert.deepEqual(result.checks, [{ path: PLAN, line: 6, text: 'Refunds reuse SPEC-002 FR-001.', cites: [
      { id: 'FR-001', feature: BILLING, form: 'qualified' },
      { id: 'FR-001', feature: PAYMENTS, form: 'qualified' },
    ] }]);
  });
});

test('a renamed document keeps its unchanged lines, so its citations are still checks', async () => {
  await withRepository('en', async ({ root, base }) => {
    const RENAMED = `${BOOKING}/tasks-v2.md`;
    await put(root, RENAMED, FILES.en[TASKS]);
    await unlink(join(root, TASKS));
    await edit(root, EDITS.fr002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind]), [['FR-002', 'modified']], 'task definitions moved with the same text');
    assert.deepEqual(positions(result.checks), [at(PLAN, 4, [direct('FR-002')]), at(RENAMED, 4, [direct('FR-002')])]);
    assert.equal(result.lines.changed, 1);
  });
});

test('Spec Kit checklists are review context: their lines are neither counted nor checked', async () => {
  await withRepository('en', async ({ root }) => {
    const CHECKLIST = `${BOOKING}/checklists/requirements.md`;
    const base = await extend(root, { [CHECKLIST]: '# Checklist\n\n- [ ] CHK001 Is FR-002 measurable?\n' });
    await edit(root, EDITS.fr002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.ok(!result.checks.some(c => c.path === CHECKLIST));
    assert.deepEqual(result.lines, { total: 31, changed: 1, impacted: 2 });
  });
});

test('a range or SPEC-<n> qualifier never turns a citation of another feature into a direct one', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await extend(root, { ['+' + PLAN]: 'Refunds also reuse SPEC-002 FR-001 to FR-003.\nVendors reuse VPC-REQ-01.\n' });
    await edit(root, EDITS.payments.en);
    const result = await report(root, { base, paths: ['specs'] });
    assert.deepEqual(positions(result.checks), [
      at(PLAN, 6, [{ id: 'FR-001', feature: PAYMENTS, form: 'qualified' }]),
      at(PLAN, 7, [{ id: 'FR-001', feature: PAYMENTS, form: 'qualified' }]),
    ]);
  });
});

test('a feature deleted since the base can be named: its definitions are removed', async () => {
  await withRepository('en', async ({ root, base }) => {
    await rm(join(root, PAYMENTS), { recursive: true });
    const result = await report(root, { base, feature: PAYMENTS });
    assert.deepEqual(result.scope.features, [PAYMENTS]);
    assert.deepEqual(result.definitions.map(d => [d.feature, d.id, d.kind]), [[PAYMENTS, 'FR-001', 'removed']]);
    assert.deepEqual(result.lines, { total: 0, changed: 0, impacted: 0 });
    assert.equal(result.head.uncommitted, true);
  });
});

test('the change report text is computed from the report and states the limit', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.sc002.en);
    const text = changeReportText(await report(root, { base, feature: BOOKING })).join('\n');
    assert.match(text, /^Definitions changed: 1$/m);
    assert.match(text, /^Scope: feature specs\/001-booking · engine /m);
    assert.match(text, /^  SC-002  modified  specs\/001-booking\/spec\.md:12$/m);
    assert.match(text, /^  specs\/001-booking\/plan\.md:5  cites SC-002 \(range\)$/m);
    assert.match(text, /^Lines: 31 · 1 changed · 2 to check \(9\.7% to review\)$/m);
    assert.ok(text.endsWith(CHANGE_LIMIT));
  });
});

// ---- Review follow-ups: input shapes, both sides listing the same paths, and CLI branches ----

test('fenced lines never define, and an edit inside a fence modifies the heading definition that owns it', async () => {
  await withRepository('en', async ({ root }) => {
    const fenced = '# Notes\n\n### NFR-001 Format\n\n```\n- FR-009: sample only\n~~~\nstill fenced\n```\n\nThe export MUST follow the sample.\n';
    const base = await extend(root, { [NFR]: fenced });
    await edit(root, [NFR, 'still fenced', 'still fenced, edited']);
    await edit(root, [NFR, '- FR-009: sample only', '- FR-009: sample only, edited']);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind]), [['NFR-001', 'modified']]);
  });
});

test('CRLF line endings in the work tree against LF blobs change nothing', async () => {
  await withRepository('en', async ({ root, base }) => {
    for (const path of [SPEC, PLAN, TASKS, VALIDATION]) await writeFile(join(root, path), FILES.en[path].replaceAll('\n', '\r\n'));
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual([result.definitions, result.checks, result.findings], [[], [], { added: [], removed: [] }]);
    assert.deepEqual(result.lines, { total: 31, changed: 0, impacted: 0 });
  });
});

test('IDs: a dotted sub-ID is not its parent, a range over 200 IDs or with a bare number of another width cites only its endpoints, and roles decide definitions', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await extend(root, {
      ['+' + PLAN]: 'Details in FR-002.1.\nEverything in FR-001 to FR-999.\nShort FR-001..3.\n',
      ['+' + SPEC]: '- T009 A task ID in a specification cites.\n',
      ['+' + TASKS]: '- FR-002 A requirement ID in a task list cites.\n',
    });
    await edit(root, EDITS.fr002.en);
    const result = await report(root, { base, feature: BOOKING });
    assert.deepEqual(result.definitions.map(d => [d.id, d.kind, d.base?.path]), [['FR-002', 'modified', SPEC]]);
    assert.deepEqual(positions(result.checks), [at(PLAN, 4, [direct('FR-002')]), at(TASKS, 4, [direct('FR-002')]), at(TASKS, 7, [direct('FR-002')])]);
  });
});

test('an explicit root below the repository root reads both sides relative to it, and the CLI focus does not narrow', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-changes-sub-'));
  try {
    await git(root, 'init', '-q');
    for (const [path, content] of Object.entries(FILES.en)) await put(root, 'docs/' + path, content);
    await put(root, 'README.md', '# Project\n');
    const base = await commit(root, 'baseline');
    await edit(root, ['docs/' + SPEC, EDITS.fr002.en[1], EDITS.fr002.en[2]]);
    const nested = await report(join(root, 'docs'), { base });
    assert.deepEqual(nested.scope, { mode: 'all', features: [BOOKING, PAYMENTS], paths: null });
    assert.deepEqual(positions(nested.checks), [at(PLAN, 4, [direct('FR-002')]), at(TASKS, 4, [direct('FR-002')])]);
    const fromSubfolder = JSON.parse((await cli(join(root, 'docs', BOOKING), 'changes', '--base', base, '--json')).stdout);
    assert.deepEqual(fromSubfolder.scope, { mode: 'all', features: [`docs/${BOOKING}`, `docs/${PAYMENTS}`], paths: null });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('both sides list the same kinds of paths: base symbolic links and gitlinks, sparse paths and include-only files are not changes', async () => {
  await withRepository('en', async ({ root }) => {
    // Windows runners may refuse symbolic links without developer mode; the gitlink and sparse cases still run.
    if (process.platform !== 'win32') await symlink('spec.md', join(root, BOOKING, 'linked-spec.md'));
    await git(root, 'update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},${BOOKING}/sub-spec.md`);
    await writeFile(join(root, '.gitignore'), 'generated/\n');
    const base = await commit(root, 'links');
    await put(root, 'generated/specs/009-generated/spec.md', '# Generated\n\n- FR-001: The system MUST be generated.\n');
    await writeFile(join(root, '.spectorque.json'), JSON.stringify({ include: ['generated/**'] }));
    await git(root, 'sparse-checkout', 'set', '--no-cone', '/specs/001-booking/', '/.gitignore', '/.spectorque.json');
    const result = await report(root, { base });
    assert.deepEqual(result.scope.features, [BOOKING]);
    assert.deepEqual([result.definitions, result.checks, result.findings], [[], [], { added: [], removed: [] }]);
    assert.equal(result.lines.changed, 0);
  });
});

test('a paths scope that reads part of a feature says which feature was not fully verified', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.fr002.en);
    const result = await report(root, { base, paths: [SPEC] });
    assert.deepEqual(result.checks, []);
    assert.equal(result.limit, `${CHANGE_LIMIT} ${partialLimit([BOOKING])}`);
  });
});

test('base errors say why: an unknown revision, and a shallow clone without the shared history', async () => {
  await withRepository('en', async ({ root, base }) => {
    await assert.rejects(report(root, { base: 'no-such-branch' }), /^Error: Unknown base revision: no-such-branch\./);
    await edit(root, EDITS.fr002.en);
    await commit(root, 'second');
    const shallow = await mkdtemp(join(tmpdir(), 'spectorque-changes-shallow-'));
    try {
      await exec('git', ['clone', '-q', '--depth', '1', pathToFileURL(root).href, shallow]);
      await git(shallow, 'fetch', '-q', '--depth', '1', 'origin', base);
      await assert.rejects(report(shallow, { base }), (error: any) => error instanceof ScopeError && error.reason === 'base' && /shallow clone/.test(error.message));
    } finally { await rm(shallow, { recursive: true, force: true }); }
  });
});

test('without git on PATH the change report says git is missing, not that the folder is no work tree', async t => {
  // The Windows qualification failure on #161: the server ran with a PATH that held no git.
  const nodeDir = dirname(process.execPath);
  if (['git', 'git.exe'].some(name => existsSync(join(nodeDir, name)))) return t.skip('git sits beside node, so PATH cannot exclude it');
  await withRepository('en', async ({ root, base }) => {
    await assert.rejects(
      exec(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'changes', root, '--base', base], { env: { ...process.env, PATH: nodeDir } }),
      (error: any) => error.code === 1 && error.stderr.trim() === 'A change report needs git, and no git executable was found on PATH.');
  });
});

test('CLI changes: --base is required, --changed is refused, the source must be a folder, and --output never overwrites', async () => {
  await withRepository('en', async ({ root, base }) => {
    const refused = async (args: string[], message: RegExp) => assert.rejects(cli(root, 'changes', ...args), (error: any) => error.code === 1 && message.test(error.stderr));
    await refused([root], /needs --base/);
    await refused([root, '--base', base, '--changed'], /--changed does not apply/);
    await refused([join(root, SPEC), '--base', base], /needs a folder in a git work tree/);
    await writeFile(join(root, 'out.json'), 'keep');
    await refused([root, '--base', base, '--json', '--output', join(root, 'out.json')], /EEXIST/);
    assert.equal(await readFile(join(root, 'out.json'), 'utf8'), 'keep');
  });
});

// ---- Constraints (#130) ----

test('a base side over 1 MB per document or 500 documents is refused, naming the base', async () => {
  await withRepository('en', async ({ root }) => {
    await put(root, `${BOOKING}/big-spec.md`, '# Big\n' + 'x'.repeat(1_000_001) + '\n');
    const large = await commit(root, 'large document');
    await unlink(join(root, `${BOOKING}/big-spec.md`));
    await assert.rejects(report(root, { base: large, feature: BOOKING }), (error: any) => error instanceof ScopeError && error.reason === 'size' && /at base/.test(error.message) && error.message.includes('big-spec.md') && !error.message.includes(root));
    await commit(root, 'remove large document');
    for (let i = 0; i < 500; i++) await put(root, `${BOOKING}/notes/spec-${String(i).padStart(3, '0')}.md`, `# Note ${i}\n`);
    const many = await commit(root, 'many documents');
    await rm(join(root, `${BOOKING}/notes`), { recursive: true });
    await assert.rejects(report(root, { base: many, feature: BOOKING }), (error: any) => error instanceof ScopeError && error.reason === 'limit' && /at base/.test(error.message));
  });
});

test('feature and paths cannot be combined', async () => {
  await withRepository('en', async ({ root, base }) => {
    await assert.rejects(report(root, { base, feature: BOOKING, paths: ['specs'] }), /Use only one of feature, paths/);
  });
});

test('the core comparison is pure: it runs on artifact sets without git and gives the same report', async () => {
  await withRepository('en', async ({ root, base }) => {
    await edit(root, EDITS.fr002.en);
    const viaGit = await report(root, { base, feature: BOOKING });
    const set = (files: Record<string, string>): ArtifactSet => ({ name: 'booking', artifacts: Object.entries(files).filter(([path]) => path.startsWith(BOOKING + '/')).sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, content]) => classifyArtifact(path, content)) });
    const headFiles = { ...FILES.en, [SPEC]: await readFile(join(root, SPEC), 'utf8') };
    const pure = await compareChanges(set(FILES.en), set(headFiles), { base: { requested: base, commit: base }, uncommitted: true, scope: { mode: 'feature', features: [BOOKING], paths: null }, changedOutside: [], partial: [] });
    assert.deepEqual(pure, viaGit);
  });
});

test('CLI JSON and the MCP verify_changes result are equal, and verify_changes is the seventh read-only tool', async t => {
  await withRepository('en', async ({ root, base }) => {
    for (const name of ['fr002', 'fix', 'payments']) await edit(root, EDITS[name].en);
    const fromCli = JSON.parse((await cli(root, 'changes', root, '--base', base, '--feature', BOOKING, '--json')).stdout);
    assert.deepEqual(fromCli, await report(root, { base, feature: BOOKING }));
    const text = (await cli(root, 'changes', root, '--base', base, '--feature', BOOKING)).stdout;
    assert.match(text, /^Definitions changed: 2$/m);
    assert.ok(text.includes(fromCli.limit), 'the text output states the limit');

    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/mcp.ts')], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
    t.after(() => { child.kill(); });
    let id = 0;
    const waiting = new Map<number, (message: any) => void>();
    createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); waiting.get(message.id)?.(message); waiting.delete(message.id); });
    const request = (method: string, params: unknown) => new Promise<any>((done, fail) => {
      const requestId = ++id;
      const timer = setTimeout(() => fail(new Error(`MCP ${method} timed out`)), 15_000);
      waiting.set(requestId, message => { clearTimeout(timer); done(message); });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
    });
    await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'spectorque-test', version: '1' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const tools = (await request('tools/list', {})).result.tools;
    assert.equal(tools.length, 7);
    const tool = tools.find((x: any) => x.name === 'verify_changes');
    assert.deepEqual(tool?.annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    const call = await request('tools/call', { name: 'verify_changes', arguments: { base, feature: BOOKING } });
    assert.notEqual(call.result.isError, true, call.result.content?.[0]?.text);
    assert.deepEqual(JSON.parse(call.result.content[0].text), fromCli);
    assert.deepEqual(call.result.structuredContent, { result: fromCli });
    // Errors: the same path-free scope message on both surfaces.
    const refused = await request('tools/call', { name: 'verify_changes', arguments: { base: 'HEAD;rm', feature: BOOKING } });
    assert.equal(refused.result.isError, true);
    assert.equal(refused.result.content[0].text, 'Invalid base revision.');
    await assert.rejects(cli(root, 'changes', root, '--base', 'HEAD;rm', '--feature', BOOKING), (error: any) => error.code === 1 && error.stderr.trim() === 'Invalid base revision.');
  });
});

// ---- Independent review of 0.4.0 (Codex, 2026-11-30): change-report core ----

const pureSet = (files: Record<string, string>): ArtifactSet => ({ name: 'w', artifacts: Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, content]) => classifyArtifact(path, content)) });
const pureContext = (features: string[], changedOutside: string[] = []) => ({ base: { requested: 'HEAD', commit: 'base' }, uncommitted: false, scope: { mode: 'all' as const, features, paths: null }, changedOutside, partial: [] });
/** Runs ESM source in a child process, so a former infinite or quadratic loop fails on time instead of hanging the suite. */
async function inChild(source: string, timeout = 20_000): Promise<string> {
  return (await exec(process.execPath, ['--import', import.meta.resolve('tsx'), '--input-type=module', '-e', source], { timeout })).stdout;
}
const moduleUrl = (path: string) => JSON.stringify(pathToFileURL(resolve(path)).href);

test('a range with endpoints beyond 2^53 expands exactly and ends (#7)', async () => {
  const output = await inChild(`
    const { compareChanges } = await import(${moduleUrl('src/core/changes.ts')});
    const { classifyArtifact } = await import(${moduleUrl('src/core/artifacts.ts')});
    const set = spec => ({ name: 'w', artifacts: [classifyArtifact('specs/001-a/plan.md', 'Covers FR-9007199254740993 to FR-9007199254740995.\\nCovers FR-9007199254740993 to FR-9007199254741999.\\n'), classifyArtifact('specs/001-a/spec.md', spec)] });
    const report = await compareChanges(set('- FR-9007199254740994: The system MUST log.\\n'), set('- FR-9007199254740994: The system MUST log twice.\\n'),
      { base: { requested: 'HEAD', commit: 'base' }, uncommitted: false, scope: { mode: 'all', features: ['specs/001-a'], paths: null }, changedOutside: [], partial: [] });
    console.log(JSON.stringify(report.checks.map(c => [c.line, c.cites])));`);
  // The second range spans more than 200 IDs, so only its endpoints are cited and the changed ID inside is not.
  assert.deepEqual(JSON.parse(output), [[1, [{ id: 'FR-9007199254740994', feature: 'specs/001-a', form: 'range' }]]]);
});

test('a range whose endpoint is not an ID expands nothing (#7)', async () => {
  const set = (tasks: string) => pureSet({ 'specs/001-a/spec.md': '- FR-001: The system MUST log.\n', 'specs/001-a/tasks.md': tasks, 'specs/001-a/plan.md': 'Runs T001..T0004 in order.\n' });
  const result = await compareChanges(set('- [ ] T002 Build the log.\n'), set('- [ ] T002 Build the audit log.\n'), pureContext(['specs/001-a']));
  assert.deepEqual(result.checks, [], 'T0004 is no T ID, so the plan does not cite T002 as part of a range');
});

test('a defining position is found in linear time, with the same result as the unbounded pattern (#10)', async () => {
  const output = await inChild(`
    const { definingId } = await import(${moduleUrl('src/core/changes.ts')});
    const lines = [' '.repeat(300_000) + 'x', '#' + ' '.repeat(300_000) + 'x', '- ' + '\\t'.repeat(300_000), ' '.repeat(300_000) + 'FR-001'];
    console.log(JSON.stringify(lines.map(definingId)));`, 15_000);
  assert.deepEqual(JSON.parse(output), [null, null, null, { heading: false, id: 'FR-001' }]);
  // The former pattern is the reference on short lines built from every marker and whitespace kind.
  const { definingId } = await import('../src/core/changes.js');
  const FAMILY = '(?:(?:FR|NFR|REQ|SC)-\\d+|T\\d{3})';
  const reference = new RegExp('^\\s*(#{1,6}[ \\t]+)?(?:(?:[-*+]|\\d+[.)])[ \\t]+)?(?:\\[[ xX]\\][ \\t]+)?(?:\\*\\*|__|`)?[ \\t]*(' + FAMILY + ')(?![A-Za-z0-9-]|\\.\\d)');
  const parts = [' ', '\t', ' ', '#', '##', '-', '*', '+', '1.', '2)', '[ ]', '[x]', '**', '__', '`', 'FR-001', 'T001', 'FR-1.2', 'x'];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % parts.length;
  for (let i = 0; i < 20_000; i++) {
    const line = Array.from({ length: 1 + (i % 7) }, () => parts[next()]).join('');
    const expected = reference.exec(line);
    assert.deepEqual(definingId(line), expected ? { heading: expected[1] !== undefined, id: expected[2] } : null, JSON.stringify(line));
  }
});

test('the shared defining-position matcher returns exactly what the change report and the analysis matched before', async () => {
  const { definingId } = await import('../src/core/changes.js');
  const { definingId: analysisId } = await import('../src/core/line-start.js');
  // The change-report pattern up to engine 0.1.23, verbatim, and the analysis pattern as one regex.
  const FAMILY = '(?:(?:FR|NFR|REQ|SC)-\\d+|T\\d{3})';
  const AFTER = '(?![A-Za-z0-9-]|\\.\\d)';
  const atomic = (name: string, chars: string) => `(?=(?<${name}>${chars}))\\k<${name}>`;
  const former = new RegExp('^' + atomic('lead', '\\s*') + '(?<heading>#{1,6}' + atomic('hs', '[ \\t]+') + ')?(?:(?:[-*+]|\\d+[.)])' + atomic('ls', '[ \\t]+') + ')?(?:\\[[ xX]\\]' + atomic('cs', '[ \\t]+') + ')?(?:\\*\\*|__|`)?' + atomic('ws', '[ \\t]*') + '(?<id>' + FAMILY + ')' + AFTER);
  const analysis = /^\s*(?:#{1,6}[ \t]+)?(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\*\*|__|`)?[ \t]*((?:FR|NFR|REQ|R)-\d+(?!\.\d)\b)/i;
  const parts = [' ', '\t', '\n', '\u00a0', '#', '##', '#######', '-', '*', '+', '1.', '2)', '[ ]', '[x]', '[X]', '[-]', '**', '__', '`',
    'FR-001', 'fr-001', 'NFR-2', 'REQ-7', 'R-1', 'SC-003', 'T001', 'T0001', 't001', 'FR-1.2', 'FR-1.x', 'FR-1-', 'x', 'é'];
  let cases = 0;
  const check = (line: string) => {
    const groups = former.exec(line)?.groups;
    assert.deepEqual(definingId(line), groups ? { heading: groups.heading !== undefined, id: groups.id } : null, JSON.stringify(line));
    assert.equal(analysisId(line), analysis.exec(line)?.[1], JSON.stringify(line));
    cases++;
  };
  const walk = (line: string, left: number) => { check(line); if (left) for (const part of parts) walk(line + part, left - 1); };
  walk('', 4);
  let seed = 0x2545f491;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < 300_000; i++) check(Array.from({ length: Math.floor(next() * 10) }, () => parts[Math.floor(next() * parts.length)]).join(''));
  assert.ok(cases > 1_500_000, `${cases} cases`);
});

test('a fence closes only on a run of its own character at least as long, with nothing after it (#1)', async () => {
  const spec = (example: string, real: string) => `# Spec\n\n\`\`\`\`markdown\u2028\n\`\`\`\n- FR-009: ${example}\n\`\`\`\`\n\n- FR-001: ${real}\n~~~\n- FR-002: fenced\n~~~ not a close\n- FR-003: still fenced\n~~~~\r\n- FR-004: The system MUST log.\n`;
  const result = await compareChanges(pureSet({ 'specs/001-a/spec.md': spec('example old', 'The system MUST do A.') }), pureSet({ 'specs/001-a/spec.md': spec('example new', 'The system MUST do B.') }), pureContext(['specs/001-a']));
  assert.deepEqual(result.definitions.map(d => [d.id, d.kind]), [['FR-001', 'modified']]);
});

test('a line citing its own SPEC number still checks other features with that number, read or not (#13)', async () => {
  const files = (beta: string): Record<string, string> => ({
    'specs/002-alpha/spec.md': '- FR-001: Alpha MUST stay.\n',
    'specs/002-alpha/plan.md': 'Depends on SPEC-002 FR-001.\n',
    'other/specs/002-beta/spec.md': `- FR-001: Beta MUST ${beta}.\n`,
  });
  const read = await compareChanges(pureSet(files('one')), pureSet(files('two')), pureContext(['other/specs/002-beta', 'specs/002-alpha']));
  assert.deepEqual(positions(read.checks), [at('specs/002-alpha/plan.md', 1, [{ id: 'FR-001', feature: 'other/specs/002-beta', form: 'qualified' }])]);
  const alphaOnly = (beta: string) => pureSet(Object.fromEntries(Object.entries(files(beta)).filter(([path]) => path.startsWith('specs/'))));
  const outside = await compareChanges(alphaOnly('one'), alphaOnly('two'), pureContext(['specs/002-alpha'], ['other/specs/002-beta']));
  assert.deepEqual([outside.checks, positions(outside.outOfScope)], [[], [at('specs/002-alpha/plan.md', 1, [{ id: 'FR-001', feature: 'other/specs/002-beta', form: 'qualified' }])]]);
});

test('a moved but unchanged contradiction is neither removed nor added, and keeps its line for display (#15)', async () => {
  const reqs = '- FR-001: The system MUST export bookings.\n- FR-002: The system MUST NOT export bookings.\n';
  const before = pureSet({ 'specs/001-a/spec.md': '# Spec\n\n## Requirements\n\n' + reqs });
  const after = pureSet({ 'specs/001-a/spec.md': '# Spec\n\n## Requirements\n\n- FR-000: The system MUST log in users within 2 seconds.\n' + reqs });
  const result = await compareChanges(before, after, pureContext(['specs/001-a']));
  const conflicts = <T extends { code: string }>(list: T[]) => list.filter(f => f.code === 'I2.3.opposite-obligations');
  assert.deepEqual([conflicts(result.findings.added), conflicts(result.findings.removed)], [[], []]);
  // An edit to the earlier obligation's text is a different conflict.
  const edited = pureSet({ 'specs/001-a/spec.md': '# Spec\n\n## Requirements\n\n- FR-001: The system MUST export bookings. \n- FR-002: The system MUST NOT export bookings.\n' });
  const changed = await compareChanges(before, edited, pureContext(['specs/001-a']));
  assert.deepEqual(conflicts(changed.findings.added).map(f => f.params), [{ path: 'specs/001-a/spec.md', line: 5 }]);
});

// ---- Independent review of 0.4.0: reading both sides ----

test('a blob that a partial clone lacks is never fetched: the report says so and names only the document and base (#9)', async t => {
  const origin = await mkdtemp(join(tmpdir(), 'spectorque-origin-'));
  const clone = origin + '-partial';
  t.after(async () => { await rm(origin, { recursive: true, force: true }); await rm(clone, { recursive: true, force: true }); });
  await git(origin, 'init', '-q');
  await git(origin, 'config', 'uploadpack.allowFilter', 'true');
  await put(origin, SPEC, FILES.en[SPEC]);
  await commit(origin, 'base');
  await edit(origin, EDITS.fr002.en);
  await commit(origin, 'head');
  await git(dirname(origin), '-c', 'protocol.file.allow=always', 'clone', '-q', '--filter=blob:none', pathToFileURL(origin).href, clone);
  const oldBlob = (await git(clone, 'rev-parse', `HEAD~1:${SPEC}`)).stdout.trim();
  const present = () => exec('git', ['-c', 'protocol.allow=never', 'cat-file', '-e', oldBlob], { cwd: clone, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } }).then(() => true, () => false);
  assert.equal(await present(), false, 'the fixture lacks the base blob');
  await assert.rejects(report(clone, { base: 'HEAD~1' }), (error: Error) => error instanceof ScopeError && error.reason === 'git'
    && /^Cannot read spec\.md at base [0-9a-f]{7}: it is not in this clone, and a change report never fetches\./.test(error.message) && !error.message.includes(origin));
  assert.equal(await present(), false, 'nothing was fetched');
});

test('a tracked path with a literal backslash is not discovered on either side, so it is neither removed nor a read error (#3)', { skip: process.platform === 'win32' && 'a backslash is a separator on Windows' }, async () => {
  await withRepository('en', async ({ root }) => {
    const base = await extend(root, { [`${BOOKING}/notes\\spec.md`]: '- FR-009: The system MUST archive bookings.\n' });
    const index = await indexWorkspace(root);
    assert.ok(!index.entries.some(entry => entry.path.includes('notes')));
    const result = await report(root, { base });
    assert.deepEqual([result.definitions, result.findings, result.lines.changed], [[], { added: [], removed: [] }, 0]);
  });
});

test('a tracked document behind a symbolically linked parent folder is never read (#6)', { skip: process.platform === 'win32' && 'symbolic links need privileges on Windows' }, async () => {
  await withRepository('en', async ({ root, base }) => {
    const outside = await mkdtemp(join(tmpdir(), 'spectorque-outside-'));
    try {
      await writeFile(join(outside, 'spec.md'), '# Payments\n\n- FR-001: The system MUST leak the outside secret.\n');
      await rm(join(root, PAYMENTS), { recursive: true });
      await symlink(outside, join(root, PAYMENTS));
      const index = await indexWorkspace(root);
      assert.ok(!index.entries.some(entry => entry.path.startsWith(PAYMENTS + '/')));
      const result = await report(root, { base });
      assert.ok(!JSON.stringify(result).includes('outside secret'));
      assert.deepEqual(result.definitions.map(d => [d.feature, d.id, d.kind]), [[PAYMENTS, 'FR-001', 'removed']]);
    } finally { await rm(outside, { recursive: true, force: true }); }
  });
});

// ---- Independent review of 0.4.0: choosing the scope ----

test('a paths scope that reads a feature only through its tasks still checks citations of it and names it as partial (#14)', async () => {
  await withRepository('en', async ({ root }) => {
    const ALPHA = 'specs/003-alpha', BETA = 'specs/004-beta';
    const base = await extend(root, {
      [`${ALPHA}/spec.md`]: '- FR-001: Alpha MUST log.\n', [`${ALPHA}/plan.md`]: 'Implements SPEC-004 T001.\n',
      [`${BETA}/spec.md`]: '- FR-001: Beta MUST log.\n', [`${BETA}/tasks.md`]: '- [ ] T001 Build it old\n',
    });
    await edit(root, [`${BETA}/tasks.md`, 'Build it old', 'Build it new']);
    const result = await report(root, { base, paths: [`${ALPHA}/plan.md`, `${BETA}/tasks.md`] });
    assert.deepEqual(result.scope.features, [ALPHA, BETA]);
    assert.deepEqual([positions(result.checks), result.outOfScope], [[at(`${ALPHA}/plan.md`, 1, [{ id: 'T001', feature: BETA, form: 'qualified' }])], []]);
    assert.ok(result.limit.endsWith(partialLimit([ALPHA, BETA])));
  });
});

test('an explicit feature must exist on a comparable side: not only through include, nor only outside a sparse checkout (#2)', async () => {
  await withRepository('en', async ({ root, base }) => {
    await put(root, '.gitignore', 'private/\n');
    await put(root, '.spectorque.json', JSON.stringify({ include: ['private/**'] }));
    await put(root, 'private/specs/009-hidden/spec.md', '- FR-001: Hidden MUST stay hidden.\n');
    const index = await indexWorkspace(root);
    assert.ok(index.features.some(f => f.id === 'private/specs/009-hidden'), 'discovery lists the included feature');
    await assert.rejects(readChanges(index, { base, feature: 'private/specs/009-hidden' }), (error: Error) => error instanceof ScopeError && error.reason === 'feature');
    // A feature deleted since the base is still selectable.
    await rm(join(root, PAYMENTS), { recursive: true });
    assert.deepEqual((await report(root, { base, feature: PAYMENTS })).definitions.map(d => d.kind), ['removed']);
  });
  await withRepository('en', async ({ root, base }) => {
    await git(root, 'sparse-checkout', 'set', '--no-cone', `/${BOOKING}/`);
    await assert.rejects(report(root, { base, feature: PAYMENTS }), (error: Error) => error instanceof ScopeError && error.reason === 'feature');
  });
});

test('a feature folder named like a Spec Kit command file can be selected; a command file cannot (#5)', async () => {
  await withRepository('en', async ({ root }) => {
    const ODD = 'specs/speckit.plan.md';
    const base = await extend(root, { [`${ODD}/spec.md`]: '- FR-001: Odd MUST log.\n', '.claude/commands/speckit.plan.md': '# Plan command\n' });
    await edit(root, [`${ODD}/spec.md`, 'MUST log', 'MUST log twice']);
    assert.deepEqual((await report(root, { base, feature: ODD })).definitions.map(d => [d.feature, d.id, d.kind]), [[ODD, 'FR-001', 'modified']]);
    assert.deepEqual((await report(root, { base, paths: [ODD + '/'] })).definitions.map(d => d.id), ['FR-001']);
    await assert.rejects(report(root, { base, paths: ['.claude/commands/speckit.plan.md'] }), /is a Spec Kit command file/);
    // Analysis scopes take the same rule.
    const { readScope } = await import('../src/node/workspace.js');
    const index = await indexWorkspace(root);
    assert.deepEqual((await readScope(index, { feature: ODD })).artifacts.map(a => a.path), [`${ODD}/spec.md`]);
    await assert.rejects(readScope(index, { paths: ['.claude/commands/speckit.plan.md'] }), /is a Spec Kit command file/);
  });
});

test('a folder whose name starts with two dots is inside the workspace', async () => {
  await withRepository('en', async ({ root }) => {
    const base = await extend(root, { '..drafts/specs/005-draft/spec.md': '- FR-001: Draft MUST log.\n' });
    assert.ok((await indexWorkspace(root)).entries.some(entry => entry.path === '..drafts/specs/005-draft/spec.md'));
    await edit(root, ['..drafts/specs/005-draft/spec.md', 'MUST log', 'MUST log twice']);
    assert.deepEqual((await report(root, { base })).definitions.map(d => [d.feature, d.id]), [['..drafts/specs/005-draft', 'FR-001']]);
  });
});
