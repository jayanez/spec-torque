// Preloaded by tests/lifecycle-sync-cli.test.ts: an Azure lab kept in LAB_STATE, and piped input that counts as a terminal.
import { readFileSync, writeFileSync } from 'node:fs';

const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const [actor, project] = ['41186335-61ee-46a1-b5af-6f7a244add04', '61186335-61ee-46a1-b5af-6f7a244add04'];
process.stdin.isTTY = process.stderr.isTTY = true;
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  const state = JSON.parse(readFileSync(process.env.LAB_STATE, 'utf8'));
  if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
  if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: project, name: 'Lab' });
  if (options?.method === 'PATCH') {
    const edit = JSON.parse(String(options.body))[1];
    if (url.searchParams.get('validateOnly') !== 'true') {
      writeFileSync(process.env.LAB_STATE, JSON.stringify({ html: edit.value, revision: state.revision + 1, writes: state.writes + 1 }));
    }
    return Response.json({ id: Number(url.pathname.split('/').at(-1)), fields: { [criteria]: edit.value } });
  }
  if (url.pathname.endsWith('/workitemsbatch')) return Response.json({ value: [4, 5].map(id => ({ id, rev: state.revision, fields: {
    'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.ChangedBy': { id: actor }, 'System.WorkItemType': 'User Story',
    'System.Title': 'Booking', 'System.State': 'New', 'System.Description': '<p>Booking.</p>', [criteria]: state.html,
  } })).filter(({ id }) => JSON.parse(String(options.body)).ids.includes(id)) });
  return new Response('', { status: 404 });
};
