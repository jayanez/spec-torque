import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CHILD_PROCESS, NETWORK } from '../scripts/network-patterns.mjs';

// The documented outbound surface (integrations/claude/README.md, docs/privacy.md). Adding a module or a host here is a privacy change.
const DOCUMENTED = [
  'src/node/github.ts',   // public GitHub import, no credentials
  'src/node/provider.ts', // optional rewrite, through an injected `fetcher` that defaults to `fetch`
  'src/web/api.ts',       // the workbench page calling its own loopback server
];
// src/node/server.ts imports node:http to listen on 127.0.0.1: a listener, never a client.
const LISTENER = 'src/node/server.ts';
const HOSTS = ['127.0.0.1:11434', 'api.github.com', 'api.openai.com'];
const PANE = 'integrations/claude/hooks/register.js';

const sources = async () => (await readdir('src', { recursive: true })).filter(file => /\.[cm]?[jt]sx?$/u.test(file) && !/\.test\./u.test(file)).map(file => join('src', file).split('\\').join('/'));
const matching = async (files: string[], pattern: RegExp) => (await Promise.all(files.map(async file => pattern.test(await readFile(file, 'utf8')) ? file : ''))).filter(Boolean).sort();

test('only the documented modules reach the network', async () => {
  assert.deepEqual(await matching([...await sources(), PANE], NETWORK), [...DOCUMENTED, LISTENER].sort());
});
test('the documented modules name only the documented hosts', async () => {
  const hosts = new Set<string>();
  for (const file of DOCUMENTED) for (const [, host] of (await readFile(file, 'utf8')).matchAll(/https?:\/\/([\w.:-]+)/gu)) hosts.add(host);
  assert.deepEqual([...hosts].sort(), HOSTS);
});
// Calls of `$.process.run|spawn` in the pane. Every use of `$.process` must be one of these calls, with the program a literal 'node'; `argv` may sit at any key position.
function paneProblems(source: string): string[] {
  const problems: string[] = [];
  const uses = (source.match(/\$\.process\b/gu) ?? []).length;
  const calls = [...source.matchAll(/\$\.process\.(run|spawn)\(/gu)];
  if (calls.length === 0) problems.push('no $.process calls found');
  if (uses !== calls.length) problems.push(`${uses} uses of $.process but ${calls.length} recognised calls`);
  for (const call of calls) {
    const args = balanced(source, call.index! + call[0].length);
    const program = call[1] === 'run' ? /^\s*\[\s*([^,\]\s]+)/u.exec(args)?.[1] : /\bargv\s*:\s*\[\s*([^,\]\s]+)/u.exec(args)?.[1];
    if (program !== "'node'") problems.push(`${call[0]}${args.slice(0, 40)} runs ${program ?? 'an unreadable program'}, not the literal 'node'`);
  }
  return problems;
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
// Every call of a child_process function in a file that imports it must start `git`, and there must be at least one; a function named without being called is a failure too.
function gitProblems(source: string): string[] {
  const problems: string[] = [];
  const body = source.replace(/^import[^;]*child_process['"];?$/gmu, '');
  const names = /(?<![\w$.])(?:(?:cp|child_process|childProcess)\.)?(execFile|spawn|exec|fork|execSync|spawnSync)\b/gu;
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
  assert.deepEqual(gitProblems(header + "const cp = require('node:child_process');\ncp.spawn('git', []);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile('curl', ['x']);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile(program, ['x']);"), []);
  assert.notDeepEqual(gitProblems(header + "const run = promisify(execFile);"), []);
  assert.notDeepEqual(gitProblems(header + "execFile('git', []);\nexecSync('curl x');"), []);
  assert.notDeepEqual(gitProblems(header), []);
  assert.deepEqual(paneProblems("$.process.run(['node', 'a']); $.process.spawn({ cwd: r, argv: ['node', 'b'] });"), []);
  assert.deepEqual(paneProblems("$.process.run(['node', cli, ...args], cwd ? { cwd } : undefined);"), []);
  assert.notDeepEqual(paneProblems("$.process.run(argv);"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); $.process.spawn({ cwd, argv: ['sh', '-c', x] });"), []);
  assert.notDeepEqual(paneProblems("$.process.run(['node', 'a']); const p = $.process; p.run(['sh']);"), []);
  assert.notDeepEqual(paneProblems("$.process.spawn({ cwd });"), []);
  assert.notDeepEqual(paneProblems('const none = 1;'), []);
});
// Walks the relative imports of src/mcp.ts, the entry of the shipped MCP server; none of the files it reaches may use the network.
test('the MCP server source reaches no network code', async () => {
  const seen = new Set<string>();
  const queue = ['src/mcp.ts'];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = await readFile(file, 'utf8');
    for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.[^'"]+)['"]/gu)) queue.push(join(dirname(file), spec.replace(/\.js$/u, '.ts')).split('\\').join('/'));
  }
  assert.ok(seen.size > 5, 'the walk reached too few files to mean anything');
  assert.deepEqual(await matching([...seen], NETWORK), []);
});
test('the patterns see an injected fetcher and the other network routes', () => {
  for (const code of ['fetcher: typeof fetch = fetch', 'await fetcher(url)', "import { request } from 'node:https'", "await import('https')", "require('node:net')", 'new WebSocket(u)', 'navigator.sendBeacon(u)', 'const send = globalThis.fetch', 'globalThis["fetch"](u)', "import 'node:https';", 'await import(`node:https`)', "process.getBuiltinModule('node:https')", "process.getBuiltinModule('http')", "process.getBuiltinModule('undici')", 'run(a, fetch)', 'return fetch']) assert.ok(NETWORK.test(code), code);
  for (const code of ['const prefetched = 1', 'schemes = ["http", "https", "ws"]']) assert.ok(!NETWORK.test(code), code);
  for (const code of ["import { spawn } from 'child_process'", "require('node:child_process')", "import 'node:child_process'", 'await import(`child_process`)', "process.getBuiltinModule('node:child_process')", "process.getBuiltinModule('child_process')"]) assert.ok(CHILD_PROCESS.test(code), code);
});
