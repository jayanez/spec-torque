import { t, type MessageKey, type Params } from '../core/i18n.js';
import type { Language } from '../core/types.js';

/** An error the interface raises, kept as a message key so a banner already shown follows a language change. */
export class InterfaceError extends Error {
  constructor(readonly key: MessageKey, readonly params?: Params) {
    super(t('en', key, params));
    this.name = 'InterfaceError';
  }
}

/** A banner message: interface text as a key, or any other error's text (server, engine) shown verbatim. */
export type ErrorMessage = { key: MessageKey; params?: Params } | { verbatim: string };

export function errorMessage(error: unknown): ErrorMessage {
  if (error instanceof InterfaceError) return { key: error.key, params: error.params };
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (text.trim()) return { verbatim: text };
  // Nothing usable to show: name the failure rather than raise a blank banner, and keep the cause for debugging.
  console.error(error);
  return { key: 'ui.common.operationFailed' };
}

export function errorText(language: Language, message: ErrorMessage): string {
  return 'key' in message ? t(language, message.key, message.params) : message.verbatim;
}
