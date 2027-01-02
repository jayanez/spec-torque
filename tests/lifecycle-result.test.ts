import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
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
      '1 item not read (type not mapped, type "Risk"): "9". Map the type in the `types` of a source profile and capture again.',
      '1 item not read (type not mapped, type "Risk"), which the capture does not name. Map the type in the `types` of a source profile and capture again.',
      'Acceptance criteria of 1 item not read (no permission): "K-2". Capture again once it can be read.',
      'Description of 2 items not read (not received): "K-1", "K-2". Capture again once they can be read.',
    ],
    listed: ['1 item not read (outside the scope): "8"'],
  });
  const spanish = assessmentGaps(result, 'es');
  assert.deepEqual([spanish.incomplete.length, spanish.listed.length], [5, 1]);
  assert.ok(spanish.incomplete.includes('Descripción de 2 elementos sin leer (no recibido): "K-1", "K-2". Captura de nuevo cuando se puedan leer.'));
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
  await assert.rejects(run, (error: LimitError) => error instanceof LimitError && /^Feature 1: the plan does not fit: with it there are 501 documents; the analysis limit is 500\. Choose fewer items\.$/.test(error.message));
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
    const placed = new Set(features.flatMap(feature => [feature.id, ...feature.items ?? [], ...feature.unplaced ?? []]));
    for (const { id } of snapshot.items) assert.ok(placed.has(id), `${name} ${id}`);
    for (const result of await assessLifecycle(snapshot, defaultProfile(snapshot), features)) {
      assert.equal(result.assessment.summary.score, null, name);
      assert.ok(result.unread.some(entry => entry.roles.length), name);
      assert.equal(result.assessment.summary.missing, 0, name);
      assert.doesNotMatch(lifecycleReport(result, language), /external\/|\{\{/, name);
    }
  }
});

test('a text whose format is not proven is assessed as HTML, and the result says so', async () => {
  const markdown = '# Booking\n\n- FR-001: The system MUST store it within 2 seconds.';
  const run = (...fields: Field[]) => assess(capture([item('1', 'requirement', undefined, [], observed('body', markdown, 'html'), ...fields)], providers[0]));
  const mark = { id: 'format:body', coverage: 'unknown' } as const;
  const [marked, proven] = [await run(mark), await run()];
  assert.deepEqual(marked.unprovenFormats, [{ itemId: '1', fieldId: 'body' }]);
  assert.deepEqual(assessmentGaps(marked, 'en').listed, ['Description of 1 item (read as HTML; the provider did not prove the format): "K-1"']);
  assert.deepEqual(assessmentGaps(marked, 'es').listed, ['Descripción de 1 elemento (leído como HTML; el proveedor no probó el formato): "K-1"']);
  assert.deepEqual(assessmentGaps(proven, 'en').listed, []);
  assert.deepEqual([marked.assessment.practices, marked.assessment.summary, marked.unread], [proven.assessment.practices, proven.assessment.summary, proven.unread]);
  assert.notEqual(marked.assessment.id, proven.assessment.id);
  // Criteria are named as such, and a text that was not read has nothing to say of its format.
  const criteria = await run(observed(AZURE_CRITERIA, 'Why.', 'html'), { id: 'format:' + AZURE_CRITERIA, coverage: 'unknown' });
  assert.match(assessmentGaps(criteria, 'es').listed[0], /^Criterios de aceptación de 1 elemento \(leído como HTML/);
  assert.match(lifecycleReport(marked, 'en'), /## Left out, or read with a caveat\n\n- Description of 1 item \(read as HTML/);
});

test('an item whose place is not known names its type and the ways out', async () => {
  const open = (id: string): LifecycleItemV1 => ({ ...item(id, 'requirement', undefined, [], body('x')), links: { coverage: 'partial' as const, entries: [] } });
  const gaps = async (entry: Unread, language: 'en' | 'es' = 'en') => assessmentGaps(await assess(capture([open('1')], undefined, [entry])), language).incomplete
    .filter(line => !/plan|tasks|tareas/.test(line));
  const risk: Unread = { reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['8', '9'], count: 2 };
  assert.deepEqual(await gaps(risk), ['2 items not read (type not mapped, type "Risk"): "8", "9". They may belong to this feature. ' +
    'Map the type in the `types` of a source profile and capture again, or choose the items of this feature by hand.']);
  assert.deepEqual(await gaps(risk, 'es'), ['2 elementos sin leer (tipo sin asignar, tipo "Risk"): "8", "9". Pueden ser de esta feature. ' +
    'Asigna el tipo en `types` de un perfil de fuente y captura de nuevo, o elige a mano los elementos de esta feature.']);
  // No profile reads an item that did not arrive, or whose type has no name.
  for (const entry of [{ reason: 'not-received', itemIds: ['9'], count: 1 }, { reason: 'type-not-mapped', itemIds: ['9'], count: 1 }] as Unread[])
    assert.match((await gaps(entry))[0], /: "9"\. It may belong to this feature\. Choose the items of this feature by hand\.$/);
  assert.match((await gaps({ ...risk, type: { name: 'REDACTED' } }))[0], /type not sent by the provider \(recorded as "REDACTED"\)/);
  // One that a member names as its child has a place, so it is told apart from one of the same type that has none.
  const placed = open('1');
  placed.links = { coverage: 'partial', entries: [{ kind: 'child', name: 'child', target: '8' }] };
  const both = assessmentGaps(await assess(capture([placed], undefined, [risk])), 'en').incomplete.filter(line => line.includes('Risk'));
  assert.deepEqual(both.map(line => [/"[89]"/.exec(line)![0], line.includes('may belong')]).sort(), [['"8"', false], ['"9"', true]]);
  // Chosen by hand, the feature is not incomplete for them: they are only listed.
  const snapshot = capture([open('1')], undefined, [risk]);
  const [chosen] = await assessLifecycle(snapshot, defaultProfile(snapshot), [{ id: '1' }]);
  assert.deepEqual(assessmentGaps(chosen, 'en'), { incomplete: ['The plan is missing.', 'The tasks are missing.'],
    listed: ['2 items not read (type not mapped, type "Risk"): "8", "9"'] });
  // An item without a place that is chosen as the plan is the plan.
  const planned = await assess(snapshot, { plan: { from: 'item', itemId: '9' } });
  assert.deepEqual(planned.unread.map(entry => [entry.roles, entry.itemIds]), [[['plan'], ['9']], [['spec', 'tasks', 'context'], ['8']]]);
});

test('a parent that was not captured is called the parent, by its name when the capture has one', async () => {
  const child = item('1', 'requirement', '10015', [], body('x'));
  const second = item('2', 'requirement', '10015', [], body('x'));
  const gap = async (snapshot: SourceSnapshotV1, language: 'en' | 'es' = 'en') => assessmentGaps(await assess(snapshot), language).incomplete.find(line => /Parent|Padre/.test(line));
  assert.equal(await gap(capture([child, second], providers[1])), 'Parent of "K-1", "K-2" not read (not received): ID "10015". Capture again once it can be read.');
  assert.equal(await gap(capture([child], providers[1]), 'es'), 'Padre de "K-1" sin leer (no recibido): ID "10015". Captura de nuevo cuando se pueda leer.');
  // A card whose Issue could not be read has its title.
  const { key: _, ...card } = item('10015', 'task', undefined, [], { id: 'state', coverage: 'unknown' });
  assert.equal(await gap(capture([child, card])), 'Parent of "K-1" not read (not received): "Item 10015". Capture again once it can be read.');
  assert.equal(await gap(capture([child, { ...card, key: 'repo#7' }])), 'Parent of "K-1" not read (not received): "repo#7". Capture again once it can be read.');
});

test('gaps of two types are two sentences, and an item without a mapped field says so', async () => {
  const snapshot = capture([item('1', 'requirement', undefined, ['8', '9'], body('x')), item('3', 'decision', '1', [], body('x'))], undefined, [
    { reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['8'], count: 1 }, { reason: 'type-not-mapped', type: { name: 'Goal' }, itemIds: ['9'], count: 1 }]);
  const profile = defaultProfile(snapshot);
  const [result] = await assessLifecycle(snapshot, { ...profile, fields: profile.fields.filter(field => field.itemKind !== 'decision') }, defaultFeatures(snapshot));
  const { incomplete } = assessmentGaps(result, 'en');
  assert.equal(incomplete.filter(line => line.includes('type not mapped')).length, 2);
  assert.ok(incomplete.includes('No field is read for this kind of item: "K-3"'));
  assert.ok(assessmentGaps(result, 'es').incomplete.includes('No se lee ningún campo de esta clase de elemento: "K-3"'));
});

test('the report gives the lines of a passage and counts the findings that it does not show', async () => {
  const passage = (original: string) => assess(capture([item('1', 'requirement', undefined, [], observed('body', original, 'html'))]));
  assert.match(lifecycleReport(await passage('<p>x</p>\n<p>The system\nMUST be fast.</p>'), 'en'), /\(`K-1` · `body` · `7` · 2–3\)/);
  assert.match(lifecycleReport(await passage('<p>x</p>\n<p>The system MUST be fast.</p>'), 'en'), /\(`K-1` · `body` · `7` · 2\)/);
  const unread = await assess(capture([item('1', 'requirement', undefined, [], observed('body', 'The system MUST store it.'), { id: AZURE_CRITERIA, coverage: 'unknown' })], providers[0]));
  assert.match(lifecycleReport(unread, 'en'), /\n- 1 finding of I1\.2 is not shown: text that was not read could contradict it\.\n/);
  assert.match(lifecycleReport(unread, 'es'), /\n- No se muestra 1 hallazgo de I1\.2: /);
});

test('a text that could not be read says nothing of its format, even with a mark', async () => {
  const broken = observed('body', '{"type":"nonsense"}', 'adf-json');
  const result = await assess(capture([item('1', 'requirement', undefined, [], broken, { id: 'format:body', coverage: 'unknown' })], providers[1]));
  assert.deepEqual(result.unprovenFormats, []);
  assert.ok(result.unread.some(entry => entry.fieldId === 'body' && entry.reason === 'unsupported'), JSON.stringify(result.unread));
});

test('501 documents without a plan are refused for their number, and no plan is blamed', async () => {
  const ids = Array.from({ length: 501 }, (_, index) => String(index + 1));
  const snapshot = capture(ids.map(id => item(id, 'requirement', undefined, [], body('Why.'))));
  await assert.rejects(assessLifecycle(snapshot, defaultProfile(snapshot), [{ id: '1', items: ids.slice(1) }]),
    (error: LimitError) => error instanceof LimitError && error.message === 'Feature 1: 501 documents; the analysis limit is 500.');
});

const REPRO_STEPS = 'Microsoft.VSTS.TCM.ReproSteps';
const bug = (...fields: Field[]): LifecycleItemV1 => ({ ...item('1', 'requirement', undefined, [], ...fields), type: { name: 'Bug' } });

test('the repro steps of an Azure bug count as its description does, and each text keeps its own evidence', async () => {
  const text = words.en.description.split('\n\n');
  const html = written('html', text);
  const empty = { coverage: 'absent' } as const;
  const run = (...fields: Field[]) => assess(capture([bug(...fields)], providers[0]));
  const described = await run(observed('body', html, 'html'), { id: REPRO_STEPS, ...empty });
  const repro = await run({ id: 'body', ...empty }, observed(REPRO_STEPS, html, 'html'));
  assert.deepEqual([statuses(repro.assessment), repro.unread], [statuses(described.assessment), described.unread]);
  assert.ok(repro.assessment.summary.partial + repro.assessment.summary.supported > 0);
  const finding = repro.assessment.findings[0].evidence[0];
  assert.equal(evidenceOrigin(repro, finding)?.fieldId, REPRO_STEPS);
  // Both are the text of the author: none replaces the other.
  const both = await run(observed('body', '<p>Seen in booking.</p>', 'html', '3'), observed(REPRO_STEPS, html, 'html', '4'));
  assert.match(both.documents[0].content, /Seen in booking\.[^]*FR-001/);
  assert.deepEqual(both.documents[0].fields.map(field => [field.fieldId, field.role, field.read]),
    [['body', 'requirement', true], [REPRO_STEPS, 'requirement', true], ...both.documents[0].fields.slice(2).map(field => [field.fieldId, field.role, field.read])]);
});

test('repro steps that were not received are unknown, and another type or provider lacks nothing', async () => {
  const described = observed('body', '<p>Why.</p>', 'html');
  const unread = async (entry: LifecycleItemV1, source = providers[0]) => (await assess(capture([entry], source))).unread
    .filter(row => row.fieldId === REPRO_STEPS).map(row => row.reason);
  assert.deepEqual(await unread(bug(described, { id: REPRO_STEPS, coverage: 'unknown' })), ['unknown']);
  // A capture of a bug that says nothing of them did not read them.
  assert.deepEqual(await unread(bug(described)), ['unknown']);
  for (const coverage of ['absent', 'not-applicable'] as const) assert.deepEqual(await unread(bug(described, { id: REPRO_STEPS, coverage })), []);
  assert.deepEqual(await unread(item('1', 'requirement', undefined, [], described)), []);
  assert.deepEqual(await unread(bug(body('Why.')), providers[2]), []);
  const gaps = (language: 'en' | 'es') => assess(capture([bug(described, { id: REPRO_STEPS, coverage: 'unknown' })], providers[0]))
    .then(result => assessmentGaps(result, language).incomplete.join('\n'));
  assert.match(await gaps('en'), /Repro steps/);
  assert.match(await gaps('es'), /Pasos para reproducir/);
});

test('Project fields that were not received are listed by name and change no status', async () => {
  const run = (...fields: Field[]) => assess(capture([item('1', 'requirement', undefined, [], body(words.en.description), ...fields)]));
  const [marked, whole] = [await run({ id: 'project-fields', coverage: 'unknown' }), await run()];
  assert.deepEqual(marked.unread.filter(row => row.fieldId), [{ roles: [], reason: 'unknown', itemIds: ['1'], fieldId: 'project-fields' }]);
  assert.deepEqual([statuses(marked.assessment), marked.assessment.summary], [statuses(whole.assessment), whole.assessment.summary]);
  assert.match(assessmentGaps(marked, 'en').listed.join('\n'), /^Project fields/m);
  assert.match(assessmentGaps(marked, 'es').listed.join('\n'), /^Campos del Project/m);
});

test('features share the list of what was not read, and each one leaves out its own items', async () => {
  setFlagsFromString('--expose_gc');
  const gc = runInNewContext('gc') as () => void;
  const ids = Array.from({ length: 50_000 }, (_, index) => 'u' + index), count = 100;
  const items = Array.from({ length: count }, (_, index) => ({ ...item('s' + index, 'requirement', undefined, [], body('Why.')), links: { coverage: 'partial' as const, entries: [] } }));
  // Half of them have no known place, and the rest are spread over the features.
  const parents = items.map(({ id }, at) => ({ coverage: 'observed' as const, id, itemIds: ids.filter((_, index) => index % 2 === 0 && index / 2 % count === at) }));
  const snapshot = capture(items, undefined, [{ reason: 'type-not-mapped', type: { name: 'Risk' }, count: ids.length, itemIds: ids, parents }]);
  const features = defaultFeatures(snapshot), profile = defaultProfile(snapshot);
  gc();
  const before = process.memoryUsage().heapUsed;
  const results = await assessLifecycle(snapshot, profile, features);
  gc();
  const kept = (process.memoryUsage().heapUsed - before) / 1e6;
  assert.ok(kept < 14, `${Math.round(kept)} MB`);
  for (const at of [0, 99]) {
    const listed = results[at].unread.filter(entry => !entry.roles.length);
    const own = new Set(parents[at].itemIds);
    assert.deepEqual(listed.map(entry => [...entry.itemIds].sort()), [ids.filter((id, index) => index % 2 === 0 && !own.has(id)).sort()]);
  }
});

test('the Project fields of the chosen plan are listed once, whether it is a member or not', async () => {
  const mark = { id: 'project-fields', coverage: 'unknown' } as const;
  const snapshot = capture([item('1', 'requirement', undefined, [], body('Why.')), item('2', 'requirement', undefined, [], body('Plan.'), mark)]);
  for (const items of [[], ['2']]) {
    const result = await assess(snapshot, { items, plan: { from: 'item', itemId: '2' } });
    assert.deepEqual(result.unread.filter(entry => entry.fieldId === 'project-fields').map(entry => entry.itemIds), [['2']]);
  }
});

test('an unread item of another feature that is chosen as the plan is only the plan', async () => {
  const open = (id: string): LifecycleItemV1 => ({ ...item(id, 'requirement', undefined, [], body('Why.')), links: { coverage: 'partial', entries: [] } });
  const risk: Unread = { reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['8', '9'], count: 2, parents: [{ coverage: 'observed', id: '2', itemIds: ['8', '9'] }] };
  const result = await assess(capture([open('1'), open('2')], undefined, [risk]), { plan: { from: 'item', itemId: '9' } });
  assert.deepEqual(result.unread.map(entry => [entry.roles, entry.itemIds]), [[['plan'], ['9']], [[], ['8']]]);
});
