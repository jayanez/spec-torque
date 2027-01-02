import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldIdentifier, outsideName } from '../src/web/capture-model.js';

test('our own field names are never presented as the provider\'s', () => {
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) {
    for (const id of ['title', 'body', 'state', 'content-id', 'project-item-type', 'project-archived', 'parent-project-item']) {
      assert.deepEqual(fieldIdentifier(provider, id), { source: 'spectorque', value: id }, provider + ' ' + id);
    }
  }
});

test('a provider field is named by the identifier the provider gives it', () => {
  assert.deepEqual(fieldIdentifier('azure-devops', 'Microsoft.VSTS.Common.AcceptanceCriteria'), { source: 'azure', value: 'Microsoft.VSTS.Common.AcceptanceCriteria' });
  assert.deepEqual(fieldIdentifier('jira-cloud', 'customfield_10042'), { source: 'jira', value: 'customfield_10042' });
  assert.deepEqual(fieldIdentifier('github-projects', 'project-field:PVTF_1'), { source: 'github', value: 'PVTF_1' });
});

test('an identifier of unknown origin is not given one', () => {
  assert.deepEqual(fieldIdentifier('jira-cloud', 'Microsoft.VSTS.Common.AcceptanceCriteria'), { source: 'unknown', value: 'Microsoft.VSTS.Common.AcceptanceCriteria' });
  assert.deepEqual(fieldIdentifier('github-projects', 'customfield_1'), { source: 'unknown', value: 'customfield_1' });
  assert.deepEqual(fieldIdentifier('azure-devops', 'risk'), { source: 'unknown', value: 'risk' });
});

test('an item outside a capture is named only when its identifier is how people call it', () => {
  assert.equal(outsideName('azure-devops', '205'), '#205');
  assert.equal(outsideName('jira-cloud', 'LAB-9'), 'LAB-9');
  assert.equal(outsideName('github-projects', 'fixture/booking#9'), 'fixture/booking#9');
  assert.equal(outsideName('jira-cloud', '10009'), undefined);
  assert.equal(outsideName('github-projects', 'PVTI_lADOAbcd'), undefined);
});
