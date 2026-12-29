import { createServer, request as httpRequest } from 'node:http';

/**
 * A local proxy in front of the private OpenCode service, so the walkthrough can hold one session request.
 * Host and port come only from `url`; a client controls the path alone, and only in origin-form.
 */
export async function controlledConnection(url) {
  let intercept;
  const backend = new URL(url);
  const server = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url.split('?')[0] === intercept?.path) {
      const action = intercept;
      intercept = undefined;
      action.arrived();
      if (!await action.release) {
        res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"Qualification service unavailable"}');
        return;
      }
    }
    // Host and port come only from the private service address; the client controls the path alone, and only in origin-form.
    if (!req.url.startsWith('/') || req.url.startsWith('//')) {
      res.writeHead(400).end();
      return;
    }
    const remote = httpRequest({ hostname: backend.hostname, port: backend.port, path: req.url, method: req.method, headers: req.headers }, incoming => {
      res.writeHead(incoming.statusCode, incoming.headers);
      incoming.pipe(res);
    });
    remote.on('error', () => res.destroy());
    res.on('close', () => remote.destroy());
    req.pipe(remote);
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    hold(sessionID) {
      let complete;
      const release = new Promise(done => { complete = done; });
      const arrived = new Promise(done => { intercept = { path: '/api/session/' + sessionID, arrived: done, release }; });
      return { arrived, complete };
    },
    async stop() {
      server.closeAllConnections();
      await new Promise(done => server.close(done));
    },
  };
}
