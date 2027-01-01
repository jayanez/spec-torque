import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ENGINE_VERSION } from '../src/core/analyze.js';
import { parseSourceSnapshot, snapshotFile, snapshotJson, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { inspectLifecycle, lifecycleInspectionText } from '../src/core/lifecycle-inspection.js';
import { parseSourceProfile } from '../src/core/lifecycle-profile.js';
import { lifecycleReviewText, reviewLifecycleItem } from '../src/core/lifecycle-review.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';

/**
 * A 1.0 capture or profile keeps its output byte for byte. The hashes were taken before contract 1.1 existed, on engine 0.1.40, and
 * changed twice since: an unknown binding, and then an unknown item of the list, read "desconocido" in Spanish. A review names its
 * engine, so that name alone is replaced before hashing.
 */
const read = (file: string) => readFile('fixtures/lifecycle/' + file, 'utf8');
const sha = (parts: string[]) => createHash('sha256').update(parts.join('\n\u0000\n').replaceAll(ENGINE_VERSION, '0.1.40')).digest('hex');

async function outputs(provider: string): Promise<string[]> {
  const parts: string[] = [];
  for (const language of ['en', 'es'] as const) {
    const snapshot = parseSourceSnapshot(await read(`${provider}-${language}.json`));
    parts.push(snapshotFile(snapshot));
    for (const id of [undefined, ...snapshot.items.map(item => item.id)]) {
      const view = inspectLifecycle(snapshot, id);
      parts.push(snapshotJson(view), lifecycleInspectionText(view, language, snapshot));
    }
    // Impact against itself, with an edit, and a synchronization plan over the same capture.
    const edited: SourceSnapshotV1 = structuredClone(snapshot);
    const [first] = edited.items;
    const field = first.fields[1];
    assert.equal(field.coverage, 'observed');
    field.evidence.original += '\n';
    const impact = inspectLifecycle(edited, undefined, undefined, snapshot);
    parts.push(snapshotJson(impact), lifecycleInspectionText(impact, language, edited));
    const profile = parseSourceProfile(JSON.stringify({
      schemaVersion: '1.0', mode: 'hybrid', source: snapshot.source, scope: snapshot.scope,
      fields: [{ itemKind: first.kind, fieldId: field.id, role: 'criteria' }],
      bindings: snapshot.items.map(item => ({ itemId: item.id, localPath: `specs/${item.id}.md` })),
    }));
    const checked = inspectLifecycle({ ...snapshot, mode: 'hybrid' }, undefined, profile);
    parts.push(snapshotJson(checked), lifecycleInspectionText(checked, language, snapshot));
    const review = await reviewLifecycleItem({ ...snapshot, mode: 'hybrid' }, profile, first.id);
    parts.push(snapshotJson(review), lifecycleReviewText(review, language));
    parts.push(snapshotJson(await planFieldUpdates(profile, { ...edited, mode: 'hybrid' }, snapshot, { ...snapshot, mode: 'hybrid' },
      { accountId: 'account', workspace: '/workspace' })));
  }
  return parts;
}

const expected: Record<string, string> = {
  'azure-devops': 'ea33ec0bc254bf875a4c5092ad705e7c0994db41e3c49bcc996c6180d4a3cf9f',
  'jira-cloud': 'df2f5939eea2dbf0f1562e7ee7ba5e2b5f4128ae99bb02ea9f20f663fbaf4e11',
  'github-projects': '5769c66e5d4c9bdc5b6798be7005033e6956517bd8eab03eb3c87bee0b47631d',
};

for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) {
  test(`${provider} 1.0 captures give the same output`, async () => {
    assert.equal(sha(await outputs(provider)), expected[provider]);
  });
}
