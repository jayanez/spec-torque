import { ArchiveError, isArchiveErrorCode } from './archive.js';
import { InterfaceError } from './errors.js';

let session: string | undefined;
let providerConnections = false;
export function canConnectProviders() { return providerConnections; }
export async function connectLocal(): Promise<boolean> {
  try {
    const response = await fetch('./api/session');
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false;
    const value = await response.json();
    session = value.token;
    providerConnections = Boolean(session && value.providerConnections === true);
    return Boolean(session);
  } catch { return false; }
}
export class WorkbenchUnavailableError extends InterfaceError {
  constructor() {
    super('ui.connection.unreachable');
    this.name = 'WorkbenchUnavailableError';
  }
}
/** An error the server reported; `reason` is its scope-error cause when it names one (see ScopeError). */
export class ApiError extends Error {
  constructor(message: string, readonly reason?: string, readonly field?: string) { super(message); }
}
export async function api<T>(path: string, input?: unknown, keepalive = false): Promise<T> {
  if (!session) throw new InterfaceError('ui.connection.notStarted');
  let response: Response;
  try {
    response = await fetch('./api/' + path, { method: input === undefined ? 'GET' : 'POST', keepalive, headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': session }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  } catch {
    throw new WorkbenchUnavailableError();
  }
  if (!response.ok) {
    // The server's own error text is canonical and shown verbatim, with its scope-error cause. Without it
    // (no text, or a body that is not JSON, such as a proxy page) the interface names the failure instead.
    // An archive refusal carries its code, which the interface translates.
    const value = await response.json().catch(() => undefined) as { error?: unknown; reason?: unknown; field?: unknown } | null | undefined;
    const error = value?.error;
    const reason = typeof value?.reason === 'string' ? value.reason : undefined;
    if (typeof error !== 'string' || !error.trim()) {
      // Nothing usable to show: keep what the server sent for debugging.
      console.error(`SpecTorque: ${path} failed with ${response.status}`, value);
      throw new InterfaceError('ui.common.operationFailed');
    }
    throw isArchiveErrorCode(reason) ? new ArchiveError(reason) : new ApiError(error, reason, typeof value?.field === 'string' ? value.field : undefined);
  }
  return await response.json() as T;
}
export function download(name: string, content: string | ArrayBuffer, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type })); const link = document.createElement('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadZip(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
  download(name, bytes.buffer, 'application/zip');
}
