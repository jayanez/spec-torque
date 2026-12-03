import { languageFor, t } from '../core/i18n.js';
import type { Language } from '../core/types.js';

/** The browser's preferred language, for pages that open without a language choice. */
export const browserLanguage = (): Language => languageFor(navigator.language);

/** The language a host asked the workbench to open in, `?lang=es` or `?lang=en` (#166); otherwise none. */
export function languageParam(search: string): Language | undefined {
  const value = new URLSearchParams(search).get('lang');
  return value === 'es' || value === 'en' ? value : undefined;
}

/**
 * Names the other language in the current view's language ("Spanish" in English, "Inglés" in
 * Spanish). The button carries that language itself, so label and accessible name stay consistent on
 * pages that do not set the document language.
 */
export function LanguageToggle({ language, onChange, className }: { language: Language; onChange: (next: Language) => void; className?: string }) {
  return <button type="button" className={className} lang={language} aria-label={t(language, 'ui.language.switch')} onClick={() => onChange(language === 'en' ? 'es' : 'en')}>{t(language, 'ui.language.other')}</button>;
}
