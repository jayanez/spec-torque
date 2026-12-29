import { t } from '../core/i18n.js';
import { snapshotJson, type SourceEvidenceV1 } from '../core/lifecycle.js';
import { meaningChanges } from '../core/lifecycle-meaning.js';
import type { Language } from '../core/types.js';

type Operations = readonly { target: { itemId: string; fieldId: string }; before: SourceEvidenceV1; after: SourceEvidenceV1 }[];

/** One text per change that needs an acknowledgement, the first with the heading. JSON quoting keeps provider text from writing terminal controls. */
export function describeMeaningChanges(operations: Operations, language: Language): string[] {
  const changes = operations.flatMap(({ target, before, after }) => meaningChanges(before, after).map(change => ({ ...change, target })));
  return changes.map(({ target, before, after, key, params }, index) => [
    ...(index ? [] : [t(language, 'lifecycle.meaning.heading', { count: changes.length })]),
    `\n${index + 1}. ${snapshotJson(target.itemId)} · ${snapshotJson(target.fieldId)}`,
    `   ${t(language, key, params)}`,
    ...(before ? [`   - ${snapshotJson(before)}`] : []),
    ...(after ? [`   + ${snapshotJson(after)}`] : []),
  ].join('\n') + '\n');
}

/** Ask for each change, then for the batch digest. Any other answer approves nothing. */
export async function confirmSyncBatch(batch: { digest: string; operations: Operations }, language: Language,
  write: (text: string) => void, ask: (question: string) => Promise<string>): Promise<boolean> {
  for (const [index, change] of describeMeaningChanges(batch.operations, language).entries()) {
    write(change);
    const word = t(language, 'lifecycle.meaning.accept', { number: index + 1 });
    if (await ask(t(language, 'lifecycle.meaning.prompt', { word }) + ' ') !== word) {
      write(t(language, 'lifecycle.meaning.cancelled') + '\n');
      return false;
    }
  }
  return await ask('Approve exactly this batch by typing its digest: ') === batch.digest;
}
