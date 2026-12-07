import { languageFrom } from '../core/i18n.js';
import type { Language } from '../core/types.js';

/**
 * The display language of a terminal host that exposes no locale of its own (Pi, the OpenCode TUI; #166).
 * `SPECTORQUE_LANGUAGE` chooses explicitly; then the first of `LC_ALL`, `LC_MESSAGES` and `LANG` that is set, as POSIX
 * reads them; then the runtime's `Intl` locale. The first signal present decides, so `LC_ALL=en_US.UTF-8` keeps English
 * even under a Spanish `LANG`. Bun (OpenCode) reports `en-US` from `Intl` whatever the system says, which is why the
 * variables come first.
 */
export function systemLanguage(env: Readonly<Record<string, string | undefined>> = process.env,
  runtime: string | undefined = Intl.DateTimeFormat().resolvedOptions().locale): Language {
  return languageFrom([env.SPECTORQUE_LANGUAGE, env.LC_ALL, env.LC_MESSAGES, env.LANG, runtime]);
}
