/**
 * H52d (#52): block units for the census behind docs/precision-h52d.md. A unit is a list item with its wrapped continuation
 * lines, a paragraph, or a table row. A nested item inherits the ID of its nearest ancestor that has one, and a unit under a
 * heading with a defining ID inherits the heading's. Measurement only: no engine code is read, no model is called.
 */
import { lineScope } from '../../src/core/artifacts.js';
import { definedId } from '../../src/core/line-start.js';
import { hasModal } from './h171b-judge.js';

export type IdSource = 'own' | 'parent' | 'heading' | 'none';
export interface BlockUnit { kind: 'item' | 'paragraph' | 'table-row'; start: number; end: number; depth: number; text: string; ownId?: string; id?: string; idSource: IdSource; underRequirementHeading: boolean }
const requirementHeading = /^\s*#{1,6}[ \t]+Requirement:/i;

const fence = /^\s*(?:```|~~~)/;
const heading = /^\s*#{1,6}(?:[ \t]|$)/;
const item = /^(\s*)(?:[-*+]|\d+[.)])[ \t]+/;
const closed = /^\s*(?:>|<)/;
const separatorRow = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const thematicBreak = /^\s*(?:[-*_=][ \t]*){3,}$/;

export function blockUnits(text: string): BlockUnit[] {
  const units: BlockUnit[] = [];
  let fenced = false;
  let headingId: string | undefined;
  let underRequirement = false;
  let stack: { indent: number; id?: string }[] = [];
  let open: BlockUnit | undefined;
  text.split(/\r?\n/).forEach((line, index) => {
    const number = index + 1;
    if (fence.test(line)) { fenced = !fenced; open = undefined; return; }
    if (fenced) return;
    if (line.trim() === '') { open = undefined; return; }
    if (heading.test(line)) { headingId = definedId(line); underRequirement = requirementHeading.test(line); stack = []; open = undefined; return; }
    if (thematicBreak.test(line) || closed.test(line)) { open = undefined; return; }
    if (line.trimStart().startsWith('|')) {
      open = undefined;
      if (!separatorRow.test(line)) units.push(make('table-row', number, 0, line, headingId, undefined, underRequirement));
      return;
    }
    const marker = item.exec(line);
    if (marker) {
      const indent = marker[1].length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const unit = make('item', number, stack.length, line, headingId, stack[stack.length - 1]?.id, underRequirement);
      units.push(unit);
      stack.push({ indent, id: unit.id });
      open = unit;
      return;
    }
    // An unindented line led by a defining ID starts its own unit (one requirement per line), as in the engine.
    if (open && !(/^\S/.test(line) && definedId(line))) { open.end = number; open.text += `\n${line}`; return; }
    stack = [];
    open = make('paragraph', number, 0, line, headingId, undefined, underRequirement);
    units.push(open);
  });
  return units;
}

function make(kind: BlockUnit['kind'], start: number, depth: number, line: string, headingId: string | undefined, parentId: string | undefined, underRequirementHeading: boolean): BlockUnit {
  const own = definedId(line);
  const id = own ?? parentId ?? headingId;
  const idSource: IdSource = own ? 'own' : parentId ? 'parent' : headingId ? 'heading' : 'none';
  return { kind, start, end: start, depth, text: line, ...(own ? { ownId: own } : {}), ...(id ? { id } : {}), idSource, underRequirementHeading };
}

const earlierId = /\b(?:FR|NFR|REQ)-\d+\b/i;
export interface Census { units: number; byKind: Record<BlockUnit['kind'], number>; nested: number; byIdSource: Record<IdSource, number>; withModal: number; spanishId: number; modalLessUnadmitted: number }

/** Counts only, no text: unit kinds, nesting, where each unit's ID comes from, and the units the engine rule does not admit. */
export function censusOf(docs: { path: string; content: string }[]): Census {
  const c: Census = { units: 0, byKind: { item: 0, paragraph: 0, 'table-row': 0 }, nested: 0, byIdSource: { own: 0, parent: 0, heading: 0, none: 0 }, withModal: 0, spanishId: 0, modalLessUnadmitted: 0 };
  for (const doc of docs.filter(d => lineScope(d.path) === 'all')) for (const unit of blockUnits(doc.content)) {
    c.units++;
    c.byKind[unit.kind]++;
    c.byIdSource[unit.idSource]++;
    if (unit.depth > 0) c.nested++;
    if (unit.id && /^RN?F-/i.test(unit.id)) c.spanishId++;
    if (hasModal(unit.text)) c.withModal++;
    else if (!earlierId.test(unit.text)) c.modalLessUnadmitted++;
  }
  return c;
}
