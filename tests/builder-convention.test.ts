// #191: the builder drafts against an existing feature in the repository's own convention: framework, ID families,
// global or per-feature numbering, task IDs and the `NNN-` folder prefix. It keeps existing IDs, resolves references to
// them, never writes over a file, and marks template prompts apart from the user's own questions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { analyze } from '../src/core/analyze.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import { buildArtifacts, BuilderError, readConvention } from '../src/core/builder.js';
import { t } from '../src/core/i18n.js';
import type { Artifact, BuilderAnswers } from '../src/core/types.js';
import { errorMessage, errorText } from '../src/web/errors.js';
import { startServer } from '../src/node/server.js';
import { commitScratchRepository, initScratchRepository } from '../scripts/scratch-git.mjs';

const exec = promisify(execFile);
const spectorque = (...args: string[]) => exec(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args]);
const repo = (files: Record<string, string>): Artifact[] => Object.entries(files).map(([path, content]) => classifyArtifact(path, content));
const lines = (from: number, to: number, family = 'FR', modal = 'MUST') => Array.from({ length: to - from + 1 }, (_, i) => `- ${family}-${String(from + i).padStart(3, '0')}: The service ${modal} handle case ${from + i}.`).join('\n');
const en: BuilderAnswers = { name: 'Waitlist', purpose: 'Offer a waitlist when a room is full', actors: 'Visitors', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'en' };
const es: BuilderAnswers = { ...en, name: 'Lista de espera', purpose: 'Ofrecer lista de espera cuando la sala está llena', actors: 'Visitantes', language: 'es' };
const doc = (artifacts: Artifact[], name: string) => artifacts.find(a => a.path.endsWith('/' + name))!.content;
const requirementLines = (spec: string) => spec.match(/^- [A-Z]+-\d+: .*$/gm) ?? [];

// A Spec Kit repository whose requirement IDs run on across features, past FR-190.
const globalRepo = repo({
  'specs/001-booking/spec.md': `# Booking\n\n## Requirements\n${lines(1, 120)}\n`,
  'specs/002-rooms/spec.md': `# Rooms\n\n## Requirements\n${lines(121, 190)}\n`,
  'specs/002-rooms/plan.md': '# Rooms plan\n\nImplement FR-121.\n',
  'specs/002-rooms/tasks.md': '# Tasks\n\n- [ ] T001 Implement FR-121.\n- [ ] T002 Implement FR-122.\n',
});

test('a repository with global IDs past FR-190 continues the numbering in the next NNN- folder', () => {
  const convention = readConvention(globalRepo, 'specs/002-rooms');
  assert.deepEqual(convention, {
    feature: 'specs/002-rooms', framework: 'spec-kit', folderPrefix: 'specs/003-',
    requirement: { prefix: 'FR-', width: 3, next: 191, numbering: 'global' },
    success: null,
    task: { prefix: 'T', width: 3, next: 1, numbering: 'feature' },
  });
  const docs = buildArtifacts({ ...en, behavior: 'The service MUST offer a waitlist.\nThe service MUST notify the first visitor.', feature: 'specs/002-rooms' }, globalRepo);
  assert.deepEqual(docs.map(d => d.path), ['specs/003-waitlist/spec.md', 'specs/003-waitlist/plan.md', 'specs/003-waitlist/tasks.md']);
  assert.deepEqual(requirementLines(doc(docs, 'spec.md')), ['- FR-191: The service MUST offer a waitlist.', '- FR-192: The service MUST notify the first visitor.']);
  assert.match(doc(docs, 'tasks.md'), /^- \[ \] T001: Implement and verify FR-191\.\n- \[ \] T002: Implement and verify FR-192\.$/m);
  assert.match(doc(docs, 'plan.md'), /^- Implement and verify FR-192\.$/m);
});

test('references to existing IDs resolve: the draft names the feature that defines them', async () => {
  const docs = buildArtifacts({ ...en, behavior: 'The service MUST extend FR-150 with a waitlist.\nThe service MUST keep FR-007 and SPEC-001/FR-008 unchanged.', dependencies: 'FR-150 and FR-007 stay live; FR-999 is planned.', feature: 'specs/002-rooms' }, globalRepo);
  assert.deepEqual(requirementLines(doc(docs, 'spec.md')), [
    '- FR-191: The service MUST extend SPEC-002/FR-150 with a waitlist.',
    '- FR-192: The service MUST keep SPEC-001/FR-007 and SPEC-001/FR-008 unchanged.',
  ]);
  assert.match(doc(docs, 'plan.md'), /^SPEC-002\/FR-150 and SPEC-001\/FR-007 stay live; FR-999 is planned\.$/m);
  // The plan cites them: before #191 each read as undefined. Only the ID that no feature defines still does.
  const undefinedIds = (await analyze({ name: 'draft', artifacts: docs })).findings.filter(f => f.code === 'I2.3.undefined-reference').map(f => f.params.id);
  assert.deepEqual(undefinedIds, ['FR-999']);
  const unresolved = (await analyze({ name: 'draft', artifacts: buildArtifacts({ ...en, behavior: 'The service MUST offer a waitlist.', dependencies: 'FR-150 stays live.' }) })).findings.filter(f => f.code === 'I2.3.undefined-reference').map(f => f.params.id);
  assert.deepEqual(unresolved, ['FR-150']);
});

test('a Spanish REQ-/SC- repository keeps its families, numbers per feature and numbers the success criteria', () => {
  const reqRepo = repo({
    'specs/007-salas/spec.md': '# Salas\n\n## Requisitos\n- REQ-001: El sistema DEBE listar salas.\n- REQ-002: El sistema DEBE filtrar salas.\n\n## Criterios de éxito\n- SC-001: El 95 % de las búsquedas responde en 1 s.\n',
    'specs/008-reservas/spec.md': '# Reservas\n\n## Requisitos\n- REQ-001: El sistema DEBE reservar una sala.\n\n## Criterios de éxito\n- SC-001: Una reserva se confirma en 2 s.\n',
    'specs/008-reservas/tasks.md': '# Tareas\n\n- [ ] T001 Implementar REQ-001.\n',
  });
  const convention = readConvention(reqRepo, 'specs/008-reservas');
  assert.deepEqual([convention.folderPrefix, convention.requirement, convention.success], ['specs/009-', { prefix: 'REQ-', width: 3, next: 1, numbering: 'feature' }, { prefix: 'SC-', width: 3, next: 1, numbering: 'feature' }]);
  const docs = buildArtifacts({ ...es, behavior: ['El sistema DEBE ofrecer lista de espera.', 'El sistema DEBE avisar al primero de la lista.'], success: 'La lista se ofrece cuando la sala está llena.\nEl aviso llega al primero de la lista.', feature: 'specs/008-reservas' }, reqRepo);
  const spec = doc(docs, 'spec.md');
  assert.equal(docs[0].path, 'specs/009-lista-de-espera/spec.md');
  assert.deepEqual(requirementLines(spec), [
    '- REQ-001: El sistema DEBE ofrecer lista de espera.', '- REQ-002: El sistema DEBE avisar al primero de la lista.',
    '- SC-001: La lista se ofrece cuando la sala está llena.', '- SC-002: El aviso llega al primero de la lista.',
  ]);
  assert.match(doc(docs, 'tasks.md'), /^- \[ \] T001: Implementar y verificar REQ-001\.$/m);
});

test('a generic folder without a number prefix gets none, and an ID the user writes first is kept', () => {
  const generic = repo({ 'docs/requirements/booking/spec.md': '# Booking\n\n- R-1: The service MUST book rooms.\n- R-2: The service MUST cancel bookings.\n' });
  const convention = readConvention(generic, 'docs/requirements/booking');
  assert.deepEqual([convention.framework, convention.folderPrefix, convention.requirement], ['generic', 'docs/requirements/', { prefix: 'R-', width: 1, next: 3, numbering: 'global' }]);
  const docs = buildArtifacts({ ...en, behavior: '1. R-7: The service MUST offer a waitlist.\n2) The service MUST notify the first visitor.\n* The service MUST expire stale entries.', feature: 'docs/requirements/booking' }, generic);
  assert.equal(docs[0].path, 'docs/requirements/waitlist/spec.md');
  assert.deepEqual(requirementLines(doc(docs, 'spec.md')), ['- R-7: The service MUST offer a waitlist.', '- R-3: The service MUST notify the first visitor.', '- R-4: The service MUST expire stale entries.']);
});

test('the builder refuses to write over an existing feature, an unknown feature and an unsupported layout', () => {
  const generic = repo({ 'docs/specs/booking/spec.md': '# Booking\n\n- FR-001: The service MUST book rooms.\n', 'docs/specs/waitlist/notes-spec.md': '# Notes\n' });
  const refusal = (answers: BuilderAnswers, artifacts: Artifact[]) => {
    try { buildArtifacts(answers, artifacts); } catch (error) { assert.ok(error instanceof BuilderError); return { code: error.code, message: error.message, es: errorText('es', errorMessage(error)) }; }
    assert.fail('no refusal');
  };
  const behavior = 'The service MUST offer a waitlist.';
  assert.deepEqual(refusal({ ...en, behavior, feature: 'docs/specs/booking' }, generic), { code: 'output-exists', message: 'docs/specs/waitlist already holds documents; choose another name.', es: t('es', 'ui.builder.outputExists', { folder: 'docs/specs/waitlist' }) });
  assert.equal(refusal({ ...en, behavior, feature: 'specs/404-missing' }, generic).code, 'unknown-feature');
  assert.equal(refusal({ ...en, behavior, feature: 'specs/404-missing' }, generic).message, 'Unknown feature: specs/404-missing.');
  assert.equal(refusal({ ...es, behavior, feature: '.kiro/specs/rooms' }, repo({ '.kiro/specs/rooms/requirements.md': '# Rooms\n' })).message, 'Este borrador no se puede alinear con .kiro/specs/rooms: solo se admiten carpetas de Spec Kit y genéricas.');
  assert.equal(refusal({ ...es, behavior: '' }, []).code, 'missing-answers');
});

test('template prompts are marked apart from the user\'s own questions, and declared questions are never "none"', () => {
  const spec = (answers: Partial<BuilderAnswers>, base = en) => doc(buildArtifacts({ ...base, behavior: 'The service MUST offer a waitlist.', ...answers }), 'spec.md');
  const sparse = spec({});
  assert.match(sparse, /^\[NEEDS CLARIFICATION: Template prompt: What observable outcome verifies each requirement\?\]$/m);
  assert.match(sparse, /^- \[NEEDS CLARIFICATION: Template prompt: Acceptance outcomes\]$/m);
  const full = { success: 'A full room offers the waitlist.', exclusions: 'Payments.', dependencies: 'Calendar.', failures: 'No change.', privacy: 'Participants only.' };
  assert.match(spec(full), /^No unresolved decisions declared\./m);
  const asked = spec({ ...full, questions: 'Who may skip the waitlist?\n[NEEDS CLARIFICATION: How long does a waitlist entry last?]' });
  assert.match(asked, /^## Open questions\n- \[NEEDS CLARIFICATION: Who may skip the waitlist\?\]\n- \[NEEDS CLARIFICATION: How long does a waitlist entry last\?\]\n$/m);
  assert.doesNotMatch(asked, /No unresolved decisions|Template prompt/);
  // A question written into another answer is declared too.
  const inline = spec({ ...full, failures: 'No change. [NEEDS CLARIFICATION: who is told?]' });
  assert.doesNotMatch(inline, /No unresolved decisions/);
  assert.match(inline, /^Open questions are marked in the sections above\.$/m);
  const spanish = doc(buildArtifacts({ ...es, behavior: 'El servicio DEBE ofrecer lista de espera.', questions: '¿Quién puede saltarse la lista?' }), 'spec.md');
  assert.match(spanish, /^## Decisiones pendientes\n- \[NEEDS CLARIFICATION: ¿Quién puede saltarse la lista\?\]\n- \[NEEDS CLARIFICATION: Pregunta de la plantilla: Resultados de aceptación\]$/m);
});

test('CLI, MCP and the server draft against a feature of the work tree alike, and never overwrite', async t => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-191-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const artifact of globalRepo) { await mkdir(join(root, artifact.path, '..'), { recursive: true }); await writeFile(join(root, artifact.path), artifact.content); }
  await initScratchRepository(root); await commitScratchRepository(root);
  const answers = { ...en, behavior: ['The service MUST offer a waitlist.', 'The service MUST extend FR-121.'], feature: 'specs/002-rooms' };
  const file = join(root, 'answers.json');
  await writeFile(file, JSON.stringify(answers));

  const child = spawn(process.execPath, ['--import', 'tsx', resolve('src/mcp.ts')], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { child.kill(); });
  const replies = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message); });
  let id = 0;
  const request = (method: string, params: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'builder-191', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const mcp = JSON.parse((await request('tools/call', { name: 'create_specs', arguments: answers })).result.content[0].text);
  const plain = JSON.parse((await request('tools/call', { name: 'create_specs', arguments: { ...answers, feature: undefined } })).result.content[0].text);
  assert.ok(Array.isArray(plain) && plain[0].path === 'specs/waitlist/spec.md');

  const { server, url, token } = await startServer(root, 0);
  t.after(() => new Promise(done => server.close(done)));
  const api = await (await fetch(url + '/api/build', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': token }, body: JSON.stringify(answers) })).json();

  const cli = JSON.parse((await spectorque('create', '--answers', file, '--root', root, '--apply')).stdout);
  assert.equal(cli.written, true);
  assert.deepEqual(cli.convention.requirement, { prefix: 'FR-', width: 3, next: 191, numbering: 'global' });
  assert.deepEqual(mcp, { convention: cli.convention, artifacts: cli.artifacts });
  assert.deepEqual(api, mcp);
  assert.match(await readFile(join(root, 'specs/003-waitlist/spec.md'), 'utf8'), /^- FR-192: The service MUST extend SPEC-002\/FR-121\.$/m);
  // The written draft is now a sibling: the next draft takes the next prefix rather than writing over it.
  assert.equal(JSON.parse((await spectorque('create', '--answers', file, '--root', root)).stdout).artifacts[0].path, 'specs/004-waitlist/spec.md');
  await assert.rejects(spectorque('create', '--answers', file, '--root', root, '--feature', 'specs/404-missing'), (e: any) => /Unknown feature: specs\/404-missing\./.test(e.stderr));
});
