import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { registerHooks } from 'node:module';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The Pi extension imports its packaged runtime; in tests that is the source integration module.
const runtime = pathToFileURL(resolve('src/integration.ts')).href;
registerHooks({
  resolve: (specifier, context, next) => specifier === './runtime/integration.js' && context.parentURL?.endsWith('/integrations/pi/index.ts')
    ? { url: runtime, shortCircuit: true } : next(specifier, context),
});
// Imported by URL: the extension's own types come from Pi, which this repository does not install.
const { default: extension } = await import(new URL('../integrations/pi/index.ts', import.meta.url).href) as { default: (pi: unknown) => void };

const exec = promisify(execFile);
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
  const dialogs: Dialog[] = [], widgets: string[][] = [], notices: string[] = [];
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
    setWidget: (_: string, lines: string[]) => { widgets.push(lines); },
    setStatus: () => {},
  };
  return { run: (args = '') => handler(args, { cwd, hasUI: true, mode: 'interactive', ui }), dialogs, widgets, notices, remaining: () => answers.length };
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
