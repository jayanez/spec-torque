// Text of a provider field written in the three formats, for the tests of projected text.
import type { SourceEvidenceV1 } from '../src/core/lifecycle.js';

export type Format = Exclude<SourceEvidenceV1['format'], 'text'>;

/** The blocks of a Markdown text with headings, lists, task lists and one-line paragraphs, in another format. */
export const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
export const htmlBlock = (block: string): string => {
  const heading = /^(#+) (.*)$/.exec(block);
  if (heading) return `<h${heading[1].length}>${escapeHtml(heading[2])}</h${heading[1].length}>`;
  if (!block.startsWith('- ')) return `<p>${escapeHtml(block)}</p>`;
  return '<ul>' + block.split('\n').map(line => line.startsWith('- [ ] ')
    ? `<li><input type="checkbox"> ${escapeHtml(line.slice(6))}</li>` : `<li>${escapeHtml(line.slice(2))}</li>`).join('') + '</ul>';
};
export const text = (value: string) => ({ type: 'text', text: value });
export const para = (value: string) => ({ type: 'paragraph', content: [text(value)] });
export const adfBlock = (block: string): object => {
  const heading = /^(#+) (.*)$/.exec(block);
  if (heading) return { type: 'heading', attrs: { level: heading[1].length }, content: [text(heading[2])] };
  if (!block.startsWith('- ')) return para(block);
  const lines = block.split('\n');
  return block.startsWith('- [ ] ')
    ? { type: 'taskList', content: lines.map(line => ({ type: 'taskItem', attrs: { state: 'TODO' }, content: [text(line.slice(6))] })) }
    : { type: 'bulletList', content: lines.map(line => ({ type: 'listItem', content: [para(line.slice(2))] })) };
};
/** The blocks of `hidden` are written so that the reader leaves them out and says that the field is partial. */
export function written(format: Format, blocks: readonly string[], hidden: ReadonlySet<number> = new Set()): string {
  if (format === 'markdown') return blocks.join('\n\n');
  if (format === 'html') return blocks.map((b, i) => hidden.has(i) ? `<div hidden>${htmlBlock(b)}</div>` : htmlBlock(b)).join('\n');
  return JSON.stringify({ type: 'doc', version: 1, content: blocks.map((b, i) => hidden.has(i) ? { type: 'extension', content: [adfBlock(b)] } : adfBlock(b)) });
}
