import type { MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import type { ErrorMessage } from './errors.js';
import { Hint } from './Hint.js';
import { explain, limitHint } from './limit-hints.js';

/** Why a limit exists, beside the message that names it. Nothing for a message that names none. */
export function LimitHint({ language, message }: { language: Language; message?: ErrorMessage | MessageKey }) {
  const key = typeof message === 'string' ? message : message && 'key' in message ? message.key : undefined;
  const hint = key && limitHint(key);
  if (!hint) return null;
  const { title, why } = explain(language, hint);
  return <Hint key={key} language={language} title={title}>{why}</Hint>;
}
