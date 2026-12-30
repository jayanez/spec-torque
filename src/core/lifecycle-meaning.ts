import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import type { MessageKey } from './i18n.js';
import type { SourceEvidenceV1 } from './lifecycle.js';
import { htmlInline } from './lifecycle-text.js';
import { checkPreservation, obligationTerms, PreservationError } from './refine.js';

/** One sentence that a field update removes or alters. `before` is empty when the field could not be compared. */
export interface MeaningChange { before: string; after?: string; key: MessageKey; params: Record<string, string> }

const DEPTH_LIMIT = 64;
/** Sentence pairs to compare at most; a field with more differences is reported as not compared. */
const PAIR_LIMIT = 1_000_000;
const flat = (text: string) => text.replace(/\s+/gu, ' ').trim();

/** A block as Markdown-like lines, so one reader serves every format: list items get a marker and lists an indent,
 *  so a lead-in item and a list beside it differ; a table row or definition pair is one line. */
function block(tag: string, inner: string): string {
  if (tag === 'li') return `\n• ${inner.trim().replace(/\n+/gu, '\n  ')}\n`;
  if (tag === 'ul' || tag === 'ol') return `\n  ${(tag === 'ol' ? inner.replace(/^•/gmu, '1.') : inner).trim().replace(/\n+/gu, '\n  ')}\n`;
  if (tag === 'td' || tag === 'th' || tag === 'dd') return ` | ${flat(inner.replace(/^\s*(?:•|1\.)\s+/gmu, ' '))}`;
  if (tag === 'dt') return `\n| ${flat(inner)}`;
  return `\n${tag === 'tr' ? inner.trim() : inner}\n`;
}

const inlineTags = new Set([...htmlInline, 'font', 'img', 'q', 'kbd', 'samp', 'var', 'cite', 'dfn', 'time', 'label', 'big', 'tt', 'bdi', 'bdo']);
const goneTags = new Set(['s', 'strike', 'del', 'script', 'style', 'template']);
const goneStyle = /display\s*:\s*none|visibility\s*:\s*hidden|line-through/i;
function htmlText(nodes: DefaultTreeAdapterTypes.ChildNode[], depth = 0): string {
  if (depth > DEPTH_LIMIT) throw new Error('The field is nested too deeply.');
  return nodes.map(node => {
    if (defaultTreeAdapter.isTextNode(node)) return node.value.replace(/\s+/gu, ' ');
    if (!defaultTreeAdapter.isElementNode(node) || goneTags.has(node.tagName) ||
        node.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'style' && goneStyle.test(attr.value)))) return '';
    const text = htmlText(node.childNodes, depth + 1);
    return inlineTags.has(node.tagName) ? text : block(node.tagName, text);
  }).join('');
}

interface AdfNode { type: string; text?: string; content?: AdfNode[]; marks?: { type: string }[] }
const adfTags: Record<string, string> = { listItem: 'li', bulletList: 'ul', orderedList: 'ol', tableRow: 'tr', tableCell: 'td', tableHeader: 'th' };
function adfText(node: AdfNode, depth = 0): string {
  if (depth > DEPTH_LIMIT) throw new Error('The field is nested too deeply.');
  if (node.type === 'text') return node.marks?.some(mark => mark.type === 'strike') ? '' : node.text!.replace(/\s+/gu, ' ');
  if (!node.content) return node.type === 'hardBreak' ? '\n' : ' ';
  return block(adfTags[node.type] ?? '', node.content.map(child => adfText(child, depth + 1)).join(''));
}

const marker = /^\s*(?:(?:[-*+•]|\d+[.)]|#+|>)\s+)*/u;
const emphasis = /(?<![\p{L}\p{N}*_])[*_]+(?=\S)|(?<=[^\s*_])[*_]+(?![\p{L}\p{N}*_])/gu;

// Unlike the local guard's `sentenceBreak`, no cut before a lower-case letter or a digit: `e.g. debit cards` cut off from
// its sentence would be compared without its prohibition.
const sentenceBreak = /(?<=[.!?;])\s+(?![\p{Ll}\p{N}])/u;

/** Markdown without comments and struck text. Only a comment that starts its line may stay open, and it then runs to the end. */
function visibleMarkdown(text: string): string {
  let kept = '', at = 0;
  for (let open = text.indexOf('<!--'); open >= 0; open = text.indexOf('<!--', at)) {
    // From `open + 2`: `<!-->` is a whole, empty comment.
    const close = text.indexOf('-->', open + 2);
    if (close < 0) break;
    kept += text.slice(at, open);
    at = close + 3;
  }
  const rest = text.slice(at);
  const open = rest.search(/^ {0,3}<!--/mu);
  return (kept + (open < 0 ? rest : rest.slice(0, open))).replace(/~~.*?~~/gu, '');
}

/**
 * The sentences a reader sees. Unlike `lifecycleTextBlocks` it reads headings, quotes and code, and drops struck text.
 * A list item under a lead-in such as `The system MUST NOT:` starts with that lead-in's terms, `[MUST NOT] charge cards`.
 */
function sentences({ format, original }: SourceEvidenceV1): string[] {
  const text = format === 'html' ? htmlText(parseFragment(original).childNodes)
    : format === 'adf-json' ? adfText(JSON.parse(original) as AdfNode)
      : format === 'markdown' ? visibleMarkdown(original) : original;
  let leads: { indent: number; kind: string; terms: string }[] = [];
  return text.split(/[\r\n]+/u).flatMap(line => {
    const prefix = marker.exec(line)![0];
    const body = flat(line.slice(prefix.length).replace(emphasis, ''));
    if (!body) return [];
    const item = /[-*+•\d]/u.test(prefix);
    const indent = item ? line.search(/\S/u) : -1;
    const kind = prefix.trim().slice(-1);
    // A list under a lead-in that is itself typed as `1.` or `-` has another marker at the same indent.
    if (item) leads = leads.filter(lead => lead.indent < indent || (lead.indent === indent && lead.kind !== kind));
    else if (!line.startsWith('  ')) leads = [];
    const context = item ? leads.at(-1)?.terms : undefined;
    const parts = body.startsWith('|') ? [body] : body.split(sentenceBreak);
    if (body.endsWith(':')) leads.push({ indent, kind, terms: [context, obligationTerms(parts.at(-1)!)].filter(Boolean).join(' ') });
    return context ? parts.map(part => `[${context}] ${part}`) : parts;
  });
}

const words = (text: string) => text.toLowerCase().match(/\p{L}[\p{L}\p{N}-]*/gu) ?? [];
// Words that say little about which statement a sentence makes: modals, negations, articles, most prepositions and the usual
// subject. `in`, `of`, `en` and `de` count, so `Out of scope` is not taken for `In scope`.
const common = new Set(('must shall should may not no debe deben deberá deberán debería deberían puede pueden a an the to on at by for from with and or '
  + 'el la los las un una unos unas del al a por para con y o the system sistema').split(' '));
const content = (text: string) => words(text).filter(word => !common.has(word));

/** For each old sentence, the index of the most similar new one that no earlier sentence took, when at least half of their words agree. */
function pair(old: string[], next: string[], read: (text: string) => string[]): (number | undefined)[] {
  const sets = next.map(text => new Set(read(text)));
  const used = new Set<number>();
  return old.map(text => {
    const own = new Set(read(text));
    let best: number | undefined;
    let score = 0.5;
    for (const [index, other] of sets.entries()) {
      if (used.has(index)) continue;
      let shared = 0;
      for (const word of own) if (other.has(word)) shared++;
      const size = own.size + other.size;
      const value = size ? 2 * shared / size : 1;
      if (value > score || (best === undefined && value === score)) [best, score] = [index, value];
    }
    if (best !== undefined) used.add(best);
    return best;
  });
}

/** Removes from `list` one occurrence for each in `other`. */
function without(list: string[], other: string[]): string[] {
  const left = new Map<string, number>();
  for (const text of other) left.set(text, (left.get(text) ?? 0) + 1);
  return list.filter(text => {
    const count = left.get(text) ?? 0;
    left.set(text, count - 1);
    return count <= 0;
  });
}

/** The same words and numbers, in another order: cells swapped within a row, or `refund before charge` turned round. */
function reordered(before: string, after: string): boolean {
  const [a, b] = [before, after].map(text => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  return a.join(' ') !== b.join(' ') && a.sort().join(' ') === b.sort().join(' ');
}

/**
 * What a field update removes or alters under the preservation guard (CONSTITUTION §6). Identical sentences cancel
 * wherever they are; each other sentence goes through `checkPreservation` against the most similar new one, or counts
 * as removed. Derived from the operation, whose digest already covers both values, so it is not part of the plan.
 */
export function meaningChanges(before: SourceEvidenceV1, after: SourceEvidenceV1): MeaningChange[] {
  if (before.original === after.original) return [];
  const unread: MeaningChange[] = [{ before: '', key: 'lifecycle.meaning.unread', params: {} }];
  let old: string[], next: string[];
  try {
    const [from, to] = [sentences(before), sentences(after)];
    [old, next] = [without(from, to), without(to, from)];
  } catch { return unread; }
  if (old.length * next.length > PAIR_LIMIT) return unread;
  const same = pair(old, next, content);
  // A sentence whose statement is gone is shown beside the new one in its place, if any reads like it.
  const lost = old.filter((_, index) => same[index] === undefined);
  const added = next.filter((_, index) => !same.includes(index));
  const instead = pair(lost, added, words);
  const removed = lost.map((text, index): MeaningChange => ({ before: text, key: 'lifecycle.meaning.removed', params: {},
    ...(instead[index] === undefined ? {} : { after: added[instead[index]] }) }));
  return old.flatMap((text, index): MeaningChange[] => {
    const match = same[index];
    if (match === undefined) return [removed.shift()!];
    try { checkPreservation(text, next[match], new Set()); }
    catch (error) {
      if (!(error instanceof PreservationError)) throw error;
      return [{ before: text, after: next[match], key: `preservation.${error.code}`, params: error.params }];
    }
    return reordered(text, next[match]) ? [{ before: text, after: next[match], key: 'lifecycle.meaning.reordered', params: {} }] : [];
  });
}
