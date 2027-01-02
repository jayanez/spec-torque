import { LifecycleWaitError, type ProviderRefusal, type ProviderRequest } from '../core/lifecycle-provider.js';
import { RETRY_AFTER_LIMIT_SECONDS, RETRY_TOTAL_SECONDS, RETRY_WAIT_SECONDS } from '../core/limits.js';
import { boundedJson } from './http.js';

/** The largest answer that a provider read accepts. */
export const RESPONSE_LIMIT = 4_000_000;

/** How many times a read that a provider refused is repeated. */
const RETRIES = 3;

/** When the next request may leave. A session keeps it from one operation to the next. */
export interface Hold { until: number }
interface Pace { hold: Hold; waited: number; signal?: AbortSignal; deadline?: number }
const paces = new WeakMap<typeof fetch, Pace>();
const holds = new WeakMap<typeof fetch, Hold>();

/**
 * The fetcher of one operation: its requests share one total wait. `signal` cancels a wait, and no wait ends after
 * `deadline`. A fetcher that already belongs to an operation is returned as it is. Without a `hold` of the caller, the
 * one remembered for this fetcher is used, so a later operation still observes the delay.
 */
export function paced(fetcher: typeof fetch, options: { hold?: Hold; signal?: AbortSignal; deadline?: number } = {}): typeof fetch {
  if (paces.has(fetcher)) return fetcher;
  const hold = options.hold ?? holds.get(fetcher) ?? { until: 0 };
  holds.set(fetcher, hold);
  const operation: typeof fetch = (input, init) => fetcher(input, init);
  paces.set(operation, { hold, waited: 0, signal: options.signal, deadline: options.deadline });
  return operation;
}

/** Gives the next operation of this fetcher its own total wait. The delay a provider asked for stays. */
export function renewWait(fetcher: typeof fetch) {
  const pace = paces.get(fetcher);
  if (pace) pace.waited = 0;
}

/** Retry-After as seconds or as an HTTP date, in milliseconds from now. Any other value says nothing. */
function retryAfter(value: string | null) {
  if (value === null) return undefined;
  const bounded = (milliseconds: number) => Math.min(milliseconds, RETRY_AFTER_LIMIT_SECONDS * 1000);
  if (/^\d+$/.test(value)) return bounded(Number(value) * 1000);
  const date = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*, .* GMT$/.test(value) ? Date.parse(value) : NaN;
  return Number.isNaN(date) ? undefined : bounded(Math.max(0, date - Date.now()));
}

const allowed = (pace: Pace, milliseconds: number) => milliseconds <= RETRY_WAIT_SECONDS * 1000 &&
  pace.waited + milliseconds <= RETRY_TOTAL_SECONDS * 1000 &&
  (pace.deadline === undefined || Date.now() + milliseconds < pace.deadline);

/** Waits out what the provider asked for before the next request, or stops if that is more than the operation may spend. */
async function waitOut(pace: Pace) {
  const { until } = pace.hold;
  const milliseconds = until - Date.now();
  if (milliseconds <= 0) return;
  if (!allowed(pace, milliseconds)) throw new LifecycleWaitError(milliseconds);
  pace.waited += milliseconds;
  await new Promise<void>((resolve, reject) => {
    pace.signal?.throwIfAborted();
    const cancel = () => { clearTimeout(timer); reject(pace.signal?.reason); };
    const timer = setTimeout(() => { pace.signal?.removeEventListener('abort', cancel); resolve(); }, milliseconds);
    pace.signal?.addEventListener('abort', cancel, { once: true });
  });
  if (pace.hold.until === until) pace.hold.until = 0;
}

/**
 * Every request to a Lifecycle provider leaves from here: a redirect is never followed, and no request lasts over 15 seconds.
 *
 * Retry-After is observed. A read refused with 429 or 503 is repeated after the wait. An answered request is never
 * repeated: the wait delays the next one. GET and POST only read here (every POST is a query), and PATCH is the one
 * write, which is never repeated.
 */
export async function send(fetcher: typeof fetch, url: string, init: RequestInit) {
  const pace = paces.get(fetcher) ?? { hold: { until: 0 }, waited: 0 };
  const reads = !init.method || init.method === 'GET' || init.method === 'POST';
  for (let retries = 0; ; retries++) {
    await waitOut(pace);
    const response = await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    // GitHub refuses a secondary rate limit with a 403. It is reported as a limit, and not repeated.
    const refused = response.status === 429 || response.status === 503;
    const wait = response.ok || refused || response.status === 403 ? retryAfter(response.headers.get('retry-after')) : undefined;
    if (wait === undefined) return response;
    pace.hold.until = Math.max(pace.hold.until, Date.now() + wait);
    if (response.ok || !reads) return response;
    if (!allowed(pace, wait)) {
      await response.body?.cancel();
      throw new LifecycleWaitError(wait);
    }
    if (!refused || retries >= RETRIES) return response;
    await response.body?.cancel();
  }
}

/** The largest error answer that is read for its type. */
const ERROR_LIMIT = 64_000;

async function errorType(response: Response) {
  const body = await boundedJson<{ typeKey?: unknown } | null>(response, ERROR_LIMIT).catch(() => null);
  const typeKey = body?.typeKey;
  return typeof typeKey === 'string' && /^[A-Za-z]{1,100}$/.test(typeKey) ? typeKey : undefined;
}

/** A redirect or a 203 is how a provider answers a credential it no longer accepts: a sign-in page, never data. */
export const isSignIn = (init: RequestInit | undefined, response: Response) => new Headers(init?.headers).has('Authorization')
  && (response.status === 203 || (response.status >= 300 && response.status < 400));

/** Whether an output, as JSON, holds the credential: the token, the start of a long one or the Basic header of it.
 *  `user` is what a Basic header names before the token. A provider may reflect what it was sent. */
export function reflectsCredential(serialized: string, secret: string, user = '') {
  const basic = Buffer.from(user + ':' + secret).toString('base64');
  const escapedSecret = JSON.stringify(secret).slice(1, -1);
  const escapedEvidence = JSON.stringify(escapedSecret).slice(1, -1);
  // The start of a long credential counts too: a provider may reflect it cut short.
  // A JWT starts with its public header and with claims that other tokens share, so the middle of its claims stands for it.
  const claims = secret.startsWith('eyJ') ? secret.split('.')[1] ?? '' : undefined;
  const sample = claims === undefined ? secret.slice(0, 24) : claims.slice(Math.floor(claims.length / 2)).slice(0, 24);
  const head = secret.length > 24 && sample.length === 24 ? JSON.stringify(sample).slice(1, -1) : undefined;
  const start = head ? [head, JSON.stringify(head).slice(1, -1)] : [];
  return [escapedSecret, escapedEvidence, basic, ...start].some(candidate => serialized.includes(candidate));
}

/** JSON requests with a credential, as Azure DevOps and Jira take them. */
export function transport(authorization: string, fetcher: typeof fetch): ProviderRequest {
  return async (url: string, body?: object, patch = false): Promise<unknown> => {
    let response: Response;
    try {
      response = await send(fetcher, url, {
        method: patch ? 'PATCH' : body ? 'POST' : 'GET',
        headers: {
          Authorization: authorization, Accept: 'application/json',
          ...(body ? { 'Content-Type': patch ? 'application/json-patch+json' : 'application/json' } : {}),
        },
        body: body && JSON.stringify(body),
      });
    } catch (error) {
      if (error instanceof LifecycleWaitError) throw error;
      throw new Error('Lifecycle provider request failed.');
    }
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      const refusal: ProviderRefusal | undefined = response.status === 400 ? { refusal: { typeKey: await errorType(response) } } : undefined;
      if (!response.bodyUsed) await response.body?.cancel();
      throw Object.assign(new Error('Lifecycle provider returned HTTP ' + response.status + '.'), refusal);
    }
    try { return await boundedJson(response, RESPONSE_LIMIT); }
    catch { throw new Error('Lifecycle provider response was invalid or exceeded the size limit.'); }
  };
}
