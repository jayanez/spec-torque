import { LimitError, REQUEST_LIMIT } from '../core/limits.js';
import { lifecycleSessions } from './lifecycle-session.js';
import { readPlanningEvidence } from './planning.js';
import { PRODUCT_VERSION } from '../version.js';
import { createServer, type IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { analyze } from '../core/analyze.js';
import { createProposal, applyProposal } from '../core/refine.js';
import { changedPaths, defaultBase, hasFeature, indexWorkspace, ScopeError } from './scope.js';
import { checkFeature, checkScopeRequest, type ScopeRequest, discoverWorkspace, draftSpecs, readScope, applyWorkspaceProposal, readWorkspaceArtifact, writeNewArtifacts, replaceWorkspaceContent } from './workspace.js';
import { contentHash, documentUnits } from '../core/artifacts.js';
import { isPlanningView } from '../core/types.js';
import { languageParam } from '../core/i18n.js';
import { PlanningScopeError } from '../core/planning.js';
import { importGitHub } from './github.js';
import { requestRewrite } from './provider.js';
import { bindWorkspace } from './scoped-review.js';
import { ArchiveError } from '../web/archive.js';
import { BuilderError } from '../core/builder.js';
import { parseSet, builderSchema, confirmRequestSchema, proposalSchema, rewriteSchema, scopedExportSchema, scopedSelection } from './schemas.js';
import { ConfirmationError } from '../core/confirmation.js';
import { ConfirmationFileError, confirmPractice, readConfirmations } from './confirmations.js';
const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
class RequestTooLarge extends LimitError {
  constructor() { super('request-size', 'Request exceeds 6 MB.'); }
}
const scopedReviewSchema = z.object({
  root: z.string().min(1).max(32768),
  feature: z.string().max(4096).nullable(),
  ...scopedSelection,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  findingId: z.string().min(1).max(4096),
  proposal: proposalSchema,
});
async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > REQUEST_LIMIT) throw new RequestTooLarge(); chunks.push(Buffer.from(chunk)); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
/** What the workbench opens on: one feature, the features changed on the branch, or (empty) the whole work tree. */
export type Preselection = Pick<ScopeRequest, 'feature' | 'changed' | 'base'>;
/**
 * The JSON body of a failed request. A scope or archive error also names its cause as a stable code,
 * so the workbench can act on it or translate it rather than depend on the English wording.
 */
export function errorBody(error: unknown): { error: string; reason?: string } {
  const message = error instanceof z.ZodError ? 'Invalid request parameters.' : (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 'File not found. Build the dashboard first with npm run build.' : error instanceof Error ? error.message : 'Operation failed.';
  const reason = error instanceof ScopeError || error instanceof PlanningScopeError ? error.reason : error instanceof ArchiveError || error instanceof BuilderError || error instanceof ConfirmationError || error instanceof LimitError ? error.code : undefined;
  return { error: message, ...(reason ? { reason } : {}) };
}

export async function startServer(root: string, requestedPort = 4317, preselected: Preselection = {}, options: { providerConnections?: boolean; providerFetch?: typeof fetch } = {}) {
  checkScopeRequest(preselected);
  const changed = Boolean(preselected.changed);
  // Fail at start, not on the first browser read, for an unknown feature or without git or a usable
  // base. An empty changed set is not an error here: the branch can still change while the server runs.
  if (preselected.feature != null) checkFeature(await indexWorkspace(root), preselected.feature);
  if (changed) await changedPaths(root, preselected.base);
  const token = randomBytes(32).toString('hex');
  const builtWeb = new URL('../web-dist/', import.meta.url);
  const webRoot = resolve(fileURLToPath(existsSync(new URL('index.html', builtWeb)) ? builtWeb : new URL('../../web-dist/', import.meta.url)));
  const index = resolve(webRoot, 'index.html');
  const undo = new Map<string, { path: string; before: string; afterHash: string }>();
  const providers = options.providerConnections ? lifecycleSessions(options.providerFetch) : undefined;
  const server = createServer(async (req, res) => {
    const port = (server.address() as { port: number } | null)?.port ?? requestedPort;
    const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
    if (process.env.SPECTORQUE_DEV === '1') origins.add('http://127.0.0.1:5173');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const frameAncestors = providers ? "'none'" : "'self' vscode-webview: vscode-file://vscode-app";
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors " + frameAncestors + "; base-uri 'none'; object-src 'none'");
    const send = (status: number, value: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (!hosts.has(req.headers.host ?? '') || req.headers.origin && !origins.has(req.headers.origin)) { send(403, { error: 'Untrusted origin or host.' }); return; }
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    try {
      if (url.pathname === '/api/session' && req.method === 'GET') { send(200, { token, version: PRODUCT_VERSION, providerConnections: Boolean(providers) }); return; }
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-spectorque-token'] !== token) { send(403, { error: 'Open the workbench to establish a local session.' }); return; }
        if (url.pathname.startsWith('/api/lifecycle/')) {
          if (!providers) { send(404, { error: 'Unknown operation.' }); return; }
          if (req.method !== 'POST') { send(405, { error: 'Method not allowed.' }); return; }
          if (req.headers.origin !== 'http://' + req.headers.host) { send(403, { error: 'Untrusted origin.' }); return; }
          if (url.search || req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
            send(400, { error: 'Expected JSON body.' }); return;
          }
          try {
            const gone = new AbortController();
            res.on('close', () => { if (!res.writableEnded) gone.abort(); });
            const result = await providers.operation(url.pathname.slice('/api/lifecycle/'.length), await body(req), gone.signal);
            send(result.status, result.value);
          } catch (error) {
            send(error instanceof RequestTooLarge ? 413 : 400, { error: 'Invalid connection request.', reason: 'invalid-request' });
          }
          return;
        }
        if (req.method === 'GET' && url.pathname === '/api/planning') {
          const view = url.searchParams.get('view');
          if (!isPlanningView(view)) throw Error('Unknown view.');
          const feature = url.searchParams.get('feature') ?? undefined;
          const changedOnly = url.searchParams.get('changed') === '1';
          checkScopeRequest({feature, changed: changedOnly});
          // Impact compares with the session base. A changed session without one uses the base its changed set counts
          // from, so every view of the session agrees; otherwise HEAD. The scope rules are readPlanning's, as in the CLI and MCP.
          const base = view === 'impact' ? preselected.base ?? (changed ? await defaultBase(root) : 'HEAD') : changedOnly ? preselected.base : undefined;
          const { report, actionSources, artifactHashes } = await readPlanningEvidence(root, view, { feature, changed: changedOnly, base });
          send(200, { report, actionSources: [...actionSources], artifactHashes: [...artifactHashes] });
          return;
        }
        if (req.method === 'GET' && url.pathname === '/api/features') {
          const index = await indexWorkspace(root);
          // A preselected feature that has since vanished stays named, so its read fails visibly instead of widening to the whole tree.
          send(200, { mode: index.mode, total: index.entries.length, features: documentUnits(index.entries), preselected: preselected.feature ?? null, changed }); return;
        }
        if (req.method === 'GET' && url.pathname === '/api/workspace') {
          const feature = url.searchParams.get('feature');
          const index = await indexWorkspace(root);
          // The changed set is the one the server was started for, against its base; a client cannot pick a revision.
          if (url.searchParams.get('changed') === '1') {
            checkScopeRequest({ feature, changed: true });
            send(200, await readScope(index, { changed: true, base: preselected.base })); return;
          }
          if (feature !== null && !hasFeature(index.features, feature)) { throw new ScopeError('feature', `${feature} is no longer in this work tree. Choose another feature or refresh the workspace.`); }
          send(200, await discoverWorkspace(root, feature === null ? {} : { feature }, index)); return;
        }
        // The stored confirmations (#216); a file that cannot be read is reported, not hidden, and the workbench keeps the automatic credit.
        if (req.method === 'GET' && url.pathname === '/api/confirmations') {
          send(200, await readConfirmations(root).then(confirmations => ({ confirmations }), error => { if (error instanceof ConfirmationFileError) return { confirmations: [], problem: error.message }; throw error; })); return;
        }
        if (req.method !== 'POST') { send(405, { error: 'Method not allowed.' }); return; }
        const input = await body(req);
        if (url.pathname === '/api/analyze') { send(200, await analyze(parseSet(input))); return; }
        if (url.pathname === '/api/build') { send(200, await draftSpecs(builderSchema.parse(input), () => indexWorkspace(root))); return; }
        if (url.pathname === '/api/github') { send(200, await importGitHub(z.object({ source: z.string().max(1000) }).parse(input).source)); return; }
        if (url.pathname === '/api/rewrite') {
          const value = rewriteSchema.parse(input);
          const suggestion = await requestRewrite(value.provider, value.document.content, value.line, value.language);
          send(200, await createProposal(value.document.path, value.document.content, value.line, suggestion.replacement, suggestion.reason, 'provider')); return;
        }
        if (url.pathname === '/api/confirm') { const { approved: _, ...request } = confirmRequestSchema.parse(input); send(200, await confirmPractice(root, request)); return; }
        if (url.pathname === '/api/scoped-export') {
          const { selection, format } = z.object({ selection: scopedExportSchema, format: z.enum(['json', 'zip']) }).parse(input);
          send(200, await (await bindWorkspace(resolve(root))).exportScope(selection, format)); return;
        }
        if (url.pathname === '/api/scoped-review') {
          const review = scopedReviewSchema.parse(input);
          const proposal = await (await bindWorkspace(resolve(root))).validateReview(review);
          send(200, { ...review, proposal }); return;
        }
        if (url.pathname === '/api/apply' || url.pathname === '/api/scoped-apply') {
          let proposal;
          if (url.pathname === '/api/scoped-apply') {
            const { review } = z.object({ review: scopedReviewSchema, approved: z.literal(true) }).parse(input);
            proposal = await (await bindWorkspace(resolve(root))).validateReview(review);
          } else {
            proposal = z.object({ proposal: proposalSchema, approved: z.literal(true) }).parse(input).proposal;
          }
          const before = await readWorkspaceArtifact(root, proposal.path);
          const content = await applyWorkspaceProposal(root, proposal);
          const undoId = randomBytes(20).toString('hex');
          if (undo.size >= 20) undo.delete(undo.keys().next().value!);
          undo.set(undoId, { path: proposal.path, before, afterHash: await contentHash(content) });
          send(200, { content, undoId }); return;
        }
        if (url.pathname === '/api/undo') {
          const value = z.object({ id: z.string(), approved: z.literal(true) }).parse(input);
          const entry = undo.get(value.id); if (!entry) throw new Error('Undo is unavailable for this session.');
          await replaceWorkspaceContent(root, entry.path, entry.afterHash, entry.before);
          undo.delete(value.id); send(200, { restored: true }); return;
        }
        if (url.pathname === '/api/save') {
          const value = z.object({ set: z.unknown(), approved: z.literal(true) }).parse(input);
          await writeNewArtifacts(root, parseSet(value.set).artifacts);
          send(200, { saved: true }); return;
        }
        if (url.pathname === '/api/proposal') {
          const value = z.object({ path: z.string(), line: z.number().int().positive(), replacement: z.string(), reason: z.string() }).parse(input);
          const content = await readWorkspaceArtifact(root, value.path);
          const proposal = await createProposal(value.path, content, value.line, value.replacement, value.reason);
          await applyProposal(content, proposal);
          send(200, proposal); return;
        }
        send(404, { error: 'Unknown operation.' }); return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { send(405, { error: 'Method not allowed.' }); return; }
      const target = resolve(webRoot, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      const rel = relative(webRoot, target);
      if (rel.startsWith('..') || isAbsolute(rel)) { send(403, { error: 'Invalid asset path.' }); return; }
      const file = await readFile(target);
      // The page names the language a host asked for (?lang=, #166) before any script runs, as the workbench will; a host
      // that reads the document language as the frame loads must not see English first.
      const content = target === index ? file.toString('utf8').replace(/(<html\b[^>]*\blang=")[^"]*"/, `$1${languageParam(url.search) ?? 'en'}"`) : file;
      res.writeHead(200, { 'Content-Type': mime[extname(target)] ?? 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      send(error instanceof RequestTooLarge ? 413 : (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 404 : 400, errorBody(error));
    }
  });
  server.once('close', () => providers?.close());
  await new Promise<void>((resolveListen, reject) => { server.once('error', reject); server.listen(requestedPort, '127.0.0.1', () => { server.off('error', reject); resolveListen(); }); });
  const address = server.address() as { port: number };
  return { server, url: `http://127.0.0.1:${address.port}`, token };
}
