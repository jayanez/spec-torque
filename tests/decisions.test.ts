/**
 * H188a (#188): the decision matcher and the configuration parser, as units. The twins in tests/precision-h188a.test.ts
 * pin the behavior end to end; these pin the rules of docs/precision-h188.md (R1 to R3, kept by H188a) on their own.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionMatcher, headingText, parseDecisionConfig } from '../src/core/decisions.js';

const matcher = decisionMatcher({ markers: ['Open for the owner', 'OD-', 'Pendiente'], headings: ['Open questions', 'Decisions'] })!;

test('a marker follows an optional list marker and one emphasis opener, in any case', () => {
  for (const line of ['Open for the owner: x', '- Open for the owner: x', '* OD-01 x', '+ od-01', '1. OD-7', '1) open FOR THE owner', '  - **Open for the owner:** x', '\t__OD-2__ x', '- _OD-3_', '*\tOD-1', '    - OD-9 nested', 'OD-']) {
    assert.equal(matcher.marker(line), true, line);
  }
});

test('a marker starts the line: mid-line, quoted, empty and word-continued text does not match', () => {
  for (const line of ['see OD-1', '> OD-1', 'Open for the ownership review', '', '-', '- ', '- [ ] OD-01 task', 'The Open for the owner', 'Pendientes de revisar']) {
    assert.equal(matcher.marker(line), false, line);
  }
  // A marker that ends in a non-word character ends where it ends; one that ends in a letter ends at a word boundary.
  assert.equal(matcher.marker('OD-01'), true);
  assert.equal(matcher.marker('Pendiente: x'), true);
});

test('a marker ends at a word boundary in code points: astral letters and combining marks continue the word', () => {
  const open = decisionMatcher({ markers: ['Open'], headings: [] })!;
  assert.equal(open.marker('Open\u{1D4B3} x'), false);
  assert.equal(open.marker('Open\u0301 x'), false);
  assert.equal(open.marker('Open x'), true);
  const astral = decisionMatcher({ markers: ['Q\u{1D4B3}'], headings: [] })!;
  assert.equal(astral.marker('Q\u{1D4B3}z'), false);
  assert.equal(astral.marker('Q\u{1D4B3} z'), true);
});

test('matching folds Unicode normalization and case', () => {
  const accented = decisionMatcher({ markers: ['Decisión del responsable'], headings: [] })!;
  assert.equal(accented.marker('- decisión del responsable: x'.normalize('NFD')), true);
  assert.equal(accented.marker('- DECISIÓN DEL RESPONSABLE'), true);
  assert.equal(accented.marker('- Decisiones del responsable'), false);
});

test('a heading is matched by its text, without #, closing #, emphasis, trailing colon and case', () => {
  for (const line of ['## Open questions', '#### open QUESTIONS:', '### **Open questions**', '## Open questions ##', '###   decisions:  ', '# _Decisions_']) assert.equal(matcher.heading(line), true, line);
  for (const line of ['## Open questions and more', '## Not decisions', '##', '#', '## Open', '## Open questions #1']) assert.equal(matcher.heading(line), false, line);
});

test('headingText keeps a # that is part of the text and survives bare hashes', () => {
  assert.equal(headingText('## C#'), 'C#');
  assert.equal(headingText('## C# ##'), 'C#');
  assert.equal(headingText('## **Open for the owner**:'), 'Open for the owner');
  assert.equal(headingText('#'), '');
  assert.equal(headingText('##   '), '');
});

test('configuration: limits, trimming, types and the empty configuration', () => {
  const parse = (value: unknown) => { const problems: string[] = []; return { config: parseDecisionConfig(value, problems), problems }; };
  assert.deepEqual(parse({ markers: [' OD- ', 'DP-'], headings: [' Open questions '] }), { config: { markers: ['OD-', 'DP-'], headings: ['Open questions'] }, problems: [] });
  for (const empty of [{}, { markers: [] }, { markers: [], headings: [] }]) assert.deepEqual(parse(empty), { config: undefined, problems: [] });
  assert.equal(parse({ markers: Array.from({ length: 20 }, (_, i) => 'm' + i) }).problems.length, 0);
  assert.match(parse({ markers: Array.from({ length: 21 }, (_, i) => 'm' + i) }).problems[0], /^specs\.decisions\.markers: expected at most 20 strings$/);
  assert.equal(parse({ markers: ['x'.repeat(100)] }).problems.length, 0);
  assert.match(parse({ markers: ['x'.repeat(101)] }).problems[0], /^specs\.decisions\.markers\.0: /);
  for (const bad of [1, null, '   ', 'a\tb', 'a\u007fb', 'a\nb', '']) assert.match(parse({ markers: [bad] }).problems[0], /^specs\.decisions\.markers\.0: /, String(bad));
  assert.match(parse(null).problems[0], /^specs\.decisions: expected an object$/);
  assert.match(parse([]).problems[0], /^specs\.decisions: expected an object$/);
  assert.deepEqual(parse({ owners: 1, extra: 2 }).problems, ['specs.decisions: 2 unrecognized keys (allowed: markers, headings)']);
  assert.doesNotMatch(parse({ owners: 1 }).problems.join(), /owners/);
});

test('configuration: an entry written with markup the reader strips is an error, not a marker that never matches', () => {
  const problems: string[] = [];
  parseDecisionConfig({ markers: ['**Decision:**', '- OD-', '1. OD-', '_Open_', 'Plain'], headings: ['## Open questions', 'Open questions:', '**Open**', 'C#', 'Open questions'] }, problems);
  assert.deepEqual(problems.map(p => p.split(':')[0]), ['specs.decisions.markers.0', 'specs.decisions.markers.1', 'specs.decisions.markers.2', 'specs.decisions.markers.3', 'specs.decisions.headings.0', 'specs.decisions.headings.1', 'specs.decisions.headings.2']);
});

// H188a review fixes: a decision line that only starts with `#` is content, and a null list is a configuration error.
import { analyze } from '../src/core/analyze.js';
import { classifyArtifact } from '../src/core/artifacts.js';

test('a decision line that starts with # is E1.1 evidence and keeps the heading above it', async () => {
  const text = ['# Spec', '', '## Open questions', '', '#42 who owns billing?', '', '#43 which currency?', ''].join('\n');
  const a = await analyze({ name: 't', artifacts: [classifyArtifact('specs/001-x/spec.md', text)], decisions: { markers: [], headings: ['Open questions'] } });
  assert.deepEqual(a.decisions.map(d => d.line), [5, 7]);
  assert.deepEqual(a.practices.find(p => p.id === 'E1.1')!.evidence.map(e => e.line), [3, 5, 7]);
});

test('markers: null is a configuration error that names the field', () => {
  const problems: string[] = [];
  parseDecisionConfig({ markers: null, headings: ['Open questions'] }, problems);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /specs\.decisions\.markers/);
});
