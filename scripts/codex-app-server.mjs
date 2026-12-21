// Shared by the opt-in Codex qualifiers (qualify-codex.mjs, qualify-codex-install.mjs): the app-server over stdio,
// path comparison that tolerates Windows spellings, and the loopback model-provider trap.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';

/** A path in one comparable spelling. Codex may report a Windows path as \\?\C:\..., with other separators or case. */
export function canonical(path) {
  let plain = path.replace(/^\\\\\?\\/, '').replaceAll('\\', '/');
  // A linear trim of trailing "/": the regex form took quadratic time on a long run of them.
  while (plain.endsWith('/')) plain = plain.slice(0, -1);
  // Case is folded on Windows only; other file systems are case-sensitive.
  return process.platform === 'win32' ? plain.toLowerCase() : plain;
}
export const within = (path, directory) => canonical(path).startsWith(canonical(directory) + '/');

/** A loopback server standing in for the model provider: it answers 503 and counts every request. */
export async function startProviderTrap() {
  let requests = 0;
  const server = createServer((req, res) => { requests++; res.writeHead(503); res.end(); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    count: () => requests,
    close: () => new Promise(done => server.close(done)),
  };
}

/** The config.toml text that points Codex at the trap and turns analytics and feedback off. */
export const offlineProviderConfig = url => `model_provider = "offline"\nmodel = "offline"\n[model_providers.offline]\nname = "Offline qualification"\nbase_url = ${JSON.stringify(url)}\nwire_api = "responses"\n[analytics]\nenabled = false\n[feedback]\nenabled = false\n`;

/** Starts `codex app-server --stdio` and initializes it. Interactive requests from the server are declined. */
export async function startAppServer({ executable, cwd, env, timeout = 30_000 }) {
  const child = spawn(executable, ['app-server', '--stdio'], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map();
  let sequence = 0;
  const exited = new Promise(done => child.once('exit', done));
  const rejectPending = error => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); } pending.clear(); };
  child.on('error', rejectPending);
  child.on('exit', () => rejectPending(new Error('Codex app-server exited.')));
  child.stderr.on('data', () => {});
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    const message = JSON.parse(line), p = pending.get(message.id);
    if (p) { clearTimeout(p.timer); pending.delete(message.id); message.error ? p.reject(new Error(JSON.stringify(message.error))) : p.resolve(message.result); }
    else if (message.id !== undefined) child.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: 'Interactive requests are disabled in qualification.' } }) + '\n');
  });
  const request = (method, params) => new Promise((resolveRequest, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Codex timed out: ${method}`)); }, timeout);
    pending.set(id, { resolve: resolveRequest, reject, timer });
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
  const initialized = await request('initialize', { clientInfo: { name: 'spectorque_qualification', version: '0.1.0' }, capabilities: { experimentalApi: true } });
  child.stdin.write(JSON.stringify({ method: 'initialized', params: {} }) + '\n');
  return {
    initialized,
    request,
    async stop() {
      lines.close(); rejectPending(new Error('Qualification complete.')); child.kill();
      await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error('Codex app-server did not exit.')), 10_000))]);
    },
  };
}
