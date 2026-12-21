import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { controlledConnection } from '../scripts/qualify-opencode-proxy.mjs';

/** Sends one raw HTTP/1.1 request, so a target Node's client would refuse to build reaches the proxy as written. */
function raw(port: number, target: string, method = 'GET'): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(`${method} ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`));
    let text = '';
    socket.setEncoding('utf8').on('data', chunk => { text += chunk; }).on('error', fail).on('close', () => {
      const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1]);
      done({ status, body: text.split('\r\n\r\n').slice(1).join('\r\n\r\n') });
    });
  });
}

async function withProxy(run: (proxy: Awaited<ReturnType<typeof controlledConnection>>, port: number, seen: string[]) => Promise<void>) {
  const seen: string[] = [];
  const backend = createServer((req, res) => { seen.push(req.url ?? ''); res.end('backend'); }); // the forwarded path is recorded in `seen`, never echoed
  await new Promise<void>(done => backend.listen(0, '127.0.0.1', done));
  const proxy = await controlledConnection('http://127.0.0.1:' + (backend.address() as { port: number }).port);
  try { await run(proxy, Number(new URL(proxy.url).port), seen); }
  finally { await proxy.stop(); backend.closeAllConnections(); await new Promise(done => backend.close(done)); }
}

test('an origin-form path and query reach the backend unchanged', () => withProxy(async (_proxy, port, seen) => {
  const reply = await raw(port, '/api/session/abc?x=1');
  assert.equal(reply.status, 200);
  assert.equal(reply.body, 'backend');
  assert.deepEqual(seen, ['/api/session/abc?x=1']);
}));

test('a target that is not a plain origin-form path is refused and never reaches the backend', () => withProxy(async (proxy, port, seen) => {
  for (const target of ['//evil.example/x', 'http://evil.example/x', '*']) assert.equal((await raw(port, target, target === '*' ? 'OPTIONS' : 'GET')).status, 400, target);
  assert.deepEqual(seen, []);
  assert.equal((await raw(port, '/still-alive')).status, 200); // the proxy survived the malformed targets
  assert.ok(proxy.url);
}));

test('a held session request is answered 503 when released as unavailable', () => withProxy(async (proxy, port, seen) => {
  const held = proxy.hold('s1');
  const reply = raw(port, '/api/session/s1');
  await held.arrived;
  held.complete(false);
  const answer = await reply;
  assert.equal(answer.status, 503);
  assert.deepEqual(seen, []);
}));

test('a held session request is forwarded to the backend once released to proceed', () => withProxy(async (proxy, port, seen) => {
  const held = proxy.hold('s2');
  const reply = raw(port, '/api/session/s2');
  await held.arrived;
  assert.deepEqual(seen, []); // nothing reached the backend while held
  held.complete(true);
  const answer = await reply;
  assert.equal(answer.status, 200);
  assert.equal(answer.body, 'backend');
  assert.deepEqual(seen, ['/api/session/s2']);
}));
