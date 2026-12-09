import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { HOSTS, isolatedEnvironment, listingStatus, routeFor } from '../scripts/mcp-routes.mjs';

const server = { command: '/usr/bin/node', args: ['/x/dist/cli.js', 'mcp'] };
const script = (name: string, ...args: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, '../scripts', name), ...args], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });

test('route details the qualifier relies on: list flags, written files, scopes', () => {
  assert.ok(routeFor('codex', server).list.includes('--json'), 'without --json the Codex listing cannot be parsed');
  assert.equal(routeFor('claude', server, 'project').file, '.mcp.json');
  assert.equal(routeFor('claude', server, 'user').file, null);
  assert.equal(routeFor('gemini', server, 'project').file, '.gemini/settings.json');
  assert.equal(routeFor('opencode', server, 'project').file, 'opencode.json');
  assert.ok(routeFor('opencode', server, 'user').add.includes('--global'));
  assert.ok(!routeFor('opencode', server, 'project').add.includes('--global'));
});

test('the scratch environment points every configuration home inside the scratch home', () => {
  const inherited = {
    PATH: '/bin', HOME: '/real', USERPROFILE: '/real', XDG_CONFIG_HOME: '/real/.config', XDG_DATA_HOME: '/real/.local/share', CODEX_HOME: '/real/.codex',
    CLAUDE_CONFIG_DIR: '/real/.claude', GEMINI_CLI_HOME: '/real', ANTHROPIC_AUTH_TOKEN: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'x', OPENAI_API_KEY: 'x',
  };
  for (const host of HOSTS) {
    const env = isolatedEnvironment(host, '/scratch/home', inherited);
    for (const [key, value] of Object.entries(env)) assert.ok(!value.includes('/real'), `${host}: ${key} leaks the real home`);
    for (const key of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME']) assert.ok(env[key].startsWith('/scratch/home'), `${host}: ${key}`);
    assert.deepEqual(Object.keys(env).filter(key => /TOKEN|KEY|SECRET|OAUTH/u.test(key)), [], host);
  }
  assert.ok(isolatedEnvironment('codex', '/h').CODEX_HOME.startsWith('/h'));
  assert.ok(isolatedEnvironment('claude', '/h').CLAUDE_CONFIG_DIR.startsWith('/h'));
  assert.ok(isolatedEnvironment('gemini', '/h').GEMINI_CLI_HOME.startsWith('/h'));
  assert.equal(isolatedEnvironment('claude', '/h').CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, '1');
});

test('more listing shapes: similar names, ANSI colour, launch arguments with a separator, other Codex servers, Rejected and Blocked', () => {
  assert.equal(listingStatus('claude', 'spectorque-dev: node x - ✔ Connected'), 'absent', 'another server whose name starts the same');
  assert.equal(listingStatus('claude', 'spectorque2: node x - ✔ Connected'), 'absent');
  assert.equal(listingStatus('claude', 'spectorque: node x --note "a - b" - ✘ Failed to connect'), 'failed', 'the status follows the last separator');
  assert.equal(listingStatus('claude', '\u001b[32mspectorque\u001b[0m: node x - \u001b[32m✔ Connected\u001b[0m'), 'connected', 'colour codes');
  assert.equal(listingStatus('claude', 'a.b: x - ✔ Connected', 'a.b'), 'connected', 'a name with a regular-expression character');
  assert.equal(listingStatus('claude', 'axb: x - ✔ Connected', 'a.b'), 'absent');
  assert.equal(listingStatus('claude', '  spectorque: node x - ✘ Rejected (see disabledMcpjsonServers)'), 'disabled', 'an indented line');
  assert.equal(listingStatus('claude', 'spectorque: node x - ✘ Blocked by enterprise managed policy'), 'disabled');
  assert.equal(listingStatus('codex', JSON.stringify([{ name: 'other', enabled: true }], null, 2)), 'absent');
});

test('the qualifiers refuse a misspelt flag, a flag without its value and a stray argument before doing any work', () => {
  const routes = (...args: string[]) => script('qualify-mcp-routes.mjs', ...args);
  assert.notEqual(routes('claude', '/nowhere/claude', '--expect-version').status, 0, 'a version pin without a value must not be dropped');
  assert.match(routes('claude', '/nowhere/claude', '--expect-version').stderr, /argument missing|value|expect-version/iu);
  assert.notEqual(routes('claude', '/nowhere/claude', '--exect-version', '2.1.311').status, 0);
  assert.notEqual(routes('claude', '/nowhere/claude', 'extra').status, 0);
  assert.notEqual(routes('cursor', '/nowhere/cursor').status, 0);
  const vscode = (...args: string[]) => script('test-vscode.mjs', ...args);
  assert.match(vscode('--bogus').stderr, /Unknown argument/);
  assert.match(vscode('en').stderr, /Unknown argument/, 'a stray positional is not the language');
  assert.match(vscode('--locale', 'fr').stderr, /--locale must be/);
  assert.notEqual(vscode('--locale').status, 0);
  assert.match(vscode('--locale=es', '--restricted').stderr, /VSCODE_EXECUTABLE|Set VSCODE/u, 'valid arguments get past parsing');
  assert.match(script('download-vscode.mjs', '1.149.0', '--codec').stderr, /Unknown argument/);
});
