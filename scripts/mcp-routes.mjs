// Documented MCP and skills routes of the terminal hosts, as data, so the qualifier and its tests
// share one definition. Every command here only edits the host's own configuration or lists it;
// none starts a model turn. The routes come from each host's current documentation (docs/editor-matrix.md).

export const HOSTS = ['claude', 'codex', 'gemini', 'opencode'];
export const SERVER_NAME = 'spectorque';
/** The seven read-only tools the stdio server must offer. */
export const TOOLS = ['analyze_specs', 'create_specs', 'discover_specs', 'export_report', 'propose_refinement', 'refinement_context', 'verify_changes'];

/**
 * The documented add and list commands of a host for one stdio server.
 * `scope` is `user` (the host's own configuration home) or `project` (a file in the work tree).
 */
export function routeFor(host, server, scope = 'user') {
  const launch = [server.command, ...server.args];
  switch (host) {
    case 'claude':
      // https://code.claude.com/docs/en/mcp: `local` is the default scope and lives in ~/.claude.json;
      // `project` writes .mcp.json, which waits for an interactive approval.
      return { add: ['mcp', 'add', '--scope', scope === 'project' ? 'project' : 'local', SERVER_NAME, '--', ...launch], list: ['mcp', 'list'], file: scope === 'project' ? '.mcp.json' : null };
    case 'codex':
      // https://learn.chatgpt.com/docs/extend/mcp?surface=cli: `codex mcp add` writes $CODEX_HOME/config.toml.
      return { add: ['mcp', 'add', SERVER_NAME, '--', ...launch], list: ['mcp', 'list', '--json'], file: null };
    case 'gemini':
      // https://geminicli.com/docs/tools/mcp-server/: --scope user writes ~/.gemini/settings.json, project writes .gemini/settings.json.
      return { add: ['mcp', 'add', '--scope', scope, SERVER_NAME, ...launch], list: ['mcp', 'list'], file: scope === 'project' ? '.gemini/settings.json' : null };
    case 'opencode':
      // https://opencode.ai/docs/mcp-servers/: the project opencode.json (or --global).
      return { add: ['mcp', 'add', ...(scope === 'user' ? ['--global'] : []), SERVER_NAME, '--', ...launch], list: ['mcp', 'list'], file: scope === 'project' ? 'opencode.json' : null };
    default: throw new Error(`Unknown host: ${host}`);
  }
}

/** The environment a host needs to stay inside a scratch home, keyed by the host. No credentials are carried over. */
export function isolatedEnvironment(host, home, inherited = process.env) {
  const env = { HOME: home, USERPROFILE: home, CI: '1', NO_COLOR: '1' };
  for (const key of ['PATH', 'Path', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'LANG', 'LC_ALL']) if (inherited[key] !== undefined) env[key] = inherited[key];
  Object.assign(env, { XDG_CONFIG_HOME: `${home}/.config`, XDG_DATA_HOME: `${home}/.local/share`, XDG_CACHE_HOME: `${home}/.cache`, XDG_STATE_HOME: `${home}/.local/state` });
  if (host === 'codex') env.CODEX_HOME = `${home}/.codex`;
  if (host === 'claude') Object.assign(env, { CLAUDE_CONFIG_DIR: `${home}/.claude`, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' });
  if (host === 'gemini') env.GEMINI_CLI_HOME = home;
  return env;
}

/**
 * What a host's `mcp list` output says about the server. Statuses: `connected`, `pending-approval`,
 * `disabled`, `failed`, `configured` (listed without a connection check, Codex) and `absent`.
 */
export function listingStatus(host, output, name = SERVER_NAME) {
  const text = output.replace(/\u001b\[[0-9;]*m/g, '');
  if (host === 'codex') {
    // `codex mcp list --json` is an array of configured servers; it reports configuration, not a connection.
    // Codex prints warnings (for example about PATH aliases under a temporary directory) around the JSON.
    let entries;
    // The pretty-printed array opens and closes at the start of a line; nested arrays are indented.
    try { entries = JSON.parse(text.match(/^\[[\s\S]*?^\]/mu)?.[0] ?? '[]'); } catch { return 'absent'; }
    const entry = Array.isArray(entries) ? entries.find(e => e.name === name) : undefined;
    return !entry ? 'absent' : entry.enabled === false ? 'disabled' : 'configured';
  }
  const line = text.split('\n').find(l => new RegExp(`^\\W*${name}(?::|\\s)`, 'u').test(l.trim()));
  if (!line) return 'absent';
  if (/pending approval/i.test(line)) return 'pending-approval';
  if (/disabled|rejected|blocked/i.test(line)) return 'disabled';
  if (/needs authentication|failed|disconnected|✘|✗/iu.test(line)) return 'failed';
  if (/connected/i.test(line)) return 'connected';
  return 'failed';
}

/** Skill names printed by `gemini skills list`. */
export function geminiSkills(output) {
  return [...output.replace(/\u001b\[[0-9;]*m/g, '').matchAll(/^(\S+) \[(Enabled|Disabled)\]/gmu)].filter(m => m[2] === 'Enabled').map(m => m[1]).sort();
}
