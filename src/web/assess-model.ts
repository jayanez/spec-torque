// The assessment of a capture in the Workbench (#488): what a person chose, held as the profile that the CLI would read,
// and the passage behind each line. It runs in memory and stores nothing.
import { assessLifecycle, evidenceOrigin, type LifecycleAssessment } from '../core/lifecycle-assessment.js';
import { assessmentChoices, defaultFeatures, defaultProfile, type LeftOut } from '../core/lifecycle-defaults.js';
import type { SourceProfileV1 } from '../core/lifecycle-profile.js';
import { visibleControls, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import { itemNames } from './CaptureItems.js';
import { outsideName, readable, shortKeys, sortItems, treeOrder, type Item } from './capture-model.js';

type ProfileFeature = NonNullable<SourceProfileV1['features']>[number];
export type PlanChoice = NonNullable<ProfileFeature['plan']>;
/** What a person changed of one feature. Null goes back to the default items, or to no plan. */
export interface Edit { items?: string[] | null; plan?: PlanChoice | null }
export type Edits = Readonly<Record<string, Edit>>;
/** The documents of the open repository that a plan can name, by path. */
export type Files = ReadonlyMap<string, string>;

/**
 * The profile of a choice: the opened one with what a person changed. Without either there is none, and the assessment is
 * the CLI's own default. A profile that chooses no features gets all the default ones, so that it leaves nothing out.
 */
export function composeProfile(snapshot: SourceSnapshotV1, opened: SourceProfileV1 | undefined, edits: Edits): SourceProfileV1 | undefined {
  const changed = Object.entries(edits).filter(([, edit]) => edit.items !== undefined || edit.plan !== undefined);
  if (!changed.length) return opened;
  const base = opened ?? defaultProfile(snapshot);
  const features: ProfileFeature[] = (base.features?.length ? base.features : defaultFeatures(snapshot).map(({ id }) => ({ id }))).map(entry => ({ ...entry }));
  for (const [id, { items, plan }] of changed) {
    let entry = features.find(candidate => candidate.id === id);
    if (!entry) features.push(entry = { id });
    if (items === null) delete entry.items; else if (items) entry.items = items;
    if (plan === null) delete entry.plan; else if (plan) entry.plan = plan;
  }
  return { ...base, schemaVersion: '1.1', features };
}

/**
 * The items of a feature after one is ticked or unticked. `members` are those chosen now, the head first, and `usual` the
 * default ones. One that was not read stays: without it an incomplete feature could get a total. Null goes back to the
 * default items, unless the opened profile writes those of this feature (`written`).
 */
export function toggledItems(members: readonly string[], id: string, on: boolean, usual: readonly string[], written: boolean): string[] | null {
  const [head, ...others] = members;
  const chosen = others.filter(member => member !== id);
  if (on) chosen.push(id);
  const same = !written && chosen.length === usual.length && usual.every(member => chosen.includes(member));
  return same ? null : [head, ...chosen];
}

/** What a person calls each item of a capture, as its list does, in the order of the list. */
export interface ItemLabels { items: Item[]; label: (id: string) => string }
export function captureLabels(language: Language, snapshot: SourceSnapshotV1): ItemLabels {
  const { provider } = snapshot.source;
  const items = treeOrder(sortItems(snapshot.items), snapshot.unread).map(row => row.item);
  const names = itemNames(language, items, provider);
  const keys = shortKeys(snapshot.items, provider);
  const unreadKeys = new Map(snapshot.unread?.flatMap(entry => entry.keys ?? []).map(({ id, key }) => [id, key]));
  return { items, label: id => {
    const name = names.get(id) ?? unreadKeys.get(id) ?? outsideName(provider, id) ??
      `${t(language, 'lifecycle.reading.outside')} (ID ${id})`;
    const key = keys.get(id);
    return visibleControls(key && key !== name ? `${key} ${name}` : name);
  } };
}

/** The features to choose from: those of the profile first, then the other default ones. */
export const featureIds = (snapshot: SourceSnapshotV1, profile?: SourceProfileV1): string[] =>
  [...new Set([...profile?.features?.map(({ id }) => id) ?? [], ...defaultFeatures(snapshot).map(({ id }) => id)])];

/** One feature as it will be assessed. A repository plan without its file is not read, and the result says so. */
export function chooseFeature(snapshot: SourceSnapshotV1, profile: SourceProfileV1 | undefined, feature: string, files: Files) {
  const plan = profile?.features?.find(entry => entry.id === feature)?.plan;
  const content = plan?.from === 'repository' ? files.get(plan.path) : undefined;
  return assessmentChoices(snapshot, { profile, feature,
    ...plan?.from === 'repository' && content !== undefined && { planFile: { path: plan.path, content } } });
}

/** What an assessment came from, besides the capture. A result with another one is out of date. */
export function choiceSignature(snapshot: SourceSnapshotV1, profile: SourceProfileV1 | undefined, feature: string, files: Files): string {
  const { features, ...read } = profile ?? defaultProfile(snapshot);
  const entry = features?.find(candidate => candidate.id === feature) ?? { id: feature };
  return JSON.stringify([read.fields, read.bindings, entry, entry.plan?.from === 'repository' ? files.get(entry.plan.path) ?? null : null]);
}

/** Whether two captures are one: the same content, whatever time and revision they say. */
export const sameCapture = (a: SourceSnapshotV1, b: SourceSnapshotV1) => a === b || JSON.stringify(a) === JSON.stringify(b);

export interface Run { snapshot: SourceSnapshotV1; signature: string; result: LifecycleAssessment; leftOut: LeftOut }
export async function runAssessment(snapshot: SourceSnapshotV1, profile: SourceProfileV1 | undefined, feature: string, files: Files): Promise<Run> {
  const signature = choiceSignature(snapshot, profile, feature, files);
  const { profile: used, features, outside, broken } = chooseFeature(snapshot, profile, feature, files);
  const [result] = await assessLifecycle(snapshot, used, features);
  return { snapshot, signature, result, leftOut: { outside, broken } };
}

/** A line that a result cites: where it comes from, or only its text when it was added for reading or is in a file. */
export interface Passage {
  /** The line as the analyzer read it. */
  line: string;
  /** A repository plan. */
  file?: { path: string; line: number };
  /** Absent for a line that was added for reading. */
  source?: { itemId: string; fieldId: string; revision: string; firstLine: number; lastLine: number; text: string; received?: string };
  /** The item whose document holds an added line. */
  itemId?: string;
}

/** The node at a JSON pointer. */
const at = (value: unknown, pointer: string) => pointer.split('/').slice(1)
  .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], value);

/**
 * Where a cited line comes from: a repository plan, a field of the capture, or only the item whose document holds a line
 * added for reading. It does not read the value of the field.
 */
export function placeOf(snapshot: SourceSnapshotV1, result: LifecycleAssessment, { path, line }: { path: string; line: number }) {
  if (result.repositoryPlan?.path === path) return { file: { path, line } };
  const origin = evidenceOrigin(result, { path, line });
  const field = origin && snapshot.items.find(item => item.id === origin.itemId)?.fields.find(candidate => candidate.id === origin.fieldId);
  return origin && field?.coverage === 'observed' ? { origin, field } : { itemId: result.documents.find(candidate => candidate.path === path)?.itemId };
}

export function passageOf(snapshot: SourceSnapshotV1, result: LifecycleAssessment, { path, line }: { path: string; line: number }): Passage {
  const document = result.documents.find(candidate => candidate.path === path);
  const plan = result.repositoryPlan?.path === path ? result.repositoryPlan : undefined;
  const text = (document?.content ?? plan?.content ?? '').split('\n')[line - 1] ?? '';
  const { file, origin, field, itemId } = placeOf(snapshot, result, { path, line });
  if (file) return { line: text, file };
  if (!origin || field.coverage !== 'observed') return { line: text, itemId };
  const { original, format, firstLine } = field.evidence;
  let shown = original.split('\n').slice(origin.firstLine - firstLine, origin.lastLine - firstLine + 1).join('\n');
  let received: string | undefined;
  if (format === 'html' && origin.startOffset !== undefined) {
    received = original.slice(origin.startOffset, origin.endOffset);
    shown = readable({ format, original: received });
  } else if (format === 'adf-json' && origin.pointer !== undefined) {
    received = JSON.stringify(at(JSON.parse(original), origin.pointer));
    shown = readable({ format, original: received });
    if (origin.lineInBlock !== undefined) shown = shown.split('\n')[origin.lineInBlock - 1] ?? shown;
  }
  return { line: text, source: { itemId: origin.itemId, fieldId: origin.fieldId, revision: origin.revision.value,
    firstLine: origin.firstLine, lastLine: origin.lastLine, text: shown, ...received !== undefined && received !== shown && { received } } };
}
