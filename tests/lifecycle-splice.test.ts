import assert from 'node:assert/strict';
import test from 'node:test';
import type { SourceEvidenceV1 } from '../src/core/lifecycle.js';
import { jsonSpan, SPLICE_REASONS, spliceLine } from '../src/core/lifecycle-splice.js';
import { lifecycleMarkdown } from '../src/core/lifecycle-text.js';
import { text } from './lifecycle-written.js';

const evidence = (format: SourceEvidenceV1['format'], original: string, firstLine = 1): SourceEvidenceV1 =>
  ({ format, original, firstLine, revision: { kind: 'provider', value: '1' } });
const linesOf = (value: SourceEvidenceV1) => lifecycleMarkdown(value).lines.map(line => line.text);
/** Replaces the line that reads `before`, the `nth` one when several do. */
function splice(format: SourceEvidenceV1['format'], original: string, before: string, after: string, nth = 0) {
  const value = evidence(format, original);
  const index = linesOf(value).flatMap((line, at) => line === before ? [at] : [])[nth];
  assert.notEqual(index, undefined, `${before} is not in ${JSON.stringify(linesOf(value))}`);
  return spliceLine(value, index, after);
}
const value = (...args: Parameters<typeof splice>) => {
  const result = splice(...args);
  assert.ok('value' in result, JSON.stringify(result));
  return result.value;
};
const reason = (...args: Parameters<typeof splice>) => {
  const result = splice(...args);
  return 'reason' in result ? result.reason : result.value;
};
const doc = (...content: object[]) => JSON.stringify({ type: 'doc', version: 1, content });
const para = (...content: object[]) => ({ type: 'paragraph', content });
const marked = (value: string, ...types: string[]) => ({ ...text(value), marks: types.map(type => ({ type })) });
const br = { type: 'hardBreak' };

test('Markdown: one line, with every line break and space around it as it was', () => {
  assert.equal(value('markdown', 'a  \r\n- old\t\r\n\rlast\n', '- old\t', '- new'), 'a  \r\n- new\r\n\rlast\n');
  assert.equal(value('text', 'one\rtwo\nthree', 'two', ' 2 & <b> '), 'one\r 2 & <b> \nthree');
  assert.equal(value('markdown', '| a | b |\n| - | - |\n| c | d |', '| c | d |', '| c | **e** |'), '| a | b |\n| - | - |\n| c | **e** |');
  assert.equal(value('markdown', 'same\n\nsame', 'same', 'other', 1), 'same\n\nother');
  // An excerpt counts its lines from its first one.
  const later = spliceLine(evidence('markdown', 'a\nb\nc', 7), 1, 'B');
  assert.deepEqual(later, { value: 'a\nB\nc', after: 'B' });
  // A fence that opens takes in the rest of the field.
  assert.equal(reason('markdown', 'a\nb', 'a', '```'), 'projection');
});

test('HTML: only the text of the passage changes, and what is around it keeps its bytes', () => {
  const before = '<!-- k --><div class=x>\r\n  <p>A &amp; b</p><UL><li>\r\n &nbsp;&#xA0;&#160;- &#x46;R-001: a &lt; b &#x1F600; 😀 x&nbsp;&#xA0;\t</li><li><b>B</b></li></UL></div>\r\n';
  assert.equal(value('html', before, '- - FR-001: a < b 😀 😀 x', '- - FR-001: a > "b" & é 🎉  y '),
    '<!-- k --><div class=x>\r\n  <p>A &amp; b</p><UL><li>\r\n &nbsp;&#xA0;&#160;- FR-001: a &gt; "b" &amp; é 🎉 y&nbsp;&#xA0;\t</li><li><b>B</b></li></UL></div>\r\n');
  assert.equal(value('html', '<p>😀 same</p><p>😀 same</p>', '😀 same', 'other', 1), '<p>😀 same</p><p>other</p>');
  assert.equal(value('html', '<p>😀 same</p><p>😀 same</p>', '😀 same', 'other', 0), '<p>other</p><p>😀 same</p>');
  assert.equal(value('html', '<p>one<br>two<br/>three</p>', 'two', '2'), '<p>one<br>2<br/>three</p>');
  assert.equal(value('html', '<p><b>Title</b><br>one</p>', 'one', 'two'), '<p><b>Title</b><br>two</p>');
  assert.equal(value('html', '<div><span style="color:red">one</span></div>', 'one', 'two'), '<div><span style="color:red">two</span></div>');
  assert.equal(value('html', '<h2>One</h2><blockquote><ol><li>a</li></ol></blockquote>', '## One', '## Two'), '<h2>Two</h2><blockquote><ol><li>a</li></ol></blockquote>');
  assert.equal(value('html', '<blockquote><ol start="-3"><li>a</li></ol></blockquote>', '> -3. a', '> -3. b'), '<blockquote><ol start="-3"><li>b</li></ol></blockquote>');
  assert.equal(value('html', '<ul><li><input type="checkbox" checked> a<ul><li>b</li></ul></li></ul>', '  - b', '  - c'),
    '<ul><li><input type="checkbox" checked> a<ul><li>c</li></ul></li></ul>');
  assert.equal(value('html', '<ul><li><input type="checkbox" checked> a</li></ul>', '- [x] a', '- [x] b'), '<ul><li><input type="checkbox" checked> b</li></ul>');
  // Text that looks like an entity or a tag is text.
  assert.equal(value('html', '<p>a</p>', 'a', '&amp; <script>'), '<p>&amp;amp; &lt;script&gt;</p>');
});

test('HTML: what cannot go back exactly is only for copying', () => {
  for (const [original, line, expected] of [
    ['<p>The <b>system</b> acts</p>', 'The **system** acts', 'markup'],
    ['<p><b>one</b></p>', '**one**', 'markup'],
    ['<p><strong>one</strong></p>', '**one**', 'markup'], ['<p><i>one</i></p>', '*one*', 'markup'], ['<p><em>one</em></p>', '*one*', 'markup'],
    ['<p><s>one</s></p>', '~~one~~', 'markup'], ['<p><del>one</del></p>', '~~one~~', 'markup'], ['<p><sup>one</sup></p>', '<sup>one</sup>', 'markup'],
    ['<p><code>one</code></p>', '`one`', 'markup'],
    ['<p><b>A</b> one</p>', '**A** one', 'markup'],
    ['<p>one<!-- c --> two</p>', 'one two', 'markup'],
    ['<p>one</b> two</p>', 'one two', 'markup'],
    ['<p><a data-vss-mention="v" href="#">@Ann</a></p>', '@Ann', 'markup'],
    ['<p><a href="https://x.test/">https://x.test/</a></p>', 'https://x.test/', 'markup'],
    ['<p><abbr title="t">one</abbr></p>', 'one', 'markup'],
    ['<p><img src="https://x.test/i" alt="i"></p>', '![i](https://x.test/i)', 'markup'],
    ['<p>one</p><hr>', '---', 'markup'],
    ['<table><tr><td>one</td><td>two</td></tr></table>', '| one | two |', 'table-row'],
    ['<table><tr><td>one</td></tr></table>', '| one |', 'table-row'],
    ['<table><tr><td><b>one</b></td></tr></table>', '| **one** |', 'table-row'],
    ['<pre>one\ntwo</pre>', 'two', 'code'],
    ['<pre>one</pre>', '```', 'code'],
    ['<p># one</p>', '\\# one', 'escaped'],
    ['<p>1. one</p>', '1\\. one', 'escaped'],
    ['<p>&emsp;one</p>', 'one', 'projection'],
  ] as const) assert.equal(reason('html', original, line, line + ' more'), expected, original);
});

test('a new text that the format would not read back as written is only for copying', () => {
  const item = '<ul><li>one</li></ul>', list = doc({ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('one'))] }] });
  for (const [format, original] of [['html', item], ['adf-json', list]] as const) {
    assert.equal(reason(format, original, '- one', 'two'), 'structure');
    assert.equal(reason(format, original, '- one', '-  '), 'projection');
    assert.equal(reason(format, original, '- one', '- [ ] two'), 'projection');
    assert.equal(reason(format, original, '- one', '- # two'), 'projection');
    for (const added of ['**two**', '`two`', '~~two~~', '[two](https://x.test/)', '<sup>2</sup>', '<sub>2</sub>']) {
      assert.equal(reason(format, original, '- one', `- ${added}`), 'markup-added', added);
    }
    assert.ok('value' in splice(format, original, '- one', '- two [NEEDS CLARIFICATION: which?]'));
    assert.equal(reason(format, original, '- one', '- two \ud83d'), 'projection');
    assert.equal(reason(format, original, '- one', `- ${'x'.repeat(100_000)}`), 'too-large');
  }
  assert.equal(reason('markdown', 'one', 'one', 'two \ud83d'), 'projection');
  const full = spliceLine(evidence('markdown', 'one'), 0, 'x'.repeat(100_000));
  assert.ok('value' in full);
  // Marks that the text already shows as typed stay.
  assert.equal(value('html', '<p>2 * 3 `a`</p>', '2 * 3 `a`', '2 * 4 `b`'), '<p>2 * 4 `b`</p>');
  // A line that no one wrote has no place.
  assert.deepEqual(spliceLine(evidence('html', '<p>a</p><p>b</p>'), 1, 'x'), { reason: 'structure' });
});

test('ADF: only the literal of the text changes, whatever the JSON around it looks like', () => {
  const original = '\n{ "version" : 1.0 ,\t"type":"doc","x":{"type":"a\\"]}","type":[1, {"b":"}"}]},\r\n "content" : [ {"type":"paragraph"} , ' +
    '{"type":"paragraph","\\u0063ontent":[ { "marks" : [ ] , "text" : "  \\u0046R-001: \\"a\\" \\ud83d\\ude00 \\\\ " , "type" : "text" } ] },true , -1.5e3 ] }\n\n';
  const next = value('adf-json', original, 'FR-001: "a" 😀 \\', 'FR-001: "b" \\ 😀');
  assert.equal(next, original.replace('"  \\u0046R-001: \\"a\\" \\ud83d\\ude00 \\\\ "', '"  FR-001: \\"b\\" \\\\ 😀 "'));
  assert.equal(value('adf-json', doc(para(text('same')), para(text('same'))), 'same', 'other', 1), doc(para(text('same')), para(text('other'))));
  assert.equal(value('adf-json', doc(para(text('one'), br, text('same'), br, text('same'))), 'same', 'x', 1), doc(para(text('one'), br, text('same'), br, text('x'))));
  assert.equal(value('adf-json', doc(para(marked('Title', 'strong'), br, text('one'))), 'one', 'two'), doc(para(marked('Title', 'strong'), br, text('two'))));
  assert.equal(value('adf-json', doc(para(text(' '), marked('one', 'textColor'), { type: 'placeholder' })), 'one', 'two'),
    doc(para(text(' '), marked('two', 'textColor'), { type: 'placeholder' })));
  assert.equal(value('adf-json', doc({ type: 'heading', attrs: { level: 2 }, content: [text('One')] }), '## One', '## Two'),
    doc({ type: 'heading', attrs: { level: 2 }, content: [text('Two')] }));
  assert.equal(value('adf-json', doc({ type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'DONE' }, content: [text('one')] }] }), '- [x] one', '- [x] two'),
    doc({ type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'DONE' }, content: [text('two')] }] }));
  // The eleventh block, so that an index has two digits.
  const many = Array.from({ length: 12 }, () => para(text('same')));
  assert.equal(value('adf-json', doc(...many), 'same', 'x', 10), doc(...many.map((block, at) => at === 10 ? para(text('x')) : block)));
});

test('ADF: what cannot go back exactly is only for copying', () => {
  const row = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [para(text('one'))] }] }] };
  for (const [original, line, expected] of [
    [doc(para(text('The '), marked('system', 'strong'), text(' acts'))), 'The **system** acts', 'markup'],
    [doc(para(marked('one', 'strong'))), '**one**', 'markup'],
    [doc(para(text('one '), text('two'))), 'one two', 'markup'],
    [doc(para({ type: 'mention', attrs: { id: '1', text: '@Ann' } })), '@Ann', 'markup'],
    [doc(para({ ...text('https://x.test/'), marks: [{ type: 'link', attrs: { href: 'https://x.test/' } }] })), 'https://x.test/', 'markup'],
    [doc({ type: 'expand', attrs: { title: 'one' }, content: [para(text('two'))] }), 'one', 'markup'],
    [doc({ type: 'rule' }), '---', 'markup'],
    [doc(row), '| one |', 'table-row'],
    [doc({ type: 'codeBlock', content: [text('one')] }), 'one', 'code'],
    [doc({ type: 'codeBlock', content: [text('one')] }), '```', 'code'],
    [doc(para(text('# one'))), '\\# one', 'escaped'],
    [doc({ type: 'heading', attrs: { level: 1 }, content: [text('one'), br, text('two')] }), '# one two', 'escaped'],
    ['{"type":"doc","version":1,"content":[{"type":"paragraph","content":[{"type":"text","text":"old","text":"one"}]}]}', 'one', 'repeated-key'],
    ['{"type":"doc","version":1,"content":[],"content":[{"type":"paragraph","content":[{"type":"text","text":"one"}]}]}', 'one', 'repeated-key'],
  ] as const) assert.equal(reason('adf-json', original, line, line + ' more'), expected, original);
  // Two lines of a heading that read alike: the first one is not the whole line.
  assert.equal(reason('adf-json', doc({ type: 'heading', attrs: { level: 2 }, content: [text('>'), br, text('>')] }), '## > >', '## > x'), 'projection');
});

test('ADF: a shape that the provider should not send is only for copying, and never an error', () => {
  const odd = [null, 0, 7, true, 'x', '', {}, [], [null], [[]], [0], ['x'], [{}], { type: 'text' }, { 0: 'x' }];
  const nodes = [...odd, ...odd.map(shape => ({ type: 'text', text: shape })), ...odd.map(shape => ({ type: shape, text: 'two' })),
    ...odd.filter(shape => !(Array.isArray(shape) && !shape.length)).map(shape => ({ type: 'text', text: 'two', marks: shape }))];
  for (const content of [...odd, ...nodes.map(node => [node])])
    // A text is not the title, and nothing else is a text.
    assert.match(reason('adf-json', doc({ type: 'expand', attrs: { title: 'one' }, content }), 'one', 'one more') ?? '', /^(?:markup|escaped)$/, JSON.stringify(content));
});

test('the scanner finds a value as JSON.parse reads it, and no value of an object that repeats a key', () => {
  const json = ' {"a\\\\" : [ 1 , "x,]\\"" , { "b" : null , "c" : [[],{}] } , false ] , "d":"" } ';
  const at = (pointer: string) => { const span = jsonSpan(json, pointer); return span && json.slice(span.start, span.end).trim(); };
  assert.deepEqual(['/a\\/0', '/a\\/1', '/a\\/2/b', '/a\\/2/c', '/a\\/2/c/1', '/a\\/3', '/d', '/a\\/4', '/z'].map(at),
    ['1', '"x,]\\""', 'null', '[[],{}]', '{}', 'false', '""', undefined, undefined]);
  assert.equal(at(''), json.trim());
  assert.equal(jsonSpan('{"a":1,"\\u0061":2}', '/a'), undefined);
  assert.equal(jsonSpan('{"a":1,"b":{"c":1,"c":2}}', '/a')?.start, 5);
  assert.deepEqual(jsonSpan('[10, 20]', '/1'), { start: 5, end: 7 });
});

test('the reasons that a draft can keep', () => {
  assert.deepEqual([...SPLICE_REASONS], ['table-row', 'code', 'markup', 'markup-added', 'structure', 'escaped', 'repeated-key', 'too-large', 'projection']);
});

test('raw white space at the ends of an HTML text stays, also the literal hard space and form feed', () => {
  assert.equal(value('html', '<p>\u00a0\fone\f\u00a0</p>', 'one', 'two'), '<p>\u00a0\ftwo\f\u00a0</p>');
});

test('a line that does not end in the text of its passage is only for copying', () => {
  const heading = doc({ type: 'heading', attrs: { level: 2 }, content: [text('> z'), br, text('w')] });
  assert.equal(reason('adf-json', heading, '## > z w', '## > q'), 'escaped');
});

test('a new text may drop marks that the old one showed, and the size limit is exact', () => {
  assert.equal(value('html', '<p>2 * 3</p>', '2 * 3', '2 x 3'), '<p>2 x 3</p>');
  assert.equal(reason('markdown', 'one', 'one', 'x'.repeat(100_001)), 'too-large');
});

test('the scanner ends a value where it ends, also one that is alone or not an object', () => {
  assert.deepEqual(jsonSpan('[ [1] ,2]', '/0'), { start: 2, end: 5 });
  assert.deepEqual(jsonSpan('10', ''), { start: 0, end: 2 });
  assert.equal(jsonSpan('5', '/0'), undefined);
});

/** A fixed sequence, so that a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  const next = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  return { next, pick: <T>(values: readonly T[]) => values[Math.floor(next() * values.length)] };
}

test('over generated fields, either every byte outside the passage stays or there is no value', () => {
  const { next, pick } = random(489);
  const words = ['FR-001:', 'The', 'system', 'MUST', 'NO DEBE', 'ñandú', '😀', '👩‍💻', '&', '<', '>', '"', '\\', 'a&b', '&amp;', '10', '|', '#', '-', '\u00a0', '{}', ']', ',', '\u2003'];
  const phrase = () => Array.from({ length: 1 + Math.floor(next() * 5) }, () => pick(words)).join(pick([' ', '  ', ' ']));
  const html = (value: string) => value.replace(/[&<>\u00a0😀]/gu, char => char === '&' ? pick(['&amp;', '&#38;', '&#x26;']) : char === '<' ? '&lt;' : char === '>' ? pick(['>', '&gt;'])
    : char === '\u00a0' ? pick(['&nbsp;', '\u00a0', '&#160;']) : pick(['😀', '&#x1F600;']));
  const space = () => pick(['', '', ' ', '\n', '\r\n  ', '\t']);
  // Each part is written between unique bytes, so the test knows the place of the passage without the code under test.
  const literal = (value: string) => JSON.stringify(value).replace(/[^\x20-\x7e]/g, char => next() < 0.5 ? char : '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  const wrap: Record<string, () => { parts: string[]; raw: (value: string) => string; tail: string }> = {
    markdown: () => ({ parts: Array.from({ length: 4 }, () => pick(['', '- ', '  1. ', '> '])), raw: value => value, tail: '' }),
    html: () => ({ parts: Array.from({ length: 4 }, () => pick(['<p>', '<ul><li>', '<div><span class="&amp;">', '<p><b>x</b><br>', '<p><b>x</b> ', '<blockquote><p>', '<h3>', '<table><tr><td>'])), raw: html, tail: '' }),
    'adf-json': () => ({ parts: Array.from({ length: 4 }, () => pick(['p', 'li', 'h', 'br', 'bold', 'quote'])), raw: literal, tail: '' }),
  };
  const close = (open: string) => [...open.matchAll(/<(\w+)[^>]*>/g)].map(match => match[1]).filter(tag => tag !== 'b' && tag !== 'br').reverse().map(tag => `</${tag}>`).join('');
  const block = (kind: string, value: string) => {
    const node = `{${space()}"text"${space()}:${space()}${value}${space()},"type":"text"}`;
    const inline = kind === 'br' ? `{"type":"text","text":"x"},{"type":"hardBreak"},${node}` : kind === 'bold' ? `{"type":"text","text":"x","marks":[{"type":"strong"}]},${node}` : node;
    const paragraph = `{"type":"${kind === 'h' ? 'heading' : 'paragraph'}","content":[${inline}]${kind === 'h' ? ',"attrs":{"level":3}' : ''}}`;
    return kind === 'li' ? `{"type":"bulletList","content":[{"type":"listItem","content":[${paragraph}]}]}` : kind === 'quote' ? `{"type":"blockquote","content":[${paragraph}]}` : paragraph;
  };
  const done: Record<string, number> = { markdown: 0, html: 0, 'adf-json': 0 }, kept: Record<string, number> = { ...done };
  for (let round = 0; round < 6000; round++) {
    const format = pick(['markdown', 'html', 'adf-json'] as const);
    const { parts, raw } = wrap[format]();
    const breaks = parts.map(() => pick(['\n', '\r\n', '\r']));
    const texts = parts.map(() => raw(phrase()));
    const chosen = Math.floor(next() * parts.length);
    // What stands before and after the text of the chosen part, written here and not taken from the code.
    const pieces = parts.map((part, at) => format === 'markdown' ? [part, texts[at], breaks[at]]
      : format === 'html' ? [space() + part + space(), texts[at], space() + close(part)]
        : (([head, tail]) => [(at ? ',' : '') + head, texts[at], tail])(block(part, '\0').split('\0')));
    const open = format === 'adf-json' ? `{${space()}"type":"doc","version":1,"content":[` : '', end = format === 'adf-json' ? ']}' : '';
    const prefix = open + pieces.slice(0, chosen).flat().join('') + pieces[chosen][0], suffix = pieces[chosen][2] + pieces.slice(chosen + 1).flat().join('') + end;
    const source = evidence(format, prefix + texts[chosen] + suffix);
    const lines = lifecycleMarkdown(source).lines;
    const before = lines.map(line => line.text);
    // The line of the chosen part, by its place in the original.
    const index = lines.findIndex(({ at }) => at && (format === 'html' ? at.startOffset! <= prefix.length && at.endOffset! >= prefix.length + texts[chosen].length
      : format === 'markdown' ? at.firstLine === prefix.split(/\r\n|\n|\r/).length
        : at.pointer?.startsWith(`/content/${chosen}`) && at.lineInBlock === (parts[chosen] === 'br' ? 2 : 1)));
    if (index < 0) continue;
    const lead = format === 'markdown' ? parts[chosen] : /^(?:> |- |### )?/.exec(before[index])![0];
    const result = spliceLine(source, index, lead + phrase());
    if ('reason' in result) { kept[format]++; continue; }
    done[format]++;
    const message = JSON.stringify({ round, original: source.original, result });
    assert.ok(result.value.startsWith(prefix), message);
    assert.ok(result.value.endsWith(suffix), message);
    assert.ok(result.value.length >= prefix.length + suffix.length, message);
    assert.deepEqual(linesOf(evidence(format, result.value)), before.map((line, at) => at === index ? result.after : line), message);
  }
  // Each format takes both ways, except a Markdown line, which always goes back.
  for (const format of ['markdown', 'html', 'adf-json']) assert.ok(done[format] > 400, JSON.stringify(done));
  for (const format of ['html', 'adf-json']) assert.ok(kept[format] > 100, JSON.stringify(kept));
  assert.equal(kept.markdown, 0);
});
