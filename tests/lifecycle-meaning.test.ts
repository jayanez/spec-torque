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
import { confirmSyncBatch } from '../src/node/lifecycle-sync-confirm.js';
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

test('a lost prohibition or a changed quantity is found in every format', () => {
  const formats: [SourceEvidenceV1['format'], (a: string, b: string) => string][] = [
    ['text', (a, b) => a + '\n' + b], ['markdown', (a, b) => '- ' + a + '\n- **' + b + '**'],
    ['html', (a, b) => `<ul><li>${a}</li><li><b>${b}</b></li></ul>`], ['adf-json', (a, b) => adf([text(a)], [text(b, 'strong')])],
  ];
  for (const [format, build] of formats) {
    const before = build(hold, charge);
    assert.deepEqual(codes(format, before, before), []);
    assert.deepEqual(codes(format, before, build(hold, charge.replace(' NOT', ''))), ['obligationRemoved'], format);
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
  assert.deepEqual(codes('text', 'The system MUST refund.', 'The system MUST refund except VIP orders.'), ['negativeAdded']);
  assert.deepEqual(codes('text', 'Then the booking is held.', 'Then a badge appears.'), ['removed']);
  assert.deepEqual(codes('adf-json', adf([text(charge)]), '{'), ['unread']);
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
