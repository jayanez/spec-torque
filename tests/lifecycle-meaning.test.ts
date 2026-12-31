import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSourceSnapshot, snapshotJson, type SourceEvidenceV1 } from '../src/core/lifecycle.js';
import { meaningChanges } from '../src/core/lifecycle-meaning.js';
import { sealSyncPlan, selectSyncBatch } from '../src/core/lifecycle-sync-batch.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { confirmSyncBatch, describeMeaningChanges } from '../src/node/lifecycle-sync-confirm.js';
import { executeSyncBatch } from '../src/node/lifecycle-sync-execution.js';
import { makeRoundTrip } from '../src/node/lifecycle-round-trip.js';

const evidence = (format: SourceEvidenceV1['format'], original: string): SourceEvidenceV1 =>
  ({ format, original, firstLine: 1, revision: { kind: 'provider', value: '1' } });
const codes = (format: SourceEvidenceV1['format'], before: string, after: string) =>
  meaningChanges(evidence(format, before), evidence(format, after)).map(change => change.key.split('.').at(-1));
const adf = (...paragraphs: unknown[][]) => JSON.stringify({ type: 'doc', version: 1,
  content: paragraphs.map(content => ({ type: 'paragraph', content })) });
const text = (value: string, mark?: string) => ({ type: 'text', text: value, ...(mark ? { marks: [{ type: mark }] } : {}) });

const hold = 'FR-001: The system MUST hold a booking for 60 minutes.';
const charge = 'The system MUST NOT charge an expired booking.';
const cobro = 'El sistema NO DEBE cobrar una reserva caducada.';

test('a lost prohibition or a changed quantity is found in every format', () => {
  const formats: [SourceEvidenceV1['format'], (a: string, b: string) => string][] = [
    ['text', (a, b) => a + '\n' + b], ['markdown', (a, b) => '- ' + a + '\n- **' + b + '**'],
    ['html', (a, b) => `<ul><li>${a}</li><li><b>${b}</b></li></ul>`], ['adf-json', (a, b) => adf([text(a)], [text(b, 'strong')])],
  ];
  for (const [format, build] of formats) {
    const before = build(hold, charge);
    assert.deepEqual(codes(format, before, before), []);
    assert.deepEqual(codes(format, before, build(hold, charge.replace(' NOT', ''))), ['obligationRemoved'], format);
    assert.deepEqual(codes(format, build(hold, cobro), build(hold, cobro.replace('NO DEBE', 'DEBE'))), ['obligationRemoved'], format);
    assert.deepEqual(codes(format, before, build(hold.replace('60', '90'), charge)), ['quantityRemoved'], format);
    assert.deepEqual(codes(format, before, build(hold, '')), ['removed'], format);
    assert.deepEqual(codes(format, before, ''), format === 'adf-json' ? ['unread'] : ['removed', 'removed'], format);
  }
});

test('moved and added text, new markup and rewording that keeps the terms are not changes', () => {
  assert.deepEqual(codes('html', `<p>${hold}</p><p>${charge}</p>`, `<ol><li>${charge}</li><li><i>FR-001</i>: The system&nbsp;MUST hold a booking for 60 minutes.</li><li>It MUST send mail.</li></ol>`), []);
  assert.deepEqual(codes('markdown', `${hold}\n${charge}`, `* The system **MUST NOT** charge an expired booking.\n${hold}\n\n- It MUST send 2 mails.`), []);
  assert.deepEqual(codes('text', hold, hold.replace('hold', 'keep')), []);
});

test('values swapped between statements, struck text and unreadable content are not passed over', () => {
  const guests = 'Guests MUST pay in 5 days.', members = 'Members MUST pay in 30 days.';
  assert.deepEqual(codes('text', guests + '\n' + members, guests.replace('5', '30') + '\n' + members.replace('30', '5')), ['quantityRemoved', 'quantityRemoved']);
  assert.deepEqual(codes('html', `<p>${charge}</p>`, `<p><s>${charge}</s></p>`), ['removed']);
  assert.deepEqual(codes('adf-json', adf([text(charge)]), adf([text(charge, 'strike')])), ['removed']);
  assert.deepEqual(codes('html', `<h2>${charge}</h2>`, `<h2>${charge.replace(' NOT', '')}</h2>`), ['obligationRemoved']);
  assert.deepEqual(codes('text', 'The system MUST refund cancelled orders.', 'The system MUST refund cancelled orders except VIP orders.'), ['negativeAdded']);
  assert.deepEqual(codes('text', 'Then the booking is held.', 'Then a badge appears.'), ['removed']);
  assert.deepEqual(codes('adf-json', adf([text(charge)]), '{'), ['unread']);
});

test('a sentence replaced by an unrelated one is reported with both texts', () => {
  for (const [before, after] of [['The system MUST encrypt the card.', 'The system MUST show the logo.'],
    ['El sistema DEBE cifrar la tarjeta.', 'El sistema DEBE mostrar el logo.']]) {
    const [change, ...rest] = meaningChanges(evidence('text', before), evidence('text', after));
    assert.deepEqual([change.key, change.before, change.after, rest.length], ['lifecycle.meaning.removed', before, after, 0]);
  }
  // The kept sentence is not blamed for the removed one.
  assert.deepEqual(codes('text', 'The system MUST encrypt the card.\nThe system MUST show the banner.', 'The system MUST show the banner now.'), ['removed']);
});

test('cells swapped between or within table rows and definition pairs are reported', () => {
  const html = (...rows: string[][]) => `<table>${rows.map(row => `<tr>${row.map(cell => `<td><p>${cell}</p></td>`).join(' ')}</tr>`).join('\n')}</table>`;
  const table = (...rows: string[][]) => JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'table', content: rows.map(row =>
    ({ type: 'tableRow', content: row.map(cell => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [text(cell)] }] })) })) }] });
  const dl = (...rows: string[][]) => `<dl>${rows.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join('\n')}</dl>`;
  const markdown = (...rows: string[][]) => rows.map(row => `| ${row.join(' | ')} |`).join('\n');
  for (const [format, build] of [['html', html], ['adf-json', table], ['html', dl], ['markdown', markdown]] as const) {
    // Two sentences in a cell do not split the row from its value.
    const before = build(['Guests pay. Always', '5 days'], ['Members pay. Always', '30 days']);
    assert.deepEqual(codes(format, before, build(['Members pay. Always', '30 days'], ['Guests pay. Always', '5 days'])), []);
    assert.deepEqual(codes(format, before, build(['Guests pay. Always', '30 days'], ['Members pay. Always', '5 days'])), ['quantityRemoved', 'quantityRemoved']);
  }
  for (const [format, build] of [['html', html], ['adf-json', table], ['markdown', markdown]] as const) {
    assert.deepEqual(codes(format, build(['Guests', '5', '30']), build(['Guests', '30', '5'])), ['reordered']);
  }
});

test('a list item carries the obligation of its lead-in', () => {
  const html = (deny: string[], allow: string[]) => `<p>The system MUST NOT:</p><ul>${deny.map(item => `<li><p>${item}</p></li>`).join('')}</ul><p>The system MUST:</p><ol>${allow.map(item => `<li>${item}</li>`).join('')}</ol>`;
  const markdown = (deny: string[], allow: string[]) => `The system MUST NOT:\n\n${deny.map(item => '- ' + item).join('\n')}\n\nThe system MUST:\n${allow.map(item => '1. ' + item).join('\n')}`;
  const list = (items: string[]) => ({ type: 'bulletList', content: items.map(item => ({ type: 'listItem', content: [{ type: 'paragraph', content: [text(item)] }] })) });
  const lead = (value: string) => ({ type: 'paragraph', content: [text(value)] });
  const jira = (deny: string[], allow: string[]) => JSON.stringify({ type: 'doc', version: 1, content: [lead('The system MUST NOT:'), list(deny), lead('The system MUST:'), list(allow)] });
  for (const [format, build] of [['html', html], ['markdown', markdown], ['adf-json', jira]] as const) {
    const before = build(['charge expired bookings', 'store cards'], ['send mail']);
    assert.deepEqual(codes(format, before, build(['store cards', 'charge expired bookings'], ['log errors', 'send mail'])), []);
    const [change, ...rest] = meaningChanges(evidence(format, before), evidence(format, build(['store cards'], ['send mail', 'charge expired bookings'])));
    assert.deepEqual([change.key, change.before, change.after, rest.length],
      ['preservation.obligationRemoved', '[MUST NOT] charge expired bookings', '[MUST] charge expired bookings', 0], format);
  }
  assert.deepEqual(codes('markdown', '- It MUST NOT:\n  - charge cards\n- log errors', '- It MUST NOT:\n- charge cards\n- log errors'), ['obligationRemoved']);
  assert.deepEqual(codes('text', 'It MUST NOT:\n- charge cards\nNotes\n- log', 'It MUST NOT:\nNotes\n- log\n- charge cards'), ['obligationRemoved']);
  assert.deepEqual(codes('text', 'It never:\n- charges cards\n\nNotes', 'It:\n- charges cards\n\nNotes'), ['negativeChanged', 'negativeChanged']);
});

test('a neutral sub-lead-in and a numbered lead-in keep the obligation', () => {
  const nested = (deny: string, allow: string) => `<p>The system MUST NOT:</p><ul><li>For guests:<ul>${deny}</ul></li></ul><p>The system MUST:</p><ul><li>For members:<ul>${allow}</ul></li></ul>`;
  const nestedMarkdown = (deny: string, allow: string) => `The system MUST NOT:\n- For guests:\n${deny}\nThe system MUST:\n- For members:\n${allow}`;
  const typed = (deny: string, allow: string) => `<p>1. The system MUST NOT:</p><ul>${deny}</ul><p>2. The system MUST:</p><ul>${allow}</ul>`;
  const bullet = (deny: string, allow: string) => `<div>- The system MUST NOT:</div><ul>${deny}</ul><div>- The system MUST:</div><ul>${allow}</ul>`;
  const numbered = (deny: string, allow: string) => `## 1. The system MUST NOT:\n${deny}\n## 2. The system MUST:\n${allow}`;
  const item = '<li>charge cards</li>', mail = '<li>send mail</li>';
  for (const [format, build, [moved, kept]] of [['html', nested, [item, mail]], ['html', typed, [item, mail]], ['html', bullet, [item, mail]],
    ['markdown', nestedMarkdown, ['  - charge cards\n', '  - send mail\n']], ['markdown', numbered, ['- charge cards\n', '- send mail\n']]] as const) {
    const before = build(moved, kept);
    assert.deepEqual(codes(format, before, build('', kept + moved)), ['obligationRemoved'], before);
  }
});

test('a lead-in that is a list item keeps its obligation when its list is beside it', () => {
  const direct = (deny: string, allow: string) => `<ul><li>The system MUST NOT:</li><ul>${deny}</ul><li>The system MUST:</li><ul>${allow}</ul></ul>`;
  const sibling = (deny: string, allow: string) => `<ol><li>It MUST NOT:</li></ol><ul>${deny}</ul><ol start="2"><li>It MUST:</li></ol><ul>${allow}</ul>`;
  const typed = (deny: string, allow: string) => `<p>• It MUST NOT:</p><ul>${deny}</ul><p>• It MUST:</p><ul>${allow}</ul>`;
  const item = '<li>charge cards</li>', mail = '<li>send mail</li>';
  for (const build of [direct, sibling, typed]) assert.deepEqual(codes('html', build(item, mail), build('', mail + item)), ['obligationRemoved'], build(item, mail));
  const list = (type: string, items: string[]) => ({ type, content: items.map(value => ({ type: 'listItem', content: [{ type: 'paragraph', content: [text(value)] }] })) });
  const jira = (deny: string[], allow: string[]) => JSON.stringify({ type: 'doc', version: 1, content: [list('orderedList', ['It MUST NOT:']), list('bulletList', deny), list('orderedList', ['It MUST:']), list('bulletList', allow)] });
  assert.deepEqual(codes('adf-json', jira(['log cards', 'charge cards'], ['send mail']), jira(['log cards'], ['send mail', 'charge cards'])), ['obligationRemoved']);
  assert.deepEqual(codes('html', `<ul>${item}</ul>`, `<ol>${item}</ol>`), []);
  // In a table cell the list marker is not part of the sentence: it would stand for a quantity.
  const cell = (tag: string, ...items: string[]) => `<table><tr><td>Retries</td><td><${tag}>${items.map(value => `<li>${value}</li>`).join('')}</${tag}></td></tr></table>`;
  assert.deepEqual(codes('html', cell('ol', 'try 1 time then stop'), cell('ol', 'try many times', 'then stop')), ['quantityRemoved']);
  assert.deepEqual(codes('html', cell('ul', 'try many times', 'then stop'), cell('ol', 'try many times', 'then stop')), []);
});

test('what the comparison leaves out and what it keeps', () => {
  // Duplicates cancel one by one, and one new sentence stands for one old one.
  assert.deepEqual(codes('text', `${charge}\n${charge}`, charge), ['removed']);
  assert.deepEqual(codes('text', 'It MUST send mail to admins.\nIt MUST send mail to users.', 'It MUST send a mail to users.'), ['removed']);
  assert.deepEqual(codes('html', `<p>${charge}</p>`, `<p style="text-decoration: line-through">${charge}</p>`), ['removed']);
  assert.deepEqual(codes('markdown', charge, `~~${charge}~~`), ['removed']);
  assert.deepEqual(codes('markdown', `${hold}\n${charge}`, `${hold}\n<!--\n${charge}\n-->`), ['removed']);
  assert.deepEqual(codes('markdown', charge, `<!-- ${charge}`), ['removed']);
  // `<!-->` is a whole comment, so it hides nothing after it, and a comment mark after `-->` in a line is text.
  assert.deepEqual(codes('markdown', `<!-->\n${charge}`, `<!-->\n${hold}`), ['removed']);
  assert.deepEqual(codes('markdown', charge, `a --> <!--\n${charge}`), []);
  // An unclosed comment inside a line is text, and so are both marks outside Markdown.
  assert.deepEqual(codes('markdown', charge, `Note <!-- draft\n${charge}`), []);
  assert.deepEqual(codes('text', `~~${charge}~~\n<!-- cards -->`, hold), ['removed', 'removed']);
  for (const tag of ['font', 'kbd', 'q', 'bdi']) assert.deepEqual(codes('html', `<p>${charge}</p>`, `<p>${charge.replace('NOT', `<${tag}>NOT</${tag}>`)}</p>`), [], tag);
  const nest = (depth: number, value: string) => '<div>'.repeat(depth) + value + '</div>'.repeat(depth);
  assert.deepEqual(codes('html', nest(64, charge), charge), []);
  assert.deepEqual(codes('html', nest(65, charge), charge), ['unread']);
  // An abbreviation does not cut a sentence from its prohibition.
  const cards = (verb: string) => `The system ${verb} store cards, e.g. debit cards.`;
  assert.equal(meaningChanges(evidence('text', cards('MUST NOT')), evidence('text', cards('MUST')))[0].before, cards('MUST NOT'));
  assert.deepEqual(codes('text', 'Out of scope', 'In scope'), ['removed']);
  assert.deepEqual(codes('text', 'Fuera de alcance', 'En alcance'), ['removed']);
  for (const mark of ['*', '_', '**', '__', '***']) {
    assert.deepEqual(codes('markdown', charge, charge.replace('NOT charge', `${mark}NOT charge${mark}`).replace('booking', `${mark}booking${mark}`)), [], mark);
  }
  const formula = 'Set max_hold_time to 2 * 3.';
  assert.equal(meaningChanges(evidence('markdown', formula), evidence('markdown', 'Other.'))[0].before, formula);
});

test('the time to compare stays bounded at the size limit of a field', () => {
  const fill = (unit: (index: number) => string) => { let out = ''; for (let i = 0; out.length < 99_000; i++) out += unit(i); return out; };
  const cases: [SourceEvidenceV1['format'], string, string][] = [
    ['text', '\n'.repeat(99_000), hold], ['markdown', fill(() => '<!-- '), hold], ['markdown', fill(() => ' *a'), fill(() => ' *b')],
    ['markdown', '*'.repeat(99_000), hold], ['markdown', fill(() => '- '), hold], ['markdown', fill(() => '~~a '), hold],
    ['text', fill(i => `A${i}. `), fill(i => `B${i}. `)], ['markdown', '| ' + fill(i => `no ${i}. `), '| ' + fill(i => `not ${i}. `)],
    ['markdown', '| ' + fill(i => `It MUST ${i}. `), '| ' + fill(i => `It MUST be ${i}. `)],
    ['html', fill(() => '<ul><li>'), hold], ['html', fill(() => '<div> '), hold],
  ];
  for (const [index, [format, before, after]] of cases.entries()) {
    const start = performance.now();
    meaningChanges(evidence(format, before), evidence(format, after));
    const took = performance.now() - start;
    assert.ok(took < 2_000, `case ${index} took ${Math.round(took)} ms`);
  }
});

test('provider text never reaches the terminal as a control or direction character', () => {
  const batch = [{ target: { itemId: '4\u001b[H', fieldId: 'f\u202e' },
    before: evidence('html', '<p>It MUST NOT charge &#27;[H&#27;[J &#8238; cards.</p><p>It MUST wait 5 days &#27;[J&#8238;.</p>'),
    after: evidence('html', '<p>It MUST NOT bill &#27;[H&#27;[J &#8238; cards.</p><p>It MUST wait 6 days &#27;[J&#8238;.</p>') }];
  for (const language of ['en', 'es'] as const) {
    const shown = describeMeaningChanges(batch, language).join('');
    assert.match(shown, /\\u001b\[H\\u001b\[J \\u202e cards/);
    assert.doesNotMatch(shown.replaceAll('\n', ''), /[\p{Cc}\p{Cf}]/u);
  }
});

test('nothing is written before the last answer, and an interrupted question ends the batch', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'spectorque-confirm-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = await sealSyncPlan({ operations: [{ id: 'a', mode: 'direct' as const, dependencies: [], target: { itemId: '42', fieldId: 'criteria' },
    before: evidence('html', `<p>${hold}</p><p>${charge}</p>`), after: evidence('html', `<p>${hold.replace('60', '90')}</p><p>${charge.replace(' NOT', '')}</p>`) }] });
  const { digest } = await selectSyncBatch(plan);
  let writes = 0;
  const run = (answers: string[]) => executeSyncBatch({
    journalDirectory: directory, plan,
    confirm: (_plan, batch) => confirmSyncBatch(batch, 'en', () => {}, () => {
      assert.equal(writes, 0);
      const answer = answers.shift();
      return answer === undefined ? Promise.reject(new Error('Aborted with Ctrl+C')) : Promise.resolve(answer);
    }),
    readCurrentPlan: () => Promise.resolve(plan), canProceed: () => Promise.resolve(true),
    apply: () => { writes++; return Promise.resolve(); }, awaitManualAction: () => Promise.resolve(), verify: () => Promise.resolve(true),
  });
  assert.equal(await run(['accept 1', 'accept 1']), undefined);
  assert.equal(await run(['accept 1', 'accept 2', 'other']), undefined);
  await assert.rejects(run(['accept 1']), /Aborted/);
  assert.equal(writes, 0);
  assert.deepEqual(await readdir(directory), []);
  assert.equal((await run(['accept 1', 'accept 2', digest]))?.complete, true);
  assert.equal(writes, 1);
});

for (const language of ['en', 'es'] as const) {
  test(language + ' round trip needs one acknowledgement and keeps the 0.6.0 plan digest', async () => {
    const fixture = parseSourceSnapshot(readFileSync(`fixtures/lifecycle/azure-devops-${language}.json`, 'utf8'));
    const baseline = parseSourceSnapshot(snapshotJson(fixture).replace(/60 (minutes|minutos)/g, '30 $1'));
    const story = baseline.items.find(item => item.id === '42')!;
    story.dependencies = story.dependencies.filter(id => baseline.items.some(item => item.id === id && item.coverage === 'observed'));
    const { profile, desired } = await makeRoundTrip(baseline, [story.key!]);
    const plan = await planFieldUpdates(profile, desired, baseline, baseline, { workspace: '/lab', accountId: 'operator' });
    // The findings derive from before/after, which the digest already covers: 0.6.0 receipts stay recoverable.
    const { digest, ...body } = plan;
    assert.equal((await sealSyncPlan(body)).digest, digest);
    assert.ok(!('changes' in plan));
    const batch = await selectSyncBatch(plan);

    const run = async (...answers: string[]) => {
      let shown = '';
      let asked = 0;
      const approved = await confirmSyncBatch(batch, language, value => { shown += value; }, question => {
        shown += question; asked++;
        return Promise.resolve(answers.shift() ?? '');
      });
      return { approved, asked, shown };
    };
    const word = language === 'en' ? 'accept 1' : 'aceptar 1';
    const accepted = await run(word, batch.digest);
    assert.equal(accepted.approved, true);
    assert.equal(accepted.asked, 2);
    assert.match(accepted.shown, language === 'en' ? /30 minutes[^]*60 minutes/ : /30 minutos[^]*60 minutos/);
    // The digest alone, as in 0.6.0, no longer approves, and a refusal asks nothing more.
    const refused = await run(batch.digest, batch.digest);
    assert.deepEqual([refused.approved, refused.asked], [false, 1]);
    assert.equal((await run(word, 'other')).approved, false);
  });
}
