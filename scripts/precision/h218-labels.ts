/**
 * H218 (#218) gate 6: unblinds the two labelers' answers against the key and scores the frozen thresholds of
 * docs/precision-h218.md (precision >= 0.90, miss rate <= 0.15, kappa >= 0.6). No model call.
 *
 *   h218-labels.ts [--dir fixtures/precision/h218-labels] [--out <file>]
 *
 * Positive: both say yes. Negative: both say no. Discordant: otherwise (not positive for precision, not negative for the miss rate).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { repository } from './engines.js';
import { cohenKappa } from './h218-predicate.js';

const labels = z.array(z.object({ id: z.string(), observable: z.enum(['yes', 'no']), kind: z.string(), language: z.string(), reason: z.string() }));
const key = z.array(z.object({ id: z.string(), accepted: z.boolean(), kinds: z.array(z.string()), source: z.string() }));

export const THRESHOLDS = { precision: 0.9, missRate: 0.15, kappa: 0.6 } as const;

export function score(a: z.infer<typeof labels>, b: z.infer<typeof labels>, k: z.infer<typeof key>) {
  const answer = (set: typeof a, id: string) => { const l = set.find(x => x.id === id); if (!l) throw new Error(`Missing label for ${id}.`); return l.observable === 'yes'; };
  const items = k.map(entry => ({ ...entry, a: answer(a, entry.id), b: answer(b, entry.id) }));
  const positive = (i: (typeof items)[number]) => i.a && i.b;
  const accepted = items.filter(i => i.accepted), rejected = items.filter(i => !i.accepted);
  const precision = accepted.filter(positive).length / accepted.length;
  const missRate = rejected.filter(positive).length / rejected.length;
  const kappa = cohenKappa(items.map(i => [i.a, i.b] as const));
  return {
    items: items.length, accepted: accepted.length, rejected: rejected.length,
    positiveAmongAccepted: accepted.filter(positive).length, positiveAmongRejected: rejected.filter(positive).length,
    discordant: items.filter(i => i.a !== i.b).length, discordantIds: items.filter(i => i.a !== i.b).map(i => ({ id: i.id, predicate: i.accepted, a: i.a, b: i.b })),
    precision, missRate, kappa: Number(kappa.toFixed(4)),
    verdict: { precision: precision >= THRESHOLDS.precision, missRate: missRate <= THRESHOLDS.missRate, kappa: kappa >= THRESHOLDS.kappa },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { dir: { type: 'string', default: 'fixtures/precision/h218-labels' }, out: { type: 'string' } } });
  const read = <T>(schema: z.ZodType<T>, name: string) => schema.parse(JSON.parse(readFileSync(join(repository, values.dir!, name), 'utf8')));
  const result = score(read(labels, 'labeler-a.json'), read(labels, 'labeler-b.json'), read(key, 'key.json'));
  const text = JSON.stringify(result, null, 2) + '\n';
  if (values.out) writeFileSync(join(repository, values.out), text);
  console.log(text);
}
