import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact } from '../src/core.js';
import type { ArtifactSet } from '../src/core.js';
import { buildArtifacts } from '../src/core/builder.js';

// H429 (#429), Amendment H429-2: rule clauses that the independent review found no frozen twin pins (docs/precision-h429.md).
const c13 = async (artifacts: ArtifactSet['artifacts'], decisions?: ArtifactSet['decisions']) => {
  const p = (await analyze({ name: 'h429b', artifacts, ...decisions ? { decisions } : {} })).practices.find(x => x.id === 'C1.3')!;
  return [p.status, p.reasonCode, p.reasonParams.ids];
};
const docs = (criteria: string, cites: string) => [
  classifyArtifact('specs/001-summary/spec.md', `# Summary\n\n- FR-001: The system MUST show the summary.\n\n## Success Criteria\n\n${criteria}\n`),
  classifyArtifact('specs/001-summary/tasks.md', `# Tasks\n\n- [ ] T001 Do (${cites})\n`),
];
const met = ['supported', 'reason.check-satisfied', undefined], uncited = (ids: string) => ['partial', 'reason.uncited-success-criteria', ids];
const criterion = '- SC-001: Responses MUST arrive in under 2 seconds.';

test('an ID that starts an indented continuation is no criterion (R1)', async () => {
  assert.deepEqual(await c13(docs('- Responses are measured as in\n  SC-001: they MUST arrive in under 2 seconds.', 'FR-001')), met);
});

test('a citation is read at word boundaries (R3)', async () => {
  for (const other of ['XSC-001', 'SC-001x', 'SC-0011']) assert.deepEqual(await c13(docs(criterion, `FR-001, ${other}`)), uncited('SC-001'), other);
  assert.deepEqual(await c13(docs(criterion, 'FR-001, [SC-001]')), met);
});

test('a criterion under a configured open-decision heading is still a unit (recorded limit)', async () => {
  assert.deepEqual(await c13(docs(`## Open decisions\n\n${criterion}`, 'FR-001'), { markers: [], headings: ['Open decisions'] }), uncited('SC-001'));
});

test('the builder numbers criteria only where the repository does, and then leaves one with a modal uncited (recorded limit)', async () => {
  const answers = { name: 'Totals', purpose: 'Show totals', actors: 'Operator', behavior: 'The system MUST show the totals.', success: 'Responses MUST arrive in under 2 seconds.', exclusions: 'None.', dependencies: 'None.', failures: 'None.', privacy: 'None.', language: 'en' } as const;
  assert.deepEqual(await c13(buildArtifacts(answers)), met);
  const draft = buildArtifacts({ ...answers, feature: 'specs/001-summary' }, docs(criterion, 'FR-001, SC-001'));
  assert.deepEqual(await c13(draft), uncited('SC-001'));
});
