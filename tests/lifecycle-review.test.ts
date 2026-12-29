import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { lifecycleTextBlocks } from '../src/core/lifecycle-text.js';
import { lifecycleReviewText, reviewLifecycleItem, type LifecycleReviewV1 } from '../src/core/lifecycle-review.js';
import type { SourceEvidenceV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

const evidence = (format: SourceEvidenceV1['format'], original: string): SourceEvidenceV1 => ({
  original, format, revision: { kind: 'provider', value: 'r2' }, firstLine: 10,
});
const shape = (snapshot: SourceSnapshotV1, fieldId: string): SourceProfileV1 => ({
  schemaVersion: '1.0', source: snapshot.source, mode: snapshot.mode, scope: snapshot.scope, bindings: [],
  fields: [{ itemKind: 'requirement', fieldId, role: 'criteria' }],
});
const textNode = (text: string) => ({ type: 'text', text });
const para = (...content: object[]) => ({ type: 'paragraph', content });
const none = { quotes: 0, codeBlocks: 0, headings: 0 };
const doc = (...content: object[]) => JSON.stringify({ type: 'doc', version: 1, content }, null, 2);

test('all provider fixtures review only mapped author text and cite exact original field revisions', async () => {
  for (const [provider, fieldId] of [
    ['azure-devops', 'Microsoft.VSTS.Common.AcceptanceCriteria'],
    ['jira-cloud', 'customfield_10032'],
    ['github-projects', 'body'],
  ]) for (const language of ['en', 'es']) {
    const snapshot = await readSourceSnapshot(`fixtures/lifecycle/${provider}-${language}.json`);
    const report = await reviewLifecycleItem(snapshot, shape(snapshot, fieldId), snapshot.items[0].id);
    assert.equal(report.coverage.length, 1);
    assert.partialDeepStrictEqual(report.coverage, [{ fieldId, state: 'reviewed' }]);
    // The scenario's negated second obligation has no requirement number written by the author.
    const missing = report.findings.find(finding => finding.code === 'I1.2.missing-identifier');
    const citation = missing?.evidence[0];
    assert.ok(citation, `${provider}-${language}`);
    assert.equal(citation.revision.value, '2');
    assert.equal(citation.fieldId, fieldId);
    assert.match(citation.text, language === 'en' ? /MUST NOT charge/ : /NO DEBE cobrar/);
    const field = snapshot.items[0].fields.find(field => field.id === fieldId);
    assert.equal(field?.coverage, 'observed');
    if (provider === 'azure-devops') {
      assert.ok(field.evidence.original.slice(citation.startOffset, citation.endOffset).includes(citation.text));
    } else if (provider === 'jira-cloud') {
      const parsed = JSON.parse(field.evidence.original);
      const paragraph = citation.pointer!.slice(1).split('/').reduce((value, part) => value[part], parsed);
      assert.equal(paragraph.content[0].text, citation.text);
    } else assert.equal(field.evidence.original.split('\n')[citation.firstLine - field.evidence.firstLine], citation.text);
    assert.ok(!('summary' in report) && !('score' in report));
  }
});

test('ADF preserves table cells and inline negation and skips uncertain paragraphs and quoted code', () => {
  const adf = evidence('adf-json', doc(
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      para(textNode('The system MUST '), textNode('NOT charge & report.')),
    ] }] }] },
    para(textNode('The system MUST'), { type: 'mention' }, textNode('charge.')),
    { type: 'codeBlock', content: [textNode('FR-123: The system MUST emit example text.')] },
  ));
  const got = lifecycleTextBlocks(adf);
  assert.equal(got.partial, true);
  assert.deepEqual(got.blocks, [{
    text: 'The system MUST NOT charge & report.',
    location: { kind: 'adf', pointer: '/content/0/content/0/content/0/content/0' },
  }]);
  assert.deepEqual(lifecycleTextBlocks(evidence('adf-json', '{"version":2,"type":"doc","content":[]}')), { partial: true, blocks: [] });
});

test('every HTML heading level is counted as a heading, not as markup that could not be read', () => {
  const html = [1, 2, 3, 4, 5, 6].map(level => `<h${level}>Title</h${level}>`).join('');
  assert.deepEqual(lifecycleTextBlocks(evidence('html', html)), { blocks: [], partial: false, notEvaluated: { ...none, headings: 6 } });
});

test('HTML extraction preserves nested list and entity boundaries with original source offsets', () => {
  const html = evidence('html', '<ul><li>FR-001 The system MUST <strong>NOT</strong> bill &amp; charge.\r\n'
    + '<ul><li>Bill 30 minutes later.</li></ul></li></ul><pre>Example MUST run.</pre>'
    + '<p>The system MUST <img alt="secret"> charge.</p><script>doNotExecute()</script>');
  const got = lifecycleTextBlocks(html);
  assert.equal(got.partial, true);
  assert.deepEqual(got.blocks.map(block => block.text.trim()), [
    'FR-001 The system MUST NOT bill & charge.', 'Bill 30 minutes later.',
  ]);
  const loc = got.blocks[0].location;
  assert.equal(loc.kind, 'html');
  assert.match(html.original.slice(loc.startOffset, loc.endOffset), /<strong>NOT<\/strong> bill &amp; charge/);
  assert.equal(loc.firstLine, 10);
});

test('unknown content, metadata and scope boundaries never become reviewed prose', async () => {
  const snapshot = await readSourceSnapshot('fixtures/lifecycle/github-projects-es.json');
  const profile = shape(snapshot, 'body');
  const selected = snapshot.items[0];
  const duplicate = structuredClone(selected);
  duplicate.id = 'separate-item';
  snapshot.items.push(duplicate);
  profile.fields.push({ itemKind: 'requirement', fieldId: 'title', role: 'state' });
  assert.equal((await reviewLifecycleItem(snapshot, profile, selected.id)).findings.length, 1);
  selected.coverage = 'partial';
  selected.fields[1] = { id: 'body', coverage: 'unsupported' };
  const reviewed = await reviewLifecycleItem(snapshot, profile, selected.id);
  assert.deepEqual(reviewed.coverage, [{ fieldId: 'body', state: 'unsupported' }]);
  assert.deepEqual(reviewed.findings, []);
  await assert.rejects(reviewLifecycleItem(snapshot, profile, 'elsewhere'), /item-unknown/);
});

test('CLI review requires exact selection and a source profile, then prints a localized cited diagnostic', async () => {
  const exec = promisify(execFile);
  const baseArgs = ['--import', 'tsx', 'src/cli.ts', 'lifecycle-snapshot', 'fixtures/lifecycle/jira-cloud-en.json', '--review-fields'];
  await assert.rejects(exec(process.execPath, baseArgs), /requires an exact --item/);
  const args = [...baseArgs, '--profile', 'fixtures/lifecycle/jira-profile.json', '--item', '10042'];
  const { stdout } = await exec(process.execPath, [...args, '--json']);
  assert.match(JSON.parse(stdout).review.findings[0].evidence[0].pointer, /\/content\/1/);
  const spanish = await exec(process.execPath, [...args, '--language', 'es']);
  assert.match(spanish.stdout, /Revisión de redacción/);
});

test('struck HTML obligations and negations never become active reviewed prose', () => {
  for (const tag of ['s', 'del', 'strike']) for (const phrase of ['The system MUST charge.', 'El sistema DEBE cobrar.']) {
    const removed = lifecycleTextBlocks(evidence('html', `<p><${tag}>${phrase}</${tag}></p>`));
    assert.deepEqual(removed, { blocks: [], partial: true, notEvaluated: none });
    const negation = lifecycleTextBlocks(evidence('html', `<p>The system MUST <${tag}>NOT</${tag}> charge.</p><p>FR-002: Keep evidence.</p>`));
    assert.equal(negation.partial, true);
    assert.deepEqual(negation.blocks.map(block => block.text), ['FR-002: Keep evidence.']);
  }
});

const said = {
  en: { quote: 'The system MUST quickly quote.', code: 'The system MUST quickly run.', heading: 'It MUST be a fast heading', prose: 'FR-001: The system MUST respond quickly.',
    one: 'Not evaluated by this review: 1 quote, 1 code block, 1 heading', many: 'Not evaluated by this review: 2 quotes, 2 code blocks, 3 headings' },
  es: { quote: 'El sistema DEBE citar rápidamente.', code: 'El sistema DEBE ejecutar rápidamente.', heading: 'DEBE ser un título rápido', prose: 'El sistema DEBE responder.',
    one: 'Sin evaluar en esta revisión: 1 cita, 1 bloque de código, 1 encabezado', many: 'Sin evaluar en esta revisión: 2 citas, 2 bloques de código, 3 encabezados' },
};
const node = (type: string, ...content: object[]) => ({ type, content });
const samples = {
  markdown: {
    quote: (text: string) => `> ${text}`, code: (text: string) => '```\n' + text + '\n```', heading: (text: string) => `## ${text}`, prose: (text: string) => text,
    // A nested quote, with a heading and code of its own.
    nested: (text: string) => `> ${text}\n>> ${text}\n>\n> # ${text}\n> \`\`\`\n> ${text}\n> \`\`\``,
    empty: ['>', '```\n\n```', '#'], join: (parts: string[]) => parts.join('\n\n'),
  },
  html: {
    quote: (text: string) => `<blockquote><p>${text}</p></blockquote>`, code: (text: string) => `<pre><code>${text}</code></pre>`,
    heading: (text: string) => `<h2>${text}</h2>`, prose: (text: string) => `<p>${text}</p>`,
    nested: (text: string) => `<blockquote>${text}<blockquote>${text}</blockquote><h1>${text}</h1><pre>${text}</pre></blockquote>`,
    empty: ['<blockquote> </blockquote>', '<pre></pre>', '<h2></h2>'], join: (parts: string[]) => parts.join(''),
  },
  'adf-json': {
    quote: (text: string) => JSON.stringify(node('blockquote', para(textNode(text)))), code: (text: string) => JSON.stringify(node('codeBlock', textNode(text))),
    heading: (text: string) => JSON.stringify(node('heading', textNode(text))), prose: (text: string) => JSON.stringify(para(textNode(text))),
    nested: (text: string) => JSON.stringify(node('blockquote', para(textNode(text)), node('blockquote', para(textNode(text))),
      node('heading', textNode(text)), node('codeBlock', textNode(text)))),
    empty: [JSON.stringify(node('blockquote', para())), '{"type":"codeBlock"}', JSON.stringify(node('heading'))],
    join: (parts: string[]) => `{"type":"doc","version":1,"content":[${parts.join(',')}]}`,
  },
};
async function reviewOf(format: keyof typeof samples, original: string) {
  const snapshot = await readSourceSnapshot('fixtures/lifecycle/github-projects-en.json');
  snapshot.items[0].fields = [{ id: 'body', coverage: 'observed', evidence: evidence(format, original) }];
  return reviewLifecycleItem(snapshot, shape(snapshot, 'body'), snapshot.items[0].id);
}

for (const format of ['markdown', 'html', 'adf-json'] as const) for (const language of ['en', 'es'] as const) {
  test(`${format} in ${language}: a review says which quotes, code blocks and headings it did not evaluate`, async () => {
    const words = said[language];
    const write = samples[format];
    const quote = write.quote(words.quote), code = write.code(words.code), heading = write.heading(words.heading), prose = write.prose(words.prose);
    const plain = await reviewOf(format, write.join([prose]));
    assert.deepEqual(plain.coverage, [{ fieldId: 'body', state: 'reviewed', notEvaluated: none }]);
    assert.ok(plain.findings.length);
    assert.doesNotMatch(lifecycleReviewText(plain, language), /Not evaluated|Sin evaluar/);

    const one = await reviewOf(format, write.join([prose, quote, code, heading]));
    assert.deepEqual(one.coverage, [{ fieldId: 'body', state: 'reviewed', notEvaluated: { quotes: 1, codeBlocks: 1, headings: 1 } }]);
    assert.ok(lifecycleReviewText(one, language).split('\n').includes('  ' + words.one));
    // Skipped text changes no finding.
    assert.deepEqual(one.findings.map(({ evidence: [{ text }], ...finding }) => ({ ...finding, text })),
      plain.findings.map(({ evidence: [{ text }], ...finding }) => ({ ...finding, text })));

    const many = await reviewOf(format, write.join([heading, quote, prose, write.nested(words.quote), heading, code, heading, code]));
    assert.deepEqual(many.coverage[0].notEvaluated, { quotes: 2, codeBlocks: 2, headings: 3 });
    assert.ok(lifecycleReviewText(many, language).includes(words.many));

    // Blocks without text hold nothing to evaluate.
    assert.deepEqual((await reviewOf(format, write.join([...write.empty, prose]))).coverage[0].notEvaluated, none);

    // Nothing but skipped text: no findings, and the count says why. It is not partial.
    const skipped = await reviewOf(format, write.join([quote, code, heading]));
    assert.notEqual(skipped.coverage[0].state, 'partial');
    assert.deepEqual(skipped.findings, []);
    assert.ok(lifecycleReviewText(skipped, language).includes(words.one));
  });
}

test('Markdown counts what the engine leaves out, and nothing that it evaluates', async () => {
  const counts = async (text: string) => {
    const { coverage: [{ notEvaluated }], findings } = await reviewOf('markdown', text);
    return { ...notEvaluated, findings: findings.filter(finding => finding.code === 'I1.2.missing-identifier').length };
  };
  const must = 'The system MUST run.';
  for (const [text, expected] of [
    // Evaluated: the engine reads these lines as prose.
    [`${must}\n====`, { findings: 1 }],
    [`Text\n\n    ${must}`, { findings: 1 }],
    [`> ${must}\nIt MUST go on.`, { quotes: 1, findings: 1 }],
    // The review gives no findings in a heading, but the ID there still identifies the line below it.
    [`## FR-001 Run\n\n${must}`, { headings: 1 }],
    // Not evaluated.
    ['```\n' + must, { codeBlocks: 1 }],
    ['~~~\n' + must + '\n~~~\n```js\n' + must + '\n```', { codeBlocks: 2 }],
    ['```\n> ' + must + '\n# ' + must + '\n```', { codeBlocks: 1 }],
    ['```' + must + '```', { codeBlocks: 1 }],
    [`> ${must}\n\n> ${must}`, { quotes: 2 }],
    [`> ${must}\n# ${must}\n> ${must}`, { quotes: 2, headings: 1 }],
    [`    # ${must}\r\n  > ${must}`, { quotes: 1, headings: 1 }],
    // The engine leaves out every line that starts with #.
    [`#42 ${must}`, { headings: 1 }],
  ] as const) assert.deepEqual(await counts(text), { ...none, findings: 0, ...expected }, text);
});

test('HTML and ADF text that the engine reads as a quote or a heading is counted too', async () => {
  for (const [format, original] of [
    ['html', '<p>&gt; The system MUST run.</p><p># It MUST stop.</p>'],
    ['adf-json', doc(para(textNode('> The system MUST run.')), para(textNode('# It MUST stop.')))],
  ] as const) {
    const report = await reviewOf(format, original);
    assert.deepEqual(report.coverage, [{ fieldId: 'body', state: 'reviewed', notEvaluated: { ...none, quotes: 1, headings: 1 } }]);
    assert.deepEqual(report.findings, []);
  }
});

test('a count is unknown when the text could not be read, and an older review without it still prints', async () => {
  for (const [format, original] of [['html', '<p title="a" title="b">x</p><h1>y</h1>'], ['adf-json', '{']] as const) {
    assert.deepEqual((await reviewOf(format, original)).coverage, [{ fieldId: 'body', state: 'unsupported' }]);
  }
  const older: LifecycleReviewV1 = { schemaVersion: '1.0', engineVersion: '0.1.40', rubricVersion: 'epic-heuristic-2', itemId: '1',
    coverage: [{ fieldId: 'body', state: 'reviewed' }], findings: [] };
  assert.doesNotMatch(lifecycleReviewText(older, 'en'), /Not evaluated/);
  assert.doesNotMatch(lifecycleReviewText(older, 'es'), /Sin evaluar/);
});

test('deeply nested skipped text is counted without exhausting the stack', () => {
  const depth = 5_000;
  const adf = '{"type":"doc","version":1,"content":[' + '{"type":"blockquote","content":['.repeat(depth) + '{"type":"text","text":"x"}' + ']}'.repeat(depth) + ']}';
  assert.deepEqual(lifecycleTextBlocks(evidence('adf-json', adf)).notEvaluated, { ...none, quotes: 1 });
  const html = '<blockquote>'.repeat(depth) + 'x' + '</blockquote>'.repeat(depth);
  assert.deepEqual(lifecycleTextBlocks(evidence('html', html)).notEvaluated, { ...none, quotes: 1 });
});
