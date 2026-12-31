// The rule from a provider type to a kind (#471), without a reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { itemKind, type TypeMapping } from '../src/core/lifecycle-kinds.js';

const azure = (level?: 'portfolio' | 'requirement' | 'task' | 'bug') => ({ provider: 'azure-devops', level }) as const;
const jira = (hierarchyLevel?: number, subtask = false) => ({ provider: 'jira-cloud', hierarchyLevel, subtask }) as const;
const github = { provider: 'github-projects' } as const;

test('the profile decides first, by type ID and then by name', () => {
  const byId: TypeMapping = { type: { name: 'Task', id: '7' }, kind: 'requirement' };
  assert.equal(itemKind({ name: 'Task', id: '7' }, jira(0), [byId]), 'requirement');
  // The ID follows a type that was renamed, and the other type with that name keeps the rule of the provider.
  assert.equal(itemKind({ name: 'Renamed', id: '7' }, jira(0), [byId]), 'requirement');
  assert.equal(itemKind({ name: 'Task', id: '8' }, jira(0), [byId]), 'task');
  // An entry with an ID says which of the types with that name it means, so without the ID it proves nothing.
  assert.equal(itemKind({ name: 'Task' }, jira(0), [byId]), 'task');
  const byName: TypeMapping = { type: { name: 'Riesgo' }, kind: 'decision' };
  assert.equal(itemKind({ name: 'Riesgo', id: '9' }, jira(0), [byId, byName]), 'decision');
  assert.equal(itemKind({ name: 'Riesgo' }, azure(), [byName]), 'decision');
  assert.equal(itemKind({ name: 'Epic' }, azure('portfolio'), [{ type: { name: 'Epic' }, kind: 'requirement' }]), 'requirement');
});

test('each provider has its own rule', () => {
  assert.deepEqual((['portfolio', 'requirement', 'bug', 'task', undefined] as const).map(level => itemKind({ name: 'X' }, azure(level))),
    ['specification', 'requirement', 'requirement', 'task', undefined]);
  for (const name of ['Epic', 'Épica', 'Iniciativa']) for (const level of [1, 2]) assert.equal(itemKind({ name }, jira(level)), 'specification');
  assert.deepEqual([jira(-1), jira(-1, true), jira(0, true), jira(undefined, true)].map(type => itemKind({ name: 'Subtarea' }, type)), Array(4).fill('task'));
  for (const name of ['Story', 'Historia', 'Historia de usuario', 'Bug', 'Error']) assert.equal(itemKind({ name }, jira(0)), 'requirement');
  for (const name of ['Task', 'Tarea']) assert.equal(itemKind({ name }, jira(0)), 'task');
  // A level that was not received leaves the names of level 0, and an epic is not told by its name.
  assert.deepEqual([itemKind({ name: 'Story' }, jira()), itemKind({ name: 'Epic' }, jira())], ['requirement', undefined]);
  assert.equal(itemKind({ name: 'Riesgo' }, jira(0)), undefined);
  assert.deepEqual(['Feature', 'Bug', 'Task', 'Riesgo'].map(name => itemKind({ name, id: 'IT' }, github)), ['specification', 'requirement', 'task', undefined]);
  assert.equal(itemKind({ name: 'Issue' }, github), 'requirement');
  // Without an ID it is the card of an Issue with no type. With one, an organization called a type so.
  assert.equal(itemKind({ name: 'Issue', id: 'IT' }, github), undefined);
});

test('a type that was not received has no kind, unless a person mapped it as such', () => {
  for (const rule of [azure('requirement'), jira(1), github]) assert.equal(itemKind(undefined, rule, [{ type: { name: 'Task' }, kind: 'task' }]), undefined);
  assert.equal(itemKind({ name: 'REDACTED' }, github), undefined);
  assert.equal(itemKind({ name: 'REDACTED' }, github, [{ type: { name: 'Task' }, kind: 'task' }]), undefined);
  assert.equal(itemKind({ name: 'REDACTED' }, github, [{ type: { name: 'REDACTED' }, kind: 'requirement' }]), 'requirement');
});
