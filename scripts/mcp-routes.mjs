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

const plain = text => text.replace(/\u001b\[[0-9;]*m/g, '');

/**
 * What a host's `mcp list` output says about the server. Statuses: `connected`, `pending-approval`,
 * `disabled`, `failed`, `configured` (listed without a connection check, Codex), `absent` (not listed)
 * and `unknown` (listed with a status this parser does not recognise; a qualifier must not accept it).
 */
export function listingStatus(host, output, name = SERVER_NAME) {
  const text = plain(output);
  if (host === 'codex') {
    // `codex mcp list --json` is an array of configured servers; it reports configuration, not a connection.
    // Codex prints warnings (for example about PATH aliases under a temporary directory) around the JSON.
    let entries = [];
    // The array is pretty-printed (a line holding only `[` up to a line holding only `]`) or on one line;
    // a log line that merely starts with `[` is not mistaken for it, and nested arrays are indented.
    const rows = text.split('\n').map(row => row.replace(/\r$/u, ''));
    for (let from = 0; from < rows.length; from++) {
      const to = rows[from] === '[' ? rows.indexOf(']', from) : -1;
      const candidate = to > from ? rows.slice(from, to + 1).join('\n') : rows[from].startsWith('[{') || rows[from] === '[]' ? rows[from] : '';
      try { const parsed = candidate ? JSON.parse(candidate) : undefined; if (Array.isArray(parsed)) { entries = parsed; break; } } catch { /* not the array */ }
    }
    const entry = Array.isArray(entries) ? entries.find(e => e.name === name) : undefined;
    return !entry ? 'absent' : entry.enabled === false ? 'disabled' : 'configured';
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const opening = new RegExp(`^[^\\p{L}\\p{N}]*${escaped}(?::|\\s{2}|$)`, 'u');
  const line = text.split('\n').map(l => l.trim()).find(l => opening.test(l));
  if (!line) return 'absent';
  // `name: command - status` (Claude Code, Gemini CLI) or `mark name  status` (OpenCode). Only the
  // status text is read: a path such as /opt/failed/node in the launch command must not decide it.
  const status = (line.includes(' - ') ? line.slice(line.lastIndexOf(' - ') + 3) : line.replace(opening, '')).toLowerCase();
  if (/pending approval/u.test(status)) return 'pending-approval';
  if (/\b(?:disabled|rejected|blocked)\b/u.test(status)) return 'disabled';
  if (/\bnot connected\b|disconnected|needs[ _-]auth|failed|timed? ?out|error|✘|✗/u.test(status)) return 'failed';
  if (/\bconnected\b/u.test(status)) return 'connected';
  return 'unknown';
}

/** Skill names printed by `gemini skills list`. */
export function geminiSkills(output) {
  return [...plain(output).matchAll(/^(\S+) \[(Enabled|Disabled)\]/gmu)].filter(m => m[2] === 'Enabled').map(m => m[1]).sort();
}
