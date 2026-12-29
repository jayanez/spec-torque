import type { DocumentUnit } from '../core/artifacts.js';
import { t } from '../core/i18n.js';
import type { Artifact, Language } from '../core/types.js';
import { findWords, fold, wordsOf } from './capture-model.js';

/** What a person reads for a feature: its ID, or a name for the documents at the top of the source. */
export const featureName = (language: Language, id: string) => id === '(root)' ? t(language, 'ui.source.rootFeature') : id;
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderName = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
/** A document as its feature sees it: `checklists/requirements.md` below `specs/001-a`. */
export const nameIn = (id: string, path: string) => path.startsWith(id + '/') ? path.slice(id.length + 1) : path;

/** A document that its feature lists as its own. Instructions belong to every feature, and archived documents to none. */
export const ownDocument = (item: Artifact) => !item.archived && item.role !== 'instructions';

/** The documents that belong to no feature on the list: instructions, archived ones and loose files. */
export function looseDocuments(artifacts: readonly Artifact[], units: readonly DocumentUnit[]): Artifact[] {
  const ids = new Set(units.map(unit => unit.id));
  return artifacts.filter(item => !ownDocument(item) || !ids.has(item.featureId));
}

// Prepared once for each document. An edit replaces only the document it changes, so typing never prepares the others again.
const prepared = new WeakMap<Artifact, { head: string; texts: Array<{ id: string; text: string }> }>();
function prepare(item: Artifact) {
  let entry = prepared.get(item);
  if (!entry) prepared.set(item, entry = { head: fold(item.path), texts: [{ id: item.path, text: fold(item.content) }] });
  return entry;
}

/** What a search leaves, by ID or path. `found`: the document that holds the words, when the row does not show them. */
export type Found = Map<string, { found?: string }>;
export function searchDocuments(artifacts: readonly Artifact[], query: string): Found {
  const needles = wordsOf(query);
  return new Map(artifacts.flatMap(item => {
    const { head, texts } = prepare(item);
    const match = findWords(needles, head, texts);
    return match ? [[item.path, match] as const] : [];
  }));
}

/** `artifacts`: the documents whose text was read. Without them a feature is found by its name alone. */
export function searchUnits(units: readonly DocumentUnit[], artifacts: readonly Artifact[], query: string): Found {
  const needles = wordsOf(query);
  return new Map(units.flatMap(unit => {
    const own = artifacts.filter(item => item.featureId === unit.id && ownDocument(item)).map(prepare);
    const match = findWords(needles, [fold(unit.id), ...own.map(entry => entry.head)].join('\n'), own.flatMap(entry => entry.texts));
    return match ? [[unit.id, match] as const] : [];
  }));
}
