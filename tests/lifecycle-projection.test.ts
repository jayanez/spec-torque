import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/core/analyze.js';
import { lifecycleMarkdown } from '../src/core/lifecycle-text.js';
import { projectedLines, projectLifecycle, type ProjectedDocument } from '../src/core/lifecycle-projection.js';
import type { SourceEvidenceV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

type Format = SourceEvidenceV1['format'];
const evidence = (format: Format, original: string, firstLine = 1): SourceEvidenceV1 =>
  ({ original, format, revision: { kind: 'provider', value: 'r2' }, firstLine });
const base = await readSourceSnapshot('fixtures/lifecycle/github-projects-en.json');
const profile = (...fields: string[]): SourceProfileV1 => ({
  schemaVersion: '1.0', source: base.source, mode: base.mode, scope: base.scope, bindings: [],
  fields: fields.map((fieldId, i) => ({ itemKind: 'requirement', fieldId, role: i ? 'criteria' : 'requirement' })),
});
function snapshot(...fields: (readonly [Format, string])[]): SourceSnapshotV1 {
  const copy = structuredClone(base);
  const item = copy.items[0];
  item.kind = 'requirement';
  item.fields = [{ id: 'title', coverage: 'observed', evidence: evidence('text', 'FR-900 The system MUST title') },
    ...fields.map(([format, original], i) => ({ id: `f${i}`, coverage: 'observed' as const, evidence: evidence(format, original) }))];
  copy.items = [item];
  return copy;
}
const project = (...fields: (readonly [Format, string])[]) =>
  projectLifecycle(snapshot(...fields), profile(...fields.map((_, i) => `f${i}`)))[0];
const one = (format: Format, original: string) => project([format, original]);

const partial = ({ fields: [field] }: ProjectedDocument) => field.read && field.partial;

async function assessed(documents: Pick<ProjectedDocument, 'path' | 'content'>[]) {
  const result = await analyze({ name: 'x', artifacts: documents.map(({ path, content }) =>
    ({ path, content, role: 'spec', framework: 'generic', featureId: 'item', archived: false })) });
  return {
    findings: result.findings.map(f => [f.code, f.params, f.evidence.map(e => e.text)]),
    practices: result.practices.map(p => [p.id, p.status]),
    score: result.dimensions.map(d => d.score),
  };
}

const text = (value: string, ...marks: object[]) => ({ type: 'text', text: value, ...marks.length && { marks } });
const node = (type: string, content?: object[], attrs?: object) => ({ type, ...content && { content }, ...attrs && { attrs } });
const para = (...content: object[]) => node('paragraph', content);
const doc = (...content: object[]) => JSON.stringify({ type: 'doc', version: 1, content }, null, 2);
const item = (...content: object[]) => node('listItem', [para(...content)]);

const words = {
  en: ['Booking', 'FR-001: The system MUST NOT charge more than 30 EUR, except refunds.', 'The API MUST respond quickly to users.',
    'It MUST NOT retry more than 3 times.', 'Given a user, when payment fails, then the system shows an error.', 'Exclusions: no crypto payments.'],
  es: ['Reservas', 'RF-001: El sistema NO DEBE cobrar más de 30 EUR, excepto reembolsos.', 'La API DEBE responder rápidamente a los usuarios.',
    'Esto NO DEBE reintentar más de 3 veces.', 'Dado un usuario, cuando falla el pago, entonces el sistema muestra un error.', 'Exclusiones: sin pagos con criptomonedas.'],
};

for (const [language, [title, a, b, c, d, e]] of Object.entries(words)) {
  test(`${language}: the same text as local Markdown, HTML, ADF and a Markdown field gives the same assessment`, async () => {
    const markdown = `## ${title}\n\n- ${a}\n- ${b}\n\n1. ${c}\n\n> ${d}\n\n- [ ] ${e}\n\n| ${title} | ${a} |\n| --- | --- |\n| 30 | ${b} |\n\n\`\`\`\n${c}\n\`\`\`\n\n${d}`;
    const html = `<h2>${title}</h2><ul>\n  <li>${a}</li>\n  <li>${b}</li>\n</ul><ol><li>${c}</li></ol><blockquote><p>${d}</p></blockquote>`
      + `<ul><li><input type="checkbox"> ${e}</li></ul><table><tbody><tr><th>${title}</th><th>${a}</th></tr><tr><td>30</td><td>${b}</td></tr></tbody></table>`
      + `<pre><code>${c}</code></pre><div>${d}</div>`;
    const adf = doc(node('heading', [text(title)], { level: 2 }), node('bulletList', [item(text(a)), item(text(b))]),
      node('orderedList', [item(text(c))]), node('blockquote', [para(text(d))]),
      node('taskList', [node('taskItem', [text(e)], { state: 'TODO' })]),
      node('table', [node('tableRow', [node('tableHeader', [para(text(title))]), node('tableHeader', [para(text(a))])]),
        node('tableRow', [node('tableCell', [para(text('30'))]), node('tableCell', [para(text(b))])])]),
      node('codeBlock', [text(c)]), para(text(d)));
    const local = await assessed([{ path: 'external/x.md', content: markdown }]);
    assert.ok(local.findings.length > 2);
    for (const [format, original] of [['markdown', markdown], ['html', html], ['adf-json', adf]] as const) {
      const projected = one(format, original);
      assert.equal(projected.content, markdown, format);
      assert.deepEqual(await assessed([{ path: 'external/x.md', content: projected.content }]), local, format);
      assert.deepEqual(projected.fields, [{ fieldId: 'f0', role: 'requirement', read: true, partial: false }]);
    }
  });
}

test('negation, quantities and exclusions stay intact, also with marks and line breaks', () => {
  const expected = 'The system MUST **NOT** charge 30.5 EUR & must not exceed 3 retries.\nExcluded: ~~crypto~~ `a | b`.';
  assert.equal(one('html', '<p>The system MUST <strong>NOT </strong>charge 30.5&nbsp;EUR &amp; must\r\n  not exceed 3 retries.<br>Excluded: <s>crypto</s> <code>a | b</code>.</p>').content, expected);
  assert.equal(one('adf-json', doc(para(text('The system MUST '), text('NOT ', { type: 'strong' }), text('charge 30.5 EUR & must not exceed 3 retries.'),
    node('hardBreak'), text('Excluded: '), text('crypto', { type: 'strike' }), text(' '), text('a | b', { type: 'code' }), text('.')))).content, expected);
});

test('an empty scaffold gives no text, no credit and no finding', async () => {
  const empty = await assessed([{ path: 'external/x.md', content: '' }]);
  for (const [format, original] of [
    ['html', '<h2></h2><ul><li></li><li><input type="checkbox"></li></ul><ol><li> </li></ol><blockquote> </blockquote><pre></pre><table><tr><th></th></tr><tr><td><br></td></tr></table><div><br></div>'],
    ['adf-json', doc(node('heading'), node('bulletList', [node('listItem', [node('paragraph')])]), node('taskList', [node('taskItem', [], { state: 'TODO' })]),
      node('blockquote', [para()]), node('codeBlock'), node('table', [node('tableRow', [node('tableCell', [para()])])]),
      para(node('placeholder', undefined, { text: 'The system MUST ...' })))],
  ] as const) {
    const projected = one(format, original);
    assert.equal(projected.content, '', format);
    assert.deepEqual(projected.fields, [{ fieldId: 'f0', role: 'requirement', read: true, partial: false }]);
    assert.deepEqual(await assessed([projected]), await assessed([{ path: projected.path, content: '' }]));
    assert.deepEqual((await assessed([projected])).findings, empty.findings);
  }
});

test('the document holds only the author text; title, IDs and labels stay in the display layer', () => {
  const result = one('markdown', 'Only this.');
  assert.equal(result.content, 'Only this.');
  assert.deepEqual(result.display, { itemId: base.items[0].id, key: base.items[0].key, kind: 'requirement', title: 'FR-900 The system MUST title' });
});

test('every projected line returns to its origin, and every origin to its lines', () => {
  const html = '<h2>Title</h2>\n<p>First<br>Second\nwraps</p>\n<pre>one\ntwo</pre>\n<table><tr><th>A</th></tr><tr><td>b</td></tr></table>';
  const adf = doc(para(text('Third'), node('hardBreak'), text('Fourth')));
  const markdown = 'Fifth\r\nSixth';
  const result = projectLifecycle(snapshot(['html', html], ['adf-json', adf], ['markdown', markdown]), profile('f0', 'f1', 'f2'))[0];
  const lines = result.content.split('\n');
  assert.equal(result.lines.length, lines.length);
  for (const [index, origin] of result.lines.entries()) {
    if (!origin) { assert.match(lines[index], /^$|^\| --- \|$|^```$/, `line ${index + 1}`); continue; }
    assert.equal(origin.itemId, base.items[0].id);
    assert.equal(origin.revision.value, 'r2');
    const query = origin.pointer === undefined ? { fieldId: origin.fieldId, line: origin.firstLine } : { fieldId: origin.fieldId, pointer: origin.pointer };
    assert.ok(projectedLines(result, query).includes(index + 1), `line ${index + 1}`);
  }
  const origin = (content: string) => result.lines[lines.indexOf(content)]!;
  assert.deepEqual([origin('Second wraps').firstLine, origin('Second wraps').lastLine], [2, 3]);
  assert.match(html.slice(origin('Second wraps').startOffset, origin('Second wraps').endOffset), /^Second\nwraps$/);
  assert.equal(origin('two').firstLine, 5);
  assert.equal(origin('| b |').firstLine, 6);
  assert.equal(origin('Fourth').pointer, '/content/0');
  assert.equal(origin('Fourth').lineInBlock, 2);
  assert.equal(origin('Sixth').firstLine, 2);
  assert.deepEqual(projectedLines(result, { fieldId: 'f0', line: 2 }), [lines.indexOf('First') + 1, lines.indexOf('Second wraps') + 1]);
  assert.deepEqual(projectedLines(result, { fieldId: 'f2', line: 9 }), []);
});

test('an unclosed code block in one field does not swallow the next field', async () => {
  for (const open of ['```js\ncode', '~~~\ncode', 'Run ```x``` now:\n```']) {
    const projected = project(['markdown', open], ['markdown', 'The system MUST run quickly.']);
    assert.ok((await assessed([projected])).findings.some(([code]) => code === 'E1.2.unbounded-wording'), open);
  }
  const inside = project(['html', '<pre>```\nnot a fence end</pre>'], ['markdown', 'The system MUST run quickly.']);
  assert.equal(inside.content, '```\n\\```\nnot a fence end\n```\n\nThe system MUST run quickly.');
  // A balanced field is written as it is.
  assert.equal(one('markdown', '```\na\n```').content, '```\na\n```');
});

test('a paragraph that starts like Markdown structure is protected', async () => {
  const starts = ['# not a heading', '#42 ticket', '- not a list', '+ plus', '* star', '1. not ordered', '2) either', '> not a quote', '```', '~~~ x',
    '| not a table', '<tag>', '---', '===', '***'];
  const escaped = ['\\# not a heading', '\\#42 ticket', '\\- not a list', '\\+ plus', '\\* star', '1\\. not ordered', '2\\) either', '\\> not a quote', '\\```', '\\~~~ x',
    '\\| not a table', '\\<tag>', '\\---', '\\===', '\\***'];
  const html = starts.map(start => `<p>${start.replaceAll('<', '&lt;')}</p>`).join('');
  for (const projected of [one('html', html), one('adf-json', doc(...starts.map(start => para(text(start)))))]) {
    assert.equal(projected.content, escaped.join('\n\n'));
  }
  assert.equal(one('html', '<ul><li>[ ] literal</li></ul><p>-5 degrees and #</p>').content, '- \\[ ] literal\n\n-5 degrees and #');
  // Markdown stays as written.
  assert.equal(one('markdown', '# heading\n- item').content, '# heading\n- item');
});

test('mentions, dates, statuses, cards and images are written as in Markdown and do not make the field partial', () => {
  const adf = one('adf-json', doc(para(node('mention', undefined, { text: '@Ana' }), text(' by '), node('date', undefined, { timestamp: '1767225600000' }),
    text(' '), node('status', undefined, { text: 'BLOCKED' }), text(' '), node('emoji', undefined, { shortName: ':smile:' }), text(' '),
    node('inlineCard', undefined, { url: 'https://example.com/a' }), text(' '), text('docs', { type: 'link', attrs: { href: 'https://example.com/d' } })),
    node('mediaSingle', [node('media', undefined, { type: 'external', url: 'https://example.com/i.png', alt: 'flow' })])));
  assert.equal(adf.content, '@Ana by 2026-01-01 BLOCKED :smile: https://example.com/a [docs](https://example.com/d)\n\n![flow](https://example.com/i.png)');
  assert.equal(partial(adf), false);
  const html = one('html', '<p><a href="#" data-vss-mention="v">@Ana</a> <a href="https://example.com/d">docs</a> <img alt="flow" src="https://example.com/i.png"></p>');
  assert.equal(html.content, '@Ana [docs](https://example.com/d) ![flow](https://example.com/i.png)');
  assert.equal(partial(html), false);
});

test('hidden text and unknown nodes make the field partial and never join the words around them', () => {
  for (const [format, original] of [
    ['html', '<p>The system MUST <span style="display:none">NOT</span> charge.</p><p>Kept.</p>'],
    ['html', '<p>The system MUST <video src="x"></video> charge.</p><p>Kept.</p>'],
    ['html', '<div hidden>secret</div><p>Kept.</p>'],
    ['adf-json', doc(para(text('The system MUST'), node('extension'), text('charge.')), para(text('Kept.')))],
    ['adf-json', doc(node('extension'), para(text('Kept.')))],
  ] as const) {
    const projected = one(format, original);
    assert.equal(projected.content, 'Kept.', original);
    assert.equal(partial(projected), true, original);
  }
  assert.equal(partial(one('html', '<p>a<o:p></o:p>b<!-- c --></p><script>x()</script>')), false);
});

test('a field that was read and holds only markup is read; an unread field keeps its coverage and adds no text', () => {
  const only = one('html', '<div><br></div><p>&nbsp;</p>');
  assert.deepEqual(only.fields, [{ fieldId: 'f0', role: 'requirement', read: true, partial: false }]);
  assert.equal(only.content, '');
  for (const [format, original] of [['adf-json', '{'], ['html', '<p title="a" title="b">x</p>']] as const) {
    assert.deepEqual(one(format, original).fields, [{ fieldId: 'f0', role: 'requirement', read: false, coverage: 'unsupported' }]);
  }
  const copy = snapshot(['markdown', 'x']);
  copy.items[0].fields.push({ id: 'f1', coverage: 'forbidden' }, { id: 'f2', coverage: 'absent' });
  const [projected] = projectLifecycle(copy, profile('f0', 'f1', 'f2', 'f3'));
  assert.equal(projected.content, 'x');
  assert.deepEqual(projected.fields.slice(1), [
    { fieldId: 'f1', role: 'criteria', read: false, coverage: 'forbidden' },
    { fieldId: 'f2', role: 'criteria', read: false, coverage: 'absent' },
    { fieldId: 'f3', role: 'criteria', read: false, coverage: 'unknown' },
  ]);
});

test('paths keep sources apart and cannot escape or be read as another kind of file', () => {
  const pathOf = (origin: string, projectId: string, id: string) => {
    const copy = snapshot(['markdown', 'x']);
    copy.source = { ...copy.source, origin, projectId };
    copy.items[0].id = id;
    return projectLifecycle(copy, { ...profile('f0'), source: copy.source })[0].path;
  };
  const cases = [['p', 'a/b'], ['p/a', 'b'], ['p', 'a%2Fb'], ['p', 'a~002fb'], ['p', '..'], ['..', 'x'], ['p', '.'], ['p', 'AGENTS'], ['p', 'claude'],
    ['p', '\ud800'], ['p', '\ud801'], ['p', 'é'], ['p', 'e\u0301']];
  const paths = cases.map(([project, id]) => pathOf('https://example.com', project, id));
  paths.push(pathOf('https://example.org', 'p', 'a/b'));
  assert.equal(new Set(paths).size, paths.length);
  for (const path of paths) assert.match(path, /^external\/github-projects\/[A-Za-z0-9_~-]+\/[A-Za-z0-9_~-]+\/[A-Za-z0-9_~-]+\.md$/);
  for (const path of paths) assert.doesNotMatch(path, /\/(agents|claude|gemini|copilot-instructions)\.md$/i);
});

test('one document per item, and an unknown item is refused', () => {
  const copy = snapshot(['markdown', 'x']);
  copy.items.push({ ...structuredClone(copy.items[0]), id: 'second' });
  assert.equal(projectLifecycle(copy, profile('f0')).length, 2);
  assert.deepEqual(projectLifecycle(copy, profile('f0'), ['second']).map(d => d.itemId), ['second']);
  assert.throws(() => projectLifecycle(copy, profile('f0'), ['elsewhere']), /item-unknown/);
  assert.throws(() => projectLifecycle(copy, { ...profile('f0'), scope: 'other' }), /profile-scope-mismatch/);
});

test('long and deeply nested input is projected in linear time', () => {
  const long = 100_000;
  const started = performance.now();
  for (const [format, original] of [
    ['markdown', ' '.repeat(long) + 'x'], ['markdown', 'a\n'.repeat(long / 2)],
    ['html', `<p>a${' '.repeat(long)}b</p>`], ['html', `<p>${'- '.repeat(long / 2)}x</p>`], ['html', `<p>${'<b> </b>'.repeat(long / 8)}x</p>`],
    ['html', '<p>a<br>b</p>'.repeat(long / 12)], ['html', `<p>${'x<br>'.repeat(long / 5)}</p>`], ['html', `<p>${'`'.repeat(long)}</p>`],
    ['html', '<ul><li>'.repeat(5_000) + 'x' + '</li></ul>'.repeat(5_000)],
    ['adf-json', doc(para(...Array.from({ length: 20_000 }, () => text('a ', { type: 'strong' }))))],
    ['adf-json', '{"type":"doc","version":1,"content":[' + '{"type":"blockquote","content":['.repeat(5_000) + ']}'.repeat(5_000) + ']}'],
  ] as const) lifecycleMarkdown(evidence(format, original));
  assert.ok(performance.now() - started < 4_000);
});
