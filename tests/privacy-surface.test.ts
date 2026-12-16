import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

// The documented outbound surface (integrations/claude/README.md, docs/privacy.md). Adding a module here is a privacy change.
const DOCUMENTED = [
  'src/node/github.ts',   // public GitHub import: api.github.com, no credentials
  'src/node/provider.ts', // optional rewrite: Ollama on 127.0.0.1:11434 or api.openai.com, through an injected `fetcher` defaulting to `fetch`
  'src/web/api.ts',       // the workbench page calling its own loopback server
];
// A plain `fetch(` misses provider.ts, which receives `fetcher: typeof fetch = fetch`, so a `fetch` reference and calls through `fetcher` count too.
// src/node/server.ts imports node:http to listen on 127.0.0.1 (a listener, never a client), so it is expected to match the module-import pattern.
const LISTENER = 'src/node/server.ts';
// Networking modules, other clients and browser APIs are matched as well, so a new route cannot slip past the fetch pattern.
export const NETWORK = new RegExp([
  String.raw`\bfetch\s*\(`, String.raw`(?:=|:|\()\s*fetch\b`, String.raw`\bfetcher\s*\(`,
  String.raw`\bhttps?\.(?:request|get)\s*\(`, String.raw`\bnet\.(?:connect|createConnection)\s*\(`, String.raw`\b(?:tls|http2)\.connect\s*\(`,
  String.raw`from\s*['"](?:node:)?(?:https?|http2|net|tls|dgram|dns|dns/promises)['"]`, String.raw`['"](?:undici|ws|axios|node-fetch)['"]`,
  String.raw`\b(?:WebSocket|EventSource|XMLHttpRequest|sendBeacon)\b`,
].join('|'), 'u');
// The only child process is git, run by the scope module.
const CHILD_PROCESS = /node:child_process/u;

async function sources(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await sources(path));
    else if (/\.(?:[cm]?[jt]sx?)$/u.test(entry.name) && !/\.test\./u.test(entry.name)) files.push(path);
  }
  return files;
}
const slash = (path: string) => path.split('\\').join('/');

test('only the documented modules reach the network', async () => {
  const found: string[] = [];
  for (const file of [...await sources('src'), 'integrations/claude/hooks/register.js']) if (NETWORK.test(await readFile(file, 'utf8'))) found.push(slash(relative('.', file)));
  assert.deepEqual(found.sort(), [...DOCUMENTED, LISTENER].sort());
});
test('only the scope module starts a child process', async () => {
  const found: string[] = [];
  for (const file of await sources('src')) if (CHILD_PROCESS.test(await readFile(file, 'utf8'))) found.push(slash(file));
  assert.deepEqual(found.sort(), ['src/node/scope.ts']);
});
test('the pattern sees an injected fetcher and the other network routes', () => {
  for (const code of ['fetcher: typeof fetch = fetch', 'await fetcher(url)', 'https.get(u)', "import { request } from 'node:https'", 'new WebSocket(u)', "import ws from 'ws'", 'tls.connect(p)', 'navigator.sendBeacon(u)']) assert.ok(NETWORK.test(code), code);
  assert.ok(!NETWORK.test('const prefetched = 1'));
});
test('the MCP server reaches no network module', async () => {
  const seen = new Set<string>();
  const walk = async (file: string): Promise<void> => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/gu)) await walk(join(dirname(file), match[1].replace(/\.js$/u, '.ts')));
  };
  await walk('src/mcp.ts');
  assert.ok(seen.size > 10, 'the import walk reached too little to mean anything');
  const reached = [...seen].map(slash);
  for (const module of [...DOCUMENTED, LISTENER]) assert.ok(!reached.includes(module), `src/mcp.ts reaches ${module}`);
  for (const file of seen) assert.ok(!NETWORK.test(await readFile(file, 'utf8')), `${file} uses a network API`);
});
