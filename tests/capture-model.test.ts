import test from 'node:test';
import assert from 'node:assert/strict';
import { blankText, indexItems, isBlank, jiraProjectKey, itemReading, searchItems, shortKeys, sortItems, summarize, type Item } from '../src/web/capture-model.js';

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
    item('2', { fields: [text('title', 'Pago'), text('customfield_1', '<ul><li>Reserva&nbsp;<b>firme</b> &amp; pagada</li></ul>', 'html'),
      text('project-field:S', JSON.stringify({ name: 'Status', value: 'En curso' }))] }),
    item('3', { fields: [text('title', 'Aviso'), text('customfield_1', JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Correo' }] }] }), 'adf-json')] }),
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
  assert.deepEqual(found('correo'), [['3', 'customfield_1']]);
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

test('a long run of < in captured HTML is prepared for the search without a wait', () => {
  const start = performance.now();
  const entries = indexItems(['1', '2', '3'].map(id => item(id, { fields: [text('customfield_1', '<b>firme</b>' + '<'.repeat(99_000), 'html')] })));
  // Read again from each `<`, the three values took more than ten seconds.
  assert.ok(performance.now() - start < 1000);
  assert.equal(searchItems(entries, 'firme').length, 3);
});
