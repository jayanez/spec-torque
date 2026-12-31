import { LifecycleSnapshotError, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import { requireMatchingSource, type SourceProfileV1 } from './lifecycle-profile.js';
import { lifecycleMarkdown, type TextPosition } from './lifecycle-text.js';

/** Where a projected line comes from: its item, field, revision and original position. */
export interface LineOrigin extends TextPosition {
  itemId: string; fieldId: string; revision: SourceEvidenceV1['revision']; format: SourceEvidenceV1['format'];
}
type Role = 'requirement' | 'criteria';
type Unread = Exclude<LifecycleItemV1['fields'][number]['coverage'], 'observed'>;
/** A mapped field. `read` with no lines means that it holds markup without text. `partial`: hidden text or unknown
 *  content was left out. A field that was not read keeps its coverage; `unsupported` also when its value could not be
 *  parsed. `absent` and `not-applicable` are known to hold no text. */
export type ProjectedField = { fieldId: string; role: Role } & ({ read: true; partial: boolean } | { read: false; coverage: Unread });
/** One item as a document for the analyzer. It is private to this process and is never written to disk. */
export interface ProjectedDocument {
  path: string;
  itemId: string;
  /** Only text that the author wrote, in its structure. */
  content: string;
  /** One entry per line of `content`; `null` for a line that only shapes the document. */
  lines: (LineOrigin | null)[];
  fields: ProjectedField[];
  /** What a person reads to recognize the item. The analyzer never receives it. */
  display: { itemId: string; key?: string; kind: LifecycleItemV1['kind']; title?: string };
}

/** Every character outside a small safe set as `~` and its UTF-16 code, so that no two names give one segment and none
 *  is `.`, `..` or a path. */
const encode = (char: string) => '~' + char.charCodeAt(0).toString(16).padStart(4, '0');
const segment = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, encode);
/** An item must not be read as an agent instruction file, which the engine takes by its name. */
const itemSegment = (id: string) => {
  const name = segment(id);
  return /^(?:agents|claude|gemini|copilot-instructions)$/i.test(name) ? encode(name) + name.slice(1) : name;
};

/** The lines that the engine reads as headings: not those inside a fenced block. */
function headingLines(lines: readonly string[]): number[] {
  let fenced = false;
  return lines.flatMap((text, index) => {
    if (/^\s*(?:```|~~~)/.test(text)) fenced = !fenced;
    return !fenced && /^\s*#{1,6}[ \t]/.test(text) ? [index] : [];
  });
}

/**
 * Where text without headings goes in a field that has them: before its first heading, not counting a level-1 heading
 * that opens the field, so that the title and its introduction stay first; after the title when it is the only one.
 * Only an unindented `#` line outside a Markdown fence is taken, as no other block can hold it.
 */
function insertionPoint(lines: readonly string[]): number {
  let fence = '';
  const headings = headingLines(lines).filter(index => lines[index].startsWith('#'));
  const real = new Set<number>();
  for (const [index, text] of lines.entries()) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (!fence) {
      if (mark) fence = mark[1];
      else real.add(index);
    } else if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = '';
  }
  const first = lines.findIndex(text => text.trim());
  const titled = /^ {0,3}#[ \t]/.test(lines[first] ?? '');
  return headings.find(index => real.has(index) && !(titled && index === first)) ?? (titled ? lines.length : 0);
}

type Written = { role: Role; text: string[]; lines: (LineOrigin | null)[] };
const slice = (field: Written, from: number, to?: number): Written =>
  ({ role: field.role, text: field.text.slice(from, to), lines: field.lines.slice(from, to) });

/**
 * The fields in the order in which the engine reads them: the description before the criteria. A heading governs what
 * follows it, also in the next field, so fields without headings go before those that have them; only when the
 * description has headings do they go inside it. Limit: when
 * two fields have headings, text of the second stays in the last section of the first until a heading of the same or a
 * higher level, so also after its own heading when that one is deeper (`### Criteria` after `## Open decisions`).
 */
function arrange(written: Written[]): Written[] {
  const ordered = [...written].sort((a, b) => Number(a.role === 'criteria') - Number(b.role === 'criteria'));
  const plain = ordered.filter(field => !headingLines(field.text).length);
  const [host, ...rest] = ordered.filter(field => headingLines(field.text).length);
  if (!host) return plain;
  if (!plain.length) return [host, ...rest];
  const at = ordered[0] === host ? insertionPoint(host.text) : 0;
  return [slice(host, 0, at), ...plain, slice(host, at), ...rest];
}

function projectItem(snapshot: SourceSnapshotV1, profile: SourceProfileV1, item: LifecycleItemV1): ProjectedDocument {
  const { provider, origin, projectId } = snapshot.source;
  const observed = new Map(item.fields.map(field => [field.id, field]));
  const fields: ProjectedField[] = [];
  const written: Written[] = [];
  for (const mapping of profile.fields) {
    const { fieldId, role, itemKind } = mapping;
    if (itemKind !== item.kind || (role !== 'requirement' && role !== 'criteria')) continue;
    const field = observed.get(fieldId);
    if (field?.coverage !== 'observed') {
      fields.push({ fieldId, role, read: false, coverage: field?.coverage ?? 'unknown' });
      continue;
    }
    const markdown = lifecycleMarkdown(field.evidence);
    if (!markdown.readable) {
      fields.push({ fieldId, role, read: false, coverage: 'unsupported' });
      continue;
    }
    fields.push({ fieldId, role, read: true, partial: markdown.partial });
    if (!markdown.lines.some(line => line.text.trim())) continue;
    const { revision, format } = field.evidence;
    written.push({
      role,
      text: markdown.lines.map(line => line.text),
      lines: markdown.lines.map(line => line.at ? { itemId: item.id, fieldId, revision, format, ...line.at } : null),
    });
  }
  const text: string[] = [];
  const lines: (LineOrigin | null)[] = [];
  for (const part of arrange(written)) {
    if (!part.text.length) continue;
    // A blank line between two parts, unless the author already left one there.
    if (text.at(-1)?.trim() && part.text[0].trim()) { text.push(''); lines.push(null); }
    for (const line of part.text) text.push(line);
    for (const line of part.lines) lines.push(line);
  }
  const title = observed.get('title');
  return {
    path: `external/${segment(provider)}/${segment(origin)}/${segment(projectId)}/${itemSegment(item.id)}.md`,
    itemId: item.id,
    content: text.join('\n'),
    lines,
    fields,
    display: { itemId: item.id, ...item.key !== undefined && { key: item.key }, kind: item.kind,
      ...title?.coverage === 'observed' && { title: title.evidence.original } },
  };
}

/** One document per item, or per item in `itemIds`, with the description and criteria fields that the profile maps. */
export function projectLifecycle(snapshot: SourceSnapshotV1, profile: SourceProfileV1, itemIds?: readonly string[]): ProjectedDocument[] {
  requireMatchingSource(snapshot, profile);
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  return (itemIds ?? [...items.keys()]).map(id => {
    const item = items.get(id);
    if (!item) throw new LifecycleSnapshotError('item-unknown');
    return projectItem(snapshot, profile, item);
  });
}

/** The 1-based projected lines that come from a place of a field: a line of its value, or a JSON pointer of its ADF. */
export function projectedLines(document: ProjectedDocument, at: { fieldId: string; line?: number; pointer?: string }): number[] {
  return document.lines.flatMap((origin, index) => origin?.fieldId === at.fieldId &&
    (at.line === undefined || (at.line >= origin.firstLine && at.line <= origin.lastLine)) &&
    (at.pointer === undefined || (origin.pointer !== undefined &&
      (at.pointer === origin.pointer || at.pointer.startsWith(origin.pointer + '/')))) ? [index + 1] : []);
}
