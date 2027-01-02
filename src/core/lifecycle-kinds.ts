// What an item of a provider is read as (#471): one rule for the three readers. Host-independent; nothing here makes a request.
import type { LifecycleItemV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';

export type ItemKind = LifecycleItemV1['kind'];
export type ItemType = NonNullable<LifecycleItemV1['type']>;
export type TypeMapping = NonNullable<SourceProfileV1['types']>[number];

/** What a provider says of a type besides its name. */
export type TypeRule =
  /** `level`: where the process of the project has the type. Undefined when it is on no backlog and is not a bug. */
  | { provider: 'azure-devops'; level?: 'portfolio' | 'requirement' | 'task' | 'bug' }
  /** `hierarchyLevel`: undefined when Jira did not send it. */
  | { provider: 'jira-cloud'; subtask: boolean; hierarchyLevel?: number }
  | { provider: 'github-projects' };

const azureLevels = { portfolio: 'specification', requirement: 'requirement', bug: 'requirement', task: 'task' } as const;
/** Stories, tasks and bugs share level 0 in Jira, so only their name tells them apart. An issue names its type as the
 *  project does, which can be in Spanish. */
const jiraNames = new Map<string, ItemKind>([
  ['Story', 'requirement'], ['Historia', 'requirement'], ['Historia de usuario', 'requirement'], ['Bug', 'requirement'], ['Error', 'requirement'],
  ['Task', 'task'], ['Tarea', 'task'],
]);
/** The issue types that GitHub gives to every account. An Issue without a type is recorded as `Issue`, with no ID. */
const githubNames = new Map<string, ItemKind>([['Feature', 'specification'], ['Bug', 'requirement'], ['Task', 'task']]);

/** A type that the provider's rule gives no kind, with what a person chose for it. */
export interface TypeRow { type?: ItemType; count?: number; kind?: ItemKind }
export const typeKey = (type: ItemType | undefined) => type && (type.id === undefined ? 'name:' + type.name : 'id:' + type.id);

/** What a person decided for a type: by its ID, and otherwise by its name. A mapping with an ID means only that type. */
export const mappedKind = (type: ItemType | undefined, mappings: readonly TypeMapping[] = []): ItemKind | undefined => type && (
  mappings.find(entry => entry.type.id !== undefined && entry.type.id === type.id) ??
  mappings.find(entry => entry.type.id === undefined && entry.type.name === type.name))?.kind;

/** The kind of an item: what the profile says, then the rule of its provider. Undefined for a type that is not read,
 *  which the caller names and counts. A type that was not received, `REDACTED` or undefined, is one of them. */
export function itemKind(type: ItemType | undefined, rule: TypeRule, mappings?: readonly TypeMapping[]): ItemKind | undefined {
  const mapped = mappedKind(type, mappings);
  if (!type || mapped) return mapped;
  switch (rule.provider) {
    case 'azure-devops': return rule.level && azureLevels[rule.level];
    case 'jira-cloud':
      if (rule.subtask || (rule.hierarchyLevel ?? 0) < 0) return 'task';
      return (rule.hierarchyLevel ?? 0) > 0 ? 'specification' : jiraNames.get(type.name);
    case 'github-projects': return type.id === undefined && type.name === 'Issue' ? 'requirement' : githubNames.get(type.name);
  }
}

/** In the order of their names, so that a row keeps its place. `unread`: the counts of the provider, which can reach
 *  beyond the items of the list. `uncounted`: there is no true count. `kept`: the types that have a row anyway. */
export function typeRows({ options, unread, uncounted }: { options: readonly { id: string; disabled?: boolean; type?: ItemType }[];
  unread?: readonly { type: string | ItemType; count?: number }[]; uncounted?: boolean }, mappings: readonly TypeMapping[],
  kept: readonly ItemType[] = []): TypeRow[] {
  const rows = new Map<string, TypeRow>();
  for (const { disabled, type } of options) {
    if (!disabled) continue;
    const key = typeKey(type) ?? '';
    const row = rows.get(key) ?? { ...(type ? { type } : {}), count: 0 };
    rows.set(key, { ...row, count: row.count! + 1 });
  }
  for (const { type: named, count } of unread ?? []) {
    const type = typeof named === 'string' ? { name: named } : named;
    const key = typeKey(type)!;
    rows.set(key, { type: rows.get(key)?.type ?? type, count });
  }
  // A mapping stays on screen, so that it can be taken back, also when the list holds nothing of that type.
  for (const type of [...mappings.map(entry => entry.type), ...kept]) {
    const key = typeKey(type)!;
    if (rows.has(key)) continue;
    const count = options.filter(option => typeKey(option.type) === key).length;
    rows.set(key, { type, ...(count && { count }) });
  }
  return [...rows.values()].sort((a, b) => (a.type?.name ?? '').localeCompare(b.type?.name ?? '')).map(({ count, ...known }) => {
    const row: TypeRow = uncounted || count === undefined ? known : { ...known, count };
    const kind = mappedKind(row.type, mappings);
    return kind ? { ...row, kind } : row;
  });
}
