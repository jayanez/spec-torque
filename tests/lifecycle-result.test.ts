import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { analyze } from '../src/core/analyze.js';
import { assessLifecycle, evidenceOrigin, type FeatureChoice, type LifecycleAssessment } from '../src/core/lifecycle-assessment.js';
import { defaultFeatures, defaultProfile } from '../src/core/lifecycle-defaults.js';
import { parseSourceSnapshot, type LifecycleItemV1, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { assessmentGaps, FILE_FORM_PRACTICES, groupFindings, lifecycleReport } from '../src/core/lifecycle-report.js';
import { LimitError } from '../src/core/limits.js';
import type { Artifact, Assessment } from '../src/core/types.js';
import { written, type Format } from './lifecycle-written.js';

type Kind = LifecycleItemV1['kind'];
type Field = LifecycleItemV1['fields'][number];
type Provider = SourceSnapshotV1['source']['provider'];
type Unread = NonNullable<SourceSnapshotV1['unread']>[number];

const AZURE_CRITERIA = 'Microsoft.VSTS.Common.AcceptanceCriteria';
/** What each reader records: its format and its criteria field, which GitHub lacks. */
const providers: { provider: Provider; origin: string; format: Format; criteria?: string }[] = [
  { provider: 'azure-devops', origin: 'https://dev.azure.com', format: 'html', criteria: AZURE_CRITERIA },
  { provider: 'jira-cloud', origin: 'https://x.atlassian.net', format: 'adf-json', criteria: 'customfield_10032' },
  { provider: 'github-projects', origin: 'https://github.com', format: 'markdown' },
];
const observed = (id: string, original: string, format: Format | 'text' = 'markdown', revision = '7'): Field =>
  ({ id, coverage: 'observed', evidence: { format, original, firstLine: 1, revision: { kind: 'provider', value: revision } } });
const item = (id: string, kind: Kind, parent: string | undefined, children: string[], ...fields: Field[]): LifecycleItemV1 => ({
  id, key: 'K-' + id, kind, coverage: 'observed', fields: [observed('title', 'Item ' + id, 'text'), ...fields], dependencies: [], type: { name: 'Any' },
  parent: parent ? { coverage: 'observed', id: parent } : { coverage: 'absent' },
  links: { coverage: 'observed', entries: children.map(target => ({ kind: 'child', name: 'child', target })) },
  stateCategory: 'open', milestones: { coverage: 'unknown' },
});
const capture = (items: LifecycleItemV1[], { provider, origin } = providers[2] as { provider: Provider; origin: string }, unread: Unread[] = []): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source: { provider, origin, projectId: 'p' }, mode: 'external-only', language: 'en',
  capturedAt: '2026-12-31T10:00:00Z', revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: 'partial', items, unread,
  milestones: { coverage: 'unknown', entries: [] },
});
const body = (markdown: string, format: Format = 'markdown') => observed('body', written(format, markdown.split('\n\n')), format);
const assess = async (snapshot: SourceSnapshotV1, more: Partial<FeatureChoice> = {}, at = 0) => {
  const feature = { ...defaultFeatures(snapshot)[at], ...more };
  return (await assessLifecycle(snapshot, defaultProfile(snapshot), [feature]))[0];
};
const local = (documents: [Artifact['role'], string][]) => analyze({ name: 'x', artifacts: documents.map(([role, content]) =>
  ({ path: `specs/001/${role}.md`, content, role, framework: 'generic' as const, featureId: 'specs/001', archived: false })) });
const findings = (a: Assessment) => a.findings.map(f => `${f.severity} ${f.code} ${f.params.id ?? f.params.term ?? ''} ${f.evidence[0].text}`).sort();
const statuses = (a: Assessment) => a.practices.map(p => `${p.id} ${p.status} ${p.reasonCode}`);

const words = {
  en: {
    description: '# Booking\n\n## Requirements\n\n- FR-001: The system MUST store a booking within 2 seconds.\n- FR-002: The system MUST NOT charge a user twice.\n- The system MUST respond quickly.\n\nUsers see their bookings.',
    criteria: '## Acceptance criteria\n\n- Given a user, when payment fails, then the system shows an error.',
    plan: '# Plan\n\n## Technical context\n\nThe architecture has one booking service.\n\n- Phase 1: store bookings for FR-001 and FR-009.',
    tasks: '# Tasks\n\n## Work\n\n- [ ] T001 Store bookings (FR-001)\n- [ ] T002 Refuse a second charge (FR-002)',
  },
  es: {
    description: '# Reservas\n\n## Requisitos\n\n- RF-001: El sistema DEBE guardar una reserva en 2 segundos.\n- RF-002: El sistema NO DEBE cobrar dos veces a un usuario.\n- El sistema DEBE responder rápido.\n\nLos usuarios ven sus reservas.',
    criteria: '## Criterios de aceptación\n\n- Dado un usuario, cuando falla el pago, entonces el sistema muestra un error.',
    plan: '# Plan\n\n## Contexto técnico\n\nLa arquitectura tiene un servicio de reservas.\n\n- Fase 1: guardar reservas para RF-001 y RF-009.',
    tasks: '# Tareas\n\n## Trabajo\n\n- [ ] T001 Guardar reservas (RF-001)\n- [ ] T002 Rechazar un segundo cargo (RF-002)',
  },
};
/** A story with its task and, as a child that is not in the specification, its plan. */
const booking = (source: typeof providers[number], text: typeof words.en) => {
  const { format, criteria } = source;
  const fields = criteria ? [body(text.description, format), observed(criteria, written(format, text.criteria.split('\n\n')), format)]
    : [body(`${text.description}\n\n${text.criteria}`, format)];
  return capture([item('1', 'requirement', undefined, ['2', '3'], ...fields),
    item('2', 'task', '1', [], body(text.tasks, format)), item('3', 'requirement', '1', [], body(text.plan, format), ...criteria ? [{ id: criteria, coverage: 'absent' } as const] : [])], source);
};

test('the defaults give a spec of each provider the findings and the score of the same local files', async () => {
  for (const text of Object.values(words)) {
    const files = await local([['spec', `${text.description}\n\n${text.criteria}`], ['plan', text.plan], ['tasks', text.tasks]]);
    assert.ok(files.findings.length >= 3 && files.summary.score !== null);
    for (const source of providers) {
      const snapshot = booking(source, text);
      assert.deepEqual(defaultFeatures(snapshot), [{ id: '1', items: ['2', '3'] }]);
      const plans: NonNullable<FeatureChoice['plan']>[] = [{ from: 'item', itemId: '3' }, { from: 'repository', path: 'specs/001/plan.md', content: text.plan }];
      for (const plan of plans) {
        const result = await assess(snapshot, { plan, items: plan.from === 'item' ? ['2', '3'] : ['2'] });
        assert.deepEqual(findings(result.assessment), findings(files), source.provider);
        assert.deepEqual(statuses(result.assessment), statuses(files), source.provider);
        assert.deepEqual(result.assessment.dimensions, files.dimensions);
        assert.deepEqual(result.assessment.summary, files.summary);
        assert.deepEqual([result.missing, result.unread, result.withheld], [[], [], {}]);
        for (const { evidence } of [...result.assessment.findings, ...result.assessment.practices]) for (const line of evidence) {
          if (line.path === result.repositoryPlan?.path) continue;
          const origin = evidenceOrigin(result, line)!;
          assert.equal(origin.revision.value, '7');
          const fields = snapshot.items.find(entry => entry.id === origin.itemId)!.fields;
          assert.ok(fields.some(field => field.id === origin.fieldId && field.coverage === 'observed' && field.evidence.format === source.format));
        }
      }
    }
  }
});

test('without a plan there is no total, and the result names it in both languages', async () => {
  const snapshot = booking(providers[0], words.en);
  const result = await assess(snapshot, { items: ['2'] });
  assert.equal(result.assessment.summary.score, null);
  assert.ok(result.assessment.dimensions.some(dimension => dimension.score !== null));
  assert.deepEqual(assessmentGaps(result, 'en'), { incomplete: ['The plan is missing.'], listed: [] });
  assert.deepEqual(assessmentGaps(result, 'es'), { incomplete: ['Falta el plan.'], listed: [] });
});

test('what was not read is named with its items, apart from what does not belong to the feature', async () => {
  const unread = (id: string, coverage: 'unknown' | 'forbidden' = 'unknown'): Field => ({ id, coverage });
  const snapshot = capture([item('1', 'requirement', undefined, ['2', '4', '9'], unread('body'), observed(AZURE_CRITERIA, 'Why.')),
    item('2', 'requirement', '1', [], unread('body'), unread(AZURE_CRITERIA, 'forbidden')), item('4', 'task', '1', [], body('x'))], providers[0],
  [{ reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['9'], count: 2 }, { reason: 'outside-scope', itemIds: ['8'], count: 1 }]);
  const result = await assess(snapshot, { plan: { from: 'repository', path: 'plan.md' } });
  assert.deepEqual(assessmentGaps(result, 'en'), {
    incomplete: [
      'The plan "plan.md" was not read.',
      '1 item not read (type not mapped, type "Risk"): "9"',
      '1 item not read (type not mapped, type "Risk"), which the capture does not name',
      'Acceptance criteria of 1 item not read (no permission): "K-2"',
      'Description of 2 items not read (not received): "K-1", "K-2"',
    ],
    listed: ['1 item not read (outside the scope): "8"'],
  });
  const spanish = assessmentGaps(result, 'es');
  assert.deepEqual([spanish.incomplete.length, spanish.listed.length], [5, 1]);
  assert.ok(spanish.incomplete.includes('Descripción de 2 elementos sin leer (no recibido): "K-1", "K-2"'));
  const unknown = await assess(capture([{ ...item('1', 'requirement', undefined, [], body('x')), parent: { coverage: 'unknown' } }]));
  assert.ok(assessmentGaps(unknown, 'en').incomplete.includes('The parent of "K-1" is not known: a specification above it may not have been read.'));
});

test('a card without access outside the feature is listed, and moves nothing', async () => {
  const card: LifecycleItemV1 = { ...item('card', 'task', undefined, []), coverage: 'unknown', parent: { coverage: 'forbidden' },
    fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }] };
  const story = item('1', 'requirement', undefined, [], body('- FR-001: The system MUST store it within 2 seconds.'));
  const [without, beside] = [await assess(capture([story])), await assess(capture([story, card]))];
  assert.deepEqual(beside.unread, [{ roles: [], reason: 'forbidden', itemIds: ['card'] }]);
  assert.deepEqual([beside.assessment.practices, beside.assessment.findings, beside.assessment.summary],
    [without.assessment.practices, without.assessment.findings, without.assessment.summary]);
});

test('a card outside the feature is not said to define an ID while the specification of the feature is unread', async () => {
  const typed = (type: string, archived: string) => [observed('project-item-type', type, 'text'), observed('project-archived', archived, 'text')];
  const old = item('old', 'requirement', undefined, [], ...typed('ISSUE', 'true'), body('FR-001: The system MUST log.'));
  const task = item('2', 'task', '1', [], body('- [ ] T001 Log (FR-001)'));
  const run = (own: Field) => assess(capture([item('1', 'requirement', undefined, ['2'], own), task, old]));
  assert.deepEqual((await run(body('Why.'))).ineligible, [{ itemId: 'old', reason: 'archived', defines: ['FR-001'] }]);
  assert.deepEqual((await run({ id: 'body', coverage: 'unknown' })).ineligible, []);
});

test('the result counts the quotes, code blocks and headings that give no finding, in each format', async () => {
  const markdown = '# Booking\n\n> The system MUST be fast.\n\n```\nThe system MUST be quick.\n```\n\nThe system MUST store it.';
  const html = '<h1>Booking</h1><blockquote><p>The system MUST be fast.</p></blockquote><pre>The system MUST be quick.</pre><p>The system MUST store it.</p>';
  const line = (text: string) => ({ type: 'text', text });
  const adf = JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'heading', attrs: { level: 1 }, content: [line('Booking')] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [line('The system MUST be fast.')] }] },
    { type: 'codeBlock', content: [line('The system MUST be quick.')] }, { type: 'paragraph', content: [line('The system MUST store it.')] }] });
  for (const [format, original] of [['markdown', markdown], ['html', html], ['adf-json', adf]] as const) {
    const result = await assess(capture([item('1', 'requirement', undefined, [], observed('body', original, format))]));
    assert.deepEqual(result.notEvaluated, { quotes: 1, codeBlocks: 1, headings: 1 }, format);
    assert.deepEqual(findings(result.assessment).map(text => text.split(' ')[1]), ['I1.2.missing-identifier']);
  }
});

test('a definition in another feature returns to its own item', async () => {
  const snapshot = capture([item('1', 'requirement', undefined, ['2'], body('Why.')), item('2', 'task', '1', [], body('- [ ] T001 Log (FR-005)')),
    item('5', 'requirement', undefined, [], body('Intro.\n\n- FR-005: The system MUST log.'))]);
  const result = await assess(snapshot);
  const finding = result.assessment.findings.find(f => f.code === 'I2.3.defined-outside-scope')!;
  const { path, line } = finding.params as { path: string; line: number };
  assert.deepEqual([evidenceOrigin(result, { path, line })?.itemId, evidenceOrigin(result, { path, line })?.firstLine], ['5', 3]);
  const report = lifecycleReport(result, 'en');
  assert.match(report, /it is defined outside it, at `K-5`:3\./);
  assert.doesNotMatch(report, /external\//);
});

test('lines without an ID are one group per item, also when two items hold the same text', async () => {
  const same = body('- The system MUST store it.\n- The system MUST log it.');
  const result = await assess(capture([item('1', 'specification', undefined, ['2', '3'], body('Why.')), item('2', 'requirement', '1', [], same),
    item('3', 'requirement', '1', [], same)]));
  const { withoutIds, others } = groupFindings(result);
  assert.deepEqual(withoutIds.map(group => [group.item.itemId, group.item.key, group.findings.length]), [['2', 'K-2', 2], ['3', 'K-3', 2]]);
  for (const group of withoutIds) for (const finding of group.findings) assert.equal(evidenceOrigin(result, finding.evidence[0])!.itemId, group.item.itemId);
  assert.ok(others.every(finding => finding.code !== 'I1.2.missing-identifier'));
  // Nothing is left out: the groups and the rest are the findings of the assessment.
  assert.equal(withoutIds.flatMap(group => group.findings).length + others.length, result.assessment.findings.length);
  assert.match(lifecycleReport(result, 'en'), /2 lines without an ID\. The item has a stable ID: `K-2`\./);
  assert.match(lifecycleReport(result, 'es'), /2 líneas sin ID\. El elemento tiene un ID estable: `K-3`\./);
});

test('nine practices depend on the form of a file, are scored as in one, and carry their label', async () => {
  assert.deepEqual([...FILE_FORM_PRACTICES].sort(), ['C1.3', 'C2.2', 'C2.3', 'I1.1', 'I1.2', 'I1.3', 'I2.4', 'I3.1', 'I3.2']);
  const result = await assess(booking(providers[1], words.en), { plan: { from: 'item', itemId: '3' } });
  for (const [language, label] of [['en', 'Depends on the form of a file'], ['es', 'Depende de la forma de un archivo']] as const) {
    const sections = lifecycleReport(result, language).split('\n### ').slice(1);
    assert.equal(sections.length, 40);
    for (const section of sections) assert.equal(section.includes(label), FILE_FORM_PRACTICES.has(section.split(' ')[0]), section.split('\n')[0]);
  }
});

test('the report says what it holds, its choices, and where each passage comes from', async () => {
  const snapshot = booking(providers[0], words.en);
  const result = await assess(snapshot, { plan: { from: 'item', itemId: '3' } });
  const report = lifecycleReport(result, 'en');
  assert.match(report, /^# SpecTorque private report: `Item 1`\n\nThis file contains the text of 3 provider items\. Store it where only the right people can read it\.\n/);
  for (const expected of [`\`${result.assessment.id}\``, '- Source: azure-devops · `https://dev.azure.com`', '2026-12-31T10:00:00Z', '- Plan: `K-3`', 'Score: ', 'Not checked for findings: 7 headings',
    '`K-1` · `Item 1`', `\`K-1\` · \`${AZURE_CRITERIA}\` · \`7\` · `, '- **warning** Unbounded wording: “quickly”. (`K-1` · `body` · `7` · '])
    assert.ok(report.includes(expected), expected + '\n' + report);
  assert.doesNotMatch(report, /external\/|[ \t]\n/);
  const spanish = lifecycleReport(result, 'es');
  assert.match(spanish, /^# Informe privado de SpecTorque: `Item 1`\n\nEste archivo contiene el texto de 3 elementos del proveedor\. Guárdalo donde solo lo lean las personas adecuadas\.\n/);
  const repository = await assess(snapshot, { items: ['2'], plan: { from: 'repository', path: 'specs/001/plan.md', content: words.en.plan } });
  assert.match(lifecycleReport(repository, 'en'), /- Plan: `specs\/001\/plan\.md`\n/);
  assert.match(lifecycleReport(await assess(snapshot, { items: ['2'] }), 'en'), /- Plan: none chosen\n/);
});

test('provider text cannot act on the reader of a report', async () => {
  const line = '- FR-001: The system MUST `load` ![x](https://evil.example/a.png) <img src=x> \u202E\u001B[2J fast.';
  const story = item('1', 'requirement', undefined, [], body(line));
  story.fields[0] = observed('title', '`` <b>T</b>\n## Forged', 'text');
  const report = lifecycleReport(await assess(capture([story])), 'en');
  assert.doesNotMatch(report, /[\u202E\u001B]/);
  const outside = report.replace(/(?<!`)(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g, '');
  assert.doesNotMatch(outside, /evil|<img|<b>/);
  assert.match(report, /evil\.example/);
  assert.doesNotMatch(report, /^## Forged/m);
});

test('an item without text earns no credit, and its tasks with only a title are present', async () => {
  const empty: Field = { id: 'body', coverage: 'absent' };
  const snapshot = capture([item('1', 'requirement', undefined, ['2'], empty), item('2', 'task', '1', [], empty)]);
  const result = await assess(snapshot, { plan: { from: 'repository', path: 'plan.md', content: '' } });
  assert.deepEqual([result.assessment.summary.supported, result.assessment.summary.partial], [0, 0]);
  assert.deepEqual([result.missing, result.unread, result.assessment.findings], [[], [], []]);
});

test('a pull request as the only task candidate makes no tasks and no total', async () => {
  const typed = observed('project-item-type', 'PULL_REQUEST', 'text');
  const snapshot = capture([item('1', 'requirement', undefined, ['pr'], body(words.en.description)), item('pr', 'task', '1', [], typed)]);
  const result = await assess(snapshot, { plan: { from: 'repository', path: 'plan.md', content: words.en.plan } });
  assert.deepEqual([result.missing, result.assessment.summary.score], [['tasks'], null]);
  const chosen = await assess(snapshot, { items: ['pr'] });
  assert.match(lifecycleReport(chosen, 'en'), /- `K-pr`: pull request\n/);
});

test('a scope of 500 items with two fields fits, and one that does not is refused with no score', async () => {
  const ids = Array.from({ length: 499 }, (_, index) => String(index + 2));
  const two = [observed('body', '<p>Book rooms.</p>', 'html'), observed(AZURE_CRITERIA, '<p>Why.</p>', 'html')];
  const snapshot = capture([item('1', 'specification', undefined, ids, ...two), ...ids.map(id => item(id, 'requirement', '1', [], ...two))], providers[0]);
  const [feature] = defaultFeatures(snapshot);
  const fits = await assess(snapshot);
  assert.equal(fits.documents.length, 500);
  const plan = { from: 'repository', path: 'plan.md', content: 'x' } as const;
  const run = assessLifecycle(snapshot, defaultProfile(snapshot), [{ id: '2' }, { ...feature, plan }]);
  await assert.rejects(run, (error: LimitError) => error instanceof LimitError && /501 documents/.test(error.message));
});

test('an assessment of an earlier capture has another identity, and one of the same text does not', async () => {
  const at = async (revision: string, when: string) => {
    const story = item('1', 'requirement', undefined, [], observed('body', 'Why.', 'markdown', revision));
    return assess({ ...capture([story]), capturedAt: when });
  };
  const results: LifecycleAssessment[] = [await at('7', '2026-12-31T10:00:00Z'), await at('7', '2027-01-01T10:00:00Z'), await at('8', '2027-01-01T10:00:00Z')];
  assert.equal(results[0].assessment.id, results[1].assessment.id);
  assert.notEqual(results[0].assessment.id, results[2].assessment.id);
  assert.deepEqual(results[1].captured, { at: '2027-01-01T10:00:00Z', revision: { kind: 'provider', value: 'c1' } });
});

test('the captures of the three providers, in 1.0 and 1.1, give results that take nothing for missing that was not read', async () => {
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) for (const language of ['en', 'es'] as const) for (const version of ['', '-1.1']) {
    const name = `${provider}-${language}${version}`;
    const snapshot = parseSourceSnapshot(await readFile(`fixtures/lifecycle/${name}.json`, 'utf8'));
    const features = defaultFeatures(snapshot);
    // The parents are in 1.1 only, so a 1.0 capture of these has one feature per item.
    assert.equal(features[0].id === snapshot.items[4].id, version === '-1.1', name);
    const placed = new Set(features.flatMap(feature => [feature.id, ...feature.items ?? []]));
    for (const { id } of snapshot.items) assert.ok(placed.has(id), `${name} ${id}`);
    for (const result of await assessLifecycle(snapshot, defaultProfile(snapshot), features)) {
      assert.equal(result.assessment.summary.score, null, name);
      assert.ok(result.unread.some(entry => entry.roles.length), name);
      assert.equal(result.assessment.summary.missing, 0, name);
      assert.doesNotMatch(lifecycleReport(result, language), /external\/|\{\{/, name);
    }
  }
});
