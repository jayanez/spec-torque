let session: string | undefined;
export async function connectLocal(): Promise<boolean> {
  try { const response = await fetch('./api/session'); if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false; session = (await response.json()).token; return Boolean(session); } catch { return false; }
}
export class WorkbenchUnavailableError extends Error {
  constructor() {
    super('The local workbench is not reachable. Restart it, open the address it prints and try again.');
    this.name = 'WorkbenchUnavailableError';
  }
}
/** An error the server reported; `reason` is its scope-error cause when it names one (see ScopeError). */
export class ApiError extends Error {
  constructor(message: string, readonly reason?: string) { super(message); }
}
export async function api<T>(path: string, input?: unknown): Promise<T> {
  if (!session) throw new Error('Start the local workbench to use this connection: npm start.');
  let response: Response;
  try {
    response = await fetch('./api/' + path, { method: input === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-SpecTorque-Token': session }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  } catch {
    throw new WorkbenchUnavailableError();
  }
  const value = await response.json();
  if (!response.ok) throw new ApiError(value.error || 'Operation failed.', typeof value.reason === 'string' ? value.reason : undefined);
  return value as T;
}
export function download(name: string, content: string | ArrayBuffer, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type })); const link = document.createElement('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadZip(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
  download(name, bytes.buffer, 'application/zip');
}
