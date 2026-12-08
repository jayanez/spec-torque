/**
 * H173a adjudication packet (#173), frozen with docs/precision-h173a.md before the candidate. One item per distinct range
 * text with its trimmed line (`detail[].citations` of h173a-judge.ts scan: the expanded ranges whose IDs the candidate
 * added). The scan must be a passing H173a scan: its kind, no violation, two different engines and at least one citation. Up to `--items` are drawn with the seeded generator of the earlier packets, then shuffled and numbered, so
 * neither order nor ID carries the root or feature. Writes packet.json (for labelers) and key.json (never shown to them).
 *
 *   h173a-packet.ts --detail <h173a-scan.json> --roots <roots.json> --out <dir> [--items 100] [--seed 17317] [--context 4] [--allow-short]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { sample } from './prose.js';
import { z } from 'zod';
import { rootSchema } from './sources.js';

export const proposition = (range: string) => `On the marked line, "${range}" cites every requirement identifier from its first to its last (a range: for "FR-001 to FR-004", also FR-002 and FR-003), not only the identifiers written.`;
export const GUIDE = 'docs/precision-h173a.md#labeling-guide';
/** Gate 5: fewer items than this is a low-power result. */
const MINIMUM = 20;

const { values } = parseArgs({ options: {
  detail: { type: 'string' }, roots: { type: 'string' }, out: { type: 'string' },
  items: { type: 'string', default: '100' }, 'allow-short': { type: 'boolean', default: false }, seed: { type: 'string', default: '17317' }, context: { type: 'string', default: '4' },
} });
if (!values.detail || !values.roots || !values.out) throw new Error('Use: h173a-packet.ts --detail <h173a-scan.json> --roots <roots.json> --out <dir> [--items 100] [--seed 17317] [--context 4] [--allow-short]');
const [size, seed, around] = [values.items, values.seed, values.context].map(Number);
if (![size, seed, around].every(n => Number.isInteger(n) && n >= 0) || size < 1) throw new Error('--items must be a positive integer; --seed and --context must be non-negative integers.');
const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
if (roots.some(root => root.restricted)) throw new Error('Packets are built from public roots only.');
const citation = z.object({ path: z.string(), line: z.number().int().positive(), text: z.string(), range: z.string(), ids: z.array(z.string()).min(1) });
const scan = z.object({
  kind: z.literal('h173a-scan'),
  revisions: z.object({ baseline: z.string(), candidate: z.string() }).refine(r => r.baseline !== r.candidate, 'the scan compared one engine with itself'),
  violations: z.array(z.unknown()).length(0, 'the scan has violations'),
  detail: z.array(z.object({ root: z.string(), repository: z.string(), sha: z.string(), feature: z.string(), citations: z.array(citation) })),
}).parse(JSON.parse(await readFile(values.detail, 'utf8')));
const byId = new Map(roots.map(r => [r.id, r]));
for (const d of scan.detail) {
  const root = byId.get(d.root);
  if (!root) throw new Error(`The scan's root ${d.root} is not in ${values.roots}.`);
  if (root.repository !== d.repository) throw new Error(`The scan's root ${d.root} is ${d.repository}, not ${root.repository}.`);
}

// One item per distinct (range, trimmed line); the first occurrence supplies the context.
const distinct = new Map<string, z.infer<typeof citation> & { root: string; sha: string; feature: string; occurrences: number }>();
for (const d of scan.detail) for (const c of d.citations) {
  const k = c.range + '\0' + c.text.trim();
  const seen = distinct.get(k);
  if (seen) seen.occurrences++;
  else distinct.set(k, { ...c, root: d.root, sha: d.sha, feature: d.feature, occurrences: 1 });
}
// Fewer distinct citations than asked for are taken whole, and only with --allow-short: a short draw is never silent.
if (distinct.size < size && !values['allow-short']) throw new Error(`There are ${distinct.size} distinct range citations, fewer than ${size}; pass --allow-short to take them whole.`);
const drawn = sample([...distinct.values()], size, seed);
if (!drawn.length) throw new Error(`No range citation in ${values.detail}.`);
const files = new Map<string, string[]>();
const linesOf = (root: string, sha: string, path: string) => {
  const id = `${root}|${sha}|${path}`;
  if (!files.has(id)) files.set(id, execFileSync('git', ['-C', byId.get(root)!.path, 'show', `${sha}:${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 }).split(/\r?\n/));
  return files.get(id)!;
};
const entries = drawn.map(c => {
  const lines = linesOf(c.root, c.sha, c.path);
  if (lines[c.line - 1]?.slice(0, 300) !== c.text) throw new Error(`${c.root} ${c.path}:${c.line} does not match the scan.`);
  const from = Math.max(1, c.line - around);
  return {
    item: { repository: byId.get(c.root)!.repository, revision: c.sha, path: c.path, line: c.line, range: c.range, proposition: proposition(c.range),
      context: lines.slice(from - 1, c.line + around).map((text, index) => `${from + index}${from + index === c.line ? ' >' : '  '} ${text}`) },
    key: { root: c.root, feature: c.feature, ids: c.ids, occurrences: c.occurrences },
  };
});
const shuffled = sample(entries, entries.length, seed).map((e, i) => ({ id: `R${String(i + 1).padStart(3, '0')}`, ...e }));
const provenance = { scan: scan.revisions, seed, distinct: distinct.size };
await mkdir(values.out, { recursive: true, mode: 0o700 });
await writeFile(join(values.out, 'packet.json'), JSON.stringify({ version: 1, labels: ['positive', 'negative', 'unknown'], guide: GUIDE, items: shuffled.map(({ id, item }) => ({ id, ...item })) }, null, 2) + '\n');
await writeFile(join(values.out, 'key.json'), JSON.stringify({ ...provenance, items: shuffled.map(({ id, key }) => ({ id, ...key })) }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ distinct: distinct.size, items: shuffled.length, seed }));
// Gate 5: a draw below the minimum is low power. The packet is written for the record, and the run fails.
if (shuffled.length < MINIMUM) { console.error(`${shuffled.length} items, fewer than ${MINIMUM}: gate 5 does not hold.`); process.exitCode = 1; }
