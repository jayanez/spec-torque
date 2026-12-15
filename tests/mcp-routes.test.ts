import test from 'node:test';
import assert from 'node:assert/strict';
import { geminiSkills, HOSTS, isolatedEnvironment, listingStatus, routeFor, SERVER_NAME, TOOLS } from '../scripts/mcp-routes.mjs';

// Listings are the real outputs recorded on 2026-12-08 (Claude Code 2.1.311, Codex 0.170.0,
// Gemini CLI 0.72.1, OpenCode 2.1.4) with the server path shortened.
const server = { command: '/usr/bin/node', args: ['/x/dist/cli.js', 'mcp'] };

test('each host has a documented stdio add command that carries the exact server command', () => {
  for (const host of HOSTS) {
    for (const scope of ['user', 'project'] as const) {
      const { add } = routeFor(host, server, scope);
      assert.equal(add.slice(-3).join(' '), server.command + ' /x/dist/cli.js mcp', `${host}/${scope}`);
      assert.ok(add.includes(SERVER_NAME));
    }
  }
  assert.deepEqual(routeFor('claude', server, 'user').add.slice(0, 5), ['mcp', 'add', '--scope', 'local', SERVER_NAME]);
  assert.deepEqual(routeFor('claude', server, 'project').add.slice(0, 5), ['mcp', 'add', '--scope', 'project', SERVER_NAME]);
  assert.deepEqual(routeFor('gemini', server, 'user').add.slice(0, 5), ['mcp', 'add', '--scope', 'user', SERVER_NAME]);
  assert.equal(routeFor('codex', server).add.includes('--'), true, 'Codex separates the launcher with --');
  assert.throws(() => routeFor('cursor' as never, server), /Unknown host/);
});

test('listing status separates a connection from a pending approval, a disabled server and a failure', () => {
  const claude = (tail: string) => `Checking MCP server health…\n\nspectorque: /usr/bin/node /x/dist/cli.js mcp - ${tail}`;
  assert.equal(listingStatus('claude', claude('✔ Connected')), 'connected');
  assert.equal(listingStatus('claude', claude('⏸ Pending approval (run `claude` to approve)')), 'pending-approval');
  assert.equal(listingStatus('claude', claude('✘ Failed to connect')), 'failed');
  assert.equal(listingStatus('claude', claude('! Needs authentication')), 'failed');
  assert.equal(listingStatus('claude', 'Checking MCP server health…\n\nother: node x - ✔ Connected'), 'absent');

  const gemini = (mark: string, tail: string) => `Configured MCP servers:\n\n${mark} spectorque: /usr/bin/node /x/dist/cli.js mcp (stdio) - ${tail}`;
  assert.equal(listingStatus('gemini', gemini('✓', 'Connected')), 'connected');
  assert.equal(listingStatus('gemini', gemini('○', 'Disabled')), 'disabled');
  assert.equal(listingStatus('gemini', gemini('✗', 'Disconnected')), 'failed', 'Disconnected must not read as Connected');

  assert.equal(listingStatus('claude', claude('Not connected')), 'failed', 'a negated status must not read as connected');
  assert.equal(listingStatus('claude', claude('⏱ Timed out')), 'failed');
  assert.equal(listingStatus('claude', claude('something new')), 'unknown', 'an unrecognised status is never accepted as connected');
  assert.equal(listingStatus('claude', 'spectorque: /opt/disabled/failed/node /x/cli.js mcp - ✔ Connected'), 'connected', 'words in the launch path do not decide the status');
  assert.equal(listingStatus('claude', 'spectorque: /home/connected/node /x/cli.js mcp - ✘ Failed to connect'), 'failed', 'nor does the word connected in the path');
  assert.equal(listingStatus('claude', 'spectorque is not configured. Connected servers: none'), 'absent', 'prose is not a listing line');
  assert.equal(listingStatus('opencode', '✓ spectorque  connected'), 'connected');
  assert.equal(listingStatus('opencode', '✗ spectorque  failed'), 'failed');
  assert.equal(listingStatus('opencode', 'No MCP servers configured'), 'absent');

  const entry = (extra: object) => JSON.stringify([{ name: 'spectorque', enabled: true, transport: { type: 'stdio', args: ['/x/dist/cli.js', 'mcp'] }, ...extra }], null, 2);
  assert.equal(listingStatus('codex', entry({})), 'configured', 'Codex lists configuration, not a connection');
  assert.equal(listingStatus('codex', entry({ enabled: false })), 'disabled');
  assert.equal(listingStatus('codex', 'WARNING: proceeding, even though we could not create PATH aliases: Refusing to create helper binaries under temporary dir "/tmp"\n' + entry({})), 'configured', 'a warning before the JSON');
  assert.equal(listingStatus('codex', entry({}) + '\nWARNING: [x] trailing'), 'configured', 'a warning after the JSON');
  assert.equal(listingStatus('codex', '[2026-12-09T10:00:00Z WARN codex] could not create PATH aliases\n' + entry({})), 'configured', 'a log line that starts with a bracket');
  assert.equal(listingStatus('codex', JSON.stringify([{ name: 'spectorque', enabled: true }])), 'configured', 'compact output');
  assert.equal(listingStatus('codex', '[]'), 'absent');
  assert.equal(listingStatus('codex', 'Error: failed to resolve CODEX_HOME'), 'absent');
});

test('Gemini skills are read from the host listing and disabled ones are left out', () => {
  const output = 'MCP context refresh complete.\nDiscovered Agent Skills:\n\nspec-review [Enabled]\n  Description: x\n\nspec-author [Enabled]\n  Description: y\n\nold [Disabled]\n';
  assert.deepEqual(geminiSkills(output), ['spec-author', 'spec-review']);
});

test('the scratch environment stays inside its home and carries no credential', () => {
  const inherited = { PATH: '/bin', OPENAI_API_KEY: 'secret', ANTHROPIC_API_KEY: 'secret', GEMINI_API_KEY: 'secret', GITHUB_TOKEN: 'secret', HOME: '/real' };
  for (const host of HOSTS) {
    const env = isolatedEnvironment(host, '/scratch/home', inherited);
    assert.equal(env.HOME, '/scratch/home');
    assert.equal(env.PATH, '/bin');
    assert.deepEqual(Object.keys(env).filter(key => /KEY|TOKEN|SECRET/u.test(key)), [], host);
  }
  assert.equal(isolatedEnvironment('codex', '/h').CODEX_HOME, '/h/.codex');
  assert.equal(isolatedEnvironment('claude', '/h').CLAUDE_CONFIG_DIR, '/h/.claude');
  assert.equal(isolatedEnvironment('gemini', '/h').GEMINI_CLI_HOME, '/h');
});

test('the server contract lists the eight read-only tools', () => {
  assert.equal(TOOLS.length, 8);
  assert.deepEqual([...TOOLS].sort(), TOOLS);
});
