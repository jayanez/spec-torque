import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { notEvaluatedIn, type NotEvaluated } from './analyze.js';
import { criterionDefiningId, definingId, unrecognizedDefiningId } from './line-start.js';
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
/** The document of an ADF value, or undefined when it is not one this version reads. */
function adfDocument(original: string): AdfNode | undefined {
  let root: unknown;
  try { root = JSON.parse(original); } catch { return undefined; }
  return isAdfNode(root) && root.type === 'doc' && 'version' in root && root.version === 1 ? root : undefined;
}

function extractAdf(original: string): Extracted {
  const notEvaluated: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
  const result: Extracted = { blocks: [], partial: false };
  const root = adfDocument(original);
  if (!root) return { ...result, partial: true };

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
const visible = (el: DefaultTreeAdapterTypes.Element) => el.namespaceURI === htmlNs && !el.attrs.some(attr =>
  attr.name === 'hidden' || (attr.name === 'style' &&
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attr.value)));

/** The fragment of an HTML value, and whether the parser found an error in it, in which case no text of it is read. */
export function htmlFragment(original: string) {
  let failed = false;
  const doc = parseFragment(original, { sourceCodeLocationInfo: true, onParseError: () => { failed = true; } });
  return { doc, failed };
}

function extractHtml(evidence: SourceEvidenceV1): Extracted {
  const result: Extracted = { blocks: [], partial: false };
  const { doc, failed } = htmlFragment(evidence.original);
  if (failed) return { ...result, partial: true };
  const notEvaluated: NotEvaluated = { quotes: 0, codeBlocks: 0, headings: 0 };
  result.notEvaluated = notEvaluated;

  type Element = DefaultTreeAdapterTypes.Element;
  type Child = DefaultTreeAdapterTypes.ChildNode;
  type Segment = { value: string; startLine: number; endLine: number; startOffset: number; endOffset: number };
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

// The Markdown form of a whole field, with its structure, for the projection. The review above reads prose blocks only.

/** Where a projected line comes from in its field. HTML offsets are those of the original value; ADF has a JSON pointer,
 *  and its lines are those of the whole value. */
export interface TextPosition {
  firstLine: number; lastLine: number; startOffset?: number; endOffset?: number; pointer?: string; lineInBlock?: number;
}
/** A line without `at` was not written by the author: a separator, a closing fence or a table delimiter row. */
export interface MarkdownLine { text: string; at?: TextPosition }
/** `readable` is false when the value could not be parsed: nothing of it is known. */
export interface FieldMarkdown { lines: MarkdownLine[]; partial: boolean; readable: boolean }

type Mark = { rank: number; open: string; close: string };
/** One object per link element: the pieces that share it are written inside one link. */
type Link = { href: string };
type Piece = { text: string; marks: Mark[]; link?: Link; at?: TextPosition } | 'break';
type Run = Exclude<Piece, 'break'>;
type Block = { list?: boolean; lines: MarkdownLine[] };
const strong: Mark = { rank: 1, open: '**', close: '**' };
// Not `_`: it is a word character, which would hide a modal or an ID from the engine.
const emphasis: Mark = { rank: 2, open: '*', close: '*' };
const struck: Mark = { rank: 3, open: '~~', close: '~~' };
// Kept as tags: without them `10<sup>6</sup>` would read as 106.
const superscript: Mark = { rank: 4, open: '<sup>', close: '</sup>' };
const subscript: Mark = { rank: 4, open: '<sub>', close: '</sub>' };
/** Its delimiter depends on the text, so it is chosen when the line is written. */
const code: Mark = { rank: 5, open: '`', close: '`' };
const maxDepth = 64;
// The fence rule of the engine (`analyze.ts`): every such line opens or closes a fenced block.
const fenceLine = /^\s*(?:```|~~~)/;

/** Append without spreading, as a list of lines can be longer than the arguments a call accepts. */
function append<T>(target: T[], source: readonly T[]) { for (const entry of source) target.push(entry); }

function merge(a: TextPosition | undefined, b: TextPosition | undefined): TextPosition | undefined {
  if (!a || !b) return a ?? b;
  return { ...a, firstLine: Math.min(a.firstLine, b.firstLine), lastLine: Math.max(a.lastLine, b.lastLine),
    ...a.startOffset !== undefined && { startOffset: Math.min(a.startOffset, b.startOffset!), endOffset: Math.max(a.endOffset!, b.endOffset!) } };
}

/** A paragraph that starts like Markdown structure is escaped, so that the engine reads it as a paragraph. */
function protect(text: string, inItem: boolean): string {
  // A typed heading, list marker or checkbox before anything that the engine reads as a definition stays, as the same line reads
  // in a local file: an escape would hide the requirement.
  if (/^(?:(?:[-*+]|\d+[.)]|#{1,6})[ \t]|\[[ xX]\])/.test(text) &&
      (definingId(text) ?? unrecognizedDefiningId(text) ?? criterionDefiningId(text)) !== undefined) return text;
  if (/^(?:#|>|<(?!su[bp]>)|\||```|~~~|[-*+](?:[ \t]|$)|=+[ \t]*$|-+[ \t]*$|(?:[-_*][ \t]*){3,}$)/.test(text) || (inItem && /^\[[ xX]\]/.test(text))) return '\\' + text;
  return text.replace(/^(\d+)([.)])(?=[ \t]|$)/, '$1\\$2');
}

/** Runs of text with the same marks, as one line. Spaces stay outside the delimiters. */
function markedText(pieces: Run[]): string {
  const key = (marks: Mark[]) => marks.map(mark => mark.open + mark.close).join('\n');
  const groups: { key: string; marks: Mark[]; parts: string[] }[] = [];
  for (const piece of pieces) {
    const marks = [...piece.marks].sort((a, b) => a.rank - b.rank);
    const last = groups.at(-1);
    if (last && last.key === key(marks)) last.parts.push(piece.text);
    else groups.push({ key: key(marks), marks, parts: [piece.text] });
  }
  return groups.map(({ marks, parts }) => {
    const text = parts.join('');
    const core = text.trim();
    if (!core || !marks.length) return text;
    let open = '', close = '';
    for (const mark of marks) {
      if (mark === code) {
        const fence = '`'.repeat([...core.matchAll(/`+/g)].reduce((longest, run) => Math.max(longest, run[0].length), 0) + 1);
        const pad = core.startsWith('`') || core.endsWith('`') ? ' ' : '';
        open += fence + pad;
        close = pad + fence + close;
      } else {
        open += mark.open;
        close = mark.close + close;
      }
    }
    return wrap(text, open, close);
  }).join('');
}

/** Delimiters around a text, with its outer spaces left outside them. */
const wrap = (text: string, open: string, close: string) =>
  text.slice(0, text.length - text.trimStart().length) + open + text.trim() + close + text.slice(text.trimEnd().length);

/** Text of HTML or ADF as the projection writes it in a line. */
export const collapsed = (text: string) => text.replace(/[ \t\r\n\f\u00a0]+/g, ' ').trim();

/** The lines of a run of inline content; empty lines are dropped. A link over several runs or lines is written once. */
function paragraph(pieces: Piece[], escape: ((text: string) => string) | undefined): MarkdownLine[] {
  const segments: Run[][] = [[]];
  for (const piece of pieces) {
    if (piece === 'break') segments.push([]);
    else segments[segments.length - 1].push(piece);
  }
  const written = segments.map((run, index) => {
    const spans: { link?: Link; pieces: Run[] }[] = [];
    for (const piece of run) {
      const last = spans.at(-1);
      if (last && last.link === piece.link) last.pieces.push(piece);
      else spans.push({ link: piece.link, pieces: [piece] });
    }
    let at: TextPosition | undefined;
    for (const piece of run) if (piece.text.trim()) at = merge(at, piece.at);
    if (at?.pointer !== undefined) at = { ...at, lineInBlock: index + 1 };
    return { at, parts: spans.map(span => ({ link: span.link, text: markedText(span.pieces) })) };
  });
  const first = new Map<Link, object>(), last = new Map<Link, object>();
  for (const { parts } of written) for (const part of parts) {
    if (!part.link || !part.text.trim()) continue;
    if (!first.has(part.link)) first.set(part.link, part);
    last.set(part.link, part);
  }
  const lines: MarkdownLine[] = [];
  for (const { at, parts } of written) {
    const text = collapsed(parts.map(part => {
      const { link } = part;
      if (!link || !part.text.trim()) return part.text;
      return wrap(part.text, first.get(link) === part ? '[' : '', last.get(link) === part ? `](${link.href})` : '');
    }).join(''));
    if (!text) continue;
    const written = escape ? escape(text) : text;
    // Escaped, a line that would start a block continues the line before for the engine: a blank line keeps it apart.
    if (lines.length && written !== text && /^(?:[-*+_=>|<]|\d|#{1,6}(?:[ \t]|$)|```|~~~)/.test(text)) lines.push({ text: '' });
    lines.push({ text: written, at });
  }
  return lines;
}

/** Blocks one after another, with a blank line between them; inside a list item a nested list follows its text directly. */
function join(blocks: Block[], tight = false): MarkdownLine[] {
  const lines: MarkdownLine[] = [];
  for (const block of blocks) {
    if (!block.lines.length) continue;
    if (lines.length && !(tight && block.list)) lines.push({ text: '' });
    append(lines, block.lines);
  }
  return lines;
}

/** One list item. An item without text is left out; `task` is the state of a checkbox the author wrote. */
function listItem(blocks: Block[], marker: string, task?: boolean): MarkdownLine[] {
  const lines = join(blocks, true);
  if (!lines.length) return [];
  const head = task === undefined ? marker : `${marker}[${task ? 'x' : ' '}] `;
  const indent = ' '.repeat(marker.length);
  // A fence after a marker would not open the block for the engine, so it goes on its own line.
  const own = fenceLine.test(lines[0].text);
  const result: MarkdownLine[] = own ? [{ text: head.trimEnd(), ...task !== undefined && { at: lines[0].at } }] : [];
  for (const [index, line] of lines.entries()) {
    result.push({ ...line, text: !line.text ? '' : (index || own ? indent : head) + line.text });
  }
  return result;
}

const quote = (blocks: Block[]): Block =>
  ({ lines: join(blocks).map(line => ({ ...line, text: line.text ? '> ' + line.text : '>' })) });

function heading(level: number, content: MarkdownLine[]): Block {
  if (!content.length) return { lines: [] };
  return { lines: [{ text: '#'.repeat(level) + ' ' + content.map(line => line.text).join(' '),
    at: content.reduce<TextPosition | undefined>((at, line) => merge(at, line.at), undefined) }] };
}

/** A code block, or nothing when it holds no text. An inner fence is escaped, so that it does not close the block. */
function fenced(content: MarkdownLine[], language: string): Block {
  let from = 0, to = content.length;
  while (from < to && !content[from].text.trim()) from++;
  while (to > from && !content[to - 1].text.trim()) to--;
  if (from === to) return { lines: [] };
  const lines: MarkdownLine[] = [{ text: '```' + (/^[\w+-]+$/.test(language) ? language : ''), at: content[from].at }];
  for (const line of content.slice(from, to)) lines.push({ ...line, text: line.text.replace(/^(\s*)(?=```|~~~)/, '$1\\') });
  lines.push({ text: '```' });
  return { lines };
}

type Row = { header: boolean; cells: MarkdownLine[][]; at?: TextPosition };
function table(rows: Row[]): Block {
  const lines: MarkdownLine[] = [];
  for (const row of rows) {
    const cells = row.cells.map(cell => cell.map(line => line.text).filter(Boolean).join(' ').replace(/\\?\|/g, '\\|'));
    if (cells.every(cell => !cell)) continue;
    let at = row.at;
    if (!at) for (const cell of row.cells) for (const line of cell) at = merge(at, line.at);
    const first = !lines.length;
    lines.push({ text: `| ${cells.join(' | ')} |`, at });
    if (first && row.header) lines.push({ text: `| ${cells.map(() => '---').join(' | ')} |` });
  }
  return { lines };
}

/** A list number as the author wrote it, or the one that follows. */
const listNumber = (value: unknown, otherwise: number) => /^-?\d{1,9}$/.test(String(value)) ? Number(value) : otherwise;

type HtmlElement = DefaultTreeAdapterTypes.Element;
type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
export const htmlMarks = new Map<string, Mark>([['strong', strong], ['b', strong], ['em', emphasis], ['i', emphasis],
  ['s', struck], ['del', struck], ['strike', struck], ['sup', superscript], ['sub', subscript], ['code', code]]);
const htmlPlain = new Set([...htmlInline, 'font', 'kbd', 'samp', 'var', 'q', 'label']);
const htmlBlocks = new Set([...htmlContainers, 'blockquote', 'pre', 'hr', 'caption', 'details', 'summary', 'figure',
  'figcaption', 'center', 'main', 'header', 'footer', 'aside', 'nav', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
/** Not text of the author. */
const htmlSilent = new Set(['script', 'style', 'template', 'colgroup', 'col']);
const attribute = (el: HtmlElement, name: string) => el.attrs.find(attr => attr.name === name)?.value;
const childrenOf = (node: HtmlNode): HtmlNode[] => defaultTreeAdapter.isElementNode(node) ? node.childNodes : [];
const holdsContent = (root: HtmlNode) => holdsText<HtmlNode>(root,
  node => defaultTreeAdapter.isTextNode(node) ? node.value : defaultTreeAdapter.isElementNode(node) && node.tagName === 'img' ? 'img' : undefined, childrenOf);
const isCheckbox = (node: HtmlNode) => defaultTreeAdapter.isElementNode(node) && node.tagName === 'input' &&
  attribute(node, 'type')?.toLowerCase() === 'checkbox';
const image = (alt: string, url: string) => `![${alt}](${/^data:/i.test(url) ? '' : url})`;

function htmlMarkdown(evidence: SourceEvidenceV1): FieldMarkdown {
  const { doc, failed } = htmlFragment(evidence.original);
  const result: FieldMarkdown = { lines: [], partial: false, readable: !failed };
  if (failed) return result;
  /** Checkboxes already written as the task marker of their list item. */
  const consumed = new Set<HtmlNode>();

  function position(node: HtmlNode): TextPosition | undefined {
    const loc = node.sourceCodeLocation;
    return loc ? { firstLine: evidence.firstLine + loc.startLine - 1, lastLine: evidence.firstLine + loc.endLine - 1,
      startOffset: loc.startOffset, endOffset: loc.endOffset } : undefined;
  }

  function inline(node: HtmlNode, marks: Mark[], out: Piece[], depth: number, link?: Link): boolean {
    if (depth > maxDepth) return false;
    if (defaultTreeAdapter.isCommentNode(node) || consumed.has(node)) return true;
    const at = position(node);
    if (defaultTreeAdapter.isTextNode(node)) {
      if (at) out.push({ text: node.value, marks, link, at });
      return Boolean(at);
    }
    if (!defaultTreeAdapter.isElementNode(node)) return false;
    if (!visible(node)) return !holdsContent(node);
    const tag = node.tagName;
    if (tag === 'br') out.push('break');
    else if (tag === 'img') out.push({ text: image(attribute(node, 'alt') ?? '', attribute(node, 'src') ?? ''), marks, link, at });
    else if (isCheckbox(node)) out.push({ text: attribute(node, 'checked') === undefined ? '[ ] ' : '[x] ', marks, link, at });
    else if (htmlPlain.has(tag) || htmlMarks.has(tag)) {
      let next = marks;
      const mark = htmlMarks.get(tag);
      if (mark && !marks.includes(mark)) next = [...marks, mark];
      const href = tag === 'a' ? attribute(node, 'href') : undefined;
      // A mention is written by its text, and an address written as its own text is not repeated.
      const [only] = node.childNodes;
      if (href && !/^(?:#|data:|javascript:)/i.test(href) && attribute(node, 'data-vss-mention') === undefined &&
          !(node.childNodes.length === 1 && defaultTreeAdapter.isTextNode(only) && only.value === href)) link = { href };
      for (const child of node.childNodes) if (!inline(child, next, out, depth + 1, link)) return false;
    } else return !node.attrs.length && !node.childNodes.length;
    return true;
  }

  type Context = { inItem?: boolean; inCell?: boolean };
  const escape = ({ inItem, inCell }: Context) => inCell ? undefined : (text: string) => protect(text, Boolean(inItem));

  function flow(children: HtmlNode[], depth: number, context: Context): Block[] {
    const blocks: Block[] = [];
    if (depth > maxDepth) { result.partial = true; return blocks; }
    let pieces: Piece[] = [];
    let blocked = false;
    const flush = () => {
      if (!blocked && pieces.length) blocks.push({ lines: paragraph(pieces, escape(context)) });
      pieces = [];
      blocked = false;
    };
    for (const child of children) {
      const tag = defaultTreeAdapter.isElementNode(child) ? child.tagName : undefined;
      if (tag !== undefined && (htmlBlocks.has(tag) || htmlSilent.has(tag))) {
        flush();
        if (!htmlSilent.has(tag)) append(blocks, element(child as HtmlElement, depth, context));
      } else if (!blocked && !inline(child, [], pieces, depth)) {
        // As in the review, the words around unsupported or invisible content are never joined.
        blocked = true;
        result.partial = true;
      }
    }
    flush();
    return blocks;
  }

  function element(el: HtmlElement, depth: number, context: Context): Block[] {
    if (!visible(el)) {
      if (holdsContent(el)) result.partial = true;
      return [];
    }
    const tag = el.tagName;
    if (/^h[1-6]$/.test(tag)) return [heading(Number(tag[1]), join(flow(el.childNodes, depth + 1, { inCell: true })))];
    if (tag === 'hr') return context.inCell ? [] : [{ lines: [{ text: '---', at: position(el) }] }];
    if (tag === 'blockquote') return [quote(flow(el.childNodes, depth + 1, { inCell: context.inCell }))];
    if (tag === 'pre') return [preformatted(el, context)];
    if (tag === 'ul' || tag === 'ol') return [list(el, depth, context)];
    if (tag === 'li') return [{ list: true, lines: entry(el.childNodes, '- ', depth, context) }];
    if (tag === 'table') return tableOf(el, depth);
    return flow(el.childNodes, depth + 1, context);
  }

  function entry(children: HtmlNode[], marker: string, depth: number, context: Context): MarkdownLine[] {
    // A checkbox that opens the item, also inside its first paragraph or label, is the task marker.
    let first: HtmlNode | undefined = children.find(child => !defaultTreeAdapter.isTextNode(child) || child.value.trim());
    while (first && defaultTreeAdapter.isElementNode(first) && (first.tagName === 'p' || first.tagName === 'label')) {
      first = first.childNodes.find(child => !defaultTreeAdapter.isTextNode(child) || child.value.trim());
    }
    let task: boolean | undefined;
    if (first && isCheckbox(first) && visible(first as HtmlElement)) {
      consumed.add(first);
      task = attribute(first as HtmlElement, 'checked') !== undefined;
    }
    return listItem(flow(children, depth + 1, { ...context, inItem: true }), marker, task);
  }

  function list(el: HtmlElement, depth: number, context: Context): Block {
    if (depth > maxDepth) { result.partial = true; return { lines: [] }; }
    let number = listNumber(attribute(el, 'start'), 1);
    const lines: MarkdownLine[] = [];
    let indent = '  ';
    for (const child of el.childNodes) {
      if (defaultTreeAdapter.isCommentNode(child) || (defaultTreeAdapter.isTextNode(child) && !child.value.trim())) continue;
      if (el.tagName === 'ol' && defaultTreeAdapter.isElementNode(child) && child.tagName === 'li') {
        number = listNumber(attribute(child, 'value'), number);
      }
      const marker = el.tagName === 'ol' ? `${number}. ` : '- ';
      if (defaultTreeAdapter.isElementNode(child) && (child.tagName === 'ul' || child.tagName === 'ol')) {
        // A list directly inside a list is nested under the item before it.
        for (const line of list(child, depth + 1, context).lines) lines.push({ ...line, text: line.text && indent + line.text });
      } else if (defaultTreeAdapter.isElementNode(child) && child.tagName === 'li') {
        if (visible(child)) append(lines, entry(child.childNodes, marker, depth, context));
        else if (holdsContent(child)) result.partial = true;
        indent = ' '.repeat(marker.length);
        number++;
      } else append(lines, entry([child], marker, depth, context));
    }
    return { list: true, lines };
  }

  function preformatted(el: HtmlElement, context: Context): Block {
    const lines: MarkdownLine[] = [{ text: '' }];
    let language = '';
    // A string closes a tag of the text; `null` ends a block element.
    const pending: (HtmlNode | string | null)[] = [...el.childNodes].reverse();
    const current = () => lines[lines.length - 1];
    const endLine = () => { if (current().text) lines.push({ text: '' }); };
    for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
      if (node === null) endLine();
      else if (typeof node === 'string') current().text += node;
      else if (defaultTreeAdapter.isElementNode(node)) {
        if (!visible(node)) { if (holdsContent(node)) result.partial = true; continue; }
        const tag = node.tagName;
        if (htmlSilent.has(tag)) continue;
        language ||= /(?:^|\s)language-([\w+-]+)/.exec(attribute(node, 'class') ?? '')?.[1] ?? '';
        if (tag === 'br') lines.push({ text: '' });
        else if (htmlBlocks.has(tag)) {
          endLine();
          pending.push(null);
        } else if ((tag === 'sup' || tag === 'sub') && holdsContent(node)) {
          current().text += `<${tag}>`;
          pending.push(`</${tag}>`);
        } else if (!htmlPlain.has(tag) && !htmlMarks.has(tag) && (node.attrs.length || node.childNodes.length)) result.partial = true;
        for (let i = node.childNodes.length - 1; i >= 0; i--) pending.push(node.childNodes[i]);
      } else if (defaultTreeAdapter.isTextNode(node)) {
        const at = position(node);
        const parts = node.value.split('\n');
        for (const [index, part] of parts.entries()) {
          if (index) lines.push({ text: '' });
          if (!part) continue;
          // Counted from the end: the parser drops a newline that opens the block.
          const line = at && Math.max(at.firstLine, at.lastLine - parts.length + 1 + index);
          current().text += part;
          current().at = merge(current().at, at && { ...at, firstLine: line!, lastLine: line! });
        }
      }
    }
    // A table cell is one line, so its code is written inline.
    if (context.inCell) return { lines: paragraph(lines.map(line => ({ text: line.text + ' ', marks: [code], at: line.at })), undefined) };
    return fenced(lines, language);
  }

  function tableOf(el: HtmlElement, depth: number): Block[] {
    const blocks: Block[] = [];
    const rows: Row[] = [];
    function collect(children: HtmlNode[], level: number) {
      for (const child of children) {
        if (!defaultTreeAdapter.isElementNode(child)) continue;
        if (!visible(child)) { if (holdsContent(child)) result.partial = true; continue; }
        if (child.tagName === 'caption') append(blocks, flow(child.childNodes, level + 1, {}));
        else if (child.tagName === 'tr') {
          const cells = child.childNodes.filter((cell): cell is HtmlElement => defaultTreeAdapter.isElementNode(cell) && (cell.tagName === 'td' || cell.tagName === 'th'));
          rows.push({ header: cells.length > 0 && cells.every(cell => cell.tagName === 'th'), cells: cells.map(cell => {
            if (visible(cell)) return join(flow(cell.childNodes, level + 1, { inCell: true }), true);
            if (holdsContent(cell)) result.partial = true;
            return [];
          }) });
        } else if (level < maxDepth) collect(child.childNodes, level + 1);
        else if (holdsContent(child)) result.partial = true;
      }
    }
    collect(el.childNodes, depth);
    blocks.push(table(rows));
    return blocks;
  }

  result.lines = join(flow(doc.childNodes, 0, {}));
  return result;
}

/** Marks that Markdown does not write, so their text reads as plain. */
export const adfPlainMarks = new Set(['underline', 'textColor', 'backgroundColor', 'annotation', 'border', 'fontSize']);
const adfMarks = new Map<string, Mark>([['strong', strong], ['em', emphasis], ['strike', struck], ['code', code]]);
const adfGroups = new Set(['doc', 'panel', 'layoutSection', 'layoutColumn', 'mediaSingle', 'mediaGroup']);
const adfAttributes = (node: unknown): Record<string, unknown> => {
  const attrs = (node as { attrs?: unknown }).attrs;
  return typeof attrs === 'object' && attrs !== null ? attrs as Record<string, unknown> : {};
};
const stringOf = (value: unknown) => typeof value === 'string' && value ? value : undefined;
/** The text that Markdown writes for an inline node other than text, or undefined when the node cannot be written. */
function adfInlineText(node: AdfNode): string | undefined {
  const attrs = adfAttributes(node);
  switch (node.type) {
    case 'mention': case 'status': return stringOf(attrs.text);
    case 'emoji': return stringOf(attrs.text) ?? stringOf(attrs.shortName);
    case 'date': {
      const date = new Date(Number(stringOf(attrs.timestamp) ?? NaN));
      return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
    }
    case 'inlineCard': case 'blockCard': case 'embedCard':
      return stringOf(attrs.url) ?? stringOf((attrs.data as { url?: unknown } | undefined)?.url);
    case 'media': case 'mediaInline': return image(stringOf(attrs.alt) ?? '', stringOf(attrs.url) ?? '');
    default: return undefined;
  }
}

function adfMarkdown(evidence: SourceEvidenceV1): FieldMarkdown {
  const root = adfDocument(evidence.original);
  const result: FieldMarkdown = { lines: [], partial: false, readable: root !== undefined };
  if (!root) return result;
  const lastLine = evidence.firstLine + evidence.original.split(/\r\n|\n|\r/).length - 1;
  const position = (pointer: string): TextPosition => ({ firstLine: evidence.firstLine, lastLine, pointer });

  function childNodes(node: AdfNode): unknown[] {
    if (node.content === undefined) return [];
    if (Array.isArray(node.content)) return node.content;
    result.partial = true;
    return [];
  }

  /** The lines of a node's inline content, or none when a part of it cannot be written. */
  function inline(node: AdfNode, pointer: string, escape: ((text: string) => string) | undefined): MarkdownLine[] {
    const pieces: Piece[] = [];
    const at = position(pointer);
    // Neighbouring text with one address is one link.
    let previous: Link | undefined;
    for (const child of childNodes(node)) {
      if (!isAdfNode(child)) { result.partial = true; return []; }
      if (child.type === 'placeholder') continue;
      if (child.type === 'hardBreak') { pieces.push('break'); continue; }
      const marks: Mark[] = [];
      let link: Link | undefined;
      let text = child.type === 'text' ? typeof child.text === 'string' ? child.text : undefined : adfInlineText(child);
      for (const mark of Array.isArray(child.marks) ? child.marks as unknown[] : child.marks === undefined ? [] : [undefined]) {
        const type = isAdfNode(mark) ? mark.type : undefined;
        const side = type === 'subsup' ? adfAttributes(mark).type : undefined;
        const known = side === 'sup' ? superscript : side === 'sub' ? subscript : type === undefined ? undefined : adfMarks.get(type);
        const href = type === 'link' ? stringOf(adfAttributes(mark).href) : undefined;
        if (known) marks.push(known);
        else if (href) { if (href !== text) link = previous?.href === href ? previous : { href }; }
        else if (type === undefined || !adfPlainMarks.has(type)) text = undefined;
      }
      // A node that is missing could hold essential wording: the whole paragraph is left out.
      if (text === undefined) { result.partial = true; return []; }
      pieces.push({ text, marks, link, at });
      previous = link;
    }
    return paragraph(pieces, escape);
  }

  type Context = { inItem?: boolean; inCell?: boolean };
  const escape = ({ inItem, inCell }: Context) => inCell ? undefined : (text: string) => protect(text, Boolean(inItem));
  const single = (text: string, pointer: string, context: Context): Block =>
    ({ lines: paragraph([{ text, marks: [], at: position(pointer) }], escape(context)) });

  function blocksOf(node: AdfNode, pointer: string, depth: number, context: Context): Block[] {
    const blocks: Block[] = [];
    for (const [index, child] of childNodes(node).entries()) append(blocks, block(child, `${pointer}/content/${index}`, depth + 1, context));
    return blocks;
  }

  function block(value: unknown, pointer: string, depth: number, context: Context): Block[] {
    if (depth > maxDepth || !isAdfNode(value)) { result.partial = true; return []; }
    const attrs = adfAttributes(value);
    switch (value.type) {
      case 'paragraph': case 'caption': return [{ lines: inline(value, pointer, escape(context)) }];
      case 'heading': return [heading(Math.min(6, Math.max(1, Math.trunc(Number(attrs.level)) || 1)), inline(value, pointer, undefined))];
      case 'blockquote': return [quote(blocksOf(value, pointer, depth, { inCell: context.inCell }))];
      case 'rule': return context.inCell ? [] : [{ lines: [{ text: '---', at: position(pointer) }] }];
      case 'codeBlock': {
        let text = '';
        for (const child of childNodes(value)) {
          if (isAdfNode(child) && child.type === 'text' && typeof child.text === 'string') text += child.text;
          else if (isAdfNode(child) && child.type === 'hardBreak') text += '\n';
          else result.partial = true;
        }
        const at = position(pointer);
        const lines = text.split(/\r\n|\n|\r/).map((line, index) => ({ text: line, at: { ...at, lineInBlock: index + 1 } }));
        if (context.inCell) return [{ lines: paragraph(lines.map(line => ({ text: line.text + ' ', marks: [code], at: line.at })), undefined) }];
        return [fenced(lines, stringOf(attrs.language) ?? '')];
      }
      case 'bulletList': case 'orderedList': case 'decisionList': case 'taskList': return [list(value, pointer, depth, context)];
      case 'table': {
        const rows: Row[] = childNodes(value).map((row, index) => {
          const at = `${pointer}/content/${index}`;
          if (!isAdfNode(row) || row.type !== 'tableRow') { result.partial = true; return { header: false, cells: [] }; }
          const cells = childNodes(row);
          return { header: cells.length > 0 && cells.every(cell => isAdfNode(cell) && cell.type === 'tableHeader'), at: position(at),
            cells: cells.map((cell, i) => {
              if (isAdfNode(cell) && (cell.type === 'tableCell' || cell.type === 'tableHeader')) {
                return join(blocksOf(cell, `${at}/content/${i}`, depth + 2, { inCell: true }), true);
              }
              result.partial = true;
              return [];
            }) };
        });
        return [table(rows)];
      }
      case 'expand': case 'nestedExpand': {
        const title = stringOf(attrs.title);
        const inner = blocksOf(value, pointer, depth, context);
        return title ? [single(title, pointer, context), ...inner] : inner;
      }
      case 'media': case 'blockCard': case 'embedCard': {
        const text = adfInlineText(value);
        if (text !== undefined) return [single(text, pointer, context)];
        result.partial = true;
        return [];
      }
      default:
        if (adfGroups.has(value.type)) return blocksOf(value, pointer, depth, context);
        result.partial = true;
        return [];
    }
  }

  function list(node: AdfNode, pointer: string, depth: number, context: Context): Block {
    let number = listNumber(adfAttributes(node).order, 1);
    const lines: MarkdownLine[] = [];
    let indent = '  ';
    for (const [index, child] of childNodes(node).entries()) {
      const at = `${pointer}/content/${index}`;
      if (depth >= maxDepth || !isAdfNode(child)) { result.partial = true; continue; }
      const marker = node.type === 'orderedList' ? `${number}. ` : '- ';
      const inner: Context = { ...context, inItem: true };
      if (child.type === 'taskList') {
        // A task list inside a task list is nested under the task before it.
        for (const line of list(child, at, depth + 1, context).lines) lines.push({ ...line, text: line.text && indent + line.text });
        continue;
      }
      if (child.type === 'listItem') append(lines, listItem(blocksOf(child, at, depth + 1, inner), marker));
      else if (child.type === 'taskItem') append(lines, listItem([{ lines: inline(child, at, escape(inner)) }], marker, adfAttributes(child).state === 'DONE'));
      else if (child.type === 'blockTaskItem') append(lines, listItem(blocksOf(child, at, depth + 1, inner), marker, adfAttributes(child).state === 'DONE'));
      else if (child.type === 'decisionItem') append(lines, listItem([{ lines: inline(child, at, escape(inner)) }], marker));
      else { result.partial = true; continue; }
      indent = ' '.repeat(marker.length);
      number++;
    }
    return { list: true, lines };
  }

  result.lines = join(blocksOf(root, '', 0, {}));
  return result;
}

/** A field in Markdown: Markdown and plain text as written, HTML and ADF with their structure translated. A fenced block
 *  that the field leaves open is closed, so that it cannot take in the text that follows. */
export function lifecycleMarkdown(evidence: SourceEvidenceV1): FieldMarkdown {
  const result: FieldMarkdown = evidence.format === 'html' ? htmlMarkdown(evidence) : evidence.format === 'adf-json' ? adfMarkdown(evidence) : {
    lines: evidence.original.split(/\r\n|\n|\r/).map((text, index) =>
      ({ text, at: { firstLine: evidence.firstLine + index, lastLine: evidence.firstLine + index } })),
    partial: false, readable: true,
  };
  let open = false;
  for (const line of result.lines) if (fenceLine.test(line.text)) open = !open;
  if (open) result.lines.push({ text: '```' });
  return result;
}
