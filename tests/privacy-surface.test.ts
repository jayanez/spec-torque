import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

// The documented outbound surface (integrations/claude/README.md, docs/privacy.md). Adding a module here is a privacy change.
const DOCUMENTED = [
  'src/node/github.ts',   // public GitHub import: api.github.com, no credentials
  'src/node/provider.ts', // optional rewrite: Ollama on 127.0.0.1:11434 or api.openai.com, through an injected `fetcher` defaulting to `fetch`
  'src/web/api.ts',       // the workbench page calling its own loopback server
];
// A plain `fetch(` misses provider.ts, which receives `fetcher: typeof fetch = fetch`; `\bfetch\b` after `=`, `:` or `(` covers a reference passed around.
const NETWORK = /\bfetch\s*\(|(?:=|:|\()\s*fetch\b|\bfetcher\s*\(|\bhttps?\.request\s*\(|\bnet\.connect\s*\(/u;

async function sources(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await sources(path));
    else if (/\.(?:[cm]?[jt]sx?)$/u.test(entry.name) && !/\.test\./u.test(entry.name)) files.push(path);
  }
  return files;
}

test('only the documented modules reach the network', async () => {
  const found: string[] = [];
  for (const file of await sources('src')) if (NETWORK.test(await readFile(file, 'utf8'))) found.push(relative('.', file).split('\\').join('/'));
  assert.deepEqual(found.sort(), DOCUMENTED);
});
test('the pattern sees an injected fetcher, not only a direct call', () => {
  assert.ok(NETWORK.test('fetcher: typeof fetch = fetch'));
  assert.ok(NETWORK.test('await fetcher(url)'));
  assert.ok(!NETWORK.test('const prefetched = 1'));
});
test('the MCP server reaches no networking module', async () => {
  const seen = new Set<string>();
  const walk = async (file: string): Promise<void> => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = await readFile(file, 'utf8').catch(() => undefined);
    if (source === undefined) return;
    for (const match of source.matchAll(/from '(\.[^']+)'/gu)) await walk(join(file, '..', match[1].replace(/\.js$/u, '.ts')));
  };
  await walk('src/mcp.ts');
  const reached = [...seen].map(file => file.split('\\').join('/'));
  for (const module of [...DOCUMENTED, 'src/node/server.ts']) assert.ok(!reached.includes(module), `src/mcp.ts reaches ${module}`);
});
