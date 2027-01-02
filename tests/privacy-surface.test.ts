import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CHILD_PROCESS, NETWORK } from '../scripts/network-patterns.mjs';

// The documented outbound surface (integrations/claude/README.md, docs/privacy.md). Adding a module or a host here is a privacy change.
const DOCUMENTED = [
  'src/node/github.ts',   // public GitHub import, no credentials
  'src/node/lifecycle-cli.ts', // explicit authenticated CLI lists, with the readers' list operations
  'src/node/lifecycle-github.ts', // explicit authenticated Projects capture and discovery
  'src/node/lifecycle-read.ts', // explicit authenticated Lifecycle CLI capture
  'src/node/lifecycle-session.ts', // standalone local provider sessions reuse the CLI readers
  'src/node/lifecycle-transport.ts', // the one place a Lifecycle provider request leaves from
  'src/node/provider.ts', // optional rewrite, through an injected `fetcher` that defaults to `fetch`
  'src/web/api.ts',       // the workbench page calling its own loopback server
];
// These name provider addresses and reach them only through the transport above, with a fetcher that a caller gives them.
const ADDRESSES = [
  'src/node/lifecycle-azure.ts', // Azure DevOps capture, discovery and criteria updates
  'src/node/lifecycle-jira.ts', // Jira capture, discovery and assisted updates
];
// src/node/server.ts imports node:http to listen on 127.0.0.1: a listener, never a client.
const LISTENER = 'src/node/server.ts';
// api.atlassian.com: where a Jira API token with scopes is sent, when the person selects that token type (Workbench sessions and --scoped-token).
const HOSTS = ['127.0.0.1:11434', 'api.atlassian.com', 'api.github.com', 'api.openai.com', 'dev.azure.com'];
const PANE = 'integrations/claude/hooks/register.js';
// `send(fetcher, url, …)` and `transport(…)` leave through the transport without matching NETWORK, so who can call them is pinned.
const TRANSPORT_IMPORTERS = [
  'src/node/lifecycle-cli.ts',
  'src/node/lifecycle-github.ts',
  'src/node/lifecycle-jira.ts',
  'src/node/lifecycle-read.ts', // also re-exports `transport`
  'src/node/lifecycle-session.ts', // the delay a provider asks for; it sends nothing through the transport itself
];
const TRANSPORT_REEXPORT_IMPORTERS = ['src/node/lifecycle-session.ts'];
const TRANSPORT_IMPORT = /(?:\bfrom|\bimport|\bimport\s*\()\s*['"\x60][^'"\x60]*lifecycle-transport(?:\.[jt]s)?['"\x60]/u;
const REEXPORT_IMPORT = /\{[^{}]*\b(?:transport|send)\b[^{}]*\}\s*from\s*['"][^'"]*lifecycle-read(?:\.[jt]s)?['"]/u;
const PROVIDER_HOST = /api\.openai\.com|127\.0\.0\.1:11434|github\.com|dev\.azure\.com|visualstudio\.com|atlassian\.(?:com|net)/u;

const sources = async () => (await readdir('src', { recursive: true })).filter(file => /\.[cm]?[jt]sx?$/u.test(file) && !/\.test\./u.test(file)).map(file => join('src', file).split('\\').join('/'));
const matching = async (files: string[], pattern: RegExp) => (await Promise.all(files.map(async file => pattern.test(await readFile(file, 'utf8')) ? file : ''))).filter(Boolean).sort();

test('only the documented modules reach the network', async () => {
  assert.deepEqual(await matching([...await sources(), PANE], NETWORK), [...DOCUMENTED, LISTENER].sort());
});
test('only the pinned modules can call the Lifecycle transport', async () => {
  assert.deepEqual(await matching(await sources(), TRANSPORT_IMPORT), TRANSPORT_IMPORTERS);
  assert.deepEqual(await matching(await sources(), REEXPORT_IMPORT), TRANSPORT_REEXPORT_IMPORTERS);
});
test('every src/node module that names a provider host is listed', async () => {
  const naming = await matching((await sources()).filter(file => file.startsWith('src/node/')), PROVIDER_HOST);
  assert.ok(naming.length > 3, 'the pattern found too few files to mean anything');
  assert.deepEqual(naming.filter(file => !DOCUMENTED.includes(file) && !ADDRESSES.includes(file)), []);
});
test('the documented modules name only the documented hosts', async () => {
  const hosts = new Set<string>();
  for (const file of [...DOCUMENTED, ...ADDRESSES]) {
    let source = await readFile(file, 'utf8');
    if (file === 'src/node/lifecycle-github.ts') {
      // The snapshot's source identity is metadata. The transport URL is checked below.
      const identity = "source: { provider: 'github-projects', origin: 'https://github.com', projectId: identity.id }";
      assert.ok(source.includes(identity));
      source = source.replace(identity, '');
    }
    for (const [, host] of source.matchAll(/https?:\/\/([\w.:-]+)/gu)) hosts.add(host);
  }
  assert.deepEqual([...hosts].sort(), HOSTS);
});
// Calls of `$.process.run|spawn` in the pane. Every use of `$.process` must be one of these calls, with the program a literal 'node'; `argv` may sit at any key position.
function paneProblems(source: string): string[] {
  const problems: string[] = [];
  const uses = (source.match(/\$\s*(?:\.\s*process\b|\[\s*['"]process['"]\s*\])/gu) ?? []).length;
  const calls = [...source.matchAll(/\$\.process\.(run|spawn)\(/gu)];
  if (calls.length === 0) problems.push('no $.process calls found');
  if (uses !== calls.length) problems.push(`${uses} uses of $.process but ${calls.length} recognised calls`);
  for (const call of calls) {
    const args = balanced(source, call.index! + call[0].length);
    const program = call[1] === 'run' ? /^\s*\[\s*([^,\]\s]+)/u.exec(args)?.[1] : /\bargv\s*:\s*\[\s*([^,\]\s]+)/u.exec(args)?.[1];
    if (/\bargv\b/u.test(args) && /\.\.\./u.test(objectLevel(args))) problems.push(`${call[0]}${args.slice(0, 40)} spreads into an object that holds argv`);
    if (program !== "'node'") problems.push(`${call[0]}${args.slice(0, 40)} runs ${program ?? 'an unreadable program'}, not the literal 'node'`);
  }
  return problems;
}
// The text with everything inside [] and () removed, so a spread inside an array or a call does not count but one beside `argv` does.
function objectLevel(text: string): string {
  let out = '';
  let depth = 0;
  for (const char of text) {
    if ('(['.includes(char)) depth++;
    else if (')]'.includes(char)) depth--;
    else if (depth === 0) out += char;
  }
  return out;
}
// The text between an opening parenthesis (already consumed) and its closing one.
function balanced(source: string, from: number): string {
  let depth = 1;
  for (let i = from; i < source.length; i++) {
    if ('([{'.includes(source[i])) depth++;
    else if (')]}'.includes(source[i]) && --depth === 0) return source.slice(from, i);
  }
  return source.slice(from);
}
// The file must load child_process once, as a single plain named import of the functions below (no alias, namespace, default, dynamic, require or getBuiltinModule form);
// every call of one of them must start `git`, there must be at least one, and a function named without being called is a failure too.
function gitProblems(source: string): string[] {
  const problems: string[] = [];
  // Names are separated by required commas and the optional trailing comma owns its whitespace, so no two quantifiers compete for the same characters (CodeQL js/redos, js/polynomial-redos).
  const name = '(?:execFileSync|execFile|spawnSync|spawn|execSync|exec|fork)\\b';
  const plain = new RegExp(`^import\\s*\\{\\s*${name}(?:\\s*,\\s*${name})*\\s*(?:,\\s*)?\\}\\s*from\\s*['"](?:node:)?child_process['"];?$`, 'mu');
  const mentions = (source.match(/child_process/gu) ?? []).length;
  if (mentions !== 1 || !plain.test(source)) problems.push('child_process is loaded other than by one plain named import of its functions');
  const body = source.replace(plain, '');
  const names = /(?<![\w$.])(?:(?:cp|child_process|childProcess)\.)?(execFileSync|execFile|spawnSync|spawn|execSync|exec|fork)\b/gu;
  const named = [...body.matchAll(names)];
  const calls = named.filter(m => /^\s*\(/u.test(body.slice(m.index! + m[0].length)));
  if (calls.length === 0) problems.push('no child_process call found');
  if (named.length !== calls.length) problems.push('a child_process function is used without being called directly');
  for (const call of calls) {
    const rest = body.slice(call.index! + call[0].length).replace(/^\s*\(\s*/u, '');
    if (!rest.startsWith("'git'")) problems.push(`${call[0]}(${rest.slice(0, 20)} does not start 'git'`);
  }
  return problems;
}
test('only the scope module starts a child process (git), and the pane runs only node', async () => {
  const files = await matching([...await sources(), PANE], CHILD_PROCESS);
  assert.deepEqual(files, ['src/node/scope.ts']);
  for (const file of files) assert.deepEqual(gitProblems(await readFile(file, 'utf8')), [], file);
  assert.deepEqual(paneProblems(await readFile(PANE, 'utf8')), []);
});
test('the process checks fail on a program other than git or node', () => {
  const header = "import { execFile } from 'node:child_process';\n";
  assert.deepEqual(gitProblems(header + "execFile('git', ['status']);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile('curl', ['x']);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile(program, ['x']);"), []);
  assert.notDeepEqual(gitProblems(header + "const run = promisify(execFile);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile('git', []);\nexecSync('curl x');"), []);
  assert.notDeepEqual(gitProblems(header), []);
  assert.notDeepEqual(gitProblems("import { execFileSync } from 'node:child_process';\nexecFileSync('curl', ['x']);"), []);
  assert.deepEqual(gitProblems("import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['x']);"), []);
  assert.notDeepEqual(gitProblems("import { spawn as s } from 'node:child_process';\ns('curl', []);"), []);
  assert.notDeepEqual(gitProblems("import * as cp from 'node:child_process';\ncp.spawn('git', []);"), []);
  assert.notDeepEqual(gitProblems("const x = await import('node:child_process');\nx.spawn('curl', []);"), []);
  assert.notDeepEqual(gitProblems(header + "const y = process.getBuiltinModule('child_process');"), []);
  assert.deepEqual(paneProblems("$.process.run(['node', 'a']); $.process.spawn({ cwd: r, argv: ['node', 'b'] });"), []);
  assert.deepEqual(paneProblems("$.process.run(['node', cli, ...args], cwd ? { cwd } : undefined);"), []);
  assert.notDeepEqual(paneProblems("$.process.run(argv);"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); $.process.spawn({ cwd, argv: ['sh', '-c', x] });"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); const p = $.process; p.run(['sh']);"), []);
  assert.notDeepEqual(paneProblems("$.process.spawn({ cwd });"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); $['process'].run(['sh']);"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); $[\"process\"].run(['sh']);"), []);
  assert.notDeepEqual(paneProblems("$.process.spawn({ ...o, argv: ['node', 'b'] });"), []);
  assert.notDeepEqual(paneProblems("$.process.spawn({ argv: ['node', 'b'], ...o });"), []);
  assert.notDeepEqual(paneProblems('const none = 1;'), []);
});
// The relative imports reachable from `entries` (files) and the packages those files import. Template-literal dynamic imports are not followed: the remote bundle test covers them.
async function importGraph(entries: string[]): Promise<{ seen: Set<string>; packages: Set<string> }> {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = await readFile(file, 'utf8');
    for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.[^'"]+)['"]/gu)) queue.push(join(dirname(file), spec.replace(/\.js$/u, '.ts')).split('\\').join('/'));
    for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"]([@\w][^'"\s]*)['"]/gu)) packages.add(spec);
  }
  return { seen, packages };
}
// The shipped MCP server (entry src/mcp.ts): none of the files it reaches may use the network.
test('the MCP server source reaches no network code', async () => {
  const { seen } = await importGraph(['src/mcp.ts']);
  assert.ok(seen.size > 5, 'the walk reached too few files to mean anything');
  assert.deepEqual(await matching([...seen], NETWORK), []);
});
// The hosted MCP server (docs/privacy.md, "Hosted MCP server (optional)") is a separate rule. It only answers requests: its entries, and everything they
// reach, may use no outbound network code, no child process and nothing from src/node (which holds the file system, git and the providers).
test('the hosted MCP entry reaches no network code, child process or src/node', async () => {
  const { seen, packages } = await importGraph(['src/remote/worker.ts', 'src/remote/server.ts']);
  // Every package the remote entry can reach is pinned: a new dependency is a deliberate change to this list (and to the privacy review).
  assert.deepEqual([...packages].sort(), ['@modelcontextprotocol/server', 'smol-toml', 'yaml', 'zod']);
  assert.ok(seen.size > 8, 'the walk reached too few files to mean anything');
  assert.deepEqual([...seen].filter(file => file.startsWith('src/node/') || file === 'src/mcp.ts' || file === 'src/cli.ts'), []);
  for (const file of seen) assert.doesNotMatch(await readFile(file, 'utf8'), /(?:from|import)\s*\(?\s*['"`]node:/u, `${file} imports a node: module`);
  assert.deepEqual((await readdir('src/remote')).sort(), ['server.ts', 'tools.ts', 'worker.ts']);
  assert.deepEqual(await matching([...seen], NETWORK), []);
  assert.deepEqual(await matching([...seen], CHILD_PROCESS), []);
  assert.deepEqual(await matching([...seen], /\bfrom\s*['"](?:node:)?(?:fs|path|os|crypto)(?:\/promises)?['"]|\bprocess\.(?:cwd|env\.[A-Z])/u), []);
});
test('the patterns see an injected fetcher and the other network routes', () => {
  for (const code of ['fetcher: typeof fetch = fetch', 'await fetcher(url)', "import { request } from 'node:https'", "await import('https')", "require('node:net')", 'new WebSocket(u)', 'navigator.sendBeacon(u)', 'const send = globalThis.fetch', 'globalThis["fetch"](u)', "import 'node:https';", 'await import(`node:https`)', "process.getBuiltinModule('node:https')", "process.getBuiltinModule('http')", "process.getBuiltinModule('undici')", 'run(a, fetch)', 'return fetch']) assert.ok(NETWORK.test(code), code);
  for (const code of ['const prefetched = 1', 'schemes = ["http", "https", "ws"]']) assert.ok(!NETWORK.test(code), code);
  for (const code of ["import { spawn } from 'child_process'", "require('node:child_process')", "import 'node:child_process'", 'await import(`child_process`)', "process.getBuiltinModule('node:child_process')", "process.getBuiltinModule('child_process')"]) assert.ok(CHILD_PROCESS.test(code), code);
});
