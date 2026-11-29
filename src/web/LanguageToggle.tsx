import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';

/** The browser's preferred language, for pages that open without a language choice. */
export const browserLanguage = (): Language => navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';

/**
 * Names the other language in the current view's language ("Spanish" in English, "Inglés" in
 * Spanish). The button carries that language itself, so label and accessible name stay consistent on
 * pages that do not set the document language.
 */
export function LanguageToggle({ language, onToggle, className }: { language: Language; onToggle: () => void; className?: string }) {
  return <button type="button" className={className} lang={language} aria-label={t(language, 'ui.language.switch')} onClick={onToggle}>{t(language, 'ui.language.other')}</button>;
}

export const otherLanguage = (language: Language): Language => language === 'en' ? 'es' : 'en';
