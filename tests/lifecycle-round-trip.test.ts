import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRoundTrip } from '../scripts/qualify-lifecycle-round-trip.js';
import { parseSourceSnapshot, snapshotJson } from '../src/core/lifecycle.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';

for (const provider of ['azure-devops', 'jira-cloud']) {
  for (const language of ['en', 'es']) {
    test(provider + ' ' + language + ' prepares the exact 30-to-60 update and independent restoration', async () => {
      const fixture = parseSourceSnapshot(readFileSync('fixtures/lifecycle/' + provider + '-' + language + '.json', 'utf8'));
      const id = provider === 'azure-devops' ? '42' : '10042';
      const baseline = parseSourceSnapshot(snapshotJson(fixture).replace(/60 (minutes|minutos)/g, '30 $1')
        .replaceAll('customfield_10032', 'customfield_10042'));
      const story = baseline.items.find(item => item.id === id)!;
      const criteria = story.fields.find(field => field.coverage === 'observed' && field.evidence.format === (provider === 'azure-devops' ? 'html' : 'adf-json'));
      assert.ok(criteria?.coverage === 'observed');
      const original = criteria.evidence.original;
      const duration = language === 'en' ? '30 minutes' : '30 minutos';
      const other = original.replace(duration, '45');
      const metadata = provider === 'azure-devops' ? '<div title="' + duration + '">' + other + '</div>'
        : JSON.stringify({ ...JSON.parse(other), attrs: { label: duration } });
      for (const invalid of [metadata, original.replace('30 ', '1.30 '),
        original.replace('MUST NOT', 'MUST').replace('NO DEBE', 'DEBE')]) {
        criteria.evidence.original = invalid;
        await assert.rejects(makeRoundTrip(baseline, [story.key!]), /booking criteria/);
      }
      criteria.evidence.original = original;
      if (provider === 'jira-cloud') {
        baseline.origin = 'export';
        criteria.evidence.historyIds = Array.from({ length: 99 }, (_, index) => String(index));
        await assert.rejects(makeRoundTrip(baseline, [story.key!]), /history/);
        criteria.evidence.historyIds.pop();
      }
      const raised = await makeRoundTrip(baseline, [story.key!]);
      const guarded = await planFieldUpdates(raised.profile, raised.desired, baseline, baseline,
        { workspace: '/lab', accountId: 'operator' });
      assert.equal(guarded.operations.length, 0);
      assert.ok(guarded.blockers.some(blocker => blocker.reason === 'unobserved-predecessor'));
      // Exercise the round trip in a synthetic lab where every predecessor was observed.
      story.dependencies = story.dependencies.filter(dependency =>
        baseline.items.some(item => item.id === dependency && item.coverage === 'observed'));
      const eligible = await makeRoundTrip(baseline, [story.key!]);
      const op = (await planFieldUpdates(eligible.profile, eligible.desired, baseline, baseline,
        { workspace: '/lab', accountId: 'operator' })).operations[0];
      assert.match(op.before.original, /30 (minutes|minutos)/);
      assert.match(op.after.original, /60 (minutes|minutos)/);
      const after = structuredClone(baseline);
      const field = after.items.find(item => item.id === id)!.fields.find(entry => entry.id === op.target.fieldId)!;
      assert.ok(field.coverage === 'observed');
      field.evidence = { ...op.after, revision: { kind: 'provider', value: 'next' } };
      if (provider === 'jira-cloud') field.evidence.historyIds = [...criteria.evidence.historyIds!, '99'];
      const restore = await makeRoundTrip(baseline, [story.key!], after);
      const recovery = (await planFieldUpdates(restore.profile, restore.desired, after, after,
        { workspace: '/lab', accountId: 'operator' })).operations[0];
      assert.equal(recovery.after.original, op.before.original);
      assert.equal(recovery.before.revision.value, 'next');
      await assert.rejects(makeRoundTrip(baseline, [story.key!], {
        ...after, scope: 'different',
      }), /profile-scope-mismatch/);
      field.evidence.original = op.after.original.replace('60 ', '90 ');
      await assert.rejects(makeRoundTrip(baseline, [story.key!], after), /differs from both/);
    });
  }
}
