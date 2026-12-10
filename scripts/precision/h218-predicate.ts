/**
 * H218 (#218) outcome-observability predicate and scenario-outcome extraction, written after and frozen with
 * docs/precision-h218.md. An outcome is observable when it names a state, an artifact, a refusal or an exit code (EN and ES).
 * Measurement only: nothing in `src/core` imports this file. It reads text, makes no call and writes nothing.
 */

export type Kind = 'state' | 'artifact' | 'refusal' | 'exit-code';
export interface Observability { observable: boolean; kinds: Kind[] }
export interface Outcome { line: number; text: string }

/** Outcomes longer than this are cut before matching: a bound for the expressions, not a tuning. */
export const OUTCOME_LIMIT = 1000;

const B = String.raw`(?<![\p{L}\p{N}_])`;
const E = String.raw`(?![\p{L}\p{N}_])`;
const words = (list: string) => `${B}(?:${list})${E}`;
const re = (source: string) => new RegExp(source, 'iu');

// ---- state: a transition or copula with a state word, or a state-changing or display verb with an object ----
const stateEn = 'locked|unlocked|active|inactive|enabled|disabled|visible|hidden|deleted|removed|open|closed|pending|completed|complete|failed|cancelled|canceled|archived|published|draft|shipped|delivered|paid|unpaid|approved|expired|empty|selected|checked|unchecked|blocked|suspended|verified|confirmed|resolved|assigned|unassigned|ready|running|stopped|queued|online|offline|logged\\s+in|logged\\s+out|signed\\s+in|signed\\s+out';
const stateEs = 'bloquead[oa]s?|desbloquead[oa]s?|activ[oa]s?|inactiv[oa]s?|habilitad[oa]s?|deshabilitad[oa]s?|visibles?|ocult[oa]s?|eliminad[oa]s?|borrad[oa]s?|abiert[oa]s?|cerrad[oa]s?|pendientes?|completad[oa]s?|cancelad[oa]s?|archivad[oa]s?|publicad[oa]s?|enviad[oa]s?|pagad[oa]s?|entregad[oa]s?|vací[oa]s?|seleccionad[oa]s?|suspendid[oa]s?|verificad[oa]s?|confirmad[oa]s?|aprobad[oa]s?|expirad[oa]s?|caducad[oa]s?|finalizad[oa]s?|resuelt[oa]s?|asignad[oa]s?|en\\s+línea|en\\s+curso';
const linkEn = String.raw`(?:is|are|was|were|becomes?|became|remains?|stays?|changes?\s+to|moves?\s+to|transitions?\s+to|switches?\s+to|set\s+to|marked\s+as|flagged\s+as|ends?\s+up|status\s+(?:is|becomes|changes\s+to))`;
const linkEs = String.raw`(?:queda(?:n)?|permanece(?:n)?|pasa(?:n)?\s+a|cambia(?:n)?\s+a|se\s+convierte(?:n)?\s+en|está(?:n)?|estará(?:n)?|es|son|se\s+marca(?:n)?\s+como|se\s+establece(?:n)?\s+en)`;
const filler = String.raw`(?:(?:now|then|still|not|the|a|an|in|as|to|el|la|los|las|un|una|en|a|como|estado|status)\s+)*(?:[\p{L}-]+\s+){0,2}?`;
const displayEn = String.raw`(?:displays?|shows?|renders?|lists?|redirects?\s+to|navigates?\s+to|hides?|disables?|enables?|locks?|unlocks?|activates?|deactivates?|marks?|updates?|increments?|decrements?|deletes?|removes?|cancels?|archives?|publishes?|closes?|opens?)\s+[\p{L}\p{N}]`;
const displayEs = String.raw`(?:muestra(?:n)?|visualiza(?:n)?|lista(?:n)?|redirige(?:n)?\s+a|navega(?:n)?\s+a|oculta(?:n)?|deshabilita(?:n)?|habilita(?:n)?|desbloquea(?:n)?|activa(?:n)?|desactiva(?:n)?|marca(?:n)?|actualiza(?:n)?|incrementa(?:n)?|decrementa(?:n)?|elimina(?:n)?|borra(?:n)?|cancela(?:n)?|archiva(?:n)?|publica(?:n)?|cierra(?:n)?|abre(?:n)?)\s+[\p{L}\p{N}]`;
const state = [
  re(`${B}${linkEn}\\s+${filler}${words(stateEn)}`), re(`${B}${linkEs}\\s+${filler}${words(stateEs)}`),
  re(`${B}${displayEn}`), re(`${B}${displayEs}`),
];

// ---- artifact: a creation verb or passive together with an artifact noun ----
const verbEn = String.raw`(?:creates?|created|generates?|generated|produces?|produced|writes?|written|saves?|saved|exports?|exported|emits?|emitted|stores?|stored|persists?|persisted|(?:records?|logs?)(?=\s+(?:the|an?|each|every|all)(?![\p{L}]))|recorded|sends?|sent|logged|appends?|appended|adds?|added|uploads?|uploaded|downloads?|downloaded)`;
const verbEs = String.raw`(?:crea(?:n)?|creada?s?|creado?s?|genera(?:n)?|generad[oa]s?|produce(?:n)?|producid[oa]s?|escribe(?:n)?|escrit[oa]s?|guarda(?:n)?|guardad[oa]s?|exporta(?:n)?|exportad[oa]s?|emite(?:n)?|emitid[oa]s?|almacena(?:n)?|almacenad[oa]s?|registra(?:n)?|registrad[oa]s?|envía(?:n)?|añade(?:n)?|añadid[oa]s?|agrega(?:n)?|agregad[oa]s?|sube(?:n)?|subid[oa]s?|descarga(?:n)?|descargad[oa]s?)`;
const nounEn = 'files?|folders?|directory|directories|reports?|records?|entry|entries|rows?|logs?|e-?mails?|messages?|notifications?|documents?|archives?|csv|json|pdf|invoices?|receipts?|tokens?|sessions?|events?|backups?|snapshots?|tickets?|issues?|commits?|branch(?:es)?|manifests?|accounts?|orders?|tasks?|projects?|copy|copies|pages?|screenshots?|images?|links?';
const nounEs = 'archivos?|ficheros?|carpetas?|directorios?|informes?|reportes?|registros?|entradas?|filas?|logs?|correos?|e-?mails?|mensajes?|notificaci(?:ón|ones)|documentos?|facturas?|comprobantes?|tokens?|sesi(?:ón|ones)|eventos?|copias?|respaldos?|tickets?|cuentas?|pedidos?|órdenes|orden|tareas?|proyectos?|páginas?|imágenes|imagen|enlaces?|csv|json|pdf';
const artifactPairs = [[verbEn, nounEn], [verbEs, nounEs]].map(([verb, noun]) => [re(`${B}${verb}${E}`), re(`${B}(?:${noun})${E}`)] as const);

// ---- refusal ----
const refusal = [
  re(String.raw`${B}(?:rejects?|rejected|denies|denied|refuses?|refused|blocks?|blocked|declines?|declined|forbids?|forbidden|prevents?|prevented|disallowed)${E}`),
  re(String.raw`${B}(?:not\s+allowed|not\s+permitted|access\s+denied|error\s+message|validation\s+error|fails?\s+with|(?:shows?|displays?|returns?|raises?|throws?|reports?)\s+(?:an?\s+)?(?:[\p{L}-]+\s+){0,2}?(?:error|failure))${E}`),
  re(String.raw`${B}(?:rechaza(?:n)?|rechazad[oa]s?|deniega(?:n)?|denegad[oa]s?|impide(?:n)?|impedid[oa]s?|prohíbe(?:n)?|prohibid[oa]s?|bloquea(?:n)?\s+(?:el|la|al|los|las)|no\s+(?:se\s+)?permite(?:n)?|no\s+(?:es|está)\s+permitid[oa]|mensaje\s+de\s+error|error\s+de\s+validación|acceso\s+denegado|falla(?:n)?\s+con|(?:muestra(?:n)?|devuelve(?:n)?|lanza(?:n)?|reporta(?:n)?)\s+(?:un|una)\s+(?:[\p{L}-]+\s+){0,2}?(?:error|fallo))${E}`),
];

// ---- exit code or protocol status code ----
const exitCode = [
  re(String.raw`${B}(?:exit(?:s|ed|ing)?\s+(?:with\s+)?(?:(?:status|code)\s*){0,2}[=:]?\s*-?\d+|exit\s+(?:code|status)|non-?zero\s+(?:exit|status|return)|HTTP\s*[1-5]\d\d|status\s+code\s*[1-5]\d\d|HTTP\s+status)${E}`),
  re(String.raw`${B}(?:código\s+de\s+(?:salida|estado|retorno|respuesta)|código\s+HTTP|(?:sale|termina)\s+con\s+(?:código|estado)|HTTP\s*[1-5]\d\d)${E}`),
];

const matchesAny = (patterns: readonly RegExp[], text: string) => patterns.some(p => p.test(text));

/** Which of the four kinds an outcome names; `observable` when at least one. */
export function observability(outcome: string): Observability {
  const text = outcome.normalize('NFC').slice(0, OUTCOME_LIMIT).replace(/\*+|__|`/g, '');
  const kinds: Kind[] = [];
  if (matchesAny(state, text)) kinds.push('state');
  if (artifactPairs.some(([verb, noun]) => verb.test(text) && noun.test(text))) kinds.push('artifact');
  if (matchesAny(refusal, text)) kinds.push('refusal');
  if (matchesAny(exitCode, text)) kinds.push('exit-code');
  return { observable: kinds.length > 0, kinds };
}

// ---- scenario outcomes ----
const leading = /^\s*(?:>\s*)*(?:[-*+]\s+|\d{1,9}[.)]\s+)?/u;
const thenKeyword = String.raw`(?:then|entonces)`;
const continuation = /^(?:and|but|y|e|pero)(?![\p{L}\p{N}_])[\s,:]*(.*)$/iu;
const thenLine = new RegExp(`^${thenKeyword}${E}[\\s,:]*(.*)$`, 'iu');
const givenLine = new RegExp(String.raw`^(?:given|dad[oa]s?)${E}.*${B}${thenKeyword}${E}[\s,:]*(.*)$`, 'iu');
const whenLine = new RegExp(String.raw`^(?:when|cuando)${E}.*?${B}${thenKeyword}${E}[\s,:]*(.*)$`, 'iu');
/** `Given … When … Then …`: the outcome is the text after the last Then keyword of the line (the caller matched one). */
const lastThen = (plain: string) => {
  const at = [...plain.matchAll(new RegExp(`${B}${thenKeyword}${E}`, 'giu'))].at(-1)!;
  return plain.slice(at.index! + at[0].length).replace(/^[\s,:]+/, '');
};

/** The scenario outcomes of a document: Then steps and the And/But steps that directly follow them. 1-based lines. */
export function outcomesOf(content: string): Outcome[] {
  const found: Outcome[] = [];
  let inOutcome = false;
  content.split(/\r?\n/).forEach((raw, index) => {
    const plain = raw.replace(leading, '').replace(/\*+|__/g, '').trim();
    let text: string | undefined;
    const first = thenLine.exec(plain);
    const longer = first ? undefined : givenLine.exec(plain) ?? whenLine.exec(plain);
    if (first) text = first[1];
    else if (longer) text = lastThen(plain);
    else if (inOutcome) text = continuation.exec(plain)?.[1];
    inOutcome = text !== undefined;
    text = text?.trim().replace(/[.;]+$/, '').trim();
    if (text) found.push({ line: index + 1, text });
  });
  return found;
}

// ---- measurement helpers ----
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

export interface PoolItem { id: string; text: string; kinds: readonly string[] }
/** Half the sample from the outcomes the predicate accepts, half from those it rejects, shuffled; the verdicts stay in the key. */
export function drawSample(pool: readonly PoolItem[], size: number, seed: number) {
  const random = mulberry32(seed);
  const half = Math.floor(size / 2);
  const accepted = shuffled(pool.filter(p => p.kinds.length > 0), random).slice(0, half);
  const rejected = shuffled(pool.filter(p => p.kinds.length === 0), random).slice(0, size - half);
  if (accepted.length < half || rejected.length < size - half) throw new Error(`The pool has fewer accepted or rejected outcomes than the ${half} and ${size - half} the sample needs.`);
  const chosen = shuffled([...accepted, ...rejected], random);
  return {
    packet: chosen.map(p => ({ id: p.id, text: p.text })),
    key: chosen.map(p => ({ id: p.id, accepted: p.kinds.length > 0, kinds: [...p.kinds] })),
  };
}

/** Cohen's κ for two labelers over the same items; 1 when both always give the same single answer. */
export function cohenKappa(pairs: readonly (readonly [boolean, boolean])[]): number {
  const n = pairs.length;
  if (!n) throw new Error('Cohen\'s kappa needs at least one item.');
  const observed = pairs.filter(([a, b]) => a === b).length / n;
  const yes = (i: 0 | 1) => pairs.filter(p => p[i]).length / n;
  const chance = yes(0) * yes(1) + (1 - yes(0)) * (1 - yes(1));
  return chance === 1 ? 1 : (observed - chance) / (1 - chance);
}
