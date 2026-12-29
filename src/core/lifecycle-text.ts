import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { notEvaluatedIn, type NotEvaluated } from './analyze.js';
import type { SourceEvidenceV1 } from './lifecycle.js';

type Location =
  | { kind: 'lines' }
  | { kind: 'html'; firstLine: number; lastLine: number; startOffset: number; endOffset: number }
  | { kind: 'adf'; pointer: string };
export interface SourceBlock { text: string; location: Location }
interface Extracted {
  blocks: SourceBlock[];
  partial: boolean;
  /** What the review leaves out, by the rule of `notEvaluatedIn`. Absent when the text could not be read. */
  notEvaluated?: NotEvaluated;
}

/** Whether a block that is left out holds any text. A loop, because a provider value can nest deeper than the call stack. */
function holdsText<T>(root: T, textOf: (node: T) => unknown, childrenOf: (node: T) => T[]): boolean {
  const pending = [root];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    const text = textOf(node);
    if (typeof text === 'string' && text.trim()) return true;
    for (const child of childrenOf(node)) pending.push(child);
  }
  return false;
}

const blockLimit = 500;
function addBlock(result: Extracted, block: SourceBlock) {
  if (!block.text.trim()) return;
  if (result.blocks.length >= blockLimit) result.partial = true;
  else result.blocks.push(block);
}

type AdfNode = { type: string; content?: unknown; text?: unknown; marks?: unknown };
function isAdfNode(value: unknown): value is AdfNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}
const adfNotEvaluated = new Map<string, keyof NotEvaluated>([['blockquote', 'quotes'], ['codeBlock', 'codeBlocks'], ['heading', 'headings']]);
const adfContainers = new Set(['doc', 'bulletList', 'orderedList', 'listItem', 'panel', 'table', 'tableRow', 'tableHeader', 'tableCell']);
function extractAdf(original: string): Extracted {
  const notEvaluated: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
  const result: Extracted = { blocks: [], partial: false };
  let root: unknown;
  try { root = JSON.parse(original); } catch { return { ...result, partial: true }; }
  if (!isAdfNode(root) || root.type !== 'doc' || !('version' in root) || root.version !== 1) {
    return { ...result, partial: true };
  }

  result.notEvaluated = notEvaluated;

  function visit(value: unknown, pointer: string, depth: number) {
    if (depth > 64 || !isAdfNode(value)) { result.partial = true; return; }
    const left = adfNotEvaluated.get(value.type);
    if (left && holdsText<unknown>(value, node => isAdfNode(node) ? node.text : undefined,
      node => isAdfNode(node) && Array.isArray(node.content) ? node.content : [])) notEvaluated[left]++;
    if (value.type === 'codeBlock' || value.type === 'rule' || value.type === 'blockquote') return;
    if (value.type === 'paragraph' && value.content === undefined) return;
    if (!Array.isArray(value.content)) { result.partial = true; return; }
    if (value.type === 'paragraph' || value.type === 'heading') {
      const parts: string[] = [];
      for (const child of value.content) {
        if (isAdfNode(child) && child.type === 'text' && typeof child.text === 'string' &&
            (child.marks === undefined || (Array.isArray(child.marks) && child.marks.every(mark => isAdfNode(mark) && mark.type !== 'strike')))) parts.push(child.text);
        else if (isAdfNode(child) && child.type === 'hardBreak') parts.push('\n');
        else {
          // A missing inline node could contain essential wording. Suppress the whole paragraph.
          result.partial = true;
          return;
        }
      }
      // A heading labels the block that follows. Treating its text as an unlabelled paragraph would change the rules.
      if (value.type === 'heading') return;
      addBlock(result, { text: parts.join(''), location: { kind: 'adf', pointer } });
    } else if (adfContainers.has(value.type)) {
      value.content.forEach((child: unknown, index: number) => visit(child, `${pointer}/content/${index}`, depth + 1));
    } else result.partial = true;
  }
  visit(root, '', 0);
  return result;
}

const htmlContainers = new Set(['article', 'section', 'div', 'p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th']);
export const htmlInline = new Set(['a', 'abbr', 'b', 'strong', 'i', 'em', 'u', 'span', 'sub', 'sup', 'small', 'code', 'mark', 'ins']);
const htmlNotEvaluated = new Map<string, keyof NotEvaluated>([['blockquote', 'quotes'], ['pre', 'codeBlocks'],
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(tag => [tag, 'headings'] as const)]);
const htmlExcluded = new Set(['script', 'style', 'template', 'hr', ...htmlNotEvaluated.keys()]);
const htmlNs = 'http://www.w3.org/1999/xhtml';

function extractHtml(evidence: SourceEvidenceV1): Extracted {
  const result: Extracted = { blocks: [], partial: false };
  const doc = parseFragment(evidence.original, { sourceCodeLocationInfo: true, onParseError: () => { result.partial = true; } });
  if (result.partial) return result;
  const notEvaluated: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
  result.notEvaluated = notEvaluated;

  type Element = DefaultTreeAdapterTypes.Element;
  type Child = DefaultTreeAdapterTypes.ChildNode;
  type Segment = { value: string; startLine: number; endLine: number; startOffset: number; endOffset: number };
  const visible = (el: Element) => el.namespaceURI === htmlNs && !el.attrs.some(attr =>
    attr.name === 'hidden' || (attr.name === 'style' &&
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attr.value)));

  function inline(node: Child, parts: Segment[], depth: number): boolean {
    if (depth > 64) return false;
    if (defaultTreeAdapter.isCommentNode(node)) return true;
    if (defaultTreeAdapter.isTextNode(node) || (defaultTreeAdapter.isElementNode(node) && node.tagName === 'br' && visible(node))) {
      const loc = node.sourceCodeLocation;
      if (!loc) return false;
      parts.push({ value: defaultTreeAdapter.isTextNode(node) ? node.value : '\n',
        startLine: loc.startLine, endLine: loc.endLine, startOffset: loc.startOffset, endOffset: loc.endOffset });
      return true;
    }
    if (!defaultTreeAdapter.isElementNode(node) || !htmlInline.has(node.tagName) || !visible(node)) return false;
    return node.childNodes.every(child => inline(child, parts, depth + 1));
  }

  function visit(children: Child[], depth: number) {
    if (depth > 64) { result.partial = true; return; }
    let parts: Segment[] = [];
    let blocked = false;
    function flush() {
      if (!blocked && parts.length) {
        const first = parts[0], last = parts.at(-1)!;
        if (parts.some((part, i) => i > 0 && part.startOffset < parts[i - 1].endOffset)) {
          result.partial = true;
        } else {
          addBlock(result, { text: parts.map(part => part.value).join(''), location: {
            kind: 'html', firstLine: evidence.firstLine + first.startLine - 1, lastLine: evidence.firstLine + last.endLine - 1,
            startOffset: first.startOffset, endOffset: last.endOffset,
          } });
        }
      }
      parts = [];
      blocked = false;
    }
    for (const child of children) {
      if (defaultTreeAdapter.isElementNode(child) &&
          (htmlContainers.has(child.tagName) || htmlExcluded.has(child.tagName))) {
        flush();
        if (!visible(child)) result.partial = true;
        else if (htmlContainers.has(child.tagName)) visit(child.childNodes, depth + 1);
        else {
          const left = htmlNotEvaluated.get(child.tagName);
          if (left && holdsText<Child>(child, node => defaultTreeAdapter.isTextNode(node) ? node.value : undefined,
            node => defaultTreeAdapter.isElementNode(node) ? node.childNodes : [])) notEvaluated[left]++;
        }
      } else if (!blocked && !inline(child, parts, depth)) {
        // Keep surrounding text from being joined across unsupported or invisible inline content.
        blocked = true;
        result.partial = true;
      }
    }
    flush();
  }
  visit(doc.childNodes, 0);
  return result;
}

export function lifecycleTextBlocks(evidence: SourceEvidenceV1): Extracted {
  const result: Extracted = evidence.format === 'html' ? extractHtml(evidence) : evidence.format === 'adf-json' ? extractAdf(evidence.original) : {
    blocks: [{ text: evidence.original.replace(/\r\n|\r/g, '\n'), location: { kind: 'lines' } }],
    partial: false,
    notEvaluated: { quotes: 0, codeBlocks: 0, headings: 0 },
  };
  // The engine reads every block as Markdown, so it can also leave out text that HTML or ADF holds as a paragraph.
  const total = result.notEvaluated;
  if (total) for (const block of result.blocks) {
    const counts = notEvaluatedIn(block.text);
    total.quotes += counts.quotes;
    total.codeBlocks += counts.codeBlocks;
    total.headings += counts.headings;
  }
  return result;
}
