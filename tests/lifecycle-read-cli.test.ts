import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { LIFECYCLE_SNAPSHOT_LIMIT, parseSourceSnapshot, snapshotJson } from '../src/core/lifecycle.js';

const CARDS = 400;
// Answers each provider with more items than a snapshot holds, and refuses every other host.
const provider = `
const PAGE = 20, at = '2026-12-17T10:00:00Z', pageInfo = { hasNextPage: false, endCursor: null }, body = 'x'.repeat(2500);
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  const from = url.hostname === 'api.github.com' ? Number(JSON.parse(init.body).variables.after ?? 0) : 0;
  if (url.hostname === 'api.github.com') return Response.json({ data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: at,
    items: { totalCount: ${CARDS}, pageInfo: { hasNextPage: from + PAGE < ${CARDS}, endCursor: String(from + PAGE) }, nodes: Array.from({ length: PAGE }, (_, n) => from + n).map(i => ({ id: 'PVTI_' + i, type: 'ISSUE', isArchived: false, fieldValues: { nodes: [], pageInfo },
      content: { __typename: 'Issue', id: 'I_' + i, number: i + 1, repository: { nameWithOwner: 'fixture/repo' }, title: 'Card', body, state: 'OPEN', updatedAt: at, parent: null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 0 } } })) } } } } });
  if (url.hostname !== 'dev.azure.com') throw new Error('blocked');
  if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: '00000000-0000-4000-8000-000000000001', name: 'Lab' });
  if (url.pathname.endsWith('/processconfiguration')) return Response.json({ taskBacklog: { workItemTypes: [{ name: 'Task' }] }, requirementBacklog: { workItemTypes: [{ name: 'User Story' }] } });
  if (url.pathname.endsWith('/backlogconfiguration')) return Response.json({ workItemTypeMappedStates: [] });
  return Response.json({ value: JSON.parse(init.body).ids.map(id => ({ id, rev: 1, fields: { 'System.TeamProject': 'Lab', 'System.AreaPath': 'Lab', 'System.WorkItemType': 'User Story',
    'System.Title': 'Booking', 'System.State': 'New', 'Microsoft.VSTS.Common.AcceptanceCriteria': body }, relations: [] })) });
};`;

for (const [name, args] of Object.entries({
  'github-projects': ['--tenant', 'fixture', '--project', '7'],
  'azure-devops': ['--tenant', 'sandbox', '--project', 'Lab', '--area', 'Lab', '--ids', Array.from({ length: CARDS }, (_, i) => i + 1).join(',')],
})) {
  test(`what lifecycle-read prints for a ${name} capture that was cut can be read back`, () => {
    const run = spawnSync(process.execPath, ['--import', 'tsx', '--import', 'data:text/javascript,' + encodeURIComponent(provider), 'src/cli.ts', 'lifecycle-read', name, ...args], {
      encoding: 'utf8', timeout: 30_000, maxBuffer: 4 * LIFECYCLE_SNAPSHOT_LIMIT,
      env: { PATH: process.env.PATH, SPECTORQUE_GITHUB_TOKEN: 'synthetic', SPECTORQUE_AZURE_ACCESS_TOKEN: 'synthetic' },
    });
    assert.equal(run.status, 0, run.stderr);
    const capture = parseSourceSnapshot(run.stdout);
    assert.ok(capture.items.length > 0 && capture.items.length < CARDS);
    // Indented, as a small capture is printed, it would be refused.
    assert.ok(Buffer.byteLength(snapshotJson(capture, 2)) > LIFECYCLE_SNAPSHOT_LIMIT);
  });
}
