import test from 'node:test';
import assert from 'node:assert/strict';
import { blankText, indexItems, isBlank, jiraProjectKey, itemReading, missingFields, readable, relationGaps, searchItems, shortKeys, sortItems, summarize, type Item } from '../src/web/capture-model.js';

const text = (id: string, original: string, format: 'text' | 'markdown' | 'html' | 'adf-json' = 'text') =>
  ({ id, coverage: 'observed' as const, evidence: { format, original, firstLine: 1, revision: { kind: 'provider' as const, value: '1' } } });
const item = (id: string, over: Partial<Item> = {}): Item =>
  ({ id, kind: 'requirement', coverage: 'observed', fields: [text('title', 'Item ' + id)], dependencies: [], ...over });
const hidden = item('hidden', { coverage: 'partial', fields: [{ id: 'content-id', coverage: 'unknown' }] });
const cut = item('cut', { coverage: 'partial', fields: [text('title', 'Cut'), { id: 'body', coverage: 'unsupported' }] });

test('a card whose text was read is not reported as missing content because of its labels or its parent', () => {
  const card = item('card', { coverage: 'partial', fields: [text('title', 'Hold'), text('body', 'Text', 'markdown'), text('state', 'OPEN')] });
  assert.equal(itemReading(card), 'extra');
  assert.equal(itemReading(item('whole')), 'read');
  assert.equal(itemReading(cut), 'content');
  // Dependencies are not part of its text either.
  const blocked = { id: 'dependencies', coverage: 'unknown' as const };
  assert.equal(itemReading({ ...card, fields: [...card.fields, blocked] }), 'extra');
  assert.deepEqual(missingFields({ ...cut, fields: [...cut.fields, blocked] }).map(field => field.id), ['body']);
  assert.equal(itemReading(hidden), 'hidden');
  assert.equal(itemReading(item('none', { coverage: 'unknown', fields: [{ id: 'title', coverage: 'unknown' }] })), 'unread');
  assert.equal(summarize({ coverage: 'partial', items: [card] }).status, 'content');
});

test('an empty description or empty criteria is found, and a value that was not received is not called empty', () => {
  for (const id of ['body', 'Microsoft.VSTS.Common.AcceptanceCriteria', 'customfield_10042']) {
    assert.equal(isBlank(item('a', { fields: [{ id, coverage: 'absent' }] })), true, id);
    assert.equal(isBlank(item('a', { coverage: 'partial', fields: [{ id, coverage: 'unknown' }] })), false, id);
  }
  assert.equal(isBlank(item('a', { fields: [{ id: 'state', coverage: 'absent' }] })), false);
});

test('an empty text is named by the field that was read', () => {
  const body = item('a', { fields: [{ id: 'body', coverage: 'absent' }] });
  const criteria = item('b', { fields: [text('body', 'Written'), { id: 'customfield_10042', coverage: 'absent' }] });
  assert.equal(blankText([body, item('c')]), 'body');
  assert.equal(blankText([criteria, item('c')]), 'criteria');
  assert.equal(blankText([body, criteria]), 'both');
  assert.equal(summarize({ coverage: 'complete', items: [criteria, item('c')] }).blank, 'criteria');
});

test('a Jira project is named by the key of its issues, and only when they agree on one', () => {
  const key = (provider: 'jira-cloud' | 'azure-devops', ...keys: string[]) =>
    jiraProjectKey({ source: { provider, origin: 'https://example.atlassian.net', projectId: '10002' }, items: keys.map((name, index) => item('i' + index, { key: name })) });
  assert.equal(key('jira-cloud', 'STLAB-1', 'STLAB-12'), 'STLAB');
  assert.equal(key('jira-cloud', 'STLAB-1', 'OTHER-1'), undefined);
  assert.equal(key('jira-cloud', 'STLAB-1', 'moved'), undefined);
  assert.equal(key('jira-cloud'), undefined);
  assert.equal(key('azure-devops', 'STLAB-1'), undefined);
});

test('the summary counts what is missing by cause and names a total only when one is known', () => {
  const items = [item('1'), hidden, cut];
  const size = summarize({ coverage: 'partial', items }, { paginationLimited: true, cardLimit: { kept: 500, total: 1086 }, sizeLimit: { kept: 3, total: 1086 } });
  assert.deepEqual([size.status, size.count, size.total, size.tooBig, size.overLimit, size.notReturned], ['incomplete', 3, 1086, 1083, 0, 0]);
  assert.deepEqual(size.filters, { content: 1, hidden: 1, unread: 0, blank: 0 });
  const pages = summarize({ coverage: 'partial', items }, { paginationLimited: true, cardLimit: { kept: 500, total: 1086 } });
  assert.deepEqual([pages.total, pages.overLimit], [1086, 586]);
  // 40 selected: 5 could not be read, 32 do not fit and 3 are here.
  const selected = summarize({ coverage: 'partial', items }, { paginationLimited: false, requested: 40, sizeLimit: { kept: 3, total: 35 } });
  assert.deepEqual([selected.total, selected.tooBig, selected.notReturned], [40, 32, 5]);
  const imported = summarize({ coverage: 'partial', items: [item('1')] });
  // The capture says that something is missing and nothing says what.
  assert.deepEqual([imported.total, imported.status], [undefined, 'incomplete']);
  assert.equal(summarize({ coverage: 'complete', items: [item('1')] }).status, 'complete');
});

test('items follow their keys as a person counts, and those without a key come last by title', () => {
  const ids = (items: Item[]) => sortItems(items).map(entry => entry.id);
  assert.deepEqual(ids([item('a', { key: 'o/r#10' }), item('z', { fields: [text('title', 'Beta')] }), item('b', { key: 'o/r#9' }),
    hidden, item('y', { fields: [text('title', 'Álpha')] })]), ['b', 'a', 'y', 'z', 'hidden']);
  assert.deepEqual(ids([item('10'), item('9')]), ['9', '10']);
  // Azure Boards names a requirement by a bare number and a task by none.
  assert.deepEqual(ids([item('52', { kind: 'task' }), item('42', { key: '42' }), item('93')]), ['42', '52', '93']);
});

test('keys are shortened only while they stay distinct', () => {
  const keys = (...names: string[]) => [...shortKeys(names.map((key, index) => item('i' + index, { key }))).values()];
  assert.deepEqual(keys('o/booking#1', 'o/booking#2'), ['#1', '#2']);
  assert.deepEqual(keys('o/booking#1', 'o/billing#1'), ['booking#1', 'billing#1']);
  assert.deepEqual(keys('o/booking#1', 'p/booking#1'), ['o/booking#1', 'p/booking#1']);
  assert.deepEqual(keys('LAB-1'), ['LAB-1']);
  assert.equal(shortKeys([item('42'), hidden]).get('42'), '#42');
  assert.equal(shortKeys([hidden]).size, 0);
});

test('a search needs every word, ignores case and accents, and says which text holds them', () => {
  const entries = indexItems([
    item('1', { key: 'o/r#357', fields: [text('title', 'Validación de reserva'), text('body', 'Un cliente cancela.', 'markdown')] }),
    item('2', { fields: [text('title', 'Pago'), text('customfield_1', 'Reserva firme'),
      text('project-field:S', JSON.stringify({ name: 'Status', value: 'En curso' }))] }),
    item('3', { fields: [text('title', 'Aviso'), text('customfield_1', JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'Cor', marks: [{ type: 'strong' }] }, { type: 'text', text: 'reo' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'urgente' }] },
      { type: 'paragraph', content: [{ type: 'mention', attrs: { id: 'a1', text: '@Ana Ruiz' } }, { type: 'text', text: ' lo deja en ' }, { type: 'status', attrs: { text: 'Bloqueado', color: 'red' } }] }] }), 'adf-json'),
      text('customfield_2', JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph' }] }), 'adf-json')] }),
    hidden,
  ]);
  const found = (query: string) => searchItems(entries, query).map(match => [match.item.id, match.found]);
  assert.deepEqual(found('VALIDACION reserva'), [['1', undefined]]);
  assert.deepEqual(found('#357'), [['1', undefined]]);
  assert.deepEqual(found('reserva'), [['1', undefined], ['2', 'customfield_1']]);
  assert.deepEqual(found('pago firme'), [['2', 'customfield_1']]);
  assert.deepEqual(found('en curso'), [['2', 'project-field:S']]);
  // Markup is not text a person reads.
  assert.deepEqual(found('paragraph'), []);
  // A word that is partly bold is one word, and the end of a paragraph separates two.
  assert.deepEqual(found('correo'), [['3', 'customfield_1']]);
  assert.deepEqual(found('correourgente'), []);
  assert.deepEqual(found('@ana bloqueado'), [['3', 'customfield_1']]);
  assert.deepEqual(found('nada'), []);
  assert.equal(found('  ').length, 4);
  assert.deepEqual(searchItems(entries, '', 'hidden').map(match => match.item.id), ['hidden']);
});

test('500 items that fill a snapshot are searched well within one keystroke', () => {
  const entries = indexItems(Array.from({ length: 500 }, (_, index) => item(String(index), { fields: [text('title', 'Item ' + index), text('body', 'palabra '.repeat(250), 'markdown')] })));
  const start = performance.now();
  assert.equal(searchItems(entries, 'palabra ausente').length, 0);
  // Wide enough for a loaded machine; a search takes a few milliseconds.
  assert.ok(performance.now() - start < 1000);
});

test('a Jira text keeps the words that its nodes carry as attributes, in order', () => {
  const said = (...content: unknown[]) => readable({ format: 'adf-json', original: JSON.stringify({ type: 'doc', version: 1, content }) });
  const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
  const word = (value: string) => ({ type: 'text', text: value });
  const date = (timestamp: unknown) => ({ type: 'date', attrs: { timestamp } });
  assert.equal(said(paragraph({ type: 'mention', attrs: { id: 'a', text: '@Ana' } }, word(' is '), { type: 'status', attrs: { text: 'BLOCKED', color: 'red' } })), '@Ana is BLOCKED');
  // The same day in milliseconds and in seconds.
  assert.equal(said(paragraph(word('By '), date('1582152559000'), word(' or '), date('1582152559'))), 'By 2020-02-19 or 2020-02-19');
  assert.equal(said(paragraph(word('By '), date('soon'))), 'By soon');
  assert.equal(said(paragraph(word('By '), date(null))), 'By ');
  assert.equal(said(paragraph(word('one'), { type: 'hardBreak' }, word('two'))), 'one\ntwo');
  assert.equal(said(paragraph(word('See '), { type: 'inlineCard', attrs: { url: 'https://example.com/a' } })), 'See https://example.com/a');
  assert.equal(said(paragraph({ type: 'inlineCard', attrs: { data: { '@type': 'Document', url: 'https://example.com/b' } } })), 'https://example.com/b');
  assert.equal(said(paragraph({ type: 'emoji', attrs: { shortName: ':warning:' } })), ':warning:');
  assert.equal(said(paragraph(word('Run:')), { type: 'codeBlock', attrs: { language: 'sh' }, content: [word('npm test')] },
    { type: 'blockCard', attrs: { url: 'https://example.com/c' } }, paragraph(word('Then stop.'))), 'Run:\nnpm test\nhttps://example.com/c\nThen stop.');
  assert.equal(said(paragraph(word('Before')), { type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'TODO' }, content: [word('Buy milk')] }, { type: 'taskItem', attrs: { state: 'DONE' }, content: [word('Call Ana')] }] },
    { type: 'decisionList', content: [{ type: 'decisionItem', attrs: { state: 'DECIDED' }, content: [word('Use cards')] }] }, { type: 'embedCard', attrs: { url: 'https://example.com/d' } }, paragraph(word('After'))),
  'Before\nBuy milk\nCall Ana\nUse cards\nhttps://example.com/d\nAfter');
});

test('no permission reads as unknown does: a hidden card, or missing content', () => {
  const card = (coverage: 'partial' | 'unknown') => item('card', { coverage, fields: [{ id: 'content-id', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }] });
  assert.equal(itemReading(card('partial')), 'hidden');
  assert.equal(itemReading(card('unknown')), 'hidden');
  const denied = item('denied', { coverage: 'partial', fields: [text('title', 'Hold'), { id: 'body', coverage: 'forbidden' }] });
  assert.equal(itemReading(denied), 'content');
  assert.deepEqual(missingFields(denied).map(field => field.id), ['body']);
  assert.deepEqual(missingFields({ ...denied, fields: [...denied.fields, { id: 'dependencies', coverage: 'forbidden' }] }).map(field => field.id), ['body']);
});

test('a capture that records something unread is not reported as its content being read', () => {
  const card = item('card', { coverage: 'partial' });
  const unread = [{ reason: 'outside-scope' as const, itemIds: [] }];
  assert.deepEqual([summarize({ coverage: 'partial', items: [card], unread: [] }).status, summarize({ coverage: 'partial', items: [card] }).status], ['content', 'content']);
  const summary = summarize({ coverage: 'partial', items: [card], unread });
  assert.deepEqual([summary.status, summary.leftOut], ['incomplete', true]);
});

const dependencyStates = ['read', 'unknown', 'forbidden'] as const;
const parentStates = ['observed', 'absent', 'unknown', 'forbidden'] as const;
const linkCoverages = ['observed', 'partial', 'unknown'] as const;
const related = (id: string, dependencies: typeof dependencyStates[number], parent: typeof parentStates[number], links: typeof linkCoverages[number]) => item(id, {
  fields: [text('title', 'Item ' + id), ...dependencies === 'read' ? [] : [{ id: 'dependencies', coverage: dependencies }]],
  parent: parent === 'observed' ? { coverage: parent, id: 'p' } : { coverage: parent }, links: { coverage: links, entries: [] },
});
const combos = dependencyStates.flatMap(dependencies => parentStates.flatMap(parent => linkCoverages.map(links => ({ dependencies, parent, links }))));
const said = (entries: ReturnType<typeof relationGaps>) => entries.map(gap => gap.relation + ' ' + gap.coverage).sort();

test('every relation that was not read is said in the item or in the summary, never in neither', () => {
  for (const one of combos) for (const other of combos) {
    const items = [related('1', one.dependencies, one.parent, one.links), related('2', other.dependencies, other.parent, other.links)];
    const shared = said(summarize({ coverage: 'partial', items }).relations);
    for (const [index, combo] of [one, other].entries()) {
      const expected = [
        ...combo.dependencies === 'read' ? [] : ['dependencies ' + combo.dependencies],
        ...combo.parent === 'unknown' || combo.parent === 'forbidden' ? ['parent ' + combo.parent] : [],
        ...combo.links === 'observed' ? [] : ['links ' + combo.links],
      ];
      assert.deepEqual(said(relationGaps(items[index])), expected.sort());
      // The summary takes a gap only when both items have it with that coverage.
      for (const entry of expected) assert.equal(shared.includes(entry), said(relationGaps(items[0])).includes(entry) && said(relationGaps(items[1])).includes(entry));
    }
  }
});

test('the summary takes no relation gap from a single item, and a 1.0 item has no parent or link gap', () => {
  assert.deepEqual(summarize({ coverage: 'partial', items: [related('1', 'unknown', 'unknown', 'partial')] }).relations, []);
  assert.deepEqual(relationGaps(item('old', { fields: [{ id: 'dependencies', coverage: 'unknown' }] })), [{ relation: 'dependencies', coverage: 'unknown' }]);
});

const partialItem = (id: string, over: Partial<Item>) => item(id, { coverage: 'partial', parent: { coverage: 'absent' }, links: { coverage: 'observed', entries: [] }, ...over });
const linksOnly = partialItem('links', { links: { coverage: 'partial', entries: [] } });
const parentOnly = partialItem('parent', { parent: { coverage: 'forbidden' } });
const unnamed = partialItem('unnamed', {});

test('an item that misses only relations, which are named, is not also missing additional data', () => {
  for (const one of [parentOnly, partialItem('deps', { fields: [text('title', 'T'), { id: 'dependencies', coverage: 'unknown' }] })]) {
    assert.equal(itemReading(one), 'relations', one.id);
    const summary = summarize({ coverage: 'partial', items: [one] });
    assert.deepEqual([summary.extra, summary.status], [0, 'content'], one.id);
  }
  // A cause that nothing names keeps the note, and is all that is counted.
  assert.equal(itemReading(unnamed), 'extra');
  assert.equal(summarize({ coverage: 'partial', items: [parentOnly, unnamed] }).extra, 1);
});

test('a gap of links alone never explains a partial item', () => {
  // Links do not make an item partial, so something that nothing names did.
  assert.equal(itemReading(linksOnly), 'extra');
  assert.equal(summarize({ coverage: 'partial', items: [linksOnly] }).extra, 1);
  assert.equal(itemReading({ ...linksOnly, coverage: 'observed' }), 'read');
});

test('relations and other data: each keeps what names it', () => {
  const format = partialItem('format', { parent: { coverage: 'unknown' },
    fields: [text('title', 'T'), text('body', 'B', 'html'), { id: 'format:body', coverage: 'unknown' }] });
  assert.equal(itemReading(format), 'format');
  assert.equal(itemReading({ ...parentOnly, fields: [text('title', 'T'), { id: 'body', coverage: 'unsupported' }] }), 'content');
});

test('a 1.0 item does not say which relations were read, so its note stays', () => {
  const old = item('old', { coverage: 'partial', fields: [text('title', 'T'), { id: 'dependencies', coverage: 'unknown' }] });
  assert.equal(itemReading(old), 'extra');
  const formatted = { ...old, fields: [...old.fields, text('body', 'B', 'html'), { id: 'format:body', coverage: 'unknown' as const }] };
  assert.equal(itemReading(formatted), 'extra');
});

test('a complete capture with a relation that was not read in full is not a full read', () => {
  const status = (items: Item[]) => summarize({ coverage: 'complete', items }).status;
  const whole = partialItem('whole', { coverage: 'observed' });
  assert.equal(status([whole]), 'complete');
  // One item or many, named in the item or in the summary.
  assert.equal(status([{ ...linksOnly, coverage: 'observed' }]), 'content');
  assert.equal(status([whole, { ...linksOnly, coverage: 'observed' }]), 'content');
  // A 1.0 capture records no parent and no links, and is read as before.
  assert.equal(status([item('old', { fields: [text('title', 'T'), { id: 'dependencies', coverage: 'unknown' }] })]), 'complete');
});
