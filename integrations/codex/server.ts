import { PRODUCT_VERSION } from '../../src/version.js';
import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { bindWorkspace, StaleAssessmentError } from '../../src/node/scoped-review.js';
import { scopedSelection } from '../../src/node/schemas.js';
import { scopeRequest } from '../../src/node/host-scope.js';
import { checkScopeRequest } from '../../src/node/workspace.js';
import { ScopeError } from '../../src/node/scope.js';
import { bindingMismatch, SANDBOX_STATE_CAPABILITY } from './binding-guard.js';

const boundRoot = process.env.SPECTORQUE_ROOT;
const workspace = await bindWorkspace(boundRoot);
const uri = 'ui://spectorque/viewer.html';
const mimeType = 'text/html;profile=mcp-app';
const html = await readFile(new URL('./viewer.html', import.meta.url), 'utf8');
// Asking the host for the chat's working directory lets a binding that points at another work tree be
// reported (see binding-guard.ts). The root is still only SPECTORQUE_ROOT: a host that ignores this
// capability, or an older one, changes nothing.
const server = new McpServer({ name: 'spectorque-workspace', version: PRODUCT_VERSION }, { capabilities: { experimental: { [SANDBOX_STATE_CAPABILITY]: { version: '1.0.0' } } } });
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

server.registerResource('SpecTorque viewer', uri, { mimeType }, async () => ({
  contents: [{
    uri, mimeType, text: html,
    _meta: { 'openai/ui': { availableDisplayModes: ['inline', 'fullscreen'], preferredDisplayMode: 'inline' } },
  }],
}));

// The scope asked for when the viewer was opened; the viewer's first assessment uses it. Later reads
// carry the base the viewer received, so opening another viewer does not change an open one.
let requested: { feature: string | null; changed: boolean; base?: string } = { feature: null, changed: false };
const changedRequest = (changed: boolean | undefined, base: string | undefined) => changed ? scopeRequest({ kind: 'changed', base }) : {};

/**
 * A scope error names its cause with only IDs, revisions and file names, so it is shown with the
 * reason the viewer translates. Any other error (file system, git output) may carry absolute paths:
 * it stays in the local server log and the result keeps the generic text.
 */
function failure(tool: string, error: unknown, text: string, meta: Record<string, unknown> = {}) {
  if (error instanceof ScopeError) {
    // The underlying git or file-system error, when there is one, is logged like any other.
    if (error.cause) console.error(`SpecTorque ${tool}:`, error.cause);
    return { isError: true, content: [{ type: 'text' as const, text: text + ': ' + error.message }], _meta: { ...meta, scopeError: error.reason } };
  }
  console.error(`SpecTorque ${tool}:`, error);
  return { isError: true, content: [{ type: 'text' as const, text: text + '.' }], _meta: meta };
}

server.registerTool('open_spectorque', {
  description: 'Open the SpecTorque viewer for the configured local worktree. Optionally open it on one feature (for example specs/001-booking) or on the features changed on the current branch.',
  inputSchema: z.object({
    feature: z.string().max(4096).optional().describe('Feature ID, such as specs/001-booking. Not combined with changed. With neither, the viewer opens the whole work tree, or asks the user to choose a feature when it is large.'),
    changed: z.boolean().optional().describe('Open on the features changed on the current branch, including uncommitted edits.'),
    base: z.string().max(200).optional().describe('Base revision for changed; defaults to the remote default branch. Refused without changed.'),
  }),
  annotations,
  _meta: { ui: { resourceUri: uri }, 'openai/ui': { entrypoints: [{ type: 'thread' }] } },
}, async ({ feature, changed, base }, ctx) => {
  try { checkScopeRequest({ feature, changed, base }); } catch (error) {
    return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
  }
  requested = { feature: feature ?? null, changed: Boolean(changed), ...(base ? { base } : {}) };
  // A scope that cannot be indexed or resolved (feature, base, git, configuration, depth) fails here,
  // where the host shows it; this reads no document, so the read limit and the 1 MB limit are named by
  // the viewer's assessment. The scope is still stored, so a viewer the host renders anyway names the
  // same cause, never another scope.
  try { await workspace.check({ feature: requested.feature, ...changedRequest(changed, base) }); } catch (error) {
    return failure('open_spectorque', error, 'The viewer was not opened, because the requested scope cannot be read');
  }
  // A binding written for another worktree (a committed or copied config) reads that worktree's documents
  // while the chat works in this one. The host's report is a hint, so the viewer still opens and the
  // warning names no path; the locally logged detail does.
  const opened = { type: 'text' as const, text: 'SpecTorque viewer opened.' };
  // Advisory, so it never delays the viewer for long: a check that takes more than 3 s (a stalled mount) counts as unknown.
  const mismatch = await Promise.race([
    bindingMismatch(boundRoot!, ctx.mcpReq._meta),
    new Promise<false>(done => setTimeout(() => done(false), 3000).unref()),
  ]).catch(error => {
    console.error('SpecTorque open_spectorque binding check:', error);
    return false;
  });
  if (mismatch) {
    return {
      content: [opened, { type: 'text', text: 'Warning: this chat works in a different worktree than the one SpecTorque is bound to, so the viewer shows the bound worktree. Run $spec-setup in this worktree and open a new chat.' }],
      _meta: { bindingMismatch: true },
    };
  }
  return { content: [opened] };
});

server.registerTool('assess_worktree', {
  description: 'Load a local assessment into the SpecTorque viewer.',
  inputSchema: z.object({ feature: z.string().max(4096).nullable(), initial: z.boolean().optional(), ...scopedSelection }),
  annotations,
  _meta: { ui: { visibility: ['app'] } },
}, async ({ feature, initial, changed, base }) => {
  const isChanged = initial ? requested.changed : Boolean(changed);
  const request = changedRequest(isChanged, initial ? requested.base : base);
  try {
    const assessmentView = await workspace.assess(initial ? requested.feature : feature, request);
    return {
      content: [{ type: 'text', text: assessmentView.assessment ? 'Local assessment available in the viewer.' : 'Choose a feature in the viewer.' }],
      _meta: { assessmentView: { ...assessmentView, changed: isChanged, ...request } },
    };
  } catch (error) {
    return failure('assess_worktree', error, 'The requested scope could not be assessed');
  }
});

server.registerTool('preview_refinement', {
  description: 'Validate a proposed line replacement against the current local assessment.',
  inputSchema: z.object({
    feature: z.string().max(4096).nullable(),
    ...scopedSelection,
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    findingId: z.string().max(4096),
    replacement: z.string().max(20_000),
  }),
  annotations,
  _meta: { ui: { visibility: ['app'] } },
}, async input => {
  try {
    const proposal = await workspace.propose({ ...input, ...changedRequest(input.changed, input.base) });
    return {
      content: [{ type: 'text', text: 'Review preview available in the viewer.' }],
      _meta: { proposal },
    };
  } catch (error) {
    if (error instanceof ScopeError) return failure('preview_refinement', error, 'The change could not be previewed');
    // A stale assessment is expected. Anything else (usually a rejected wording) is logged locally,
    // since its text may carry paths, and the viewer keeps its wording hint.
    if (!(error instanceof StaleAssessmentError)) console.error('SpecTorque preview_refinement:', error);
    return { isError: true, content: [{ type: 'text', text: 'The change could not be previewed.' }], _meta: { stale: error instanceof StaleAssessmentError } };
  }
});

await server.connect(new StdioServerTransport());
