import type { MessageKey, Params } from '../core/i18n.js';
import type { Language, ScopeReason } from '../core/types.js';
import { ArchiveError, type ArchiveErrorCode } from './archive.js';
import { BuilderError } from '../core/builder.js';
import type { ConfirmationErrorCode } from '../core/confirmation.js';
import { LimitError, type LimitCode } from '../core/limits.js';
import { limitText } from './limit-hints.js';

/** An error the interface raises, kept as a message key so a banner already shown follows a language change. */
export class InterfaceError extends Error {
  constructor(readonly key: MessageKey, readonly params?: Params) {
    super(limitText('en', key, params));
    this.name = 'InterfaceError';
  }
}

/** A banner message: interface text as a key, or any other error's text (server, engine) shown verbatim. */
export type ErrorMessage = { key: MessageKey; params?: Params } | { verbatim: string };

// The archive is shared with the server, which keeps its English text; its code is translated here.
const ARCHIVE_KEYS: Record<ArchiveErrorCode, MessageKey> = {
  unsafePath: 'ui.archive.unsafePath',
  duplicatePath: 'ui.archive.duplicatePath',
  tooLarge: 'ui.archive.tooLarge',
};

const BUILDER_KEYS: Record<BuilderError['code'], MessageKey> = {
  'missing-answers': 'ui.builder.required',
  'unknown-feature': 'ui.builder.unknownFeature',
  'unsupported-layout': 'ui.builder.unsupportedLayout',
  'output-exists': 'ui.builder.outputExists',
};

// The server refuses a confirmation by code (#216); the interface names it in the viewer's language.
const CONFIRM_KEYS: Record<ConfirmationErrorCode, MessageKey> = {
  unknownPractice: 'ui.confirm.error.unknownPractice',
  noEvidence: 'ui.confirm.error.noEvidence',
  tooMuchEvidence: 'ui.confirm.error.tooMuchEvidence',
  missingLine: 'ui.confirm.error.missingLine',
  noReviewer: 'ui.confirm.error.noReviewer',
};
// Duck-typed: an ApiError carries the server's `reason`, and api.ts already imports this module.
const confirmationCode = (error: unknown): ConfirmationErrorCode | undefined => {
  const reason = error instanceof Error ? (error as { reason?: unknown }).reason : undefined;
  return typeof reason === 'string' && Object.hasOwn(CONFIRM_KEYS, reason) ? reason as ConfirmationErrorCode : undefined;
};

// A limit the engine or the server ran into, by code: raised here as a LimitError, or named as an ApiError's reason.
const LIMIT_KEYS: Record<LimitCode, MessageKey> = {
  'workspace-files': 'ui.limit.refused.workspaceFiles',
  'document-size': 'ui.limit.refused.documentSize',
  analysis: 'ui.limit.refused.analysis',
  replacement: 'ui.limit.refused.replacement',
  'request-size': 'ui.limit.refused.requestSize',
  'github-files': 'ui.limit.refused.githubFiles',
  'github-size': 'ui.limit.refused.githubSize',
  'github-tree': 'ui.limit.refused.githubTree',
  'github-rate': 'ui.limit.refused.githubRate',
};
const limitCode = (error: unknown): LimitCode | undefined => {
  if (error instanceof LimitError) return error.code;
  const reason = error instanceof Error ? (error as { reason?: unknown }).reason : undefined;
  return typeof reason === 'string' && Object.hasOwn(LIMIT_KEYS, reason) ? reason as LimitCode : undefined;
};

// A scope refusal (ScopeError reason) is explained in the viewer's language; the server's English text, which
// names the feature, revision or file, stays the detail. English shows the server text alone.
const SCOPE_KEYS: Record<ScopeReason, MessageKey> = {
  git: 'ui.scope.git',
  base: 'ui.scope.base',
  limit: 'ui.scope.limit',
  feature: 'ui.scope.feature',
  config: 'ui.scope.config',
  depth: 'ui.scope.depth',
  size: 'ui.scope.size',
  path: 'ui.scope.path',
};
const scopeReason = (error: unknown): ScopeReason | undefined => {
  const reason = error instanceof Error ? (error as { reason?: unknown }).reason : undefined;
  return typeof reason === 'string' && Object.hasOwn(SCOPE_KEYS, reason) ? reason as ScopeReason : undefined;
};

/** `fallback` names the failure when the error has no usable text. */
export function errorMessage(error: unknown, fallback: MessageKey = 'ui.common.operationFailed'): ErrorMessage {
  if (error instanceof InterfaceError) return { key: error.key, params: error.params };
  if (error instanceof ArchiveError) return { key: ARCHIVE_KEYS[error.code] };
  // The engine names the refusal by code (98b), so the builder banner follows a language change.
  if (error instanceof BuilderError) return { key: BUILDER_KEYS[error.code], params: error.params };
  const limit = limitCode(error);
  if (limit) return { key: LIMIT_KEYS[limit] };
  const confirmation = confirmationCode(error);
  if (confirmation) return { key: CONFIRM_KEYS[confirmation] };
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const scope = scopeReason(error);
  if (scope && text.trim()) return { key: SCOPE_KEYS[scope], params: { detail: text } };
  if (text.trim()) return { verbatim: text };
  // Nothing usable to show: name the failure rather than raise a blank banner, and keep the cause for debugging.
  console.error(error);
  return { key: fallback };
}

export function errorText(language: Language, message: ErrorMessage): string {
  return 'key' in message ? limitText(language, message.key, message.params) : message.verbatim;
}
