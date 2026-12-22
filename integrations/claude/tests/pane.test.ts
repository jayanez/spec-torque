import { expect, test } from 'claude-code/testing';

const PANE = { plugin: 'spectorque', component: 'Pane', requestId: 'spectorque', viewport: { columns: 100, rows: 30 }, props: { title: 'SpecTorque', isFocused: true, bodyColumns: 60, placement: 'inline', scroll: { offset: 0, bodyRows: 10 }, view: {} } } as const;
const ok = (stdout: unknown) => ({ value: { exitCode: 0, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr: '' } });
const fail = (stderr: string) => ({ value: { exitCode: 1, stdout: '', stderr } });
const artifact = (featureId: string, path: string, hash: string) => ({ path, featureId, role: 'spec', archived: false, framework: 'spec-kit', hash });
const finding = (path: string) => ({ practiceId: 'I1.2', severity: 'warning', message: 'Unbounded wording: “fast”.', suggestion: 'Ask for any missing limit.', evidence: [{ path, line: 5, text: 'FR-001: The system MUST be fast.' }] });
const report = (scope: string | null) => ({
  name: 'Sample', engineVersion: '0.1.9', summary: { score: null, maximum: 30 }, decisions: [], dimensions: [],
  artifacts: [artifact('specs/booking', 'specs/booking/spec.md', 'a'.repeat(64)), artifact('specs/payments', 'specs/payments/spec.md', 'b'.repeat(64))].filter(a => scope === null || a.featureId === scope),
  findings: [finding(scope === 'specs/payments' ? 'specs/payments/spec.md' : 'specs/booking/spec.md')],
});

const feature = (id: string, layout = true) => ({ id, framework: layout ? 'spec-kit' : 'generic', layout, artifacts: 1 });
const twoFeatures = { version: '0.2.2', root: '/sample', mode: 'git', focus: null, total: 2, limit: 500, features: [feature('specs/booking'), feature('specs/payments')] };

// Pane callbacks start a refresh without waiting for it; wait until the expected command runs.
async function until(check: () => boolean) { for (let i = 0; i < 200 && !check(); i++) await new Promise(done => setTimeout(done, 5)); }
// The replacement field is keyed by assessment and finding; these fixtures have no other Input.
const replacementField = (ui: any) => ui.find({ type: 'Input' });
const propose = async (ui: any, text: string) => ui.input({ key: (await replacementField(ui))!.key, text });
const lastIs = (calls: string[][], args: string[]) => () => JSON.stringify(calls.at(-1)) === JSON.stringify(args);

// Read a refine call's options with the CLI's rule (Node's parseArgs): a separate value starting with "-" is ambiguous.
// Mods tests import only "claude-code", so the rule is restated here.
function refineOptions(args: string[]) {
  const values: Record<string, string> = {};
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq > 0) { values[arg.slice(2, eq)] = arg.slice(eq + 1); continue; }
    const value = args[++i];
    if (value === undefined || value.startsWith('-')) throw new Error(`Option '${arg}' argument is ambiguous.`);
    values[arg.slice(2)] = value;
  }
  return values;
}

// The pane's language signals (#166): Claude Code's `language` setting and the locale variables. English unless a test sets one.
type Locale = { setting?: string; env?: Record<string, string>; fail?: boolean };
function stubHost(on: any, cli: (args: string[]) => unknown | Promise<unknown>, index: unknown = twoFeatures, locale: Locale = {}) {
  const calls: string[][] = [];
  const saved = new Map<string, unknown>();
  on('settings.read', () => { if (locale.fail) return { deny: 'settings unavailable' }; return { value: locale.setting === undefined ? {} : { language: locale.setting } }; });
  on('env.get', (_: unknown, e: { name: string }) => { if (locale.fail) return { deny: 'environment unavailable' }; return { value: locale.env?.[e.name] }; });
  on('session.cwd', () => ({ value: '/sample' }));
  on('ui.open', () => ({ value: undefined }));
  on('store.get', (_: unknown, e: { key: string }) => ({ value: saved.get(e.key) }));
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => { saved.set(e.key, e.value); return { value: undefined }; });
  // The pane reads each evidence file whole (`discover <file> --json`). Unless a test answers it, the stub serves a
  // file whose evidence lines are those of the last assessment. Reads are not recorded in `calls`.
  let assessed: { findings?: { evidence: { path: string; line: number; text: string }[] }[] } = {};
  on('process.run', async (_: unknown, e: { argv: string[] }) => {
    if (e.argv[1] === '--version') return ok('v22.20.0\n');
    const args = e.argv.slice(2);
    if (args[0] === 'features') { calls.push(args); return ok(index); }
    if (args[0] !== 'discover') calls.push(args);
    const answer: any = await cli(args);
    if (args[0] === 'analyze' && !answer.value.exitCode) assessed = JSON.parse(answer.value.stdout);
    if (args[0] !== 'discover' || !String(answer.value.stderr).startsWith('unexpected')) return answer;
    const path = args[1].slice(String((index as { root: string }).root).length + 1);
    const lines: string[] = [];
    for (const f of assessed.findings ?? []) for (const ev of f.evidence) if (ev.path === path) lines[ev.line - 1] = ev.text;
    return ok({ name: path, artifacts: [{ path, content: Array.from(lines, line => line ?? '').join('\n') }] });
  });
  return calls;
}

test('native pane loads in terminal and desktop render harnesses without model calls', async ($, on) => {
  stubHost(on, () => ok({ name: 'Sample', engineVersion: '0.1.9', summary: { score: null, maximum: 30 }, findings: [], decisions: [], dimensions: [], artifacts: [] }), { ...twoFeatures, total: 1, features: [feature('specs/booking')] });
  await $.command.run({ command: 'spectorque', args: '' });
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface });
    expect(await ui.find({ type: 'Text', text: 'SpecTorque 0.2.2 · Sample' })).toBeDefined();
    await ui.press({ key: 'refresh' });
    expect(await ui.find({ type: 'Text', text: 'Incomplete assessment · 0 findings · 0 recognized decision markers · engine 0.1.9' })).toBeDefined();
    expect(await ui.find({ type: 'Text', text: 'Heuristic evidence, not a correctness certificate. No model is called by this pane.' })).toBeDefined();
    expect(await ui.find({ type: 'Text', text: 'No rule findings in this scope.' })).toBeDefined();
    expect(await ui.find({ key: 'scope-filter' })).toBeUndefined();
    await ui.unmount();
  }
});

test('pane reports an unsuitable or missing Node.js runtime', async ($, on) => {
  let version: string | null = 'v20.11.0\n';
  on('session.cwd', () => ({ value: '/sample' }));
  on('ui.open', () => ({ value: undefined }));
  on('process.run', () => version === null ? { value: { exitCode: 127, stdout: '', stderr: 'node: command not found' } } : ok(version));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: /Analysis failed: Node\.js 22\.20 or later is required on PATH; found v20\.11\.0/ })).toBeDefined();
  version = null;
  await ui.press({ key: 'refresh' });
  expect(await ui.find({ type: 'Text', text: 'Analysis failed: Node.js 22.20 or later is required on PATH; found none.' })).toBeDefined();
  await ui.unmount();
});

test('scope selection, hash-bound proposal, rejection, application and stale rejection', async ($, on) => {
  let stale = false;
  const calls = stubHost(on, args => {
    if (args[0] === 'analyze') { const at = args.indexOf('--feature'); return ok(report(at < 0 ? null : args[at + 1])); }
    if (args[0] === 'refine') return ok({ applied: false, proposal: { id: 'p1', path: 'specs/payments/spec.md', line: 5, original: 'FR-001: The system MUST be fast.', replacement: refineOptions(args).replacement, baseHash: 'b'.repeat(64) } });
    if (args[0] === 'apply') return stale ? fail('Source changed: this edit is stale.') : ok({ applied: true, id: 'p1' });
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: 'Scope: All documents · 2 features · git' })).toBeDefined();
  expect(calls[0]).toEqual(['features', '--json']);
  await ui.select({ key: 'scope', value: 'f:specs/payments' });
  await until(lastIs(calls, ['analyze', '/sample', '--json', '--feature', 'specs/payments']));
  expect(await ui.find({ type: 'Text', text: /^Scope: specs\/payments/ })).toBeDefined();
  expect(calls.at(-1)).toEqual(['analyze', '/sample', '--json', '--feature', 'specs/payments']);
  expect(await ui.find({ type: 'Text', text: 'Finding 1 of 1 · I1.2 · warning\nspecs/payments/spec.md:5\nUnbounded wording: “fast”.\nEvidence: «FR-001: The system MUST be fast.»\nFix: Ask for any missing limit.' })).toBeDefined();
  expect((await replacementField(ui))?.props.label).toBe('Proposed replacement for line 5');
  expect((await ui.find({ key: 'previous' }))?.props.dimColor).toBe(true);
  expect((await ui.find({ key: 'next' }))?.props.dimColor).toBe(true);

  const replacement = 'FR-001: The system MUST respond. [NEEDS CLARIFICATION: response-time limit?]';
  await propose(ui, replacement);
  const refine = calls.at(-1)!;
  expect(refine.slice(0, 2)).toEqual(['refine', '/sample/specs/payments/spec.md']);
  expect(refineOptions(refine)['expect-hash']).toBe('b'.repeat(64));
  expect(await ui.find({ type: 'Text', text: 'Before: FR-001: The system MUST be fast.\nAfter: ' + replacement })).toBeDefined();
  await ui.press({ key: 'reject' });
  expect(await ui.find({ key: 'apply' })).toBeUndefined();
  expect(calls.some(args => args[0] === 'apply')).toBe(false);

  await propose(ui, replacement);
  await ui.press({ key: 'apply' });
  expect(calls.filter(args => args[0] === 'apply')).toHaveLength(1);
  expect(calls.at(-1)).toEqual(['analyze', '/sample', '--json', '--feature', 'specs/payments']);
  expect(await ui.find({ type: 'Text', text: /Scope: specs\/payments/ })).toBeDefined();

  stale = true;
  await propose(ui, replacement);
  await ui.press({ key: 'apply' });
  expect(await ui.find({ type: 'Text', text: /Apply failed: Source changed: this edit is stale\. Refresh the analysis/ })).toBeDefined();
  expect(await ui.find({ key: 'apply' })).toBeUndefined();

  await ui.select({ key: 'scope', value: 'all' });
  await until(lastIs(calls, ['analyze', '/sample', '--json']));
  expect(calls.at(-1)).toEqual(['analyze', '/sample', '--json']);
  await ui.unmount();
});

test('superseded refreshes and proposals do not replace newer state', async ($, on) => {
  let releaseAnalysis!: () => void, releaseRefine!: () => void;
  const analysisGate = new Promise<void>(done => { releaseAnalysis = done; });
  const refineGate = new Promise<void>(done => { releaseRefine = done; });
  const calls = stubHost(on, async args => {
    if (args[0] === 'analyze') {
      const at = args.indexOf('--feature');
      const feature = at < 0 ? null : args[at + 1];
      if (feature === 'specs/payments') await analysisGate;
      return ok(report(feature));
    }
    if (args[0] === 'refine') {
      await refineGate;
      return ok({ applied: false, proposal: { id: 'late', path: 'specs/booking/spec.md', line: 5, original: 'FR-001: The system MUST be fast.', replacement: 'late', baseHash: 'a'.repeat(64) } });
    }
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });

  const slowScope = $.command.run({ command: 'spectorque', args: 'specs/payments' });
  await until(() => calls.some(args => args.includes('specs/payments')));
  await ui.select({ key: 'scope', value: 'f:specs/booking' });
  await until(lastIs(calls, ['analyze', '/sample', '--json', '--feature', 'specs/booking']));
  releaseAnalysis();
  await slowScope;
  expect(await ui.find({ type: 'Text', text: /^Scope: specs\/booking/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /specs\/booking\/spec\.md:5/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /specs\/payments\/spec\.md/ })).toBeUndefined();

  const lateProposal = propose(ui, 'late');
  for (let i = 0; i < 100 && !calls.some(args => args[0] === 'refine'); i++) await new Promise(done => setTimeout(done, 5));
  expect(calls.some(args => args[0] === 'refine')).toBe(true);
  await ui.press({ key: 'refresh' });
  releaseRefine();
  await lateProposal;
  expect(await ui.find({ key: 'apply' })).toBeUndefined();
  expect(await ui.find({ type: 'Text', text: /After: late/ })).toBeUndefined();

  await ui.select({ key: 'scope', value: 'all' });
  await ui.unmount();
});

test('large work trees wait for a feature, filter the list and accept command arguments', async ($, on) => {
  const many = { root: '/repo', mode: 'git', focus: null, total: 640, limit: 500, features: [...Array.from({ length: 30 }, (_, i) => feature(`specs/${String(i + 1).padStart(3, '0')}-item`)), feature('docs/adr', false)] };
  const calls = stubHost(on, args => args[0] === 'analyze' ? ok(report(null)) : fail('unexpected ' + args.join(' ')), many);
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(calls.some(args => args[0] === 'analyze')).toBe(false);
  expect(await ui.find({ type: 'Text', text: /640 documents, more than 500/ })).toBeDefined();
  const options = () => ui.find({ key: 'scope' }).then(select => select!.props.options.map((o: { value: string }) => o.value));
  expect(await options()).not.toContain('all');
  expect(await options()).toHaveLength(13);
  await ui.input({ key: 'scope-filter', text: 'adr', kind: 'change' });
  expect((await ui.find({ key: 'scope' }))!.props.options.at(-1).label).toBe('Other · docs/adr');
  await ui.input({ key: 'scope-filter', text: '017', kind: 'change' });
  expect(await options()).toEqual(['changed', 'f:specs/017-item']);
  await ui.select({ key: 'scope', value: 'f:specs/017-item' });
  await until(lastIs(calls, ['analyze', '/repo', '--json', '--feature', 'specs/017-item']));
  expect(calls.at(-1)).toEqual(['analyze', '/repo', '--json', '--feature', 'specs/017-item']);
  await ui.unmount();

  await $.command.run({ command: 'spectorque', args: '--changed develop' });
  expect(calls.at(-1)).toEqual(['analyze', '/repo', '--json', '--changed', '--base', 'develop']);
  await $.command.run({ command: 'spectorque', args: 'specs/003-item' });
  expect(calls.at(-1)).toEqual(['analyze', '/repo', '--json', '--feature', 'specs/003-item']);
  await $.command.run({ command: 'spectorque', args: 'docs/specs/' });
  expect(calls.at(-1)).toEqual(['analyze', '/repo', '--json', '--path', 'docs/specs']);
});

test('a subfolder session focuses its folder and the last scope is remembered per work tree', async ($, on) => {
  const calls = stubHost(on, args => args[0] === 'analyze' ? ok(report(null)) : fail('unexpected'), { ...twoFeatures, focus: 'specs/payments' });
  await $.command.run({ command: 'spectorque', args: '' });
  // The focus folder is read implicitly from the session folder (#187), so a folder with no document keeps its reading.
  expect(calls.at(-1)).toEqual(['analyze', '--json']);
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.select({ key: 'scope', value: 'f:specs/booking' });
  await until(lastIs(calls, ['analyze', '/sample', '--json', '--feature', 'specs/booking']));
  await ui.unmount();
  await $.command.run({ command: 'spectorque', args: '' });
  expect(calls.at(-1)).toEqual(['analyze', '/sample', '--json', '--feature', 'specs/booking']);
});

const READY = { stream: 'stdout', text: 'SpecTorque workbench: http://127.0.0.1:4321\nWorkspace: /sample\nOnly loopback connections are accepted.\n' };
const emptyReport = () => ok({ name: 'Sample', engineVersion: '0.1.9', summary: { score: null, maximum: 30 }, findings: [], decisions: [], dimensions: [], artifacts: [] });

test('common workbench opens for the session workspace, copies its address and stops on close', async ($, on) => {
  stubHost(on, emptyReport);
  const spawned: { argv: string[]; cwd?: string }[] = [];
  const copied: unknown[] = [];
  let serverExit!: () => void;
  on('ui.copy', (_: unknown, e: unknown) => { copied.push(e); return { value: undefined }; });
  // The harness cannot observe the host stopping a process; the real-client run checks the port closes.
  on('process.spawn', async function* (_: unknown, e: { argv: string[]; cwd?: string }) {
    spawned.push(e);
    yield READY;
    await new Promise<void>(done => { serverExit = done; });
    return { value: { exitCode: 0, stdout: '', stderr: '' } };
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: 'Opening the workbench also copies its address to the clipboard.' })).toBeDefined();
  await ui.press({ key: 'workbench' });
  expect(spawned).toHaveLength(1);
  expect(spawned[0].argv.slice(2)).toEqual(['serve', '--embedded', '--root', '/sample', '--port', '0']);
  expect(spawned[0].cwd).toBe('/sample');
  // One workbench line: the copied address is the link's, and nothing asks for a manual load.
  expect(copied).toEqual([{ text: 'http://localhost:4321/' }]);
  const link = await ui.find({ type: 'Link' });
  expect(link?.props.href).toBe('http://localhost:4321/');
  expect(link?.props.label).toBeUndefined();
  expect(await ui.find({ type: 'Text', text: 'Address copied to the clipboard' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /127\.0\.0\.1|load the local workspace/ })).toBeUndefined();
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Close common workbench');
  await ui.press({ key: 'workbench' });
  expect(await ui.find({ type: 'Link' })).toBeUndefined();
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Open common workbench');
  serverExit();
  await new Promise(done => setTimeout(done, 20));
  expect(await ui.find({ type: 'Text', text: /stopped/ })).toBeUndefined();
  await ui.unmount();
});

test('common workbench reports startup failure and an unexpected exit', async ($, on) => {
  stubHost(on, emptyReport);
  let mode: 'fail' | 'exit' = 'fail';
  let exitNow!: () => void;
  on('ui.copy', () => ({ value: undefined }));
  on('process.spawn', async function* () {
    if (mode === 'fail') { yield { stream: 'stderr', text: 'listen EADDRINUSE: address already in use\n' }; return { value: { exitCode: 1, stdout: "", stderr: "" } }; }
    yield READY;
    await new Promise<void>(done => { exitNow = done; });
    return { value: { exitCode: 1, stdout: "", stderr: "" } };
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.press({ key: 'workbench' });
  expect(await ui.find({ type: 'Text', text: 'Common workbench failed: listen EADDRINUSE: address already in use' })).toBeDefined();
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Open common workbench');

  mode = 'exit';
  await ui.press({ key: 'workbench' });
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('http://localhost:4321/');
  exitNow();
  for (let i = 0; i < 100 && !(await ui.find({ type: 'Text', text: /stopped/ })); i++) await new Promise(done => setTimeout(done, 5));
  expect(await ui.find({ type: 'Text', text: 'The common workbench stopped. Open it again to continue.' })).toBeDefined();
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Open common workbench');
  await ui.unmount();
});

test('a second press cancels a pending workbench startup without starting another server', async ($, on) => {
  stubHost(on, emptyReport);
  let spawns = 0;
  let ready!: () => void;
  on('ui.copy', () => ({ value: undefined }));
  on('process.spawn', async function* () {
    spawns++;
    await new Promise<void>(done => { ready = done; });
    yield READY;
    await new Promise(() => {});
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const starting = ui.press({ key: 'workbench' });
  for (let i = 0; i < 100 && (await ui.find({ key: 'workbench' }))?.props.label !== 'Cancel common workbench startup'; i++) await new Promise(done => setTimeout(done, 5));
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Cancel common workbench startup');
  await ui.press({ key: 'workbench' });
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Open common workbench');
  for (let i = 0; i < 100 && !ready; i++) await new Promise(done => setTimeout(done, 5));
  ready();
  await starting;
  expect(spawns).toBe(1);
  expect(await ui.find({ type: 'Link' })).toBeUndefined();
  expect((await ui.find({ key: 'workbench' }))?.props.label).toBe('Open common workbench');
  await ui.unmount();
});


test('the scope selector always lists the current scope, even past the shown features', async ($, on) => {
  const many = { version: '0.2.2', root: '/repo', mode: 'git', focus: null, total: 900, limit: 500, features: Array.from({ length: 70 }, (_, i) => feature(`specs/${String(i + 1).padStart(3, '0')}-item`)) };
  const calls = stubHost(on, args => args[0] === 'analyze' ? ok(report(null)) : fail('unexpected ' + args.join(' ')), many);
  await $.command.run({ command: 'spectorque', args: 'specs/062-item' });
  expect(calls.at(-1)).toEqual(['analyze', '/repo', '--json', '--feature', 'specs/062-item']);
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const select = await ui.find({ key: 'scope' });
  expect(select?.props.label).toBe('Select scope');
  expect(select?.props.value).toBe('f:specs/062-item');
  const values = select!.props.options.map((o: { value: string }) => o.value);
  expect(values).toHaveLength(14);
  expect(values.at(-1)).toBe('f:specs/062-item');
  await ui.input({ key: 'scope-filter', text: '017', kind: 'change' });
  expect((await ui.find({ key: 'scope' }))!.props.options.map((o: { value: string }) => o.value)).toEqual(['changed', 'f:specs/017-item', 'f:specs/062-item']);
  await ui.unmount();

  await $.command.run({ command: 'spectorque', args: '--changed develop' });
  const based = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect((await based.find({ key: 'scope' }))?.props.value).toBe('c:develop');
  expect((await based.find({ key: 'scope' }))!.props.options.slice(0, 2)).toEqual([{ value: 'changed', label: 'Changed on this branch' }, { value: 'c:develop', label: 'Changed on this branch (vs develop)' }]);
  await based.unmount();

  await $.command.run({ command: 'spectorque', args: 'docs/specs' });
  const folder = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect((await folder.find({ key: 'scope' }))?.props.value).toBe('p:docs/specs');
  expect((await folder.find({ key: 'scope' }))!.props.options[0]).toEqual({ value: 'p:docs/specs', label: 'Folder · docs/specs' });
  await folder.unmount();
});

test('the workbench line names the feature the workbench opens on', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(report('specs/payments')) : fail('unexpected'));
  const spawned: string[][] = [];
  on('ui.copy', () => ({ value: undefined }));
  on('process.spawn', async function* (_: unknown, e: { argv: string[] }) { spawned.push(e.argv); yield READY; await new Promise(() => {}); });
  await $.command.run({ command: 'spectorque', args: 'specs/payments' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.press({ key: 'workbench' });
  expect(spawned[0].slice(2)).toEqual(['serve', '--embedded', '--root', '/sample', '--port', '0', '--feature', 'specs/payments']);
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('http://localhost:4321/');
  expect(await ui.find({ type: 'Text', text: 'Address copied to the clipboard · Opens on specs/payments' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /copies the workbench address/ })).toBeUndefined();
  await ui.press({ key: 'workbench' });
  await ui.unmount();
});

test('the workbench opens on the changed scope the pane shows', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(report('specs/payments')) : fail('unexpected'));
  const spawned: string[][] = [];
  on('ui.copy', () => ({ value: undefined }));
  on('process.spawn', async function* (_: unknown, e: { argv: string[] }) { spawned.push(e.argv); yield READY; await new Promise(() => {}); });
  await $.command.run({ command: 'spectorque', args: '--changed develop' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.press({ key: 'workbench' });
  expect(spawned[0].slice(2)).toEqual(['serve', '--embedded', '--root', '/sample', '--port', '0', '--changed', '--base', 'develop']);
  expect(await ui.find({ type: 'Text', text: 'Address copied to the clipboard · Opens on Changed on this branch (vs develop)' })).toBeDefined();
  await ui.press({ key: 'workbench' });
  await ui.unmount();
});

test('a folder scope opens the workbench on the whole work tree', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(report('docs/specs')) : fail('unexpected'));
  const spawned: string[][] = [];
  on('ui.copy', () => ({ value: undefined }));
  on('process.spawn', async function* (_: unknown, e: { argv: string[] }) { spawned.push(e.argv); yield READY; await new Promise(() => {}); });
  await $.command.run({ command: 'spectorque', args: 'docs/specs' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.press({ key: 'workbench' });
  expect(spawned[0].slice(2)).toEqual(['serve', '--embedded', '--root', '/sample', '--port', '0']);
  expect(await ui.find({ type: 'Text', text: 'Address copied to the clipboard' })).toBeDefined();
  await ui.press({ key: 'workbench' });
  await ui.unmount();
});

test('the workbench line says so when the address could not be copied', async ($, on) => {
  stubHost(on, emptyReport);
  on('ui.copy', () => { throw new Error('clipboard unavailable'); });
  on('process.spawn', async function* () { yield READY; await new Promise(() => {}); });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.press({ key: 'workbench' });
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('http://localhost:4321/');
  expect(await ui.find({ type: 'Text', text: 'Could not copy the address; use the link' })).toBeDefined();
  await ui.press({ key: 'workbench' });
  await ui.unmount();
});

test('a replacement starting with a dash reaches the CLI as one argument, and a refusal clears on navigation', async ($, on) => {
  const bullet = (line: number, text: string) => ({ practiceId: 'I1.2', severity: 'warning', message: 'Requirement has no stable identifier.', suggestion: 'Assign a stable requirement ID.', evidence: [{ path: 'specs/payments/spec.md', line, text }] });
  const assessment = { ...report('specs/payments'), findings: [bullet(5, '- The system MUST log access.'), bullet(6, '- [ ] Review the log.')] };
  const calls = stubHost(on, args => {
    if (args[0] === 'analyze') return ok(assessment);
    if (args[0] === 'refine') {
      let replacement: string | undefined;
      try { replacement = refineOptions(args).replacement; } catch (e) { return fail(String((e as Error).message)); }
      if (replacement?.includes('debe')) return fail('Changed obligation: preserve normative wording.');
      return ok({ applied: false, proposal: { id: 'p1', path: 'specs/payments/spec.md', line: 5, original: '- The system MUST log access.', replacement, baseHash: 'b'.repeat(64) } });
    }
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: 'specs/payments' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await until(() => calls.some(args => args[0] === 'analyze'));

  const replacement = '- FR-001: The system MUST log access.';
  await propose(ui, replacement);
  expect(refineOptions(calls.at(-1)!).replacement).toBe(replacement);
  expect(await ui.find({ type: 'Text', text: 'Before: - The system MUST log access.\nAfter: ' + replacement })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /Proposal failed/ })).toBeUndefined();

  await ui.press({ key: 'reject' });
  await propose(ui, '- The system debe log access.');
  expect(await ui.find({ type: 'Text', text: 'Proposal failed: Changed obligation: preserve normative wording.' })).toBeDefined();
  await ui.press({ key: 'next' });
  expect(await ui.find({ type: 'Text', text: /Proposal failed/ })).toBeUndefined();
  expect((await replacementField(ui))?.props.label).toBe('Proposed replacement for line 6');
  await ui.unmount();
});

const coded = (practiceId: string, severity: string, path: string, line: number, text = 'FR-001: The system MUST be fast.') => ({ practiceId, severity, message: practiceId + ' message.', suggestion: 'Fix it.', evidence: [{ path, line, text }] });

test('findings filter by practice, severity or file, and Previous/Next stay inside the filter', async ($, on) => {
  const findings = [coded('E2.1', 'warning', 'specs/booking/spec.md', 3), coded('E2.1', 'warning', 'specs/booking/spec.md', 4), coded('I1.2', 'info', 'specs/payments/spec.md', 5), coded('E2.1', 'warning', 'specs/payments/spec.md', 6)];
  stubHost(on, args => args[0] === 'analyze' ? ok({ ...report(null), findings }) : fail('unexpected ' + args.join(' ')));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const filter = () => ui.find({ key: 'finding-filter' });
  const heading = async (text: string) => expect(await ui.find({ type: 'Text', text: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeDefined();
  expect((await filter())?.props.label).toBe('Filter findings (4 of 4)');
  expect((await filter())!.props.options).toEqual([
    { value: 'all', label: 'All findings (4)' }, { value: 'p:E2.1', label: 'Practice E2.1 (3)' }, { value: 'p:I1.2', label: 'Practice I1.2 (1)' },
    { value: 's:warning', label: 'Severity warning (3)' }, { value: 's:info', label: 'Severity info (1)' },
    { value: 'f:specs/booking/spec.md', label: 'File specs/booking/spec.md (2)' }, { value: 'f:specs/payments/spec.md', label: 'File specs/payments/spec.md (2)' },
  ]);
  await ui.select({ key: 'finding-filter', value: 'p:I1.2' });
  expect((await filter())?.props.label).toBe('Filter findings (1 of 4)');
  await heading('Finding 3 of 4 · I1.2 · info');
  expect((await ui.find({ key: 'previous' }))?.props.dimColor).toBe(true);
  expect((await ui.find({ key: 'next' }))?.props.dimColor).toBe(true);
  await ui.select({ key: 'finding-filter', value: 'f:specs/payments/spec.md' });
  await heading('Finding 3 of 4 · I1.2 · info');
  await ui.press({ key: 'next' });
  await heading('Finding 4 of 4 · E2.1 · warning');
  expect((await ui.find({ key: 'next' }))?.props.dimColor).toBe(true);
  await ui.press({ key: 'previous' });
  await heading('Finding 3 of 4 · I1.2 · info');
  expect((await ui.find({ key: 'previous' }))?.props.dimColor).toBe(true);
  await ui.select({ key: 'finding-filter', value: 'all' });
  await heading('Finding 3 of 4 · I1.2 · info');
  await ui.press({ key: 'previous' });
  await heading('Finding 2 of 4 · E2.1 · warning');
  await ui.unmount();
});

test('the replacement field is multiline beside the full current line, and a draft never carries to another finding', async ($, on) => {
  const long = '- FR-001: ' + 'The system MUST keep the booking record readable for the reviewer, '.repeat(4) + 'and fast.';
  expect(long.length).toBeGreaterThan(250);
  let line = long;
  const calls = stubHost(on, args => args[0] === 'analyze' ? ok({ ...report(null), findings: [coded('I1.2', 'warning', 'specs/booking/spec.md', 5, line), coded('E2.1', 'warning', 'specs/booking/spec.md', 6)] }) : fail('unexpected ' + args.join(' ')));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const field = () => replacementField(ui);
  const first = await field();
  expect(first?.props.rows).toBeGreaterThanOrEqual(3);
  expect(first?.props.value).toBe(long);
  // The whole line stays readable where a host ignores rows (VS Code) or the field is narrow.
  const current = await ui.find({ type: 'Text', text: 'Current line 5: ' + long });
  expect(current?.props.wrap).toBe('wrap');

  await ui.input({ key: first!.key, text: 'a draft for finding 1', kind: 'change' });
  await ui.press({ key: 'next' });
  expect((await field())?.key).not.toBe(first!.key);
  expect((await field())?.props.value).toBe('FR-001: The system MUST be fast.');
  await ui.press({ key: 'previous' });
  // A refreshed assessment starts every field from its own evidence, even at the same position.
  line = '- FR-002: Another requirement that is fast.';
  await ui.press({ key: 'refresh' });
  await until(() => calls.filter(args => args[0] === 'analyze').length >= 2);
  const refreshed = await field();
  expect(refreshed?.key).not.toBe(first!.key);
  expect(refreshed?.props.value).toBe(line);
  await ui.unmount();
});

test('unsent replacement drafts survive a remount of the pane, one per finding, and are dropped by a refresh', async ($, on) => {
  let line = '- FR-001: The system MUST be fast.';
  const calls = stubHost(on, args => {
    if (args[0] === 'analyze') return ok({ ...report(null), findings: [coded('I1.2', 'warning', 'specs/booking/spec.md', 5, line), coded('E2.1', 'warning', 'specs/booking/spec.md', 6)] });
    if (args[0] === 'refine') return ok({ applied: false, proposal: { id: 'p1', path: 'specs/booking/spec.md', line: 5, original: line, replacement: 'x', baseHash: 'a'.repeat(64) } });
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const first = await replacementField(ui);
  await ui.input({ key: first!.key, text: 'first draft', kind: 'change' });
  await ui.press({ key: 'next' });
  await ui.input({ key: (await replacementField(ui))!.key, text: 'second draft', kind: 'change' });
  await ui.unmount();
  // Claude Desktop remounts the pane; module state survives, a field's own text does not.
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' });
  expect((await replacementField(again))?.props.value).toBe('second draft');
  await again.press({ key: 'previous' });
  const kept = await replacementField(again);
  expect(kept?.key).toBe(first!.key);
  expect(kept?.props.value).toBe('first draft');
  await again.press({ key: 'next' });
  expect((await replacementField(again))?.props.value).toBe('second draft');
  await again.press({ key: 'previous' });
  // Reviewing and rejecting a change leaves the submitted text in the field, even where no change event came before it.
  await propose(again, 'submitted text');
  await until(() => calls.some(args => args[0] === 'refine'));
  await again.press({ key: 'reject' });
  expect((await replacementField(again))?.props.value).toBe('submitted text');
  line = '- FR-002: Another requirement that is fast.';
  await again.press({ key: 'refresh' });
  // Wait for the refreshed assessment to be drawn, not only for the analysis to be asked.
  for (let i = 0; i < 100 && (await replacementField(again))?.props.value !== line; i++) await new Promise(done => setTimeout(done, 5));
  expect((await replacementField(again))?.props.value).toBe(line);
  await again.press({ key: 'next' });
  // The second finding starts again from its own evidence (the default text of `coded`), not from 'second draft'.
  expect((await replacementField(again))?.props.value).toBe('FR-001: The system MUST be fast.');
  await again.unmount();
});

test('a draft typed while a refresh is running never carries to the refreshed assessment', async ($, on) => {
  let line = '- FR-001: The system MUST be fast.';
  let analyses = 0;
  let release!: () => void;
  const gate = new Promise<void>(done => { release = done; });
  stubHost(on, async args => {
    if (args[0] !== 'analyze') return fail('unexpected ' + args.join(' '));
    if (++analyses === 2) await gate;
    return ok({ ...report(null), findings: [coded('I1.2', 'warning', 'specs/booking/spec.md', 5, line), coded('E2.1', 'warning', 'specs/booking/spec.md', 6)] });
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const before = await replacementField(ui);
  line = '- FR-002: Another requirement that is fast.';
  const refreshing = ui.press({ key: 'refresh' });
  await until(() => analyses === 2);
  // Moving redraws the old assessment, whose field now has the key the refreshed one will use.
  await ui.press({ key: 'next' });
  await ui.press({ key: 'previous' });
  const during = await replacementField(ui);
  expect(during?.key).not.toBe(before!.key);
  await ui.input({ key: during!.key, text: 'typed during the refresh', kind: 'change' });
  release();
  await refreshing;
  for (let i = 0; i < 100 && !(await ui.find({ type: 'Text', text: 'Current line 5: ' + line })); i++) await new Promise(done => setTimeout(done, 5));
  const after = await replacementField(ui);
  expect(after?.key).toBe(during!.key);
  expect(after?.props.value).toBe(line);
  await ui.unmount();
});

test('a replacement field emptied on purpose stays empty after a remount of the pane', async ($, on) => {
  const line = '- FR-001: The system MUST be fast.';
  stubHost(on, args => args[0] === 'analyze' ? ok({ ...report(null), findings: [coded('I1.2', 'warning', 'specs/booking/spec.md', 5, line)] }) : fail('unexpected ' + args.join(' ')));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  const field = await replacementField(ui);
  expect(field?.props.value).toBe(line);
  await ui.input({ key: field!.key, text: '', kind: 'change' });
  await ui.unmount();
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' });
  expect((await replacementField(again))?.props.value).toBe('');
  await again.unmount();
});

test('a line longer than the 300-character evidence is read whole before the field opens', async ($, on) => {
  const whole = '- FR-001: ' + 'The system MUST keep each booking record readable and complete for the reviewer. '.repeat(4);
  expect(whole.length).toBeGreaterThan(300);
  let content = '# Booking\n\n\n\n' + whole + '\n';
  const reads: string[][] = [];
  stubHost(on, args => {
    if (args[0] === 'analyze') return ok({ ...report(null), findings: [coded('I1.2', 'warning', 'specs/booking/spec.md', 5, whole.slice(0, 300))] });
    if (args[0] === 'discover') { reads.push(args); return ok({ name: 'spec.md', artifacts: [{ path: 'spec.md', content }] }); }
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await until(() => reads.length > 0);
  expect(reads[0]).toEqual(['discover', '/sample/specs/booking/spec.md', '--json']);
  for (let i = 0; i < 100 && !(await replacementField(ui)); i++) await new Promise(done => setTimeout(done, 5));
  expect((await replacementField(ui))?.props.value).toBe(whole);
  expect(await ui.find({ type: 'Text', text: 'Current line 5: ' + whole })).toBeDefined();
  await ui.unmount();

  // A line that no longer starts with the evidence opens no field and says why.
  content = '# Booking\n\n\n\n- FR-001: changed.\n';
  await $.command.run({ command: 'spectorque', args: '' });
  const stale = await $.ui.mount({ ...PANE, surface: 'terminal' });
  for (let i = 0; i < 100 && !(await stale.find({ type: 'Text', text: /Could not read the source line/ })); i++) await new Promise(done => setTimeout(done, 5));
  expect(await stale.find({ type: 'Text', text: 'Could not read the source line: the line no longer matches the assessment. Refresh the analysis.' })).toBeDefined();
  expect(await replacementField(stale)).toBeUndefined();
  await stale.unmount();
});

test('the findings filter resets when a refresh leaves it empty, and changing it drops a pending proposal', async ($, on) => {
  let findings = [coded('E2.1', 'warning', 'specs/booking/spec.md', 3), coded('I1.2', 'info', 'specs/booking/spec.md', 5)];
  stubHost(on, args => {
    if (args[0] === 'analyze') return ok({ ...report(null), findings });
    if (args[0] === 'refine') return ok({ applied: false, proposal: { id: 'p1', path: 'specs/booking/spec.md', line: 5, original: 'FR-001: The system MUST be fast.', replacement: 'x', baseHash: 'a'.repeat(64) } });
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await ui.select({ key: 'finding-filter', value: 'p:I1.2' });
  await propose(ui, 'FR-001: The system MUST respond. [NEEDS CLARIFICATION: limit?]');
  expect(await ui.find({ key: 'apply' })).toBeDefined();
  await ui.select({ key: 'finding-filter', value: 'all' });
  expect(await ui.find({ key: 'apply' })).toBeUndefined();

  await ui.select({ key: 'finding-filter', value: 'p:I1.2' });
  findings = [coded('E2.1', 'warning', 'specs/booking/spec.md', 3), coded('E2.1', 'warning', 'specs/booking/spec.md', 4)];
  await ui.press({ key: 'refresh' });
  expect((await ui.find({ key: 'finding-filter' }))?.props.value).toBe('all');
  expect((await ui.find({ key: 'finding-filter' }))?.props.label).toBe('Filter findings (2 of 2)');
  expect((await ui.find({ key: 'next' }))?.props.dimColor).toBe(false);

  // One finding: no filter control, and no hidden filter left behind.
  findings = [coded('I1.2', 'info', 'specs/booking/spec.md', 5)];
  await ui.press({ key: 'refresh' });
  expect(await ui.find({ key: 'finding-filter' })).toBeUndefined();
  await ui.unmount();
});

test('an applied change is reported even when the refreshed analysis fails', async ($, on) => {
  let broken = false;
  stubHost(on, args => {
    if (args[0] === 'analyze') return broken ? fail('read limit exceeded') : ok(report(null));
    if (args[0] === 'refine') return ok({ applied: false, proposal: { id: 'p1', path: 'specs/booking/spec.md', line: 5, original: 'FR-001: The system MUST be fast.', replacement: 'x', baseHash: 'a'.repeat(64) } });
    if (args[0] === 'apply') { broken = true; return ok({ applied: true, id: 'p1' }); }
    return fail('unexpected ' + args.join(' '));
  });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  await propose(ui, 'FR-001: The system MUST respond. [NEEDS CLARIFICATION: limit?]');
  await ui.press({ key: 'apply' });
  expect(await ui.find({ type: 'Text', text: 'Change applied. Analysis failed: read limit exceeded' })).toBeDefined();
  await ui.unmount();
});

const codedFinding = (path: string) => ({ ...finding(path), practiceId: 'E1.2', code: 'E1.2.unbounded-wording', params: { term: 'fast' }, message: 'Unbounded wording: “fast”.', suggestion: 'Specify observable behavior and its conditions. Ask for any missing limit.' });
const codedReport = () => ({ ...report(null), findings: [codedFinding('specs/booking/spec.md')] });

// #172: the same segmented bars as every host (src/core/presentation.ts dimensionLines and barLegend), restated here
// because Mods tests import only "claude-code".
test('the pane shows a segmented bar per dimension, with the legend', async ($, on) => {
  const dimension = (id: string, title: string, score: number | null) => ({ id, title, category: 'x', score, evaluated: 1, applicable: 1 });
  const scored = { ...report(null), dimensions: [dimension('E1', 'Unambiguity', 2.4), dimension('I1', 'Identification', null), dimension('C2', 'Implementation', 1.6)] };
  stubHost(on, args => args[0] === 'analyze' ? ok(scored) : fail('unexpected ' + args.join(' ')));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: [
    'E1  Unambiguity                ▓▓▓▓▓▓▓▓▓▓██░░░ 2.4/3',
    'I1  Identification             not assessed',
    'C2  Implementation             ▓▓▓▓▓▓▓▓░░░░░░░ 1.6/3',
    '▓ signal · █ verified · ░ missing',
  ].join('\n') })).toBeDefined();
  await ui.unmount();
});

for (const [name, locale] of [
  ['Claude Code language setting', { setting: 'spanish' }],
  ['locale variables when no language is set', { env: { LANG: 'es_ES.UTF-8' } }],
] as [string, Locale][]) {
  test('the pane renders engine text in Spanish from the ' + name, async ($, on) => {
    stubHost(on, args => args[0] === 'analyze' ? ok(codedReport()) : fail('unexpected ' + args.join(' ')), twoFeatures, locale);
    await $.command.run({ command: 'spectorque', args: '' });
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
    expect(await ui.find({ type: 'Text', text: 'Evaluación incompleta · 1 hallazgo · 0 marcadores de decisión reconocidos · motor 0.1.9' })).toBeDefined();
    expect(await ui.find({ type: 'Text', text: 'Hallazgo 1 de 1 · E1.2 · aviso\nspecs/booking/spec.md:5\nExpresión sin límite: «fast».\nEvidencia: «FR-001: The system MUST be fast.»\nCorrección: Especifica el comportamiento observable y sus condiciones. Pregunta por cualquier límite que falte.' })).toBeDefined();
    expect((await ui.find({ key: 'scope' }))!.props.label).toBe('Selecciona el alcance');
    expect(await ui.find({ type: 'Text', text: 'Línea 5 actual: FR-001: The system MUST be fast.' })).toBeDefined();
    expect(await ui.find({ type: 'Text', text: 'Evidencia heurística, no un certificado de corrección. No model is called by this pane.' })).toBeDefined();
    await ui.unmount();
  });
}

test('the pane stays in English by default, and an explicit non-Spanish language setting wins over the locale', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(codedReport()) : fail('unexpected ' + args.join(' ')), twoFeatures, { setting: 'english', env: { LANG: 'es_ES.UTF-8' } });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: 'Incomplete assessment · 1 finding · 0 recognized decision markers · engine 0.1.9' })).toBeDefined();
  expect((await ui.find({ key: 'scope' }))!.props.label).toBe('Select scope');
  await ui.unmount();
});

test('a language signal that cannot be read leaves the pane open in English and says why', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(codedReport()) : fail('unexpected ' + args.join(' ')), twoFeatures, { fail: true });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: 'Incomplete assessment · 1 finding · 0 recognized decision markers · engine 0.1.9' })).toBeDefined();
  expect((await ui.find({ key: 'scope' }))!.props.label).toBe('Select scope');
  // The reads run together; the note names the first failure in precedence order (SPECTORQUE_LANGUAGE comes first).
  expect(await ui.find({ type: 'Text', text: /^Could not read the language \(.*environment unavailable\); the pane may show English\.$/ })).toBeDefined();
  await ui.unmount();
});

test('SPECTORQUE_LANGUAGE overrides the language setting', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(codedReport()) : fail('unexpected ' + args.join(' ')), twoFeatures, { setting: 'english', env: { SPECTORQUE_LANGUAGE: 'es' } });
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: 'Evaluación incompleta · 1 hallazgo · 0 marcadores de decisión reconocidos · motor 0.1.9' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /^Could not read the language/ })).toBeUndefined();
  await ui.unmount();
});

// #216: the pane shows automatic and confirmed credit apart, names each confirmation, and says when they cannot be read.
const confirmed = { automatic: 6.5, total: 6.9, confirmed: 0.4, dimensions: [], problem: undefined, records: [
  { practiceId: 'I1.1', state: 'credited', reviewer: 'Ana Reviewer', confirmedAt: '2026-12-09T10:00:00.000Z', revision: 'c'.repeat(64), evidence: [], artifacts: [] },
  { practiceId: 'I3.1', state: 'stale', reviewer: 'Ana Reviewer', confirmedAt: '2026-12-08T10:00:00.000Z', revision: 'd'.repeat(64), evidence: [], artifacts: [] },
] };
const withScore = { ...report(null), summary: { score: 6.5, maximum: 30, reachable: 21.2 }, dimensions: [{ id: 'I1', title: 'Conformance', category: 'Interpretable', score: 2.3, evaluated: 3, applicable: 3 }] };
test('pane shows automatic and confirmed credit apart and names each confirmation (#216)', async ($, on) => {
  const calls = stubHost(on, args => args[0] === 'credit' ? ok({ ...confirmed, dimensions: [{ id: 'I1', automatic: 2.3, score: 2.7 }] }) : args[0] === 'analyze' ? ok(withScore) : fail('unexpected ' + args.join(' ')));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: /^6\.9\/30 \(automatic 6\.5 · \+0\.4 confirmed · highest automatic reachable 21\.2\)/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /I1 .*▤.* 2\.7\/3[\s\S]*▓ signal · █ verified · ▤ confirmed · ░ missing/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /Confirmations\nI1\.1 · confirmed, credited · Ana Reviewer · 2026-12-09 · revision cccccccc\nI3\.1 · stale: a cited document changed, confirm again/ })).toBeDefined();
  // The analysis is the last call, so what the pane asks of the CLI for a scope is unchanged.
  expect(calls.at(-1)).toEqual(['analyze', '/sample', '--json']);
  expect(calls.some(args => args[0] === 'credit' && args.join(' ') === 'credit /sample --json')).toBe(true);
  await ui.unmount();
});

test('pane keeps the automatic credit and says why when confirmations cannot be read (#216)', async ($, on) => {
  stubHost(on, args => args[0] === 'analyze' ? ok(withScore) : fail('credit failed: boom'));
  await $.command.run({ command: 'spectorque', args: '' });
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' });
  expect(await ui.find({ type: 'Text', text: /^6\.5\/30 \(highest reachable 21\.2\)/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /Confirmations not applied: credit failed: boom/ })).toBeDefined();
  await ui.unmount();
});
