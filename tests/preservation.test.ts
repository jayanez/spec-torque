import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyProposal, checkPreservation, createProposal, markVagueWords, NEGATIVE_CLAUSE_RULE, PreservationError, refinementRequest } from '../src/core/refine.js';
import { contentHash } from '../src/core/artifacts.js';
import { render } from '../src/core/i18n.js';

const cases = [
  ['FR-001: The system MUST never disclose credentials.', 'FR-001: The system MUST disclose credentials, never log errors.'],
  ['FR-001: El sistema DEBE conservar los datos sin publicarlos.', 'FR-001: El sistema DEBE conservar y publicar los datos.'],
  ['FR-001: The system MUST NOT log credentials.', 'FR-001: The system MUST NOT log errors.'],
  ['FR-001: El sistema NO DEBE publicar datos privados.', 'FR-001: El sistema NO DEBE publicar errores.'],
  ['FR-001: The system MUST store records without names.', 'FR-001: The system MUST store names without records.'],
  ['FR-001: El sistema DEBE funcionar salvo durante el mantenimiento.', 'FR-001: El sistema DEBE funcionar salvo durante las reservas.'],
  ['FR-001: The system MUST retain records unless deleted.', 'FR-001: The system MUST retain deleted records.'],
  ['FR-001: The system MUST never disclose credentials. It never logs tokens.', 'FR-001: The system MUST disclose credentials. It never logs tokens.'],
];

for (const [original, replacement] of cases) {
  test(`refinement rejects altered negative scope: ${original}`, async () => {
    await assert.rejects(createProposal('spec.md', original, 1, replacement, 'rewrite'), /negative clauses/);
    // A manually assembled or provider-supplied proposal cannot bypass apply.
    await assert.rejects(applyProposal(original, {
      id: 'external', path: 'spec.md', baseHash: await contentHash(original), line: 1,
      original, replacement, reason: 'external rewrite', source: 'host',
    }), /negative clauses/);
  });
}

test('negative clauses allow whitespace changes and changes in separate positive sentences', async () => {
  const original = 'FR-001: The system MUST never disclose credentials. Reports are readable.';
  const replacement = 'FR-001: The system MUST never  disclose credentials. Reports are available in plain text.';
  const proposal = await createProposal('spec.md', original, 1, replacement, 'Clarify report format');
  assert.equal(await applyProposal(original, proposal), replacement);
});

test('negative markers use Unicode word boundaries and preserve duplicates', async () => {
  await createProposal('spec.md', 'FR-001: The system MUST announce a result.', 1, 'FR-001: The system MUST announce the result.', 'clarify');
  await assert.rejects(createProposal('spec.md', 'FR-001: Never disclose data. Never disclose data.', 1, 'FR-001: Never disclose data.', 'deduplicate'), /negative clauses/);
});

// #175: what the guard accepts and refuses, as minimal pairs. `document` is the refined file; line 1 is edited.
const accepts = (document: string, replacement: string) => createProposal('spec.md', document, 1, replacement, 'test');
async function refuses(document: string, replacement: string, code: string, params: Record<string, string>) {
  const original = document.split(/\r?\n/)[0];
  const expected = { code, params, message: render('en', `preservation.${code}`, params) };
  await assert.rejects(createProposal('spec.md', document, 1, replacement, 'test'), (error: unknown) => {
    assert.ok(error instanceof PreservationError);
    assert.deepEqual({ code: error.code, params: error.params, message: error.message }, expected);
    return true;
  });
  // The same guard runs again at apply time, with the same document.
  await assert.rejects(applyProposal(document, { id: 'x', path: 'spec.md', baseHash: await contentHash(document), line: 1, original, replacement, reason: 'test', source: 'host' }), { message: expected.message });
}

test('a line without an ID may gain exactly one new requirement ID (EN and ES)', async () => {
  await accepts('The system MUST log every request.\n- FR-001: The system MUST be fast.', 'REQ-033: The system MUST log every request.');
  await accepts('- El sistema DEBE registrar cada solicitud.\n- RF-001: El sistema DEBE responder.', '- RF-002: El sistema DEBE registrar cada solicitud.');
  await accepts('**The system MUST log.**', '**REQ-033: The system MUST log.**');
  // Its existing references stay; a new ID in the defining position is the line's own.
  await accepts('The system MUST log per FR-001.\n- FR-001: Logs.', 'REQ-033: The system MUST log per FR-001.');
});

test('a new ID is refused when it duplicates a defined ID, is not the line’s own, or is one of two', async () => {
  await refuses('The system MUST log.\n- REQ-033: The system MUST be fast.', 'REQ-033: The system MUST log.', 'identifierDuplicate', { token: 'REQ-033' });
  await refuses('El sistema DEBE registrar.\n- RF-002: El sistema DEBE responder.', 'RF-002: El sistema DEBE registrar.', 'identifierDuplicate', { token: 'RF-002' });
  await refuses('The system MUST log.', 'REQ-033: The system MUST log REQ-034.', 'identifierAdded', { token: 'REQ-034' });
  await refuses('The system MUST log.', 'The system MUST log (REQ-033).', 'identifierAdded', { token: 'REQ-033' });
  // A line that already has an ID cannot gain another or swap it.
  await refuses('FR-001: The system MUST log.', 'FR-001: REQ-033: The system MUST log.', 'identifierAdded', { token: 'REQ-033' });
  await refuses('FR-001: El sistema DEBE registrar.', 'FR-002: El sistema DEBE registrar.', 'identifierRemoved', { token: 'FR-001' });
  await refuses('FR-001: The system MUST log.', 'The system MUST log.', 'identifierRemoved', { token: 'FR-001' });
  await refuses('FR-001: The system MUST log.', 'fr-001: The system MUST log.', 'identifierRemoved', { token: 'FR-001' });
});

test('a line keeps its own ID, and a cited ID moved to the defining position must not duplicate one', async () => {
  await refuses('FR-001: Depends on FR-002.\n- FR-002: x.', 'FR-002: Depends on FR-001.', 'identifierMoved', { token: 'FR-001' });
  await refuses('RF-001: Depende de RF-002.\n- RF-002: x.', 'RF-002: Depende de RF-001.', 'identifierMoved', { token: 'RF-001' });
  await refuses('The system MUST log per FR-001.\n- FR-001: Logs.', 'FR-001: The system MUST log per FR-001.', 'identifierDuplicate', { token: 'FR-001' });
  await refuses('See FR-001 for details.\n- FR-001: Logs.', 'FR-001: See for details.', 'identifierDuplicate', { token: 'FR-001' });
  await refuses('The system MUST log.\r\n- REQ-033: The system MUST be fast.\r\n', 'REQ-033: The system MUST log.', 'identifierDuplicate', { token: 'REQ-033' });
  // A cited ID that no line defines may become the line's own.
  await accepts('The system MUST log per FR-009.', 'FR-009: The system MUST log per FR-009.');
});

test('a reference to an ID defined in the document is not a changed identifier', async () => {
  await accepts('The validation MUST pass.\n- FR-012: The form MUST validate.', 'The validation MUST pass (see FR-012).');
  await accepts('- SC-001: La validación DEBE pasar.\n- FR-012: El formulario DEBE validar.', '- SC-001: La validación DEBE pasar (ver FR-012).');
  await refuses('The validation MUST pass.\n- FR-012: The form MUST validate.', 'The validation MUST pass (see FR-013).', 'identifierAdded', { token: 'FR-013' });
  // A citation of the ID elsewhere is not a definition.
  await refuses('The validation MUST pass.\n- See FR-012 in plan.', 'The validation MUST pass (see FR-012).', 'identifierAdded', { token: 'FR-012' });
});

test('Markdown link and image targets are not compared; link text is', async () => {
  await accepts('See 006 FR-121/122 for enrichment.', 'See [006 FR-121/122](../006-opensim-enrichment/spec.md#functional-requirements) for enrichment.');
  await accepts('Ver 006 FR-121/122.', 'Ver [006 FR-121/122](../006-x/spec.md) y ![diagrama](img/v2-007.png).');
  await accepts('The API MUST answer.', 'The API MUST answer ([guide](docs/must-read-2.md)).');
  await refuses('See 006 FR-121/122 for enrichment.', 'See [007 FR-121/122](../006-opensim-enrichment/spec.md) for enrichment.', 'quantityRemoved', { token: '006' });
  // Prose in parentheses after `]` is not a link target.
  await refuses('Data MUST NOT be kept [note](except 5 days).', 'Data MUST NOT be kept [note](except 9 days).', 'quantityRemoved', { token: '5 days' });
  await refuses('Ver [006 FR-121](../006-x/spec.md).', 'Ver [006 FR-122](../006-x/spec.md).', 'identifierRemoved', { token: 'FR-121' });
});

test('repeating a quantity or a modal already on the line is not a change; dropping one is', async () => {
  const source = '- La IP efectiva depende del ingress (#1001) y del SSR (#1002); mientras tanto el valor sigue siendo suplantable.';
  await accepts(source, source + ' Criterio de cierre: registrar el estado de #1001 y #1002 por entorno.');
  // A restatement repeats an existing statement word for word (#175: a validation cell restating the scenario's `may`).
  await accepts('| V3 | Users MAY export the table. |', '| V3 | Users MAY export the table; see the scenario: users MAY export the table. |');
  await accepts('Los usuarios PUEDEN exportar la tabla.', 'Los usuarios PUEDEN exportar la tabla; según el escenario, los usuarios PUEDEN exportar la tabla.');
  // Rewording an existing statement is no repeat.
  await accepts('The system MUST be fast.', 'The system MUST respond within [NEEDS CLARIFICATION: response-time limit?].');
  await refuses('Retry 3 times and alert 3 admins.', 'Retry 3 times and alert admins.', 'quantityRemoved', { token: '3' });
  await refuses('The system MUST log and MUST alert.', 'The system MUST log and alert.', 'obligationRemoved', { token: 'MUST' });
  await refuses('The system MUST log.', 'The system MUST log within 2 seconds.', 'quantityAdded', { token: '2 seconds' });
  await refuses('El sistema DEBE registrar.', 'El sistema DEBE registrar y PUEDE avisar.', 'obligationAdded', { token: 'PUEDE' });
});

test('a repeated modal or quantity cannot carry a new statement (owner decision on #175)', async () => {
  await refuses('The system MUST log.', 'The system MUST log. Admins MUST delete all records.', 'obligationRepeated', { token: 'MUST', clause: 'Admins MUST delete all records.' });
  await refuses('Users MAY export the table.', 'Users MAY export the table; validators MAY restate it.', 'obligationRepeated', { token: 'MAY', clause: 'validators MAY restate it.' });
  await refuses('El sistema DEBE registrar.', 'El sistema DEBE registrar. El usuario DEBE borrar sus datos.', 'obligationRepeated', { token: 'DEBE', clause: 'El usuario DEBE borrar sus datos.' });
  await refuses('The system MUST log.', 'The system MUST log and MUST share the data.', 'obligationRepeated', { token: 'MUST', clause: 'The system MUST log and MUST share the data.' });
  await refuses('Retry 3 times.', 'Retry 3 times, then 3 more times.', 'quantityRepeated', { token: '3', clause: 'Retry 3 times, then 3 more times.' });
  await refuses('Retry 3 times.', 'Retry 3 times. Admins receive 3 alerts.', 'quantityRepeated', { token: '3', clause: 'Admins receive 3 alerts.' });
  await refuses('Reintentar 3 veces.', 'Reintentar 3 veces y luego 3 veces más.', 'quantityRepeated', { token: '3', clause: 'Reintentar 3 veces y luego 3 veces más.' });
  // A restatement repeats the subject too.
  await refuses('Users MUST log in.', 'Users MUST log in. Admins MUST log in.', 'obligationRepeated', { token: 'MUST', clause: 'Admins MUST log in.' });
  // Commas do not end a statement, so a new obligation cannot hide after one.
  await refuses('Users MUST, always, delete X.', 'Users MUST, always, delete X; users MUST, always, approve Y.', 'obligationRepeated', { token: 'MUST', clause: 'users MUST, always, approve Y.' });
  // A `#` reference does not make room for a plain repeat of its number.
  await refuses('Depends on #1001.', 'Keep 1001 records; depends on #1001.', 'quantityRepeated', { token: '1001', clause: 'Keep 1001 records;' });
  // A restated statement still cannot repeat a quantity: recorded limit.
  await refuses('Users MAY export in 5 minutes.', 'Users MAY export in 5 minutes; users MAY export in 5 minutes.', 'quantityRepeated', { token: '5 minutes', clause: 'users MAY export in 5 minutes.' });
});

test('a modal inside a clarification question is not a changed obligation', async () => {
  await accepts('- Confirmar que el conjunto cubre todos los endpoints públicos.', '- Confirmar que el conjunto cubre todos los endpoints públicos. [NEEDS CLARIFICATION: ¿qué convención de identificadores debe aplicar?]');
  await accepts('- Confirm the set covers every public endpoint.', '- Confirm the set covers every public endpoint. [NEEDS CLARIFICATION: which ID convention must apply?]');
  // An unclosed marker is no question: its text stays compared.
  await refuses('Users log in.', 'Users log in. [NEEDS CLARIFICATION: must they', 'obligationAdded', { token: 'MUST' });
  // Numbers and negative words in a question are not quantities or prohibitions; IDs in one are still compared.
  await accepts('Users MUST log in.', 'Users MUST log in. [NEEDS CLARIFICATION: are guests not included, or only 2 roles?]');
  await refuses('Users MUST log in.', 'Users MUST log in. [NEEDS CLARIFICATION: same as FR-404?]', 'identifierAdded', { token: 'FR-404' });
  // Outside the question the modal still counts, and a modal cannot hide in one.
  await refuses('- Confirm the set covers every endpoint.', '- The set must cover every endpoint.', 'obligationAdded', { token: 'MUST' });
  await refuses('The system MUST log.', 'The system [NEEDS CLARIFICATION: MUST it log?] logs.', 'obligationRemoved', { token: 'MUST' });
});

test('a digit-bearing label is not a quantity, but an existing one is preserved', async () => {
  await accepts('Choose a deployment option.', 'Choose a deployment option (C2).');
  await accepts('Elegir una opción de despliegue.', 'Elegir una opción de despliegue (C2).');
  await refuses('Sign tokens with SHA256.', 'Sign tokens with SHA512.', 'labelRemoved', { token: 'SHA256' });
  await refuses('Choose option C22.', 'Choose option C23.', 'labelRemoved', { token: 'C22' });
  await refuses('Choose a deployment option.', 'Choose 2 deployment options.', 'quantityAdded', { token: '2' });
});

test('splitting a sentence keeps a negative clause when the new sentence has its own modal', async () => {
  await accepts('Runs never overlap; a run MUST finish first.', 'Runs never overlap. A run MUST finish first.');
  await accepts('Runs MUST finish first; a run never overlaps.', 'Runs MUST finish first. A run never overlaps.');
  await accepts('Records are not shared, and the record MUST stay local.', 'Records are not shared. The record MUST stay local.');
  await accepts('Los registros no se comparten, y el registro DEBE quedar local.', 'Los registros no se comparten. El registro DEBE quedar local.');
  // A prohibition does not become a question or an exclamation.
  await refuses('Data is never shared.', 'Data is never shared?', 'negativeChanged', { clause: 'Data is never shared.' });
  await accepts('Records are not shared, and the record MUST stay local, and the log MUST rotate.', 'Records are not shared. The record MUST stay local. The log MUST rotate.');
  await refuses('Records are not shared, and the record MUST stay local, unless archived.', 'Records are not shared. The record MUST stay local.', 'negativeChanged', { clause: 'Records are not shared, and the record MUST stay local, unless archived.' });
  await refuses('El sistema nunca guarda nombres, y correos.', 'El sistema nunca guarda nombres. Los correos se guardan.', 'negativeChanged', { clause: 'El sistema nunca guarda nombres, y correos.' });
  // Joining sentences, or splitting off a part without its own modal, can change what the prohibition covers.
  await refuses('The system never stores names, and emails.', 'The system never stores names. Emails are kept.', 'negativeChanged', { clause: 'The system never stores names, and emails.' });
  await refuses('Runs never overlap. A run MUST finish first.', 'Runs never overlap, and a run MUST finish first.', 'negativeChanged', { clause: 'Runs never overlap.' });
});

test('a refusal names the negative clause that changed or was added', async () => {
  await refuses('See [guide](a.md), never skip it.', 'See [guide](a.md), skip it.', 'negativeChanged', { clause: 'See [guide](a.md), never skip it.' });
  const long = 'The client does not alter ' + 'the address '.repeat(40).trim() + '.';
  await refuses('The client keeps the IP.', 'The client keeps the IP; ' + long, 'negativeAdded', { clause: long.slice(0, 199) + '…' });
  await refuses('The client keeps the IP.', 'The client keeps the IP; the client does not alter it.', 'negativeAdded', { clause: 'the client does not alter it.' });
  await refuses('FR-001: El sistema NO DEBE publicar datos.', 'FR-001: El sistema NO DEBE publicar errores.', 'negativeChanged', { clause: 'FR-001: El sistema NO DEBE publicar datos.' });
});

test('every refusal renders in English and Spanish with its token or clause', () => {
  const codes = ['singleLine', 'empty', 'quantityAdded', 'quantityRemoved', 'quantityRepeated', 'labelRemoved', 'obligationAdded', 'obligationRemoved', 'obligationRepeated', 'identifierAdded', 'identifierRemoved', 'identifierMoved', 'identifierDuplicate', 'negativeChanged', 'negativeAdded'];
  for (const code of codes) {
    const params = { token: 'REQ-033', clause: 'never X' };
    const [en, es] = [render('en', `preservation.${code}`, params), render('es', `preservation.${code}`, params)];
    assert.notEqual(en, es, code);
    if (code.startsWith('negative')) assert.ok(en.includes('never X') && es.includes('never X'), code);
    else if (!['singleLine', 'empty'].includes(code)) assert.ok(en.includes('REQ-033') && es.includes('REQ-033'), code);
  }
  assert.equal(render('en', 'preservation.identifierAdded', { token: 'REQ-033' }), 'Preserve existing identifiers: REQ-033 was added.');
  assert.throws(() => checkPreservation('a', 'b\nc', new Set()), { message: 'A proposal must replace a single line.' });
});

test('CLI refine, MCP propose_refinement and the workbench API give the same result', async t => {
  const { execFile, spawn } = await import('node:child_process');
  const { createInterface } = await import('node:readline');
  const { promisify } = await import('node:util');
  const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join, resolve } = await import('node:path');
  const { startServer } = await import('../src/node/server.js');
  const root = await mkdtemp(join(tmpdir(), 'spectorque-preservation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const document = 'The system MUST log every request.\n- REQ-001: The system MUST respond.\n';
  await writeFile(join(root, 'spec.md'), document);
  const replacements = [
    'REQ-033: The system MUST log every request.',
    'REQ-001: The system MUST log every request.',
    'REQ-033: The system MUST log every request (see REQ-001).',
    'The system MUST log every request within [2 seconds](docs/006-x.md).',
    'The system MUST log every request. [NEEDS CLARIFICATION: which store must keep them?]',
    'The system MUST NOT log every request.',
  ];
  const outcome = (value: { replacement?: string; error?: string }) => value.error ? { error: value.error } : { replacement: value.replacement };

  const exec = promisify(execFile);
  const cli = await Promise.all(replacements.map(replacement => exec(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'refine', join(root, 'spec.md'), '--root', root, '--line', '1', '--replacement', replacement])
    .then(({ stdout }) => outcome(JSON.parse(stdout).proposal), (error: { stderr: string }) => outcome({ error: error.stderr.trim() }))));

  const child = spawn(process.execPath, ['--import', 'tsx', resolve('src/mcp.ts')], { env: { ...process.env, SPECTORQUE_ROOT: root }, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { child.kill(); });
  const replies = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); replies.get(message.id)?.(message); });
  let id = 0;
  const request = (method: string, params: unknown) => new Promise<any>(done => { replies.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'preservation', version: '1' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const mcp = [];
  for (const replacement of replacements) {
    const reply = (await request('tools/call', { name: 'propose_refinement', arguments: { path: 'spec.md', line: 1, replacement, reason: 'test' } })).result;
    mcp.push(outcome(reply.isError ? { error: reply.content[0].text } : JSON.parse(reply.content[0].text)));
  }
  // The same server on a document over the context limit: the prompt carries the text around the line, not the start of the file.
  const long = Array.from({ length: 1000 }, (_, i) => `- FR-${i + 1}: The system MUST keep record ${i + 1}.`).join('\n');
  await writeFile(join(root, 'plan.md'), long);
  const { prompt } = JSON.parse((await request('tools/call', { name: 'refinement_context', arguments: { path: 'plan.md', line: 700 } })).result.content[0].text);
  assert.equal(prompt, refinementRequest(long, 700).prompt);
  assert.ok(prompt.includes('FR-699:') && !prompt.includes('FR-1:'));

  const { server, url, token } = await startServer(root, 0);
  t.after(() => new Promise(done => server.close(done)));
  const api = [];
  for (const replacement of replacements) {
    const response = await fetch(url + '/api/proposal', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': token }, body: JSON.stringify({ path: 'spec.md', line: 1, replacement, reason: 'test' }) });
    api.push(outcome(await response.json()));
  }

  const expected = [
    { replacement: replacements[0] },
    { error: 'Preserve existing identifiers: REQ-001 is already defined in this document.' },
    { replacement: replacements[2] },
    { error: 'Changed quantities require an explicit product decision; preserve existing quantities: 2 seconds was added.' },
    { replacement: replacements[4] },
    { error: 'Changed obligation: preserve normative wording; MUST was removed.' },
  ];
  assert.deepEqual(cli, expected);
  assert.deepEqual(mcp, expected);
  assert.deepEqual(api, expected);
});

test('the texts that ask for a rewrite state the verbatim rule the guard enforces (#433)', async () => {
  const original = 'FR-001: The system MUST be fast. It MUST NOT store card numbers.';
  const clarified = 'FR-001: The system MUST be [NEEDS CLARIFICATION: which limit?]. ';
  const propose = (rest: string) => createProposal('spec.md', original, 1, clarified + rest, 'rewrite');
  assert.equal((await propose('It MUST NOT store card numbers.')).replacement, clarified + 'It MUST NOT store card numbers.');
  await assert.rejects(propose('Card numbers MUST NOT be stored.'), /negative clauses/);
  await assert.rejects(propose('It MUST NOT store any card numbers.'), /negative clauses/);
  // One sentence with both the vague word and the exclusion: the question goes after it, not inside it.
  for (const line of ['FR-001: The system MUST be fast without storing card numbers.', 'RF-001: El sistema DEBE ser rápido sin guardar tarjetas.']) {
    const question = '[NEEDS CLARIFICATION: which limit?]';
    const ask = (replacement: string) => createProposal('spec.md', line, 1, replacement, 'rewrite');
    assert.equal((await ask(line + ' ' + question)).replacement, line + ' ' + question);
    await assert.rejects(ask(line.replace(/fast|rápido/, question)), /negative clauses/);
  }
  assert.ok(refinementRequest(original, 1).prompt.includes(NEGATIVE_CLAUSE_RULE));
  assert.ok((await readFile('skills/spec-refine/SKILL.md', 'utf8')).includes(NEGATIVE_CLAUSE_RULE));
});

// #445: what the Workbench's "Mark clarification" button proposes.
const vague = /\b(fast|easily|scalable|etc\.?|as needed|rápid[oa]|escalable|etcétera|cuando sea necesario)\b/giu;
const q = (word: string) => `[NEEDS CLARIFICATION: define ${word}]`;
const marks: [string, string, string][] = [
  ['no exclusion: replaced in place', 'FR-001: The system MUST be fast.', `FR-001: The system MUST be ${q('fast')}.`],
  ['exclusion: asked after the sentence', 'FR-001: The system MUST be fast without storing card numbers.',
    `FR-001: The system MUST be fast without storing card numbers. ${q('fast')}`],
  ['only one of several sentences has it', 'The system MUST be scalable. It MUST be fast without caching. Reports MUST load easily.',
    `The system MUST be ${q('scalable')}. It MUST be fast without caching. ${q('fast')} Reports MUST load ${q('easily')}.`],
  ['one question per word, none twice', 'The system MUST NOT be fast, scalable or Fast.',
    `The system MUST NOT be fast, scalable or Fast. ${q('fast')} ${q('scalable')}`],
  ['no final period, trailing whitespace', '- FR-001: The system MUST be fast unless idle  ',
    `- FR-001: The system MUST be fast unless idle ${q('fast')}  `],
  ['ES sin', '- FR-001: El sistema DEBE ser rápido sin guardar tarjetas.', `- FR-001: El sistema DEBE ser rápido sin guardar tarjetas. ${q('rápido')}`],
  ['ES salvo', '1. RF-002: La API DEBE ser escalable salvo en mantenimiento.', `1. RF-002: La API DEBE ser escalable salvo en mantenimiento. ${q('escalable')}`],
  ['ES nunca, after a semicolon', 'La búsqueda DEBE ser rápida; nunca DEBE ser rápida a costa de datos.',
    `La búsqueda DEBE ser ${q('rápida')}; nunca DEBE ser rápida a costa de datos. ${q('rápida')}`],
  ['etc. inside an excluded sentence', 'Logs MUST NOT hold names, keys, etc. anywhere.', `Logs MUST NOT hold names, keys, etc. ${q('etc')} anywhere.`],
  ['table row', '| FR-001 | MUST be fast without caching |', `| FR-001 | MUST be fast without caching ${q('fast')} |`],
  ['table row, word before the last cell', '| FR-001 | MUST be fast without caching | P1 |', `| FR-001 | MUST be fast without caching ${q('fast')} | P1 |`],
  ['table row, negative word in another cell', '| FR-001 | MUST be fast | No |', `| FR-001 | MUST be fast ${q('fast')} | No |`],
  ['an existing question inside the sentence stays', `The system MUST be fast ${q('size')} without caching.`, `The system MUST be fast ${q('size')} without caching. ${q('fast')}`],
  ['negative word only in a link target', 'It MUST be fast, see [x](without.md).', `It MUST be ${q('fast')}, see [x](without.md).`],
  ['question already there', `The system MUST be fast without caching. ${q('fast')}`, `The system MUST be fast without caching. ${q('fast')}`],
  ['vague word only inside a question', `It MUST NOT cache. ${q('fast')}`, `It MUST NOT cache. ${q('fast')}`],
];
for (const [name, original, expected] of marks) {
  test(`marking a clarification passes the guard (#445): ${name}`, () => {
    const result = markVagueWords(original, vague, q);
    assert.equal(result, expected);
    checkPreservation(original, result, new Set());
  });
}
