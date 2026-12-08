import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHooks } from 'node:module';
import { writeFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The Pi extension imports its packaged runtime; in tests that is the source integration module.
const runtime = pathToFileURL(resolve('src/integration.ts')).href;
registerHooks({
  resolve: (specifier, context, next) => specifier === './runtime/integration.js' && /\/integrations\/pi\/(index|thinkrail)\.ts$/u.test(context.parentURL ?? '')
    ? { url: runtime, shortCircuit: true } : next(specifier, context),
});
// Imported by URL: the extension's own types come from Pi, which this repository does not install.
const { default: extension } = await import(new URL('../integrations/pi/index.ts', import.meta.url).href) as { default: (pi: unknown) => void };

const { default: thinkrail } = await import(new URL('../integrations/pi/thinkrail.ts', import.meta.url).href) as {
  default: { name: string; extensions: ((pi: unknown) => void)[] };
};

const exec = promisify(execFile);
// The extension follows the system locale (#166); these tests start from English whatever the machine says.
const ENGLISH = { SPECTORQUE_LANGUAGE: undefined, LC_ALL: 'en_US.UTF-8', LC_MESSAGES: undefined, LANG: undefined };
function setLocale(values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
}
setLocale(ENGLISH);
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
async function put(root: string, path: string, content: string) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
const SPEC = '# Feature\n\n- FR-001: The system MUST be fast.\n';

async function repository(features: number, notes = 0) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-pi-panel-'));
  await git(root, 'init', '-q');
  for (let i = 1; i <= features; i++) await put(root, `specs/${String(i).padStart(3, '0')}-feature/spec.md`, SPEC);
  for (let i = 1; i <= notes; i++) await put(root, `docs/notes/n${i}-spec.md`, '# Note\nThe service SHOULD log requests.\n');
  await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'fixture');
  return root;
}

type Dialog = { method: 'select'; title: string; options: string[] } | { method: 'input' | 'editor'; title: string; value?: string } | { method: 'confirm'; title: string };
/** A scripted Pi host: each dialog is recorded and answered by the next responder. */
function host(cwd: string, answers: ((dialog: Dialog) => string | undefined)[]) {
  let handler!: (args: string, ctx: unknown) => Promise<void>;
  extension({ registerCommand: (_: string, command: { handler: typeof handler }) => { handler = command.handler; } } as never);
  const dialogs: Dialog[] = [], widgets: string[][] = [], bars: string[][] = [], notices: string[] = [];
  const answer = (dialog: Dialog) => {
    dialogs.push(dialog);
    const next = answers.shift();
    if (!next) throw new Error('Unexpected dialog: ' + JSON.stringify(dialog));
    return next(dialog);
  };
  const ui = {
    select: async (title: string, options: string[]) => answer({ method: 'select', title, options }),
    input: async (title: string, value?: string) => answer({ method: 'input', title, value }),
    editor: async (title: string, value?: string) => answer({ method: 'editor', title, value }),
    confirm: async (title: string) => { answer({ method: 'confirm', title }); return true; },
    notify: (text: string) => { notices.push(text); },
    setWidget: (key: string, lines: string[]) => { if (key === 'spectorque') widgets.push(lines); else bars.push(lines); },
    setStatus: () => {},
  };
  return { run: (args = '') => handler(args, { cwd, hasUI: true, mode: 'interactive', ui }), dialogs, widgets, bars, notices, remaining: () => answers.length };
}
const pick = (option: string | ((options: string[]) => string | undefined)) => (dialog: Dialog) => {
  assert.equal(dialog.method, 'select', JSON.stringify(dialog));
  const options = (dialog as { options: string[] }).options;
  const chosen = typeof option === 'string' ? option : option(options);
  if (chosen !== undefined) assert.ok(options.includes(chosen), `${chosen} not in ${JSON.stringify(options)}`);
  return chosen;
};
const type = (method: 'input' | 'editor', text: string | undefined) => (dialog: Dialog) => { assert.equal(dialog.method, method); return text; };
const first = (options: string[]) => options[0];
const REPLACEMENT = '- FR-001: The system MUST respond quickly. [NEEDS CLARIFICATION: response-time limit?]';

test('Pi panel: apply-or-keep decision names the file and line, and Back to findings keeps the scope', async () => {
  const root = await repository(2);
  try {
    const pi = host(root, [
      pick('specs/002-feature'), pick(first), type('editor', REPLACEMENT), pick('Keep unchanged'), pick('Back to findings'),
      pick(first), type('editor', '- FR-001: The system SHOULD be fast.'), pick('Back to findings'),
      pick(first), type('editor', REPLACEMENT), pick('Apply to file'), pick('Back to findings'),
      pick(() => undefined),
    ]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n') + JSON.stringify(pi.dialogs.at(-1)));
    const selects = pi.dialogs.filter((d): d is Extract<Dialog, { method: 'select' }> => d.method === 'select');
    // The scope picker offers All documents when the work tree fits one read, and no filter for two features.
    assert.ok(selects[0].options.includes('All documents'));
    assert.ok(!selects[0].options.includes('Filter features…'));
    // The decision replaces OK/Cancel and names the repository-relative path and line.
    const decision = selects[2];
    assert.deepEqual(decision.options, ['Apply to file', 'Keep unchanged']);
    assert.match(decision.title, /specs\/002-feature\/spec\.md:3/);
    assert.match(decision.title, /Before:\n- FR-001: The system MUST be fast\.\n\nAfter:\n- FR-001: The system MUST respond quickly\. \[NEEDS CLARIFICATION: response-time limit\?\]/);
    assert.ok(!pi.dialogs.some(d => d.method === 'confirm'));
    assert.deepEqual(selects[3].options, ['Back to findings', 'Done']);
    // A refused proposal is reported and still offers the way back, without a decision.
    assert.match(pi.notices[0], /^Proposal failed: /);
    assert.deepEqual(selects[5].options, ['Back to findings', 'Done']);
    // Back to findings: the same scope, and the list says which finding was last.
    assert.match(selects[4].title, /Select finding · last: Finding 1 of \d+ · [A-Z]\d\.\d · warning · specs\/002-feature\/spec\.md:3/);
    assert.equal(await readFile(join(root, 'specs/002-feature/spec.md'), 'utf8'), '# Feature\n\n' + REPLACEMENT + '\n');
    assert.equal(await readFile(join(root, 'specs/001-feature/spec.md'), 'utf8'), SPEC);
    // After applying, the list comes back from the refreshed assessment of the same scope.
    assert.ok(selects.at(-1)!.options.every(option => !option.includes('specs/001-feature')));
    assert.ok(pi.widgets.at(-1)!.includes('Scope: specs/002-feature'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Pi panel: a large work tree says why All documents is unavailable and filters the features', async () => {
  const root = await repository(14, 500);
  try {
    const pi = host(root, [pick('Filter features…'), type('input', ' 013 '), pick('specs/013-feature'), pick(() => undefined)]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n') + JSON.stringify(pi.dialogs.at(-1)));
    const [picker, , filtered, findings] = pi.dialogs as Extract<Dialog, { method: 'select' }>[];
    assert.ok(!picker.options.includes('All documents'), JSON.stringify(picker));
    assert.match(picker.title, /All documents is unavailable: this work tree has 514 documents, more than 500 analyzed at once\./);
    assert.equal(picker.options.length, 2 + 15);
    assert.equal(pi.dialogs[1].title, 'Filter features…');
    assert.deepEqual(filtered.options, ['Changed on this branch', 'Filter features…', 'specs/013-feature']);
    assert.match(filtered.title, /1 of 15 features match «013»/);
    assert.match(findings.title, /Select finding/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Pi panel: cancelled, unchanged and dismissed edits write nothing; a refreshed report and stale sources keep the loop', async () => {
  const root = await repository(1);
  try {
    const spec = join(root, 'specs/001-feature/spec.md');
    const pi = host(root, [
      // Cancelled editor and an unchanged line go straight to the way back, without a decision.
      pick(first), type('editor', undefined), pick('Back to findings'),
      pick(first), type('editor', '- FR-001: The system MUST be fast.'), pick('Back to findings'),
      // A dismissed decision keeps the file.
      pick(first), type('editor', REPLACEMENT), pick(() => undefined), pick('Back to findings'),
      // An external edit after the analysis: reported, analyzed again, back at the findings.
      dialog => { writeFileSync(spec, SPEC + '\nAn external edit.\n'); return pick(first)(dialog); },
      pick(() => undefined),
    ]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n'));
    assert.equal(await readFile(spec, 'utf8'), SPEC + '\nAn external edit.\n');
    const methods = pi.dialogs.map(d => d.method === 'select' ? (d as { options: string[] }).options.join('|') : d.method);
    assert.equal(methods.filter(m => m === 'Apply to file|Keep unchanged').length, 1, methods.join('\n'));
    assert.deepEqual(methods.slice(0, 3), [methods[0], 'editor', 'Back to findings|Done']);
    assert.deepEqual(methods.slice(3, 6), [methods[0], 'editor', 'Back to findings|Done']);
    assert.match(String(pi.notices.at(-1) ?? ''), /Source changed since this assessment\. The findings were analyzed again\./);
    assert.equal(pi.dialogs.filter(d => d.method === 'editor').length, 3, 'a stale source opens no editor');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Pi panel: after Apply the list comes from the refreshed assessment, and a second edit of the same file is accepted', async () => {
  const root = await repository(1);
  try {
    const pi = host(root, [
      pick(first), type('editor', REPLACEMENT), pick('Apply to file'), pick('Back to findings'),
      pick(first), type('editor', REPLACEMENT + ' Logged.'), pick('Keep unchanged'), pick('Done'),
    ]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n') + JSON.stringify(pi.dialogs.at(-1)));
    assert.ok(!pi.notices.some(notice => /Source changed|failed/.test(notice)), pi.notices.join('\n'));
    const lists = pi.dialogs.filter(d => d.method === 'select' && /Select finding/.test(d.title)) as Extract<Dialog, { method: 'select' }>[];
    assert.notDeepEqual(lists[1].options, lists[0].options);
    assert.equal(await readFile(join(root, 'specs/001-feature/spec.md'), 'utf8'), '# Feature\n\n' + REPLACEMENT + '\n');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Pi panel: the feature filter keeps its text on cancel, clears on empty input and can match nothing', async () => {
  const root = await repository(13);
  try {
    const pi = host(root, [
      pick('Filter features…'), type('input', '01'), pick('Filter features…'), type('input', undefined),
      pick('Filter features…'), type('input', 'zzz'), pick('Filter features…'), type('input', ''), pick(() => undefined),
    ]);
    await pi.run();
    assert.equal(pi.remaining(), 0);
    const pickers = pi.dialogs.filter(d => d.method === 'select') as Extract<Dialog, { method: 'select' }>[];
    // Twelve features or fewer need no filter; thirteen get one.
    assert.ok(pickers[0].options.includes('Filter features…'));
    assert.equal(pickers[1].options.filter(o => o.startsWith('specs/')).length, 5);
    assert.deepEqual(pickers[2].options, pickers[1].options);
    assert.deepEqual(pickers[3].options, ['All documents', 'Changed on this branch', 'Filter features…']);
    assert.match(pickers[3].title, /0 of 13 features match «zzz»/);
    assert.deepEqual(pickers[4].options, pickers[0].options);
    assert.equal(pi.dialogs[3].method === 'input' && pi.dialogs[3].value, '01');
  } finally { await rm(root, { recursive: true, force: true }); }
  const twelve = await repository(12);
  try {
    const pi = host(twelve, [pick(() => undefined)]);
    await pi.run();
    assert.ok(!(pi.dialogs[0] as { options: string[] }).options.includes('Filter features…'));
  } finally { await rm(twelve, { recursive: true, force: true }); }
});

test('Pi panel: a refused write says the file is unchanged and returns to the findings', async () => {
  const root = await repository(1);
  try {
    const spec = join(root, 'specs/001-feature/spec.md');
    const edited = SPEC + '\nAn external edit.\n';
    const pi = host(root, [
      pick(first), type('editor', REPLACEMENT), dialog => { writeFileSync(spec, edited); return pick('Apply to file')(dialog); }, pick('Back to findings'), pick(() => undefined),
    ]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n'));
    assert.match(pi.notices[0], /^Apply failed; the file is unchanged: /);
    assert.equal(await readFile(spec, 'utf8'), edited);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('ThinkRail review sends scoped evidence without a model turn or source changes', async () => {
  const root = await repository(2);
  try {
    let handler: ((args: string, context: { cwd: string }) => Promise<void>) | undefined;
    const messages: { message: { content: string; display: boolean }; options: { triggerTurn: boolean } }[] = [];
    assert.equal(thinkrail.name, 'pi-spectorque');
    for (const register of thinkrail.extensions) register({
      registerCommand: (name: string, command: { handler: typeof handler }) => {
        assert.equal(name, 'spectorque-review');
        handler = command.handler;
      },
      sendMessage: (message: typeof messages[number]['message'], options: typeof messages[number]['options']) => {
        messages.push({ message, options });
      },
    });
    assert.ok(handler);
    await handler('specs/002-feature', { cwd: root });
    assert.equal(messages.length, 1);
    assert.deepEqual(messages[0].options, { triggerTurn: false });
    assert.equal(messages[0].message.display, true);
    assert.match(messages[0].message.content, /specs\/002-feature\/spec\.md:3/);
    assert.doesNotMatch(messages[0].message.content, /specs\/001-feature\//);
    assert.equal((await git(root, 'status', '--porcelain')).stdout, '');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Pi panel: a Spanish system locale renders the engine text in Spanish; English stays the default', async () => {
  const root = await repository(2);
  try {
    setLocale({ LC_ALL: 'es_ES.UTF-8' });
    const pi = host(root, [pick('specs/002-feature'), pick(() => undefined)]);
    await pi.run();
    assert.equal(pi.remaining(), 0, pi.notices.join('\n') + JSON.stringify(pi.dialogs.at(-1)));
    const [picker, findings] = pi.dialogs as Extract<Dialog, { method: 'select' }>[];
    assert.equal(picker.title, 'SpecTorque · Selecciona el alcance');
    assert.deepEqual(picker.options.slice(0, 2), ['Todos los documentos', 'Cambiado en esta rama']);
    assert.equal(findings.title, 'SpecTorque · Selecciona un hallazgo');
    assert.match(findings.options[0], /^Hallazgo 1 de \d+ · E1\.2 · warning · specs\/002-feature\/spec\.md:3 · Expresión sin límite: «fast»\.$/);
    const widget = pi.widgets.at(-1)!;
    assert.match(widget[2], / hallazgos? · .* motor /);
    // #172: one segmented bar per dimension and the legend, the lines every host shows.
    const { analyze, hostIndex, presentation, readScope, scopeRequest } = await import('../src/integration.js');
    const shown = await analyze(await readScope(await hostIndex(root), scopeRequest({ kind: 'feature', id: 'specs/002-feature' })));
    // Pi shows 10 lines of a widget: the bars are their own widget, the legend closes the summary.
    assert.deepEqual(pi.bars.at(-1), presentation('es').dimensionLines(shown));
    assert.ok(widget.includes(presentation('es').barLegend));
    assert.ok(widget.length <= 10 && pi.bars.at(-1)!.length <= 10);
    assert.equal(widget.at(-1), 'Evidencia heurística, no un certificado de corrección.');
    // The same run in English.
    setLocale(ENGLISH);
    const english = host(root, [pick('specs/002-feature'), pick(() => undefined)]);
    await english.run();
    const [, englishFindings] = english.dialogs as Extract<Dialog, { method: 'select' }>[];
    assert.match(englishFindings.options[0], / · Unbounded wording: “fast”\.$/);
    assert.equal(english.widgets.at(-1)!.at(-1), 'Heuristic evidence, not a correctness certificate.');
  } finally { setLocale(ENGLISH); await rm(root, { recursive: true, force: true }); }
});
