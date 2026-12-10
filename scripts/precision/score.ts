/**
 * Scores a labeled adjudication packet against one arm's predictions (#52).
 *
 *   node --import tsx scripts/precision/score.ts --packet <packet.json> --predictions <predictions.json> [--out <file>]
 *   node --import tsx scripts/precision/score.ts --blocks <dir> [--out <file>]
 *
 * `predictions.json` maps item ID to `requirement | acceptance | other`. Bounds are one-sided
 * 95% Clopper-Pearson upper limits counted by lineage (docs/requirement-classification.md).
 *
 * `--blocks <dir>` scores the H52d gate 4 (docs/precision-h52d.md, Amendment H52d-3) from `h52d-packet.ts`'s output: `packet.json`,
 * `key.json` and `predictions.json`, plus the labels `labels-a.json`, `labels-b.json` and `adjudication.json` (item ID to
 * `{ label, language, reason }`). Each of the three samples is scored on its own bound; gate 5 adds the Spanish power.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';

export const kinds = ['requirement', 'acceptance', 'other'] as const;
export type Kind = (typeof kinds)[number];
export type Label = Kind | 'unknown';

export interface ScoredItem {
  id: string;
  lineages: string[];
  reviewerA: Label | null;
  reviewerB: Label | null;
  adjudicated: Label | null;
}

export const MINIMUM_LINEAGES = 100;
export const BOUNDS = { precision: 0.05, recall: 0.05, acceptance: 0.10 } as const;

const logFactorial = (() => {
  const cache = [0];
  return (n: number) => { for (let i = cache.length; i <= n; i++) cache.push(cache[i - 1] + Math.log(i)); return cache[n]; };
})();
const logChoose = (n: number, k: number) => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** P(X <= errors) for X ~ Binomial(n, p). */
function binomialCdf(errors: number, n: number, p: number) {
  if (p <= 0) return 1;
  if (p >= 1) return errors >= n ? 1 : 0;
  let sum = 0;
  for (let k = 0; k <= errors; k++) sum += Math.exp(logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p));
  return sum;
}

/** Upper limit of the one-sided Clopper-Pearson interval: the p at which P(X <= errors) = alpha. */
export function clopperPearsonUpper(errors: number, n: number, alpha = 0.05) {
  if (n <= 0) return 1;
  if (errors >= n) return 1;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 80; step++) {
    const mid = (low + high) / 2;
    if (binomialCdf(errors, n, mid) > alpha) low = mid; else high = mid;
  }
  return high;
}

/** Cohen's kappa over items both reviewers labeled; null when chance agreement is total. */
export function cohenKappa(pairs: [string, string][]) {
  if (!pairs.length) return null;
  const labels = [...new Set(pairs.flat())];
  const observed = pairs.filter(([a, b]) => a === b).length / pairs.length;
  const expected = labels.reduce((sum, label) =>
    sum + (pairs.filter(([a]) => a === label).length / pairs.length) * (pairs.filter(([, b]) => b === label).length / pairs.length), 0);
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}

interface Bound { items: number; lineages: number; errorLineages: number; upper: number; limit: number; pass: boolean; reason?: string }

/** Counts by lineage: a lineage is an error when any of its items is. */
function bound(entries: { item: ScoredItem; error: boolean }[], limit: number): Bound {
  const lineage = new Map<string, boolean>();
  for (const { item, error } of entries) for (const name of item.lineages) lineage.set(name, (lineage.get(name) ?? false) || error);
  const errorLineages = [...lineage.values()].filter(Boolean).length;
  const upper = clopperPearsonUpper(errorLineages, lineage.size);
  const enough = lineage.size >= MINIMUM_LINEAGES;
  return { items: entries.length, lineages: lineage.size, errorLineages, upper, limit, pass: enough && upper <= limit,
    ...(enough ? {} : { reason: `fewer than ${MINIMUM_LINEAGES} lineages` }) };
}

/**
 * Precision: lines the arm admits as requirement but the adjudicator did not call requirement.
 * Recall: adjudicated requirements (and unknowns, conservatively) the arm does not admit.
 * Acceptance: lines the arm tags acceptance but the adjudicator did not.
 * Unadjudicated items count as unknown, and unknown counts as an error.
 */
export function score(items: ScoredItem[], predictions: Record<string, Kind>) {
  const final = (item: ScoredItem): Label => item.adjudicated ?? 'unknown';
  const predicted = (item: ScoredItem) => predictions[item.id];
  const missing = items.filter(item => !predicted(item)).map(item => item.id);
  const known = items.filter(item => predicted(item));
  const pairs = items.filter(item => item.reviewerA && item.reviewerB).map(item => [item.reviewerA!, item.reviewerB!] as [string, string]);
  const result = {
    items: items.length,
    missingPredictions: missing,
    labels: Object.fromEntries([...kinds, 'unknown'].map(label => [label, items.filter(item => final(item) === label).length])),
    reviewers: { kappa: cohenKappa(pairs), compared: pairs.length },
    precision: bound(known.filter(item => predicted(item) === 'requirement').map(item => ({ item, error: final(item) !== 'requirement' })), BOUNDS.precision),
    recall: bound(known.filter(item => ['requirement', 'unknown'].includes(final(item))).map(item => ({ item, error: predicted(item) !== 'requirement' })), BOUNDS.recall),
    acceptance: bound(known.filter(item => predicted(item) === 'acceptance').map(item => ({ item, error: final(item) !== 'acceptance' })), BOUNDS.acceptance),
  };
  return { ...result, pass: !missing.length && result.precision.pass && result.recall.pass && result.acceptance.pass };
}

export const SAMPLES = ['precision', 'recall', 'acceptance'] as const;
export type Sample = (typeof SAMPLES)[number];
export const LANGUAGES = ['es', 'pt', 'en', 'other'] as const;
export type Language = (typeof LANGUAGES)[number];
export const MINIMUM_SPANISH_LINEAGES = 30;
export interface BlockItem extends ScoredItem { sample: Sample; languages: { reviewerA: Language | null; reviewerB: Language | null; adjudicated: Language | null } }

/** The language of an item: the adjudicator's, else the one both labelers gave; null when they differ and nobody adjudicated. */
export function languageOf(item: BlockItem): Language | null {
  const { reviewerA, reviewerB, adjudicated } = item.languages;
  return adjudicated ?? (reviewerA && reviewerA === reviewerB ? reviewerA : null);
}

/**
 * H52d gate 4 and gate 5. Precision is scored on the sample of units the candidate newly admits, recall on the uniform sample of prose
 * units it does not admit, acceptance on the lines it tags acceptance; every sample has its own predictions. The Spanish power counts the
 * lineages of the items whose language is Spanish over all three samples.
 */
export function scoreBlocks(items: BlockItem[], predictions: Record<string, Kind>) {
  const of = (sample: Sample) => score(items.filter(item => item.sample === sample), predictions);
  const [precision, recall, acceptance] = [of('precision').precision, of('recall').recall, of('acceptance').acceptance];
  const missing = items.filter(item => !predictions[item.id]).map(item => item.id);
  const lineages = new Set(items.flatMap(item => item.lineages));
  const spanish = new Set(items.filter(item => languageOf(item) === 'es').flatMap(item => item.lineages));
  const pairs = items.filter(item => item.reviewerA && item.reviewerB).map(item => [item.reviewerA!, item.reviewerB!] as [string, string]);
  return {
    items: items.length, lineages: lineages.size, spanishLineages: spanish.size, missingPredictions: missing,
    labels: Object.fromEntries(SAMPLES.map(sample => [sample, Object.fromEntries([...kinds, 'unknown'].map(label => [label, items.filter(item => item.sample === sample && (item.adjudicated ?? 'unknown') === label).length]))])),
    reviewers: { kappa: cohenKappa(pairs), compared: pairs.length },
    precision, recall, acceptance,
    spanishPower: spanish.size >= MINIMUM_SPANISH_LINEAGES,
    pass: !missing.length && precision.pass && recall.pass && acceptance.pass && lineages.size >= MINIMUM_LINEAGES && spanish.size >= MINIMUM_SPANISH_LINEAGES,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { packet: { type: 'string' }, predictions: { type: 'string' }, blocks: { type: 'string' }, out: { type: 'string' } } });
  const label = z.enum([...kinds, 'unknown']).nullable();
  const read = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as unknown;
  let result: string;
  if (values.blocks) {
    const [packet, key, predictions] = await Promise.all(['packet', 'key', 'predictions'].map(name => read(join(values.blocks!, `${name}.json`))));
    const ids = z.object({ items: z.array(z.object({ id: z.string(), occurrences: z.array(z.object({ lineage: z.string() })) })) }).parse(packet).items;
    const samples = z.array(z.object({ id: z.string(), sample: z.enum(SAMPLES) })).parse(key);
    const given = z.record(z.string(), z.object({ label: z.enum([...kinds, 'unknown']), language: z.enum(LANGUAGES) }));
    const [a, b, adjudication] = await Promise.all(['labels-a', 'labels-b', 'adjudication'].map(async name => given.parse(await read(join(values.blocks!, `${name}.json`)))));
    const sampleOf = new Map(samples.map(s => [s.id, s.sample]));
    const known = new Set(ids.map(item => item.id));
    for (const [name, file] of [['labels-a', a], ['labels-b', b], ['adjudication', adjudication]] as const) {
      const stray = Object.keys(file).filter(id => !known.has(id));
      if (stray.length) throw new Error(`${name}.json names items that are not in packet.json: ${stray.slice(0, 5).join(', ')}.`);
    }
    const items = ids.map(item => {
      const sample = sampleOf.get(item.id);
      if (!sample) throw new Error(`${item.id} is in packet.json but not in key.json.`);
      // The adjudicator settles disagreements and unknowns; a label both labelers gave and no one disputed stands.
      const agreed = a[item.id] && a[item.id].label === b[item.id]?.label && a[item.id].label !== 'unknown' ? a[item.id] : undefined;
      const settled = adjudication[item.id] ?? agreed;
      return {
      id: item.id, lineages: [...new Set(item.occurrences.map(o => o.lineage))], sample,
      reviewerA: a[item.id]?.label ?? null, reviewerB: b[item.id]?.label ?? null, adjudicated: settled?.label ?? null,
      languages: { reviewerA: a[item.id]?.language ?? null, reviewerB: b[item.id]?.language ?? null, adjudicated: settled?.language ?? null },
    }; });
    result = JSON.stringify(scoreBlocks(items, z.record(z.string(), z.enum(kinds)).parse(predictions)), null, 2) + '\n';
  } else {
    if (!values.packet || !values.predictions) throw new Error('Use --packet <packet.json> --predictions <predictions.json>, or --blocks <dir>.');
    const packet = z.object({ items: z.array(z.object({
      id: z.string(), occurrences: z.array(z.object({ lineage: z.string() })),
      labels: z.object({ reviewerA: label, reviewerB: label, adjudicated: label }),
    })) }).parse(await read(values.packet));
    const predictions = z.record(z.string(), z.enum(kinds)).parse(await read(values.predictions));
    const items = packet.items.map(item => ({ id: item.id, lineages: [...new Set(item.occurrences.map(o => o.lineage))], ...item.labels }));
    result = JSON.stringify(score(items, predictions), null, 2) + '\n';
  }
  if (values.out) await writeFile(values.out, result); else process.stdout.write(result);
}
