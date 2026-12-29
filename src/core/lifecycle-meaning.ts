import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import type { MessageKey } from './i18n.js';
import type { SourceEvidenceV1 } from './lifecycle.js';
import { htmlInline } from './lifecycle-text.js';
import { checkPreservation, PreservationError, sentenceBreak } from './refine.js';

/** One sentence that a field update removes or alters. `before` is empty when the field could not be compared. */
export interface MeaningChange { before: string; after?: string; key: MessageKey; params: Record<string, string> }

const goneTags = new Set(['s', 'strike', 'del', 'script', 'style', 'template']);
const goneStyle = /display\s*:\s*none|visibility\s*:\s*hidden|line-through/i;
function htmlText(node: DefaultTreeAdapterTypes.ChildNode): string {
  if (defaultTreeAdapter.isTextNode(node)) return node.value.replace(/\s+/gu, ' ');
  if (!defaultTreeAdapter.isElementNode(node) || goneTags.has(node.tagName) ||
      node.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'style' && goneStyle.test(attr.value)))) return '';
  const text = node.childNodes.map(htmlText).join('');
  return htmlInline.has(node.tagName) ? text : `\n${text}\n`;
}

interface AdfNode { type: string; text?: string; content?: AdfNode[]; marks?: { type: string }[] }
function adfText(node: AdfNode): string {
  if (node.type === 'hardBreak') return ' ';
  if (node.type === 'text') return node.marks?.some(mark => mark.type === 'strike') ? '' : node.text!;
  return `\n${(node.content ?? []).map(adfText).join('')}\n`;
}

/** The sentences a reader sees. Unlike `lifecycleTextBlocks` it reads headings, quotes and code, and drops struck text. */
function sentences({ format, original }: SourceEvidenceV1): string[] {
  const text = format === 'html' ? parseFragment(original).childNodes.map(htmlText).join('')
    : format === 'adf-json' ? adfText(JSON.parse(original) as AdfNode)
      : original.replace(/<!--[^]*?-->|~~.*?~~|\*\*/gu, '').replace(/^\s*(?:[-*+]|\d+[.)]|#+|>)\s+/gmu, '');
  return text.split(/[\r\n]+/u).flatMap(line => line.split(sentenceBreak)).map(value => value.replace(/\s+/gu, ' ').trim()).filter(Boolean);
}

// Numbers are left out, so a sentence pairs with its own subject when two sentences swap values.
const words = (text: string) => new Set(text.toLowerCase().match(/\p{L}[\p{L}\p{N}-]*/gu));
function similarity(a: Set<string>, b: Set<string>): number {
  return 2 * [...a].filter(word => b.has(word)).length / (a.size + b.size || 1);
}

/**
 * What a field update removes or alters under the preservation guard (CONSTITUTION §6). Identical sentences cancel
 * wherever they are; each other sentence goes through `checkPreservation` against the most similar new one, or counts
 * as removed. Derived from the operation, whose digest already covers both values, so it is not part of the plan.
 */
export function meaningChanges(before: SourceEvidenceV1, after: SourceEvidenceV1): MeaningChange[] {
  if (before.original === after.original) return [];
  let next: { text: string; words: Set<string> }[];
  let old: string[];
  try {
    next = sentences(after).map(text => ({ text, words: words(text) }));
    old = sentences(before).filter(text => {
      const at = next.findIndex(entry => entry.text === text);
      if (at >= 0) next.splice(at, 1);
      return at < 0;
    });
  } catch { return [{ before: '', key: 'lifecycle.meaning.unread', params: {} }]; }
  return old.flatMap((text): MeaningChange[] => {
    const own = words(text);
    let [best, score] = [-1, 0.5];
    for (const [index, entry] of next.entries()) {
      const value = similarity(own, entry.words);
      if (value >= score) [best, score] = [index, value];
    }
    if (best < 0) return [{ before: text, key: 'lifecycle.meaning.removed', params: {} }];
    const [{ text: replacement }] = next.splice(best, 1);
    try { checkPreservation(text, replacement, new Set()); return []; }
    catch (error) {
      if (!(error instanceof PreservationError)) throw error;
      return [{ before: text, after: replacement, key: `preservation.${error.code}`, params: error.params }];
    }
  });
}
