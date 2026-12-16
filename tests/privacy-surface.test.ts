import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
test('only the scope module starts a child process (git), and the pane runs only node', async () => {
  assert.deepEqual(await matching(await sources(), CHILD_PROCESS), ['src/node/scope.ts']);
  const calls = [...(await readFile(PANE, 'utf8')).matchAll(/\$\.process\.(?:run|spawn)\(\s*(?:\{\s*argv:\s*)?\[\s*([^,\]\s]+)/gu)];
  assert.ok(calls.length >= 3, 'the pane no longer shows the process calls this check reads');
  for (const [call, program] of calls) assert.equal(program, "'node'", call);
});
test('the patterns see an injected fetcher and the other network routes', () => {
  for (const code of ['fetcher: typeof fetch = fetch', 'await fetcher(url)', "import { request } from 'node:https'", "await import('https')", "require('node:net')", 'new WebSocket(u)', 'navigator.sendBeacon(u)', 'const send = globalThis.fetch']) assert.ok(NETWORK.test(code), code);
  for (const code of ['const prefetched = 1', 'schemes = ["http", "https", "ws"]']) assert.ok(!NETWORK.test(code), code);
  for (const code of ["import { spawn } from 'child_process'", "require('node:child_process')"]) assert.ok(CHILD_PROCESS.test(code), code);
});
