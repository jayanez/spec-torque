import en from '../locales/en.json' with { type: 'json' };
import es from '../locales/es.json' with { type: 'json' };
import type { Language, MessageParams } from './types.js';

// Display text for the interface, one catalog per locale in i18next JSON v4 syntax (`{{name}}`
// placeholders, `_one`/`_other` plural keys), so a later move to i18next needs no rewrite. en.json is
// the source of truth; tests/i18n.test.ts keeps every locale on its keys and placeholders.
// The engine renders its canonical English through en.json too (98b, #98): finding, reason and suggestion text is
// `render('en', code, params)`, so a host can show the same message in another locale from its code.

type Tree = { [key: string]: string | Tree };
type Leaves<T, P extends string = ''> = { [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`> }[keyof T & string];
type StripPlural<S> = S extends `${infer Base}_${'zero' | 'one' | 'two' | 'few' | 'many' | 'other'}` ? Base : S;
/** A message key of en.json; plural keys are named without their `_one`/`_other` suffix. */
export type MessageKey = StripPlural<Leaves<typeof en>>;
export type Params = Record<string, string | number>;

const catalogs: Record<Language, Tree> = { en, es };
const plurals = new Map<Language, Intl.PluralRules>();
// Under `node --test` a missing key or parameter is a failure, not a silent English fallback.
// Elsewhere the gap stays visible (the key or the `{{name}}` placeholder) and is reported once.
const strict = typeof process !== 'undefined' && Boolean(process.env?.NODE_TEST_CONTEXT);
const reported = new Set<string>();
function missing(problem: string): void {
  if (strict) throw new Error(problem);
  if (!reported.has(problem)) { reported.add(problem); console.warn(`SpecTorque: ${problem}`); }
}

function find(tree: Tree, key: string): string | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

function lookup(locale: Language, key: string, count: unknown): string | undefined {
  const tree = catalogs[locale];
  if (typeof count !== 'number') return find(tree, key);
  let rules = plurals.get(locale);
  if (!rules) plurals.set(locale, rules = new Intl.PluralRules(locale));
  // A message without plural forms may still use {{count}}.
  return find(tree, `${key}_${rules.select(count)}`) ?? find(tree, `${key}_other`) ?? find(tree, key);
}

function translate(locale: Language, key: string, params: Params = {}): string {
  let text = lookup(locale, key, params.count);
  if (text === undefined && locale !== 'en') {
    text = lookup('en', key, params.count);
    if (text !== undefined) missing(`Missing ${locale} message: ${key}`);
  }
  if (text === undefined) {
    missing(find(en, `${key}_other`) === undefined ? `Missing message: ${key}` : `Missing parameter count for message ${key}`);
    return key;
  }
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, name: string) => {
    if (Object.hasOwn(params, name)) return String(params[name]);
    missing(`Missing parameter ${name} for message ${key}`);
    return placeholder;
  });
}

/** The interface text for `key` in `locale`, with `{{name}}` placeholders filled from `params`. */
export const t = (locale: Language, key: MessageKey, params?: Params): string => translate(locale, key, params);

/** The display name of an engine dimension, practice, practice status or artifact role. */
export const label = (locale: Language, kind: 'dimension' | 'practice' | 'status' | 'role', id: string): string => translate(locale, `${kind}.${id}`);

type MessageLeaf<K> = K extends `${infer Code}.message` ? Code : never;
/** A finding code (`<practiceId>.<slug>`): a public, versioned contract (#98). */
export type FindingCode = MessageLeaf<Leaves<typeof en['finding']>>;
/** A practice reason code (`reason.<slug>`): a public, versioned contract (#98). */
export type ReasonCode = `reason.${keyof typeof en['reason'] & string}`;

/** Whether `key` names a message in `locale`; used before rendering a code from another engine version. */
export const hasMessage = (locale: Language, key: string): boolean => find(catalogs[locale], key) !== undefined;

/**
 * Whether this build can render `key` from `params`: the key exists and every placeholder of its English template has a
 * parameter. A record from another engine version, or one whose params were dropped, fails this and keeps its text.
 */
export function canRender(key: string, params: MessageParams | undefined): boolean {
  const template = find(en, key);
  return template !== undefined && [...template.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].every(([, name]) => params !== undefined && Object.hasOwn(params, name));
}

/** `render` with a fixed key prefix: `scoped('es', 'report')('title', { name })`. */
export const scoped = (locale: Language, prefix: string) => (key: string, params: MessageParams = {}) => render(locale, `${prefix}.${key}`, params);

/**
 * The text of a coded message in `locale`. A list parameter (`roles`) is rendered through the `role.*` labels and
 * joined with ', ', so English output equals the role IDs as the engine printed them before codes.
 */
export function render(locale: Language, key: string, params: MessageParams = {}): string {
  const flat: Params = {};
  for (const [name, value] of Object.entries(params)) flat[name] = Array.isArray(value) ? value.map(role => label(locale, 'role', role)).join(', ') : value as string | number;
  return translate(locale, key, flat);
}

/**
 * The language a host asked the workbench to open in, `?lang=es` or `?lang=en` (#166); otherwise none. The server writes it
 * into the page it serves and the workbench opens in it, so both read the query the same way.
 */
export function languageParam(search: string): Language | undefined {
  const value = new URLSearchParams(search).get('lang');
  return value === 'es' || value === 'en' ? value : undefined;
}

/**
 * The display language for a host's locale signal (#166): a BCP 47 tag (`es-MX`), a POSIX locale (`es_ES.UTF-8`) or a
 * language name, as Claude Code's free-text `language` setting holds it (`spanish`). Spanish when it names Spanish; anything else,
 * or nothing, is English, the default.
 */
export function languageFor(signal: string | null | undefined): Language {
  const value = String(signal ?? '').trim().toLowerCase();
  // A language name may carry more words ("Spanish (Mexico)", "español latino"), so only its first word must name Spanish.
  return /^es(?:[-_.@]|$)/.test(value) || /^(?:spanish|español|espanol)(?!\p{L})/u.test(value) ? 'es' : 'en';
}

/** The language of the first signal that is set and not blank, in precedence order; English when none is (#166). */
export function languageFrom(signals: readonly (string | null | undefined)[]): Language {
  return languageFor(signals.find(value => value?.trim()));
}
