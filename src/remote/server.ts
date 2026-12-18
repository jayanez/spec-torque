// The hosted MCP server as a web-standard handler: `(Request, env?) => Promise<Response>`. Cloudflare Workers, Node and any other fetch-style
// host run the same code. Stateless per request (createMcpHandler builds a fresh server each time) and read-only. It reads documents from the
// request body only: no src/node, no outbound calls, no storage, and nothing about a call is logged.
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createRemoteServer } from './tools.js';

/** The largest request body the hosted server reads. Bigger document sets belong to the local installation. */
export const MAX_BODY_BYTES = 32 * 1024;
const MCP_PATH = '/mcp';
const CHALLENGE_PATH = '/.well-known/openai-apps-challenge';

/** Worker bindings (variables and secrets). All optional. */
export interface RemoteEnv {
  /** The domain-verification token OpenAI gives the publisher; served at CHALLENGE_PATH. */
  OPENAI_APPS_CHALLENGE?: string;
  /** When set, the only hostname the server answers to (no port), for example `spectorque.example.workers.dev`. */
  SPECTORQUE_HOSTNAME?: string;
}

const limitMessage = `The request is larger than the ${MAX_BODY_BYTES / 1024} KB limit of the hosted SpecTorque server (${MAX_BODY_BYTES} bytes). Send fewer or shorter documents, or install SpecTorque locally (https://github.com/jayanez/spec-torque) to analyze larger sets.`;

function refuse(status: number, code: number, message: string): Response {
  return Response.json({ jsonrpc: '2.0', error: { code, message }, id: null }, { status });
}

/** The request body as bytes, or null when it exceeds `limit`; a declared length is checked first and a stream is cut off at the limit. */
async function boundedBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

const LISTEN = 'subscriptions/listen';
const methodOf = (message: unknown) => (message && typeof message === 'object' ? (message as { method?: unknown }).method : undefined);
const idOf = (message: unknown) => (message && typeof message === 'object' ? (message as { id?: unknown }).id : undefined);

/** The answer to a body that asks for `subscriptions/listen` (JSON-RPC method or `Mcp-Method` header), or undefined when it does not. The hosted server is stateless and has nothing to subscribe to. A batch holding one is refused whole, with one error per request that has an id. */
function listenRefusal(headers: Headers, body: Uint8Array): Response | undefined {
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(body)); } catch { parsed = undefined; }
  const listenError = (id: unknown) => ({ jsonrpc: '2.0', error: { code: -32601, message: 'subscriptions/listen is not supported: the hosted server is stateless and keeps no streams.' }, id });
  if (Array.isArray(parsed)) {
    if (!parsed.some(message => methodOf(message) === LISTEN)) return undefined;
    const errors = parsed.filter(message => idOf(message) !== undefined).map(message => methodOf(message) === LISTEN ? listenError(idOf(message))
      : { jsonrpc: '2.0', error: { code: -32600, message: `Batch refused: it contains ${LISTEN}, which this server does not support` }, id: idOf(message) });
    return errors.length ? Response.json(errors, { status: 200 }) : new Response(null, { status: 202 });
  }
  if (methodOf(parsed) === LISTEN) return Response.json(listenError(idOf(parsed) ?? null), { status: 200 });
  return headers.get('mcp-method')?.trim() === LISTEN ? Response.json(listenError(null), { status: 200 }) : undefined;
}

const hostnameOf = (host: string) => host.toLowerCase().replace(/:\d+$/u, '');

/** Origin and Host checks, run before the handler (the SDK does neither). A refusal, or null when the request may go on. Server-to-server callers (ChatGPT) send no Origin; browsers cannot complete a call here anyway (no CORS, OPTIONS is refused), so any Origin is refused. */
function checkOriginAndHost(request: Request, env: RemoteEnv): Response | null {
  const expected = env.SPECTORQUE_HOSTNAME?.trim();
  if (expected && hostnameOf(request.headers.get('host') ?? new URL(request.url).host) !== hostnameOf(expected)) return refuse(403, -32000, 'Forbidden: unexpected Host.');
  return request.headers.has('origin') ? refuse(403, -32000, 'Forbidden: requests from web browsers are not accepted.') : null;
}

/** The hosted server's `fetch`. `serve` is the SDK handler (stateless, one fresh server per request). */
export function createRemoteHandler(): (request: Request, env?: RemoteEnv) => Promise<Response> {
  // Destructured and renamed: this module only serves requests, and the privacy-surface rule treats any call of the global request function as outbound.
  // maxRequestBodySize and maxSubscriptions: 0 are defence in depth behind the body and subscriptions/listen checks above and below.
  const { fetch: serve } = createMcpHandler(createRemoteServer, { maxRequestBodySize: MAX_BODY_BYTES, maxSubscriptions: 0 });
  return async (request, env = {}) => {
    const url = new URL(request.url);
    const blocked = checkOriginAndHost(request, env);
    if (blocked) return blocked;
    if (url.pathname === CHALLENGE_PATH) {
      const token = env.OPENAI_APPS_CHALLENGE?.trim();
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed.', { status: 405, headers: { allow: 'GET, HEAD' } });
      return token ? new Response(request.method === 'HEAD' ? null : token, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }) : new Response('Not found.', { status: 404 });
    }
    if (url.pathname !== MCP_PATH) return new Response('Not found.', { status: 404 });
    if (request.method !== 'POST') return serve(request); // The SDK answers GET and DELETE (no sessions here) with its own 405.
    const body = await boundedBody(request, MAX_BODY_BYTES);
    if (!body) return refuse(413, -32000, limitMessage);
    const refused = listenRefusal(request.headers, body);
    if (refused) return refused;
    // The consumed body is handed over again as bytes; headers, URL and abort signal are the caller's.
    return serve(new Request(request.url, { method: 'POST', headers: request.headers, body, signal: request.signal }));
  };
}
