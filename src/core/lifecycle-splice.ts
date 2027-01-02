import { defaultTreeAdapter, type DefaultTreeAdapterTypes } from 'parse5';
import { FIELD_VALUE_LIMIT, sourceSpan, type SourceEvidenceV1 } from './lifecycle.js';
import { adfPlainMarks, collapsed, htmlFragment, htmlMarks, lifecycleMarkdown, type TextPosition } from './lifecycle-text.js';

/** Why a line cannot go back to the exact place of the original, so that its new text is only for a person to copy. */
export const SPLICE_REASONS = [
  /** A row joins cells, and a line of code is not a paragraph. */
  'table-row', 'code',
  /** The passage is not one plain run: it has bold, a link, a mention or a comment inside. */
  'markup',
  /** The new text has Markdown marks, which HTML and ADF would show as they are typed. */
  'markup-added',
  /** The new line does not keep the list marker, heading or indent, which the format holds and the text does not. */
  'structure',
  /** The projection had to change the start of the text, so the line is not what the field holds. */
  'escaped',
  /** An object of the JSON on the way to the text repeats a key, so readers may not agree on the text. */
  'repeated-key',
  'too-large',
  /** The new value would not read back as the same text with only this line changed. */
  'projection',
] as const;
export type SpliceReason = typeof SPLICE_REASONS[number];

/** The bytes of a line in the original value. `lead` is the part of the line that the text does not hold. */
interface Place { start: number; end: number; lead: string; write: (text: string) => string }
type Refused = { reason: SpliceReason };
const refuse = (reason: SpliceReason): Refused => ({ reason });

/** The shape that the projection gives a line: indents, quotes, list markers, task boxes and heading marks. */
const shape = /^(?: |>|- |-?\d+\. |\[[ x]\] |#{1,6} )*$/;
const leadOf = (line: string, text: string) => {
  const lead = line.slice(0, line.length - text.length);
  return line.endsWith(text) && shape.test(lead) ? lead : undefined;
};

type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
/** One white space at either end of raw HTML text. The projection leaves it out, so it stays where it is. */
const firstSpace = /^(?:[ \t\r\n\f\u00a0]|&(?:nbsp|#160|#xa0);)/i;
const lastSpace = /(?:[ \t\r\n\f\u00a0]|&(?:nbsp|#160|#xa0);)$/i;
const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

function placeInHtml(original: string, line: string, at: TextPosition): Place | Refused {
  let node: HtmlNode | undefined;
  const pending = [...htmlFragment(original).doc.childNodes];
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (next.sourceCodeLocation?.startOffset === at.startOffset) node = next;
    if (defaultTreeAdapter.isElementNode(next)) for (const child of next.childNodes) pending.push(child);
  }
  const above = new Set<string>();
  for (let parent = node?.parentNode; parent && defaultTreeAdapter.isElementNode(parent); parent = parent.parentNode) above.add(parent.tagName);
  if (above.has('pre')) return refuse('code');
  if (above.has('table')) return refuse('table-row');
  let start = at.startOffset!, end = at.endOffset!;
  // A `<` of the text is an entity, so one here is a tag or a comment: also the one of a tag that the parser left out. A
  // mention and an address written as its own text read as plain text, and both would keep the old target.
  if (!node || !defaultTreeAdapter.isTextNode(node) || original.slice(start, end).includes('<') ||
      above.has('a') || above.has('abbr')) return refuse('markup');
  for (let space; (space = firstSpace.exec(original.slice(start, Math.min(end, start + 6))));) start += space[0].length;
  for (let space; (space = lastSpace.exec(original.slice(Math.max(start, end - 6), end)));) end -= space[0].length;
  // Read alone, the passage must be the text of the node: this proves the offsets, and that no other space is at its ends.
  const [alone] = htmlFragment(original.slice(start, end)).doc.childNodes;
  if (!alone || !defaultTreeAdapter.isTextNode(alone) || alone.value !== node.value.trim()) return refuse('projection');
  const lead = leadOf(line, collapsed(node.value));
  // Bold or code around the whole text is in the line and not in the text.
  if (lead === undefined) return refuse([...above].some(tag => htmlMarks.has(tag)) ? 'markup' : 'escaped');
  return { start, end, lead, write: text => text.replace(/[&<>]/g, char => escapes[char]) };
}

const skipSpace = (json: string, at: number) => { while (/[ \t\n\r]/.test(json.charAt(at))) at++; return at; };
function stringEnd(json: string, at: number): number {
  let end = at + 1;
  while (end < json.length && json[end] !== '"') end += json[end] === '\\' ? 2 : 1;
  return end + 1;
}
/** The end of the value that starts at `at`, in JSON that was already parsed. */
function valueEnd(json: string, at: number): number {
  let depth = 0;
  for (let i = at; i < json.length; i++) {
    const char = json[i];
    if (char === '"') { i = stringEnd(json, i) - 1; if (!depth) return i + 1; }
    else if (char === '{' || char === '[') depth++;
    else if (char === '}' || char === ']') { if (depth <= 1) return depth ? i + 1 : i; depth--; }
    else if (char === ',' && !depth) return i;
  }
  return json.length;
}
/** Where a value is in the text of its JSON, or undefined when an object on the way repeats a key. */
export function jsonSpan(json: string, pointer: string): { start: number; end: number } | undefined {
  let at = skipSpace(json, 0);
  for (const step of pointer.split('/').slice(1)) {
    const keyed = json[at] === '{';
    const keys = new Set<string>();
    let found: number | undefined;
    at = skipSpace(json, at + 1);
    for (let index = 0; at < json.length && json[at] !== '}' && json[at] !== ']'; index++) {
      let key = String(index);
      if (keyed) {
        const end = stringEnd(json, at);
        key = JSON.parse(json.slice(at, end)) as string;
        if (keys.has(key)) return undefined;
        keys.add(key);
        at = skipSpace(json, skipSpace(json, end) + 1);
      }
      if (key === step) found = at;
      at = skipSpace(json, valueEnd(json, at));
      if (json[at] === ',') at = skipSpace(json, at + 1);
    }
    if (found === undefined) return undefined;
    at = found;
  }
  return { start: at, end: valueEnd(json, at) };
}

type AdfNode = { type?: unknown; text?: unknown; marks?: unknown; content?: AdfNode[] };
const plainMarks = (marks: unknown) => marks === undefined ||
  Array.isArray(marks) && marks.every(mark => adfPlainMarks.has(String((mark as AdfNode | null)?.type)));
function placeInAdf(original: string, line: string, at: TextPosition): Place | Refused {
  let node = JSON.parse(original) as AdfNode;
  for (const index of at.pointer!.split('/content/').slice(1)) node = node.content![Number(index)];
  if (node.type === 'tableRow') return refuse('table-row');
  if (node.type === 'codeBlock') return refuse('code');
  // The pieces of the line: a hard break starts the next one. A piece of spaces is outside the line.
  const pieces: { child: AdfNode; index: number }[] = [];
  let lineInBlock = 1;
  // The provider may send another shape here, and the projection reads the title of an expand without it.
  for (const [index, child] of (Array.isArray(node.content) ? node.content : []).entries()) {
    if (child?.type === 'hardBreak') lineInBlock++;
    else if (lineInBlock === at.lineInBlock && child?.type !== 'placeholder' &&
      !(typeof child?.text === 'string' && child.type === 'text' && !child.text.trim())) pieces.push({ child, index });
  }
  const [only] = pieces;
  // A card, an image and the title of an expand are no text node.
  if (pieces.length !== 1 || only.child?.type !== 'text' || typeof only.child.text !== 'string' ||
      !plainMarks(only.child.marks)) return refuse('markup');
  const { text } = only.child;
  const lead = leadOf(line, collapsed(text));
  if (lead === undefined) return refuse('escaped');
  const span = jsonSpan(original, `${at.pointer}/content/${only.index}/text`);
  if (!span) return refuse('repeated-key');
  const from = text.length - text.trimStart().length, to = text.trimEnd().length;
  return { ...span, lead, write: next => JSON.stringify(text.slice(0, from) + next + text.slice(to)) };
}

function placeOf(evidence: SourceEvidenceV1, line: { text: string; at?: TextPosition }): Place | Refused {
  const { original, format } = evidence;
  if (!line.at) return refuse('structure');
  if (format === 'html') return placeInHtml(original, line.text, line.at);
  if (format === 'adf-json') return placeInAdf(original, line.text, line.at);
  return { ...sourceSpan(evidence, line.at.firstLine)!, lead: '', write: text => text };
}

const marks = ['*', '`', '~~', '](', '<sup>', '<sub>'];
const count = (text: string, mark: string) => text.split(mark).length;

/**
 * A field with one line of its Markdown form replaced: `index` counts the lines of `lifecycleMarkdown`. Every byte
 * outside the passage stays. The result is read again before it is given: the passage must be between the same bytes, and
 * only that line may differ. Otherwise there is no value, and a reason. `after` is the line as it then reads: HTML and ADF
 * do not keep the spaces at its end or repeated ones.
 */
export function spliceLine(evidence: SourceEvidenceV1, index: number, replacement: string): { value: string; after: string } | Refused {
  const { original, format } = evidence;
  const current = lifecycleMarkdown(evidence);
  const line = current.lines[index];
  const place = placeOf(evidence, line);
  if ('reason' in place) return place;
  const { start, end, lead, write } = place;
  if (!replacement.startsWith(lead)) return refuse('structure');
  const plain = format === 'markdown' || format === 'text';
  const text = plain ? replacement : collapsed(replacement.slice(lead.length));
  if (!plain && marks.some(mark => count(text, mark) > count(line.text, mark))) return refuse('markup-added');
  const after = lead + text;
  const value = original.slice(0, start) + write(text) + original.slice(end);
  if (value.length > FIELD_VALUE_LIMIT) return refuse('too-large');
  const changed = { ...evidence, original: value };
  const next = lifecycleMarkdown(changed);
  // Half a character has no bytes of its own, so it would reach the provider as another one.
  if (/\p{Cs}/u.test(after) || next.lines.length !== current.lines.length ||
      next.lines.some((other, at) => other.text !== (at === index ? after : current.lines[at].text))) return refuse('projection');
  const moved = placeOf(changed, next.lines[index]);
  if ('reason' in moved || original.slice(0, start) !== value.slice(0, moved.start) || original.slice(end) !== value.slice(moved.end)) return refuse('projection');
  return { value, after };
}
