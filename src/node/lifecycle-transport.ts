import type { ProviderRequest } from '../core/lifecycle-provider.js';
import { boundedJson } from './http.js';

/** The largest answer that a provider read accepts. */
export const RESPONSE_LIMIT = 4_000_000;

/** Every request to a Lifecycle provider leaves from here: a redirect is never followed, and no request lasts over 15 seconds. */
export function send(fetcher: typeof fetch, url: string, init: RequestInit) {
  return fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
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
    } catch { throw new Error('Lifecycle provider request failed.'); }
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Lifecycle provider returned HTTP ' + response.status + '.');
    }
    try { return await boundedJson(response, RESPONSE_LIMIT); }
    catch { throw new Error('Lifecycle provider response was invalid or exceeded the size limit.'); }
  };
}
