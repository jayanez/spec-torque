import { InterfaceError } from './errors.js';

let session: string | undefined;
export async function connectLocal(): Promise<boolean> {
  try { const response = await fetch('./api/session'); if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false; session = (await response.json()).token; return Boolean(session); } catch { return false; }
}
export class WorkbenchUnavailableError extends InterfaceError {
  constructor() {
    super('ui.connection.unreachable');
    this.name = 'WorkbenchUnavailableError';
  }
}
export async function api<T>(path: string, input?: unknown): Promise<T> {
  if (!session) throw new InterfaceError('ui.connection.notStarted');
  let response: Response;
  try {
    response = await fetch('./api/' + path, { method: input === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': session }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  } catch {
    throw new WorkbenchUnavailableError();
  }
  if (!response.ok) {
    // The server's own error text is canonical and shown verbatim. Without it (no text, or a body that
    // is not JSON, such as a proxy page) the interface names the failure instead of a parser message.
    const value: unknown = await response.json().catch(() => undefined);
    const error = (value as { error?: unknown } | null | undefined)?.error;
    throw typeof error === 'string' && error.trim() ? new Error(error) : new InterfaceError('ui.common.operationFailed');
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
