import type { Interface } from 'node:readline/promises';
import { t } from '../core/i18n.js';
import { formatUnprovenText, snapshotJson, type SourceEvidenceV1 } from '../core/lifecycle.js';
import { meaningChanges } from '../core/lifecycle-meaning.js';
import type { Language } from '../core/types.js';

type Operations = readonly { target: { itemId: string; fieldId: string }; before: SourceEvidenceV1; after: SourceEvidenceV1 }[];

// Item and field identities, sentences and message parameters are provider text: JSON escaping keeps terminal and
// direction controls in any of them from rewriting the prompt.
const escaped = (params: Record<string, string>) =>
  Object.fromEntries(Object.entries(params).map(([name, value]) => [name, snapshotJson(value).slice(1, -1)]));

/** Why missing access, or a field that is only read, blocks: one line per blocked item or field. The plan keeps only the code. */
export function describeMissingAccess(blockers: readonly { itemId: string; fieldId?: string; reason: string }[], language: Language) {
  return blockers.flatMap(({ itemId, fieldId, reason }) => {
    const why = reason === 'forbidden' ? t(language, 'lifecycle.reconcile.forbidden')
      : reason === 'read-only' ? t(language, 'lifecycle.reconcile.readOnly')
      : reason === 'unproven-format' && fieldId !== undefined ? formatUnprovenText(fieldId, language) : undefined;
    return why ? [`${[itemId, ...(fieldId === undefined ? [] : [fieldId])].map(id => snapshotJson(id)).join(' · ')}: ${why}\n`] : [];
  }).join('');
}

/** One text per change that needs an acknowledgement, the first with the heading. */
export function describeMeaningChanges(operations: Operations, language: Language): string[] {
  const changes = operations.flatMap(({ target, before, after }) => meaningChanges(before, after).map(change => ({ ...change, target })));
  return changes.map(({ target, before, after, key, params }, index) => [
    ...(index ? [] : [t(language, 'lifecycle.meaning.heading', { count: changes.length })]),
    `\n${index + 1}. ${snapshotJson(target.itemId)} · ${snapshotJson(target.fieldId)}`,
    `   ${t(language, key, escaped(params))}`,
    ...(before ? [`   - ${snapshotJson(before)}`] : []),
    ...(after ? [`   + ${snapshotJson(after)}`] : []),
  ].join('\n') + '\n');
}

/**
 * Every question of the CLI goes through this. It resolves to undefined when input ends, by a closed stream or by
 * Ctrl+D: `rl.question` would stay pending on the first, and the process would end as if nothing had been asked.
 * Ctrl+C still rejects.
 */
export function questioner(rl: Interface, onEnd: () => void) {
  let ended = false;
  rl.once('close', () => { ended = true; });
  return (question: string) => new Promise<string | undefined>((done, fail) => {
    const finish = () => { onEnd(); done(undefined); };
    if (ended) return finish();
    // Ctrl+C and Ctrl+D reject the question and then close the interface, so the rejection is handled first.
    const closed = () => { setImmediate(finish); };
    rl.once('close', closed);
    rl.question(question).then(done, error => {
      if (!(error instanceof Error && error.message === 'Aborted with Ctrl+D')) fail(error);
    }).finally(() => { rl.off('close', closed); });
  });
}

/** Ask for each change, then for the batch digest. Any other answer, and the end of input, approves nothing. */
export async function confirmSyncBatch(batch: { digest: string; operations: Operations }, language: Language,
  write: (text: string) => void, ask: (question: string) => Promise<string | undefined>): Promise<boolean> {
  const cancel = () => {
    write(t(language, 'lifecycle.meaning.cancelled') + '\n');
    return false;
  };
  for (const [index, change] of describeMeaningChanges(batch.operations, language).entries()) {
    write(change);
    const word = t(language, 'lifecycle.meaning.accept', { number: index + 1 });
    if (await ask(t(language, 'lifecycle.meaning.prompt', { word }) + ' ') !== word) return cancel();
  }
  return await ask('Approve exactly this batch by typing its digest: ') === batch.digest || cancel();
}
