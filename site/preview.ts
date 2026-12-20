import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { basePath, languagePath, outputDirectory } from './config.js';

const { values } = parseArgs({
  options: { host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '3000' } },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Provide a port from 1 to 65535.');

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const root = await realpath(outputDirectory);
await stat(resolve(root, 'index.html'));

function isWithinOutput(file: string) {
  const path = relative(root, file);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const route = [basePath, languagePath.es].find(path => url.pathname === path.slice(0, -1));
    if (url.pathname === '/' || route) {
      response.writeHead(308, { Location: (route ?? basePath) + url.search }).end();
      return;
    }
    if (!url.pathname.startsWith(basePath)) {
      response.writeHead(404).end();
      return;
    }
    const pathname = decodeURIComponent(url.pathname.slice(basePath.length));
    const candidate = resolve(root, pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    if (!isWithinOutput(candidate)) {
      response.writeHead(404).end();
      return;
    }
    const file = await realpath(candidate);
    const type = mime[extname(file)];
    if (!type || !isWithinOutput(file) || !(await stat(file)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    const bytes = await readFile(file);
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }).end(request.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const status = error instanceof URIError || error instanceof TypeError ? 400 :
      code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR' ? 404 : 500;
    response.writeHead(status).end();
  }
});
server.listen(port, values.host, () => {
  console.log('SpecTorque Pages at http://' + values.host + ':' + port + basePath);
});
