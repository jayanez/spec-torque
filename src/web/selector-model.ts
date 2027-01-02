// What the selector shows of the types and the hierarchy of a list (#471). The rules of what a type is are the core's.
import { mappedKind, typeKey, typeRows, type ItemKind, type ItemType, type TypeMapping, type TypeRow } from '../core/lifecycle-kinds.js';

export { typeRows, type ItemKind, type ItemType, type TypeRow };

export interface ListedItem { id: string; disabled?: boolean; type?: ItemType; parent?: string | null }
export interface Node<T> { option: T; parentUnread: boolean; children: Node<T>[] }

export const readable = (option: ListedItem, mappings: readonly TypeMapping[]) =>
  !option.disabled || mappedKind(option.type, mappings) !== undefined;

export function withKind(mappings: readonly TypeMapping[], type: ItemType, kind: ItemKind | undefined): TypeMapping[] {
  const others = mappings.filter(entry => typeKey(entry.type) !== typeKey(type));
  return kind ? [...others, { type, kind }] : others;
}

/** The same kinds for the same types, in whatever order they were chosen. */
export function sameMappings(one: readonly TypeMapping[], other: readonly TypeMapping[]): boolean {
  const entries = (list: readonly TypeMapping[]) => JSON.stringify(list.map(({ type, kind }) => JSON.stringify([typeKey(type), kind])).sort());
  return entries(one) === entries(other);
}

/** What a person chose, after a read made with other mappings: what that read changed of `base`, the mappings of the
 *  capture before it, is taken from `next`, and the rest stays as it was chosen, also what no read has used yet. */
export function mergeMappings(base: readonly TypeMapping[], next: readonly TypeMapping[], mine: readonly TypeMapping[]): TypeMapping[] {
  const types = new Map([...mine, ...next, ...base].map(({ type }) => [typeKey(type), type]));
  return [...types].flatMap(([key, type]) => {
    const kindIn = (list: readonly TypeMapping[]) => list.find(entry => typeKey(entry.type) === key)?.kind;
    const kind = kindIn(next) === kindIn(base) ? kindIn(mine) : kindIn(next);
    return kind ? [{ type, kind }] : [];
  });
}

/** The types of a capture: those that were not read and, where a kind can be chosen, those that have one or were read
 *  with one (`applied`), which keeps its row when the mapping is taken back. */
export function captureTypeRows(items: readonly Pick<ListedItem, 'id' | 'type'>[], unread: readonly { type: ItemType; count?: number }[],
  mappings: readonly TypeMapping[], editable: boolean, applied: readonly TypeMapping[] = []): TypeRow[] {
  const rows = typeRows({ options: items, unread }, mappings, editable ? applied.map(entry => entry.type) : []);
  return editable ? rows : rows.filter(row => !row.kind);
}

/** The shown options as a tree. `listed` is every readable option: a parent that is not in it was not read. */
export function forest<T extends ListedItem>(shown: readonly T[], listed: readonly ListedItem[]): Node<T>[] {
  const ids = new Set(listed.map(option => option.id));
  const nodes = new Map(shown.map(option => [option.id, { option, children: [] as Node<T>[],
    parentUnread: option.parent === null || option.parent !== undefined && !ids.has(option.parent) }]));
  const roots: Node<T>[] = [];
  const attached = new Map<string, string>();
  for (const node of nodes.values()) {
    const parent = node.option.parent ? nodes.get(node.option.parent) : undefined;
    // Parents that lead back to an item would hide it: the link that closes such a loop is left out.
    let above = parent?.option.id;
    while (above !== undefined && above !== node.option.id) above = attached.get(above);
    if (parent && above === undefined) {
      parent.children.push(node);
      attached.set(node.option.id, parent.option.id);
    } else roots.push(node);
  }
  return roots;
}

/** No item of the list has its parent in it, and each one may have one: that is said once, and not on every row. */
export function allParentsUnread(listed: readonly ListedItem[]): boolean {
  const ids = new Set(listed.map(option => option.id));
  return listed.length > 1 && listed.every(({ parent }) => parent === null || parent !== undefined && !ids.has(parent));
}

/** What is under the chosen items, at every level, level by level, and not chosen yet. The path may go through an item
 *  that is not read, which is not one to add. */
export function childrenToAdd(options: readonly ListedItem[], selected: readonly string[], mappings: readonly TypeMapping[] = []): string[] {
  const below = new Map<string, ListedItem[]>();
  for (const option of options) if (option.parent) below.set(option.parent, [...below.get(option.parent) ?? [], option]);
  const seen = new Set(selected);
  const add: string[] = [];
  const above = [...seen];
  // `above` grows as it is walked, which gives the levels in order. What is chosen is in it from the start.
  for (const id of above) for (const option of below.get(id) ?? []) {
    if (seen.has(option.id)) continue;
    seen.add(option.id);
    above.push(option.id);
    if (readable(option, mappings)) add.push(option.id);
  }
  return add;
}
