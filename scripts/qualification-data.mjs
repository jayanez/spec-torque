// Data for the Windows qualification record (#34): the scenarios every client is asked about,
// what each existing qualifier asserts for them, and the explicit matrix of Windows rows
// (automated in hosted CI, owner-run on an installed Desktop, inaccessible or unsupported).
// Nothing here runs a client. Documents (docs/windows-qualification*.md) and the tests read it.

export const SCHEMA = 'spectorque.qualification-evidence/1';

/** CI evidence comes from a hosted runner; an installed Desktop is observed by its owner. They never share a class. */
export const CLASSES = ['ci-hosted', 'installed-desktop'];

export const TRUST_MODES = ['trusted', 'untrusted-and-trusted', 'restricted', 'not-exercised'];
export const PROFILE_MODES = ['isolated', 'operator', 'existing-profile', 'clean-profile'];

export const SCENARIOS = [
  { id: 'install', title: 'Install', question: 'The packaged artifact installs through the client\'s own mechanism.' },
  { id: 'scopes', title: 'EN/ES scopes', question: 'The EN and ES fixtures are analyzed in the client\'s scope and match the engine.' },
  { id: 'evidence', title: 'Evidence', question: 'A finding opens its exact source line.' },
  { id: 'rejection', title: 'Rejection', question: 'Rejecting a proposal leaves every file byte-identical.' },
  { id: 'guarded-approval', title: 'Guarded approval', question: 'An explicit approval writes exactly the reviewed change.' },
  { id: 'stale-source', title: 'Stale source', question: 'An external edit made during review is rejected and preserved.' },
  { id: 'same-scope-refresh', title: 'Same-scope refresh', question: 'A refresh keeps the scope and shows the applied decision.' },
  { id: 'exports', title: 'JSON/ZIP exports', question: 'JSON and ZIP exports equal the engine assessment and the source bytes.' },
  { id: 'uninstall', title: 'Uninstall', question: 'Removal unregisters the integration.' },
  { id: 'restart', title: 'Restart', question: 'A new client process finds the expected state.' },
  { id: 'workspace-isolation', title: 'Workspace isolation', question: 'A second workspace or profile neither inherits nor crosses state.' },
  { id: 'lifecycle-cleanup', title: 'Lifecycle cleanup', question: 'Servers, ports and processes the run started have stopped.' },
  { id: 'trust-denial', title: 'Trust denial', question: 'An untrusted or restricted workspace cannot activate the integration.' },
];

/** The clients that hosted CI can drive. `desktop` hosts are observed by their owner and use `DESKTOP_ROWS`. */
export const HOSTS = {
  'claude-code': { name: 'Claude Code', script: 'scripts/qualify-claude.mjs', route: 'terminal client in a pseudo-terminal, installed ZIP and project marketplace' },
  'codex-cli': { name: 'Codex CLI', script: 'scripts/qualify-codex.mjs', route: 'app-server over stdio with the project MCP server and the common browser workbench' },
  'codex-cli-install': { name: 'Codex CLI', script: 'scripts/qualify-codex-install.mjs', route: 'local marketplace install of the Codex ZIP, discovery, binding, removal and restart' },
  opencode: { name: 'OpenCode', script: 'scripts/qualify-opencode.mjs', route: 'terminal UI in a pseudo-terminal, installed ZIP' },
  pi: { name: 'Pi', script: 'scripts/qualify-pi.mjs', route: 'CLI, RPC and pseudo-terminal, installed ZIP' },
  vscode: { name: 'Visual Studio Code', script: 'scripts/test-vscode.mjs', route: 'installed VSIX in an isolated real extension host (@vscode/test-electron)' },
  'vscode-restricted': { name: 'Visual Studio Code', script: 'scripts/test-vscode.mjs --restricted', route: 'installed VSIX in a real extension host with Workspace Trust retained' },
};

const asserted = (note) => (note ? { status: 'asserted', note } : { status: 'asserted' });
const notAsserted = (reason) => ({ status: 'not-asserted', reason });
const notApplicable = (reason) => ({ status: 'not-applicable', reason });
const covered = (script) => notApplicable(`checked by ${script}, not by this qualifier`);

/**
 * What each qualifier asserts, read from its script (not from its name). `asserted` counts as passed
 * only when that script's own result is passed; `not-asserted` stays visible as a gap.
 */
export const COVERAGE = {
  'claude-code': {
    install: asserted('project marketplace install and the ZIP as a plugin directory'),
    scopes: asserted('EN and ES, nested feature scope'),
    evidence: asserted(),
    rejection: asserted('review and reject, file bytes compared'),
    'guarded-approval': asserted('explicit application, pending decision shown'),
    'stale-source': asserted('rejected, external edit preserved, recovery by a new analysis'),
    'same-scope-refresh': asserted('new analysis keeps the scope'),
    exports: asserted('JSON and ZIP through qualify-common-handoff'),
    uninstall: asserted('project uninstall and marketplace removal'),
    restart: asserted('separate client sessions read the persisted install'),
    'workspace-isolation': asserted('another profile does not inherit the project install'),
    'lifecycle-cleanup': asserted('the workbench server stops with the pane'),
    'trust-denial': notAsserted('the isolated profile pre-accepts workspace trust; denial is not exercised'),
  },
  opencode: {
    install: asserted('plugin loaded from the installed ZIP into a fresh profile'),
    scopes: asserted('EN and ES, empty, long-evidence and nested feature scopes'),
    evidence: asserted(),
    rejection: asserted(),
    'guarded-approval': asserted(),
    'stale-source': asserted(),
    'same-scope-refresh': asserted('reopening the panel shows the applied decision for the scope'),
    exports: asserted('JSON and ZIP against the URL the panel offers'),
    uninstall: asserted('removed profile no longer discovers the command'),
    restart: asserted('the panel is closed and reopened, and the workbench is rebuilt after a disconnect'),
    'workspace-isolation': asserted('a second session in another workspace shows its own revision'),
    'lifecycle-cleanup': asserted('the old workbench stops accepting connections'),
    'trust-denial': notApplicable('OpenCode has no workspace trust prompt that gates the plugin'),
  },
  pi: {
    install: asserted('`pi install --local` of the extracted ZIP'),
    scopes: asserted('EN and ES, All documents and feature scopes through RPC and the terminal'),
    evidence: asserted(),
    rejection: asserted('Keep unchanged, file bytes compared'),
    'guarded-approval': asserted('Apply to file, exact bytes compared'),
    'stale-source': asserted('reported before an editor opens, and after review'),
    'same-scope-refresh': asserted('assessment refreshed, widget rebuilt for the scope'),
    exports: asserted('JSON and ZIP through qualify-common-handoff'),
    uninstall: asserted('`pi remove --local`, discovery empty'),
    restart: asserted('every check starts a new Pi process on the persisted settings'),
    'workspace-isolation': asserted('project-local install; the agent directory keeps no settings'),
    'lifecycle-cleanup': notAsserted('the workbench server is started by the handoff check, not by the Pi package'),
    'trust-denial': asserted('--no-approve discovers nothing, --approve discovers the package'),
  },
  'codex-cli': {
    install: covered('codex-cli-install'),
    scopes: asserted('EN and ES over the whole work tree; a feature argument is not exercised'),
    evidence: asserted('evidence selected in the workbench editor'),
    rejection: asserted('browser rejection, file bytes compared'),
    'guarded-approval': asserted('explicit approval through the common workbench'),
    'stale-source': asserted('an external edit before approval is rejected and preserved'),
    'same-scope-refresh': asserted('reanalysis after the write changes the revision and shows the decision'),
    exports: asserted('JSON and ZIP through qualify-common-handoff on the applied work tree'),
    uninstall: covered('codex-cli-install'),
    restart: covered('codex-cli-install'),
    'workspace-isolation': covered('codex-cli-install'),
    'lifecycle-cleanup': notAsserted('the app-server and workbench are stopped, but their ports are not probed afterwards'),
    'trust-denial': notAsserted('both projects are trusted; denial is only observed in Desktop on macOS'),
  },
  'codex-cli-install': {
    install: asserted('`codex plugin marketplace add` and `plugin add` of the extracted ZIP, files equal the archive'),
    scopes: covered('codex-cli'),
    evidence: covered('codex-cli'),
    rejection: covered('codex-cli'),
    'guarded-approval': covered('codex-cli'),
    'stale-source': covered('codex-cli'),
    'same-scope-refresh': covered('codex-cli'),
    exports: covered('codex-cli'),
    uninstall: asserted('`plugin remove` and `marketplace remove`, skills no longer discovered'),
    restart: asserted('a new app-server process finds the install and the project binding'),
    'workspace-isolation': asserted('two projects with their own bindings each assess their own root in one app-server, and a second CODEX_HOME inherits nothing'),
    'lifecycle-cleanup': asserted('`plugin remove` deletes the installed cache, `marketplace remove` the registration, and every app-server process exits; MCP child ports are not probed'),
    'trust-denial': notAsserted('both projects are trusted; denial is only observed in Desktop on macOS'),
  },
  vscode: {
    install: asserted('VSIX installed with the editor CLI into a fresh extensions directory'),
    scopes: asserted('EN fixture, All documents, Changed on this branch and against a named base; ES is not run in the extension host'),
    evidence: asserted(),
    rejection: asserted(),
    'guarded-approval': asserted(),
    'stale-source': asserted('an external edit before approval is rejected and preserved'),
    'same-scope-refresh': notAsserted('the extension host test does not re-read the scope after the write'),
    exports: asserted('JSON and ZIP downloaded from the webview'),
    uninstall: asserted('`--uninstall-extension`, then the extension is no longer listed'),
    restart: notAsserted('each run starts one extension host'),
    'workspace-isolation': notAsserted('one workspace per run; only the profile is isolated'),
    'lifecycle-cleanup': asserted('closing the tab stops the loopback listener'),
    'trust-denial': covered('vscode-restricted'),
  },
  'vscode-restricted': {
    install: asserted('the same VSIX install precedes the restricted launch'),
    scopes: notApplicable('negative run: no panel opens'),
    evidence: notApplicable('negative run: no panel opens'),
    rejection: notApplicable('negative run: no panel opens'),
    'guarded-approval': notApplicable('negative run: no panel opens'),
    'stale-source': notApplicable('negative run: no panel opens'),
    'same-scope-refresh': notApplicable('negative run: no panel opens'),
    exports: notApplicable('negative run: no panel opens'),
    uninstall: notApplicable('checked by vscode'),
    restart: notApplicable('negative run'),
    'workspace-isolation': notApplicable('negative run'),
    'lifecycle-cleanup': notApplicable('negative run: nothing is started'),
    'trust-denial': asserted('the command is blocked, the extension stays inactive and no SpecTorque tab exists'),
  },
};

const ARCHS = [['x64', 'windows-latest'], ['arm64', 'windows-11-arm']];

const automated = (host, arch, runner, workflow, job, route, extra = {}) => ({
  id: `${host}-win32-${arch}`, host, platform: 'win32', arch, runner, status: 'ci-automated', evidenceClass: 'ci-hosted', workflow, job, route, ...extra,
});

const DESKTOP_REASON = {
  'codex-desktop': 'An installed Codex Desktop needs an interactive session signed in to an OpenAI account and one model turn per native opening; no pinned headless download exists and hosted runners hold no such credentials. The owner runs the generated checklist and files the result as installed-desktop evidence.',
  'claude-desktop': 'The Claude Desktop Code tab needs an interactive session signed in to an Anthropic account, and Desktop sends a session\'s first prompt to the model. The runner cannot drive Desktop itself. The owner runs the generated checklist and files the result as installed-desktop evidence.',
};

export const MATRIX = [
  ...ARCHS.flatMap(([arch, runner]) => [
    automated('claude-code', arch, runner, 'qualify-claude.yml', 'qualify', 'Claude Code 2.1.311 native package, terminal client in a pseudo-terminal', { variant: `win32-${arch}` }),
    automated('opencode', arch, runner, 'qualify-opencode.yml', 'qualify', 'OpenCode 2.1.4 TUI in a pseudo-terminal', { variant: `windows-${arch}` }),
    automated('pi', arch, runner, 'qualify-pi.yml', 'qualify', 'Pi 1.5.2 CLI, RPC and pseudo-terminal'),
    automated('codex-cli', arch, runner, 'qualify-windows.yml', 'codex-cli', 'Codex CLI app-server over stdio plus the common workbench in Chromium'),
    automated('codex-cli-install', arch, runner, 'qualify-windows.yml', 'codex-cli', 'Codex CLI local marketplace install, binding and removal of the Codex ZIP'),
    automated('vscode', arch, runner, 'qualify-windows.yml', 'vscode', 'VS Code archive build, installed VSIX in an isolated extension host'),
    automated('vscode-restricted', arch, runner, 'qualify-windows.yml', 'vscode', 'VS Code archive build with Workspace Trust retained'),
  ]),
  automated('opencode', 'x64-baseline', 'windows-latest', 'qualify-opencode.yml', 'qualify', 'OpenCode 2.1.4 baseline (no AVX2) x64 build', { variant: 'windows-x64-baseline', id: 'opencode-win32-x64-baseline' }),
  { id: 'opencode-win32-arm64-baseline', host: 'opencode', platform: 'win32', arch: 'arm64-baseline', status: 'unsupported', reason: 'OpenCode publishes no windows-arm64-baseline build: the npm package @opencode/cli-windows-arm64-baseline@2.1.4 does not exist (E404). Baseline exists only to avoid AVX2 on x64.' },
  ...['x64', 'arm64'].flatMap(arch => [
    { id: `codex-desktop-win32-${arch}`, host: 'codex-desktop', platform: 'win32', arch, status: 'owner-run', evidenceClass: 'installed-desktop', reason: DESKTOP_REASON['codex-desktop'] },
    { id: `claude-desktop-win32-${arch}`, host: 'claude-desktop', platform: 'win32', arch, status: 'owner-run', evidenceClass: 'installed-desktop', reason: DESKTOP_REASON['claude-desktop'] },
    { id: `cursor-win32-${arch}`, host: 'cursor', platform: 'win32', arch, status: 'inaccessible', reason: 'Cursor is outside the committed four-host scope and publishes no pinned, unauthenticated headless build to run in CI; its extension host is a VS Code fork whose behavior the VS Code rows do not establish.' },
    { id: `vscode-installer-win32-${arch}`, host: 'vscode-installer', platform: 'win32', arch, status: 'inaccessible', reason: 'CI runs the stable ZIP archive of VS Code. The per-user and system installers, and an installed Marketplace listing, are not exercised on a hosted runner.' },
  ]),
];

/** The rows an owner fills in for an installed Desktop. Each required scenario must be answered by one case. */
export const DESKTOP_HOSTS = {
  'codex-desktop': {
    name: 'Codex Desktop',
    package: 'spectorque-codex',
    required: ['install', 'scopes', 'evidence', 'rejection', 'guarded-approval', 'stale-source', 'same-scope-refresh', 'exports', 'uninstall', 'restart', 'workspace-isolation', 'lifecycle-cleanup', 'trust-denial'],
  },
  'claude-desktop': {
    name: 'Claude Desktop (Code tab)',
    package: 'spectorque-claude',
    required: ['install', 'scopes', 'evidence', 'rejection', 'guarded-approval', 'stale-source', 'same-scope-refresh', 'exports', 'uninstall', 'workspace-isolation', 'lifecycle-cleanup'],
  },
};
