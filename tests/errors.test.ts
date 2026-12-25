import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../src/core/i18n.js';
import { ApiError, api, connectLocal, WorkbenchUnavailableError } from '../src/web/api.js';
import { ArchiveError, artifactArchive, type ArchiveErrorCode } from '../src/web/archive.js';
import { errorMessage, errorText, InterfaceError } from '../src/web/errors.js';
import { buildArtifacts, BuilderError } from '../src/core/builder.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import type { BuilderAnswers } from '../src/core/types.js';
import { z } from 'zod';
import { errorBody } from '../src/node/server.js';
import { ScopeError } from '../src/node/scope.js';
import { PlanningScopeError } from '../src/core/planning.js';

test('an interface error is kept as its key and rendered in the language of each render', () => {
  const message = errorMessage(new InterfaceError('ui.source.notMarkdown'));
  assert.deepEqual(message, { key: 'ui.source.notMarkdown', params: undefined });
  assert.equal(errorText('en', message), t('en', 'ui.source.notMarkdown', { size: 1 }));
  assert.equal(errorText('es', message), t('es', 'ui.source.notMarkdown', { size: 1 }));
  assert.notEqual(errorText('es', message), errorText('en', message));
});

test('interface error parameters reach the catalog, and the message stays English for logs', () => {
  const error = new InterfaceError('ui.common.findings', { count: 2 });
  assert.equal(error.message, t('en', 'ui.common.findings', { count: 2 }));
  assert.equal(errorText('es', errorMessage(error)), t('es', 'ui.common.findings', { count: 2 }));
});

test('an unreachable workbench is an interface error', () => {
  assert.equal(errorText('es', errorMessage(new WorkbenchUnavailableError())), t('es', 'ui.connection.unreachable'));
});

test('server and engine text stays verbatim in every language', () => {
  const message = errorMessage(new Error('Source changed: this edit is stale.'));
  assert.deepEqual(message, { verbatim: 'Source changed: this edit is stale.' });
  assert.equal(errorText('es', message), 'Source changed: this edit is stale.');
});

// #266 D6: a scope refusal is explained in the viewer's language by its ScopeError reason; the server's
// English text stays the detail, so English is unchanged and nothing the server named is lost.
test('a server scope refusal is explained in the language of each render and keeps the server text', () => {
  const server = 'A change report needs a git work tree.';
  const reasons = ['git', 'base', 'limit', 'feature', 'config', 'depth', 'size', 'path'] as const satisfies readonly ScopeError['reason'][];
  for (const reason of reasons) {
    const message = errorMessage(new ApiError(server, reason));
    assert.deepEqual(message, { key: `ui.scope.${reason}`, params: { detail: server } }, reason);
    assert.equal(errorText('en', message), server, reason);
    const spanish = errorText('es', message);
    assert.ok(spanish.endsWith(server), reason);
    assert.notEqual(spanish, server, reason);
  }
  assert.match(errorText('es', errorMessage(new ApiError(server, 'git'))), /^Git no pudo completar esta operación en este proyecto\./);
  // A planning read over its limits is a 'limit' refusal too: in memory, and through the server's error body.
  const limit = new PlanningScopeError();
  assert.match(errorText('es', errorMessage(limit)), /^Este alcance tiene demasiados documentos/);
  assert.equal(errorText('en', errorMessage(limit)), 'Planning scope too large.');
  assert.deepEqual(errorBody(limit), { error: 'Planning scope too large.', reason: 'limit' });
  // A refusal with no usable text names the generic failure instead of an empty detail.
  assert.deepEqual(errorMessage(new ApiError('  ', 'git')), { key: 'ui.common.operationFailed' });
  // A reason the workbench does not know, or an inherited property name, stays verbatim.
  assert.deepEqual(errorMessage(new ApiError('Inherited name.', 'toString')), { verbatim: 'Inherited name.' });
});

test('an error without usable text names a generic failure instead of a blank banner', context => {
  const logged = context.mock.method(console, 'error', () => {});
  const values = [new Error(), new Error('  '), undefined, { code: 1 }, ''];
  for (const value of values) {
    assert.deepEqual(errorMessage(value), { key: 'ui.common.operationFailed' }, String(value));
  }
  // The cause is kept for debugging.
  assert.deepEqual(logged.mock.calls.map(call => call.arguments[0]), values);
  assert.deepEqual(errorMessage('plain text'), { verbatim: 'plain text' });
});

test('an error without usable text can name a more specific failure', context => {
  context.mock.method(console, 'error', () => {});
  assert.deepEqual(errorMessage(new Error(), 'ui.scopedReview.saveFailed'), { key: 'ui.scopedReview.saveFailed' });
  assert.deepEqual(errorMessage(new Error('Server text.'), 'ui.scopedReview.saveFailed'), { verbatim: 'Server text.' });
});

test('an archive refusal keeps its English message and is translated by its code', () => {
  assert.throws(() => artifactArchive({ name: 'large', artifacts: [classifyArtifact('spec.md', 'a'.repeat(20_000_001))] }),
    (error: unknown) => error instanceof ArchiveError && error.code === 'tooLarge' && error.message === 'The document archive exceeds 20 MB. Export one feature at a time.');
  for (const code of ['unsafePath', 'duplicatePath', 'tooLarge'] as const) {
    const message = errorMessage(new ArchiveError(code));
    assert.deepEqual(message, { key: `ui.archive.${code}` });
    assert.equal(errorText('en', message), new ArchiveError(code).message);
    assert.notEqual(errorText('es', message), errorText('en', message));
  }
});

test('a server error naming an archive code becomes an archive error; other reasons stay server errors', async context => {
  const replies = [
    Response.json({ token: 't' }),
    Response.json({ error: 'The document archive exceeds 20 MB. Export one feature at a time.', reason: 'tooLarge' }, { status: 400 }),
    Response.json({ error: 'The selected feature is unavailable.', reason: 'feature' }, { status: 400 }),
    Response.json({ error: 'Inherited name.', reason: 'toString' }, { status: 400 }),
  ];
  context.mock.method(globalThis, 'fetch', async () => replies.shift());
  assert.equal(await connectLocal(), true);
  await assert.rejects(api('scoped-export', {}), (error: unknown) => error instanceof ArchiveError && error.code === 'tooLarge');
  await assert.rejects(api('workspace'), (error: unknown) => error instanceof ApiError && error.reason === 'feature');
  await assert.rejects(api('workspace'), (error: unknown) => error instanceof ApiError && error.message === 'Inherited name.');
});

// 98b (#98): the engine names the refusal by code; the workbench shows ui.builder.required in either language.
test('the builder refuses exactly these answers with a BuilderError', () => {
  const base: BuilderAnswers = { name: 'Bookings', purpose: 'Book a room.', actors: '', behavior: 'Record the booking.', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'en' };
  const cases: Partial<BuilderAnswers>[] = [{}, { name: ' ' }, { purpose: '\n' }, { behavior: '' }, { behavior: '-' }, { behavior: '- \n* ' },
    { behavior: '\n\n- x' }, { behavior: '-x' }, { behavior: '+ item' }, { behavior: '**' }, { behavior: ' - ' }, { behavior: '\t' }];
  for (const change of cases) {
    const answers = { ...base, ...change };
    const missing = ['name', 'purpose'].some(k => !answers[k as 'name'].trim()) || !(answers.behavior as string).split(/\n+/).some(line => line.replace(/^[-*]\s*/, '').trim());
    if (!missing) { assert.equal(buildArtifacts(answers).length, 3, JSON.stringify(change)); continue; }
    for (const language of ['en', 'es'] as const) assert.throws(() => buildArtifacts({ ...answers, language }), (e: unknown) => e instanceof BuilderError && e.code === 'missing-answers'
      && e.message === t(language, 'builder.missingAnswers') && errorText(language, errorMessage(e)) === t(language, 'ui.builder.required'), JSON.stringify(change));
  }
});

test('the server keeps archive refusals in English and names their code as the reason', () => {
  for (const code of ['unsafePath', 'duplicatePath', 'tooLarge'] as const) {
    const error = new ArchiveError(code);
    assert.deepEqual(errorBody(error), { error: error.message, reason: code });
  }
  assert.deepEqual(errorBody(new ScopeError('feature', 'Unknown feature: x.')), { error: 'Unknown feature: x.', reason: 'feature' });
  assert.deepEqual(errorBody(new Error('Plain.')), { error: 'Plain.' });
  assert.deepEqual(errorBody(null), { error: 'Operation failed.' });
  // Validation details and file-system codes stay on the server.
  assert.deepEqual(errorBody(new z.ZodError([])), { error: 'Invalid request parameters.' });
  assert.deepEqual(errorBody(Object.assign(new Error('ENOENT: /abs/path'), { code: 'ENOENT' })), { error: 'File not found. Build the dashboard first with npm run build.' });
  // Both causes travel in the same field, so they must never share a code.
  const disjoint: Extract<ScopeError['reason'], ArchiveErrorCode> extends never ? true : false = true;
  assert.equal(disjoint, true);
});

test('the server names a builder refusal by its code', () => {
  let error: unknown;
  try { buildArtifacts({ name: '', purpose: '', actors: '', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'es' }); } catch (e) { error = e; }
  assert.deepEqual(errorBody(error), { error: 'Indica nombre, objetivo y al menos un comportamiento.', reason: 'missing-answers' });
});
