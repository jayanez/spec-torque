import { choiceScope, findingMatches, languageFrom, presentation, scopeArgs, scopeLabel as labelScope, scopeValue, titleLine, trimTrailingSlashes, workbenchScope,
  workbenchUrl } from '../dist/presentation.js';

const PANE = 'spectorque';
const SHOWN = 12;
let assessment;
// The work tree's confirmations applied to `assessment` (#216): automatic and confirmed credit apart, from `spectorque credit --json`.
let credit;
// The workspace index: root, mode, focus, total and the shared feature list.
let index;
// { kind: 'all' } | { kind: 'feature', id } | { kind: 'path', path } | { kind: 'changed', base? }
let scope;
let filter = '';
// Findings filter: 'all', 'p:<practice>', 's:<severity>' or 'f:<path>'; Previous/Next move inside it.
let findingFilter = 'all';
let selected = 0;
let proposal;
// Unsent replacement text per field key, kept here because Claude Desktop remounts the pane and a field's own text is lost with it (#387).
// `generation` changes when a refresh starts, while the old assessment is still shown: once the pane is redrawn, text typed
// until the refresh ends is stored under the new key, so a refresh also clears the drafts when it ends.
const drafts = new Map();
let error = '';
const modulePath = decodeURIComponent(new URL('../dist/cli.js', import.meta.url).pathname);
const cli = /^\/[A-Za-z]:/.test(modulePath) ? modulePath.slice(1) : modulePath;
const message = e => String(e?.message || e);
// The pane's text, in the user's language: chosen when the session starts (a reload included) and on each /spectorque (#166).
let view = presentation('en');
// Why the language could not be read, shown dimmed; empty when every signal was read.
let languageNote = '';
let language = 'en';
const scopeLabel = value => labelScope(value, language);
// SPECTORQUE_LANGUAGE chooses explicitly; then Claude Code's `language` setting (a language name such as "spanish");
// then the locale variables, as POSIX reads them. The first one set decides; English otherwise. Mods expose no locale
// of their own, and `$.env.get` takes literal names, so the order is spelled out here as in src/node/locale.ts. A signal
// that cannot be read counts as unset, so the pane still opens, in English at worst, and says why.
async function chooseLanguage($) {
  // Read together; each result holds its value or its failure, kept in precedence order.
  const read = async call => { try { return { value: await call() }; } catch (e) { return { failure: message(e) }; } };
  const results = await Promise.all([read(() => $.env.get('SPECTORQUE_LANGUAGE')), read(() => $.settings.read({ key: 'language' })),
    read(() => $.env.get('LC_ALL')), read(() => $.env.get('LC_MESSAGES')), read(() => $.env.get('LANG'))]);
  language = languageFrom(results.map(({ value }) => typeof value === 'string' ? value : undefined));
  view = presentation(language);
  const failure = results.find(result => 'failure' in result)?.failure;
  languageNote = failure ? 'Could not read the language (' + failure + '); the pane may show English.' : '';
}
async function checkNode($) {
  let output;
  try { output = await $.process.run(['node', '--version']); }
  catch { throw new Error('Node.js 22.20 or later is required on PATH.'); }
  const [, major, minor] = /^v(\d+)\.(\d+)/.exec(output.stdout?.trim() ?? '') ?? [];
  if (output.exitCode || !major || Number(major) < 22 || (Number(major) === 22 && Number(minor) < 20)) {
    throw new Error('Node.js 22.20 or later is required on PATH; found ' + (output.stdout?.trim() || 'none') + '.');
  }
}
async function run($, args, cwd) {
  const output = await $.process.run(['node', cli, ...args], cwd ? { cwd } : undefined);
  if (output.exitCode || output.isStdoutTruncated) throw new Error(output.stderr?.trim() || 'Command failed or exceeded the output limit. Select a smaller workspace.');
  return JSON.parse(output.stdout);
}
// Each refresh starts a generation; results from a superseded one are discarded.
let generation = 0;
// The CLI reports the shared read limit with the index.
const fits = () => index && index.total <= index.limit;
// Indexes of the findings the filter shows, in assessment order.
const visible = () => assessment?.findings.flatMap((f, i) => findingMatches(f, findingFilter) ? [i] : []) ?? [];
// Re-select the first finding the filter shows when the current one is hidden.
function reselect() { const shown = visible(); if (!shown.includes(selected)) selected = shown[0] ?? 0; }
// Evidence text is a citation, cut by the engine; the field starts from the source line, read once per file and
// assessment (cleared on refresh), as Pi does. A stale source is still refused by `refine --expect-hash`.
const sources = new Map();
async function loadSource($, request, path) {
  sources.set(path, { pending: true });
  let entry;
  try { entry = { lines: (await run($, ['discover', index.root + '/' + path, '--json'])).artifacts[0].content.split(/\r?\n/) }; }
  catch (e) { entry = { failed: 'Could not read the source line: ' + message(e) }; }
  if (request !== generation) return;
  sources.set(path, entry);
  $.ui.invalidate('ui.render');
}
// The source line for a finding's evidence: { text }, { failed } or undefined while it is read.
function sourceLine($, ev) {
  const entry = sources.get(ev.path);
  if (!entry) loadSource($, generation, ev.path);
  if (!entry || entry.pending) return undefined;
  if (entry.failed) return entry;
  const text = entry.lines[ev.line - 1];
  return typeof text === 'string' && text.startsWith(ev.text) ? { text } : { failed: 'Could not read the source line: the line no longer matches the assessment. Refresh the analysis.' };
}
const storeKey = () => 'scope:' + index.root;
// `/spectorque specs/001-x`, `/spectorque docs/specs` or `/spectorque --changed [base]` narrow the scope.
function parseArgs(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  if (words[0] === '--changed') return { kind: 'changed', ...(words[1] ? { base: words[1] } : {}) };
  const target = trimTrailingSlashes(words.join(' '));
  return index.features.some(f => f.id === target) ? { kind: 'feature', id: target } : { kind: 'path', path: target };
}
async function defaultScope($) {
  const saved = await $.store.get(storeKey()).catch(() => undefined);
  if (saved?.kind === 'feature' && index.features.some(f => f.id === saved.id)) return saved;
  if (saved?.kind === 'changed' || saved?.kind === 'path') return saved;
  if (saved?.kind === 'all' && fits()) return saved;
  if (index.focus) return { kind: 'path', path: index.focus };
  if (fits()) return { kind: 'all' };
  return index.features.length === 1 ? { kind: 'feature', id: index.features[0].id } : undefined;
}
// Returns the failure message when this refresh fails, so a caller can add what already happened.
async function refresh($, requested) {
  const request = ++generation;
  proposal = undefined; drafts.clear();
  try {
    await checkNode($);
    const cwd = await $.session.cwd();
    const next = await run($, ['features', '--json'], cwd);
    if (request !== generation) return;
    index = next;
    let target = requested ?? scope ?? await defaultScope($);
    if (target?.kind === 'feature' && !index.features.some(f => f.id === target.id)) target = await defaultScope($);
    if (target?.kind === 'all' && !fits()) target = undefined;
    scope = target;
    if (!target) { assessment = undefined; credit = undefined; error = ''; selected = 0; $.ui.invalidate('ui.render'); return; }
    // The focus folder (the session's working folder) is read implicitly, from that folder: it keeps reading the
    // instruction files above it even when it holds no document (#187), where an explicit --path would say so.
    const focused = target.kind === 'path' && index.focus && target.path === index.focus;
    const read = command => run($, focused ? [command, '--json'] : [command, index.root, '--json', ...scopeArgs(target)], cwd);
    // Confirmations are read first and never fail the analysis: when they cannot be read the pane says so and shows the automatic credit.
    const credited = await read('credit').catch(e => ({ automatic: null, total: null, confirmed: 0, dimensions: [], records: [], problem: message(e) }));
    const result = await read('analyze');
    if (request !== generation) return;
    assessment = result; credit = credited; proposal = undefined; drafts.clear(); error = ''; sources.clear();
    // A filter that matches nothing would hide every finding, and with one finding its control is not shown.
    if (result.findings.length < 2 || !visible().length) findingFilter = 'all';
    selected = visible()[0] ?? 0;
    await $.store.set(storeKey(), target).catch(() => {});
  } catch (e) {
    if (request !== generation) return;
    assessment = undefined; credit = undefined; proposal = undefined; drafts.clear(); error = 'Analysis failed: ' + message(e);
    $.ui.invalidate('ui.render');
    return error;
  }
  $.ui.invalidate('ui.render');
}
// One loopback common-workbench server per session, owned by this pane.
// `workbench` is set from the first press until close, so a second press cancels
// a pending startup instead of starting another server.
let workbench;
let workbenchNote = '';
function closeWorkbench() {
  const current = workbench;
  workbench = undefined;
  // Do not block the pane while the host stops the server process.
  current?.handle?.return().catch(() => {});
}
async function openWorkbench($) {
  const current = { root: '', url: '' };
  workbench = current;
  $.ui.invalidate('ui.render');
  const root = index?.root ?? await $.session.cwd();
  if (workbench !== current) return;
  // The workbench opens on a feature or the changed set; a folder or everything opens the whole work tree.
  const opened = workbenchScope(scope);
  const handle = $.process.spawn({ argv: ['node', cli, 'serve', '--embedded', '--root', root, '--port', '0', ...scopeArgs(opened)], cwd: root });
  Object.assign(current, { handle, root, opensOn: opened.kind === 'all' ? null : scopeLabel(opened) });
  let output = '';
  try {
    for (;;) {
      const chunk = await handle.next();
      if (workbench !== current) { handle.return().catch(() => {}); return; }
      if (chunk.done) throw new Error(output.trim() || 'The common workbench exited before it was ready.');
      output += chunk.value.text;
      const url = /SpecTorque workbench: (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
      if (url) { current.url = url; break; }
      if (output.length > 8192) throw new Error('The common workbench did not report its address.');
    }
  } catch (e) {
    if (workbench !== current) return;
    closeWorkbench();
    throw e;
  }
  // Drain later output; report an unexpected exit while this server is current.
  (async () => { for await (const _ of handle); })().catch(() => {}).finally(() => {
    if (workbench !== current) return;
    workbench = undefined;
    workbenchNote = 'The common workbench stopped. Open it again to continue.';
    $.ui.invalidate('ui.render');
  });
  return current;
}
export function register(on) {
  on('session.start', async ($, e, next) => {
    await chooseLanguage($);
    await $.command.register({ name: PANE, description: 'Review specification quality and evidence', argumentHint: '[feature | folder | --changed [base]]' });
    return next(e);
  });
  on('session.end', async ($, e, next) => {
    closeWorkbench();
    return next(e);
  });
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) closeWorkbench();
    return next(e);
  });
  on('command.run', { command: PANE }, async ($, e) => {
    await chooseLanguage($);
    if (e.args?.trim()) {
      // Resolve the arguments against a fresh index of the session's work tree.
      try { await checkNode($); index = await run($, ['features', '--json'], await $.session.cwd()); await refresh($, parseArgs(e.args)); }
      catch (failure) { error = 'Analysis failed: ' + message(failure); }
    } else await refresh($);
    await $.ui.open({ id: PANE, title: 'SpecTorque', focus: true, closeOnEscape: true });
    return {};
  });
  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE) return next(e);
    const { Box, Text, Button, Input, Select, Link } = $.ui.resolve(e);
    const redraw = () => $.ui.invalidate('ui.render');
    const choose = value => refresh($, value);
    const finding = assessment?.findings[selected];
    const ev = finding?.evidence[0];
    const children = [Text({ children: [index ? titleLine(index.version, assessment?.name) : 'SpecTorque'] })];
    // Scope: the current scope is always an option, so the Select never shows another one.
    if (index) {
      children.push(Text({ children: ['Scope: ' + scopeLabel(scope) + ' · ' + index.features.length + ' features · ' + index.mode] }));
      if (index.features.length > 1 || !scope) {
        const needle = filter.toLowerCase();
        const current = scope?.kind === 'feature' ? scope.id : undefined;
        const matches = index.features.filter(f => f.id.toLowerCase().includes(needle));
        const shown = new Set(matches.slice(0, SHOWN).map(f => f.id));
        const listed = index.features.filter(f => f.id === current || shown.has(f.id));
        const options = [
          ...(scope?.kind === 'path' ? [{ value: scopeValue(scope), label: scopeLabel(scope) }] : []),
          ...(fits() ? [{ value: 'all', label: view.LABELS.allDocuments }] : []),
          { value: 'changed', label: view.LABELS.changed },
          ...(scope?.kind === 'changed' && scope.base ? [{ value: scopeValue(scope), label: scopeLabel(scope) }] : []),
          ...listed.map(f => ({ value: 'f:' + f.id, label: view.featureLabel(f) })),
        ];
        if (index.features.length > SHOWN) children.push(Input({ key: 'scope-filter', label: 'Filter features (' + matches.length + ' of ' + index.features.length + ')', value: filter, submitLabel: 'Filter', onInput: text => { filter = text; redraw(); }, onSubmit: text => { filter = text; redraw(); } }));
        children.push(Select({ key: 'scope', label: view.LABELS.selectScope, value: scopeValue(scope) || undefined, options, onSelect: value => choose(choiceScope(value)) }));
        if (!scope && !fits()) children.push(Text({ children: ['This work tree has ' + index.total + ' documents, more than ' + index.limit + ' analyzed at once. Choose a feature, or run /spectorque <feature | folder | --changed>.'] }));
      }
    }
    // Summary and dimensions, then the selected finding's card.
    if (assessment) {
      children.push(Text({ children: [view.summaryLine(assessment, credit)] }));
      children.push(Text({ children: [[...view.dimensionLines(assessment, credit), view.legendFor(credit)].join('\n')] }));
      // Each confirmation by name, and any that is stale, so a reviewer sees what needs confirming again (#216).
      const confirmations = view.confirmationLines(credit);
      if (confirmations.length) children.push(Text({ wrap: 'wrap', children: [confirmations.join('\n')] }));
      if (!finding) children.push(Text({ children: ['No rule findings in this scope.'] }));
    }
    if (finding && ev) {
      const shown = visible(), position = shown.indexOf(selected);
      const move = to => () => { if (to === undefined || to === selected) return; selected = to; proposal = undefined; error = ''; redraw(); };
      children.push(Text({ children: [view.findingCard(assessment, selected).join('\n')] }));
      if (assessment.findings.length > 1) children.push(Select({ key: 'finding-filter', label: view.findingFilterLabel(shown.length, assessment.findings.length), value: findingFilter, options: view.findingFilters(assessment), onSelect: value => {
        findingFilter = value; reselect();
        proposal = undefined; error = ''; redraw();
      } }));
      // Mods Buttons have no disabled state: at either end of the filtered list the button is dimmed and does nothing.
      children.push(Box({ flexDirection: 'row', columnGap: 2, children: [
        Button({ key: 'previous', label: 'Previous', dimColor: position <= 0, onPress: move(shown[position - 1]) }),
        Button({ key: 'next', label: 'Next', dimColor: position === shown.length - 1, onPress: move(shown[position + 1]) }),
      ] }));
      const line = sourceLine($, ev);
      if (line?.failed) children.push(Text({ children: [line.failed] }));
      // The field opens only on the whole source line, so a submitted draft never drops the line's end.
      if (line?.text !== undefined) {
        // The terminal field is narrow and VS Code ignores rows, so the whole current line is shown wrapped above it.
        children.push(Text({ wrap: 'wrap', children: [view.currentLine(ev.line, line.text)] }));
        // Keyed by assessment and finding, so a draft never carries over to another finding or a refreshed assessment;
        // drafts live in module scope per finding, so they survive a remount of the pane and moving between findings.
        const fieldKey = 'replacement-' + generation + '-' + selected;
        children.push(Input({ key: fieldKey, label: view.replacementLabel(ev.line), value: drafts.get(fieldKey) ?? line.text, rows: 4, onInput: text => { drafts.set(fieldKey, text); }, submitLabel: view.LABELS.reviewChange, onSubmit: async replacement => {
          drafts.set(fieldKey, replacement);
          // Drop a proposal whose assessment or selected finding changed meanwhile.
          const request = generation, at = selected;
          const current = () => request === generation && at === selected;
          let result, failure;
          try {
            const root = index.root;
            const source = assessment.artifacts.find(a => a.path === ev.path);
            if (!source) throw new Error('Evidence source is not in this assessment. Refresh the analysis.');
            result = (await run($, ['refine', root + '/' + ev.path, '--root', root, '--line', String(ev.line), '--replacement=' + replacement, '--expect-hash', source.hash])).proposal;
          } catch (e) { failure = 'Proposal failed: ' + message(e); }
          if (!current()) return;
          proposal = result; error = failure ?? '';
          redraw();
        } }));
      }
    }
    if (proposal) {
      children.push(Text({ wrap: 'wrap', children: ['Before: ' + proposal.original + '\nAfter: ' + proposal.replacement] }));
      children.push(Box({ flexDirection: 'row', columnGap: 2, children: [
        Button({ key: 'apply', label: view.LABELS.applyChange, onPress: async () => {
          try { await run($, ['apply', '--root', index.root, '--proposal', JSON.stringify(proposal), '--apply']); }
          catch (e) { error = 'Apply failed: ' + message(e) + ' Refresh the analysis before proposing again.'; proposal = undefined; redraw(); return; }
          // The file was written even when the refreshed analysis fails; say so before its error.
          const failure = await refresh($);
          if (failure) { error = 'Change applied. ' + failure; redraw(); }
        } }),
        Button({ key: 'reject', label: view.LABELS.rejectProposal, onPress: () => { proposal = undefined; redraw(); } }),
      ] }));
    }
    // The status sits beside the controls that caused it, so a taller finding area cannot scroll it out of view.
    if (error) children.push(Text({ wrap: 'wrap', children: [error] }));
    // Actions: refresh and the common workbench in one row, then its address.
    children.push(Box({ flexDirection: 'row', columnGap: 2, children: [
      Button({ key: 'refresh', label: 'Refresh analysis', onPress: () => refresh($) }),
      Button({ key: 'workbench', label: workbench?.url ? 'Close common workbench' : workbench ? 'Cancel common workbench startup' : 'Open common workbench', onPress: async () => {
        if (workbench) { closeWorkbench(); workbenchNote = ''; redraw(); return; }
        try {
          const opened = await openWorkbench($);
          if (!opened) { redraw(); return; }
          workbenchNote = '';
          // The copied address is the one the link opens.
          try { await $.ui.copy({ text: workbenchUrl(opened.url) }); opened.copied = true; } catch { opened.copied = false; }
        } catch (e) { workbenchNote = 'Common workbench failed: ' + message(e); }
        redraw();
      } }),
    ] }));
    // Mods Links and Buttons have no tooltip, so the secondary details are dimmed lines next to them.
    if (!workbench) children.push(Text({ dimColor: true, children: ['Opening the workbench also copies its address to the clipboard.'] }));
    if (workbench?.url) {
      // Desktop and VS Code make a Link clickable only for https: or http://localhost; the loopback server accepts both hosts.
      // Without a label the address is the link text, drawn once on every surface (a terminal adds the URL after a label).
      children.push(Box({ flexDirection: 'row', columnGap: 1, children: [Text({ children: ['Workbench:'] }), Link({ key: 'workbench-link', href: workbenchUrl(workbench.url) })] }));
      // Its own line: beside the link it would wrap into narrow columns on the terminal.
      const details = [workbench.copied ? 'Address copied to the clipboard' : 'Could not copy the address; use the link', ...(workbench.opensOn ? ['Opens on ' + workbench.opensOn] : [])];
      if (details.length) children.push(Text({ dimColor: true, children: [details.join(' · ')] }));
    }
    if (workbenchNote) children.push(Text({ children: [workbenchNote] }));
    if (languageNote) children.push(Text({ dimColor: true, wrap: 'wrap', children: [languageNote] }));
    children.push(Text({ children: [view.DISCLAIMER + ' No model is called by this pane.'] }));
    return Box({ flexDirection: 'column', rowGap: 1, children });
  });
}
