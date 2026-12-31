// What an item of a provider is read as (#471): one rule for the three readers. Host-independent; nothing here makes a request.
import type { LifecycleItemV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';

type ItemKind = LifecycleItemV1['kind'];
type ItemType = NonNullable<LifecycleItemV1['type']>;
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

/** The types that the item lists of the Workbench offer. The readers take more: the lists change with the screens that
 *  let a person choose how a type is read (#471). */
export const offeredTypes = {
  'azure-devops': ['User Story', 'Product Backlog Item', 'Requirement', 'Task'],
  'jira-cloud': ['Story', 'Historia', 'Historia de usuario', 'Task', 'Tarea'],
} as const satisfies Record<string, readonly string[]>;
