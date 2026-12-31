// Preloaded by tests/lifecycle-sync-cli.test.ts: an Azure and a Jira lab kept in LAB_STATE, and piped input that counts as a terminal.
import { readFileSync, writeFileSync } from 'node:fs';

const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const [actor, project] = ['41186335-61ee-46a1-b5af-6f7a244add04', '61186335-61ee-46a1-b5af-6f7a244add04'];
process.stdin.isTTY = process.stderr.isTTY = true;
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  const state = JSON.parse(readFileSync(process.env.LAB_STATE, 'utf8'));
  if (url.hostname.endsWith('.atlassian.net')) return jira(url, state);
  if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
  if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: project, name: 'Lab' });
  if (url.pathname.endsWith('/processconfiguration')) return Response.json({ taskBacklog: { workItemTypes: [{ name: 'Task' }] }, requirementBacklog: { workItemTypes: [{ name: 'User Story' }] } });
  if (url.pathname.endsWith('/backlogconfiguration')) return Response.json({ workItemTypeMappedStates: [] });
  if (options?.method === 'PATCH') {
    const edit = JSON.parse(String(options.body))[1];
    if (url.searchParams.get('validateOnly') !== 'true') {
      writeFileSync(process.env.LAB_STATE, JSON.stringify({ ...state, html: edit.value, revision: state.revision + 1, writes: state.writes + 1 }));
    }
    return Response.json({ id: Number(url.pathname.split('/').at(-1)), fields: { [criteria]: edit.value } });
  }
  if (url.pathname.endsWith('/workitemsbatch')) return Response.json({ value: [4, 5].map(id => ({ id, rev: state.revision, fields: {
    'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.ChangedBy': { id: actor }, 'System.WorkItemType': state.type ?? 'User Story',
    'System.Title': 'Booking', 'System.State': 'New', 'System.Description': '<p>Booking.</p>', [criteria]: state.html,
  } })).filter(({ id }) => JSON.parse(String(options.body)).ids.includes(id)) });
  return new Response('', { status: 404 });
};

/** Jira Cloud saves nothing through this lab: a test stands for the person who edits the issue by setting `saved`. */
function jira(url, state) {
  const updated = state.saved ? '2026-12-01T00:05:00.000+0000' : '2026-12-01T00:00:00.000+0000';
  const value = JSON.parse(state.saved ?? state.html);
  const history = state.saved ? [{ id: '900', created: updated, author: { accountId: actor }, items: [{ fieldId: 'customfield_10042' }] }] : [];
  if (url.pathname.endsWith('/myself')) return Response.json({ accountId: actor, displayName: 'Operator' });
  if (url.pathname.endsWith('/project/LAB')) return Response.json({ id: '100' });
  if (url.pathname.endsWith('/changelog')) return Response.json({ startAt: 0, total: history.length, isLast: true, values: history });
  if (url.pathname.endsWith('/editmeta')) return Response.json({ fields: { customfield_10042: { operations: ['set'] } } });
  if (url.pathname.endsWith('/issue/4')) return Response.json({ id: '4', key: 'LAB-4', fields: { project: { id: '100' }, summary: 'Booking',
    status: { name: 'To Do', statusCategory: { key: 'new' } }, issuetype: { id: '1', name: 'Story', subtask: false }, updated, issuelinks: [],
    description: null, customfield_10042: value } });
  return new Response('', { status: 404 });
}
