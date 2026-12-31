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

const content = (format: Format, original: string) => one(format, original).content;
const codes = async (value: string, decisions?: { markers: string[]; headings: string[] }) =>
  (await analyze({ name: 'x', decisions, artifacts: [{ path: 'external/x.md', content: value, role: 'spec', framework: 'generic', featureId: 'item', archived: false }] }))
    .findings.map(finding => finding.code).sort();
const run = (value: string, ...marks: object[]) => doc(para(text(value, ...marks)));

test('emphasis hides no modal and no ID from the engine', async () => {
  for (const [subject, must, mustNot, adverb, plain] of [
    ['The system', 'MUST', 'MUST NOT', 'respond quickly.', 'FR-001'], ['El sistema', 'DEBE', 'NO DEBE', 'responder rápido.', 'RF-001'],
  ]) for (const [format, original, local] of [
    ['html', `<p>${subject} <em>${must}</em> ${adverb}</p>`, `${subject} *${must}* ${adverb}`],
    ['html', `<p><em>${plain}</em>: ${subject} <i>${mustNot}</i> ${adverb}</p>`, `*${plain}*: ${subject} *${mustNot}* ${adverb}`],
    ['adf-json', doc(para(text(`${plain}`, { type: 'em' }), text(`: ${subject} `), text(mustNot, { type: 'em' }), text(` ${adverb}`))), `*${plain}*: ${subject} *${mustNot}* ${adverb}`],
  ] as const) {
    const projected = content(format, original);
    assert.equal(projected, local);
    assert.deepEqual(await codes(projected), await codes(local.replaceAll('*', '')), local);
    assert.ok((await codes(projected)).includes('E1.2.unbounded-wording'));
  }
});

test('a link is written once around its text, and the output stays linear in the input', () => {
  const url = 'https://e.com/a';
  assert.equal(content('html', `<p>x <a href="${url}">a <strong>b</strong> <em>c</em><br>d</a> y</p>`), `x [a **b** *c*\nd](${url}) y`);
  assert.equal(content('adf-json', doc(para(text('a ', { type: 'link', attrs: { href: url } }),
    text('b', { type: 'strong' }, { type: 'link', attrs: { href: url } })))), `[a **b**](${url})`);
  const long = url + 'z'.repeat(49_000);
  assert.equal(content('html', `<p><a href="${url}">x<br> </a></p>`), `[x](${url})`);
  for (const body of ['<b>x</b>y'.repeat(5_000), 'x<br>'.repeat(10_000)]) {
    const original = `<p><a href="${long}">${body}</a></p>`;
    const projected = content('html', original);
    assert.ok(projected.length < 2 * original.length, String(projected.length));
    assert.equal(projected.split(long).length, 2);
  }
});

test('superscripts and subscripts keep their marks, so no quantity changes', () => {
  const written = '10<sup>6</sup> requests of H<sub>2</sub>O';
  assert.equal(content('html', '<p>10<sup>6</sup> requests of H<sub>2</sub>O</p>'), written);
  assert.equal(content('adf-json', doc(para(text('10'), text('6', { type: 'subsup', attrs: { type: 'sup' } }), text(' requests of H'),
    text('2', { type: 'subsup', attrs: { type: 'sub' } }), text('O')))), written);
  assert.equal(content('html', '<p><sup>1</sup> Note.</p>'), '<sup>1</sup> Note.');
  assert.equal(content('html', '<pre>10<sup>6</sup></pre>'), '```\n10<sup>6</sup>\n```');
  assert.equal(partial(one('adf-json', run('6', { type: 'subsup', attrs: { type: 'other' } }))), true);
});

test('a code block keeps its blocks apart, drops scripts and marks what it cannot write', () => {
  const blocks = one('html', '<pre><div>limit 3</div><div>0 retries</div>a<script>x()</script><style>p{}</style>b<o:p></o:p></pre>');
  assert.equal(blocks.content, '```\nlimit 3\n0 retries\nab\n```');
  assert.equal(partial(blocks), false);
  for (const lost of ['<img src="x">', '<video src="x"></video>', '<input type="checkbox">']) {
    assert.equal(partial(one('html', `<pre>a ${lost}</pre>`)), true, lost);
  }
});

test('a paragraph that starts with a list marker and a requirement ID stays as the author typed it', async () => {
  for (const line of ['- FR-001: Retry 3 times, MUST run quickly.', '- RF-001: Reintento de 3 veces', '* NFR-2: x y z', '+ REQ-3 text', '1. FR-004: text', '2) RF-005: texto', '- **FR-006**: text']) {
    for (const projected of [content('html', `<p>${line.replaceAll('**', '')}</p>`), content('adf-json', run(line.replaceAll('**', '')))]) {
      assert.equal(projected, line.replaceAll('**', ''));
      assert.deepEqual(await codes(projected), await codes(line.replaceAll('**', '')));
    }
  }
  assert.equal(content('html', '<p>- <strong>FR-006</strong>: text</p>'), '- **FR-006**: text');
  for (const [line, escaped] of [['- see FR-001', '\\- see FR-001'], ['- [ ] see FR-001', '\\- [ ] see FR-001'], ['# see FR-001', '\\# see FR-001'], ['1. step', '1\\. step']]) {
    assert.equal(content('adf-json', run(line)), escaped);
  }
});

/** The practice statuses of a specification with its tasks, which trace FR-009. */
const statuses = async (spec: string, decisions?: { markers: string[]; headings: string[] }) => (await analyze({ name: 'x', decisions, artifacts: [
  { path: 'external/x.md', content: spec, role: 'spec', framework: 'generic', featureId: 'item', archived: false },
  { path: 'external/tasks.md', content: '# Tasks\n\n## Booking\n\n- [ ] T001 Book it. FR-009', role: 'tasks', framework: 'generic', featureId: 'item', archived: false },
] })).practices.map(p => `${p.id} ${p.status}`);

test('a typed list marker before any definition that the engine reads stays, with or without a checkbox', async () => {
  const traced = 'FR-009: The system MUST book a room.';
  for (const [line, ...expected] of [
    ['- PERF-1: The system MUST answer in 3 s.', 'C1.3 partial'],
    ['- [ ] FR-001: The system MUST retry 3 times.', 'C1.3 partial'],
    ['- [ ] RF-001: Reintento de 3 veces', 'C1.3 partial', 'E1.4 partial'],
    ['1. [x] SC-1: The system MUST answer.'], ['* SC-2 - The system MUST answer.'], ['+ [x] **NF-1.2**: fast'],
  ]) {
    const typed = line.replaceAll('**', '');
    const local = await statuses(`${traced}\n\n${typed}`);
    for (const status of expected) assert.ok(local.includes(status), `${typed} ${status}`);
    for (const projected of [project(['html', `<p>${traced}</p><p>${typed}</p>`]), project(['adf-json', doc(para(text(traced)), para(text(typed)))])]) {
      assert.equal(projected.content, `${traced}\n\n${typed}`);
      assert.deepEqual(await statuses(projected.content), local, typed);
    }
  }
  // A checkbox typed inside a real list item follows the same rule.
  const inside = content('html', '<ul><li><p>[ ] PERF-1: The system MUST answer.</p></li></ul>');
  assert.equal(inside, '- [ ] PERF-1: The system MUST answer.');
});

test('fields without headings go before the first section, after the title and its introduction', async () => {
  const criteria = '- Given a user, when payment fails, then an error is shown.';
  const traced = 'FR-009: The system MUST book a room.';
  for (const [description, expected] of [
    [`# Booking\n\n## Requirements\n\n${traced}`, `# Booking\n\n${criteria}\n\n## Requirements\n\n${traced}`],
    [`# Booking\n\nIntro.\n\n\`\`\`\n# code\n\`\`\`\n## Requirements\n${traced}`,
      `# Booking\n\nIntro.\n\n\`\`\`\n# code\n\`\`\`\n\n${criteria}\n\n## Requirements\n${traced}`],
    // A heading line inside a longer fence, which the engine reads as open: the block is not split.
    [`# Booking\n\n\`\`\`\`\n\`\`\`\n# code\n\`\`\`\n\`\`\`\`\n## Requirements\n${traced}`,
      `# Booking\n\n\`\`\`\`\n\`\`\`\n# code\n\`\`\`\n\`\`\`\`\n\n${criteria}\n\n## Requirements\n${traced}`],
    [`# Booking\n\n${traced}`, `# Booking\n\n${traced}\n\n${criteria}`],
    [`Intro.\n\n## Requirements\n\n${traced}`, `Intro.\n\n${criteria}\n\n## Requirements\n\n${traced}`],
    [`## Requirements\n\n${traced}`, `${criteria}\n\n## Requirements\n\n${traced}`],
  ]) {
    const projected = project(['markdown', description], ['markdown', criteria]);
    assert.equal(projected.content, expected);
    assert.deepEqual(await statuses(projected.content), await statuses(expected));
    // Every authored line keeps its field and its line there, on both sides of the insertion.
    const sources = [description.split('\n'), criteria.split('\n')];
    for (const [index, value] of projected.content.split('\n').entries()) {
      const origin = projected.lines[index];
      if (!origin) { assert.equal(value, ''); continue; }
      assert.equal(sources[Number(origin.fieldId.slice(1))][origin.firstLine - 1], value, `line ${index + 1} of ${expected}`);
    }
    assert.equal(projected.lines.filter(Boolean).length, sources.flat().length);
  }
  const titled = project(['markdown', `# Booking\n\n## Requirements\n\n${traced}`], ['markdown', criteria]);
  assert.ok((await statuses(titled.content)).includes('I1.1 supported'));
});

test('text without headings goes first unless the description is the field with headings', async () => {
  const fr = 'FR-009: The system MUST save 3 items.';
  const decisions = { markers: [], headings: ['Open decisions'] };
  for (const [description, criteria] of [
    [fr, '# Open decisions\n\nWho pays?'],
    [fr, '# Acceptance criteria\n\n- Given a, when b, then c.\n\n## Edge\n\nNone.'],
    [`Booking\n====\n\n${fr}`, '# Acceptance criteria\n\n## Edge\n\nNone.'],
  ]) {
    const projected = project(['markdown', description], ['markdown', criteria]);
    assert.equal(projected.content, `${description}\n\n${criteria}`);
    assert.deepEqual(await statuses(projected.content, decisions), await statuses(`${description}\n\n${criteria}`, decisions));
  }
});

test('the criteria are inserted only before a heading that splits no block', () => {
  const at = (description: string) => project(['markdown', description], ['markdown', 'b']).content;
  for (const [head, tail] of [
    // An indented heading belongs to the list item before it.
    ['# T\n\n- item\n\n  ## Inside', '## Next'],
    // A fence line with text does not close a block, and a shorter tilde line does not either.
    ['# T\n\n````\n````js\n# code\n```\n````', '## Next'],
    ['# T\n\n~~~~\n~~~\n# code\n~~~\n~~~~', '## Next'],
  ]) assert.equal(at(`${head}\n\n${tail}`), `${head}\n\nb\n\n${tail}`);
  // Neither an opening title nor a usable heading.
  assert.equal(at('- item\n\n  ## Inside'), 'b\n\n- item\n\n  ## Inside');
});

test('a protected line after a line break does not join the requirement before it', async () => {
  const fr = 'FR-009: The system MUST save 3 items.';
  for (const [typed, escaped] of [
    ['- The API MUST log.', '\\- The API MUST log.'], ['* The API MUST log.', '\\* The API MUST log.'], ['1. The API MUST log.', '1\\. The API MUST log.'],
    ['- [ ] The API MUST log.', '\\- [ ] The API MUST log.'],
  ]) {
    const local = await statuses(`${fr}\n${typed}`);
    for (const projected of [one('html', `<p>${fr}<br>${typed}</p>`), one('adf-json', doc(para(text(fr), node('hardBreak'), text(typed))))]) {
      assert.equal(projected.content, `${fr}\n\n${escaped}`);
      assert.equal(projected.lines[1], null);
      assert.deepEqual(await statuses(projected.content), local, typed);
    }
  }
  for (const typed of ['> q', '| c', '<tag>', '```', '~~~ x', '===', '___']) {
    assert.equal(content('html', `<p>a<br>${typed.replaceAll('<', '&lt;')}</p>`), `a\n\n\\${typed}`);
  }
  // A typed heading is a paragraph of its own too: it states an obligation without an ID.
  const heading = one('html', `<p>${fr}<br># The API MUST log.</p>`);
  assert.equal(heading.content, `${fr}\n\n\\# The API MUST log.`);
  assert.ok((await statuses(heading.content)).includes('I1.2 partial'));
  // Inside a list item and a quote the paragraph stays one block of theirs; a table cell has no lines to separate.
  assert.equal(content('html', `<ul><li>a<br>- b</li><li>c</li></ul>`), '- a\n\n  \\- b\n- c');
  assert.equal(content('html', '<blockquote><p>a<br>- b</p></blockquote>'), '> a\n>\n> \\- b');
  assert.equal(content('html', '<table><tr><td>a<br>- b</td></tr></table>'), '| a - b |');
  // Text that would not start a block stays with its paragraph.
  assert.equal(content('html', '<ul><li>a<br>[ ] b<br>#42</li></ul>'), '- a\n  \\[ ] b\n  \\#42');
  assert.equal(content('html', '<p>a<br>30 EUR</p>'), 'a\n30 EUR');
});

test('no escape raises a practice status above the local text, in a specification that always includes a traced requirement', async () => {
  const fr = 'FR-009: The system MUST book a room.';
  const markers = ['', '# ', '## ', '###### ', '####### ', '#', '> ', '>', '<', '| ', '``` ', '~~~ ', '- ', '* ', '+ ', '1. ', '1) ', '[ ] ',
    '- [ ] ', '1. [x] ', '## - ', '## [ ] ', '= ', '=== ', '--- ', '*** ', '___ '];
  const definitions = ['FR-002: The system MUST cancel.', 'RF-002: Cancelar reserva', 'PERF-1: The system MUST answer.', 'SC-1: The system MUST answer.'];
  const rank = ['unknown', 'missing', 'partial', 'supported'];
  const raised: string[] = [];
  for (const marker of markers) for (const definition of definitions) {
    const typed = marker + definition;
    const html = typed.replaceAll('<', '&lt;');
    for (const [place, original, local] of [
      ['paragraph', `<p>${fr}</p><p>${html}</p>`, `${fr}\n\n${typed}`],
      ['break', `<p>${fr}<br>${html}</p>`, `${fr}\n${typed}`],
      ['item', `<p>${fr}</p><ul><li>${html}</li></ul>`, `${fr}\n\n- ${typed}`],
    ]) {
      const expected = await statuses(local);
      const higher = (await statuses(content('html', original))).filter((entry, i) =>
        rank.indexOf(entry.split(' ')[1]) > rank.indexOf(expected[i].split(' ')[1]));
      if (higher.length) raised.push(`${place} ${JSON.stringify(typed)} ${higher.join(', ')}`);
    }
  }
  assert.deepEqual(raised, []);
});

test('ordered lists and tasks keep the numbers and states that the author gave', () => {
  assert.equal(content('html', '<ol start="0"><li>a</li><li value="7">b</li><li>c</li></ol>'), '0. a\n7. b\n8. c');
  assert.equal(content('html', '<ol start="4"><li>a</li></ol>'), '4. a');
  assert.equal(content('adf-json', doc(node('orderedList', [item(text('a'))], { order: 0 }))), '0. a');
  assert.equal(content('adf-json', doc(node('orderedList', [item(text('a'))], { order: 4 }))), '4. a');
  assert.equal(content('html', '<ul><li><input type="checkbox" checked> done</li></ul>'), '- [x] done');
  assert.equal(content('html', '<ul><li>a<ul><li>b<br>c</li></ul></li><ul><li>d</li></ul></ul><ol><li>e<ul><li>f</li></ul></li></ol>'),
    '- a\n  - b\n    c\n  - d\n\n1. e\n   - f');
  for (const projected of [one('html', '<ul><li><input type="checkbox"><pre>x</pre></li></ul>'),
    one('adf-json', doc(node('taskList', [node('blockTaskItem', [node('codeBlock', [text('x')])])])))]) {
    assert.equal(projected.content, '- [ ]\n  ```\n  x\n  ```');
    assert.ok(projected.lines[0]);
  }
});

test('lines keep the field offset of their value', () => {
  for (const [format, original] of [['markdown', 'a\nb'], ['html', '<p>a</p>\n<p>b</p>']] as const) {
    const copy = snapshot([format, original]);
    const field = copy.items[0].fields[1];
    if (field.coverage === 'observed') field.evidence.firstLine = 40;
    const [projected] = projectLifecycle(copy, profile('f0'));
    const last = projected.lines.at(-1)!;
    assert.deepEqual([projected.lines[0]!.firstLine, last.firstLine, last.lastLine], [40, 41, 41], format);
    assert.deepEqual(projectedLines(projected, { fieldId: 'f0', line: 41 }), [projected.lines.length]);
  }
});

test('table cells, expand titles and data addresses', () => {
  assert.equal(content('html', '<table><tr><td>a|b</td></tr></table>'), '| a\\|b |');
  assert.equal(content('adf-json', doc(node('expand', [para(text('in'))], { title: 'Notes' }))), 'Notes\n\nin');
  assert.equal(content('html', '<p><img alt="a" src="data:image/png;base64,MUST"> <a href="data:text/plain,MUST">b</a></p>'), '![a]() b');
});

test('hidden content, unknown marks and depth limits are marked partial', () => {
  const deep = (inner: string, depth = 70) => '<div>'.repeat(depth) + inner + '</div>'.repeat(depth);
  let adfList = node('bulletList', [item(text('lost'))]);
  for (let i = 0; i < 70; i++) adfList = node('bulletList', [node('listItem', [adfList])]);
  let panel = para(text('lost'));
  for (let i = 0; i < 70; i++) panel = node('panel', [panel]);
  let tasks = node('taskList', [node('taskItem', [text('lost')])]);
  for (let i = 0; i < 70; i++) tasks = node('taskList', [tasks]);
  for (const [format, original] of [
    ['html', '<ul><li hidden>secret</li></ul>'], ['html', '<table><tr><td hidden>secret</td></tr></table>'],
    ['html', '<table><tr hidden><td>secret</td></tr></table>'], ['html', '<pre><span hidden>secret</span></pre>'],
    ['html', deep('<p>lost</p>')], ['html', deep('<table><tr><td>lost</td></tr></table>', 64)],
    ['adf-json', doc(panel)], ['adf-json', doc(adfList)], ['adf-json', doc(tasks)], ['adf-json', run('x', { type: 'unknownMark' })],
  ] as const) {
    const projected = one(format, original);
    assert.doesNotMatch(projected.content, /secret|lost/, original);
    assert.equal(partial(projected), true, original);
  }
});

test('only the requirement and criteria fields of the item kind are projected', () => {
  const copy = snapshot(['markdown', 'description'], ['markdown', 'state'], ['markdown', 'plan'], ['markdown', 'other kind']);
  const mapped = profile('f0');
  mapped.fields.push({ itemKind: 'requirement', fieldId: 'f1', role: 'state' }, { itemKind: 'requirement', fieldId: 'f2', role: 'plan' },
    { itemKind: 'task', fieldId: 'f3', role: 'criteria' });
  const [projected] = projectLifecycle(copy, mapped);
  assert.equal(projected.content, 'description');
  assert.deepEqual(projected.fields.map(field => field.fieldId), ['f0']);
});

test('a heading of one field does not govern the text of the next', async () => {
  const decisions = { markers: [], headings: ['Open decisions'] };
  for (const [heading, criteria, code] of [
    ['## Open decisions\n\nWho pays?', 'The system MUST respond quickly.', 'E1.2.unbounded-wording'],
    ['## FR-001 Booking\n\nBooking context.', 'The system MUST respond quickly.', 'I1.2.missing-identifier'],
  ]) {
    const projected = project(['markdown', heading], ['markdown', criteria]);
    assert.equal(projected.content, `${criteria}\n\n${heading}`);
    assert.ok((await codes(projected.content, decisions)).includes(code), heading);
  }
  // With headings in both, or in neither, the description stays first. A fenced `#` line is no heading.
  assert.equal(project(['markdown', '# a'], ['markdown', '# b']).content, '# a\n\n# b');
  assert.equal(project(['markdown', '```\n# a\n```'], ['markdown', 'b']).content, '```\n# a\n```\n\nb');
  // Description, then criteria, whatever the order of the profile.
  const mapped = profile('f0', 'f1');
  mapped.fields.reverse();
  assert.equal(projectLifecycle(snapshot(['markdown', 'a'], ['markdown', 'b']), mapped)[0].content, 'a\n\nb');
});
