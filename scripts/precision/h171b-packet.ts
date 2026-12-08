/**
 * H171b adjudication packet (#171), frozen with docs/precision-h171b.md before the candidate. One item per distinct
 * trimmed text of a line the rule admits (`detail[].admitted` of h171b-judge.ts scan) in a feature whose assessment the
 * candidate changes. Up to `--items` are drawn with the seeded generator of the earlier packets, then shuffled and
 * numbered, so neither order nor ID carries the root or feature. Writes packet.json (for labelers) and key.json (never
 * shown to them).
 *
 *   h171b-packet.ts --detail <h171b-scan.json> --roots <roots.json> --out <dir> [--items 100] [--seed 71174] [--context 4] [--allow-short]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { sample } from './prose.js';
import { rootSchema } from './sources.js';

export const PROPOSITION = 'This line states a requirement of this project\'s specification under its RF-nnn or RNF-nnn identifier: it says what the system or product does, must do, or must be. It is not something else that happens to start with such a token (a cross-reference or traceability entry, a list of IDs, a status or change-log entry, a template placeholder or an example of notation, a radio-frequency or hardware code).';
export const GUIDE = 'docs/precision-h171b.md#labeling-guide';

const { values } = parseArgs({ options: {
  detail: { type: 'string' }, roots: { type: 'string' }, out: { type: 'string' },
  items: { type: 'string', default: '100' }, 'allow-short': { type: 'boolean', default: false }, seed: { type: 'string', default: '71174' }, context: { type: 'string', default: '4' },
} });
if (!values.detail || !values.roots || !values.out) throw new Error('Use: h171b-packet.ts --detail <h171b-scan.json> --roots <roots.json> --out <dir> [--items 100] [--seed 71174] [--context 4] [--allow-short]');
const [size, seed, around] = [values.items, values.seed, values.context].map(Number);
if (![size, seed, around].every(n => Number.isInteger(n) && n >= 0) || size < 1) throw new Error('--items must be a positive integer; --seed and --context must be non-negative integers.');
const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
if (roots.some(root => root.restricted)) throw new Error('Packets are built from public roots only.');
type Line = { path: string; line: number; text: string; id: string };
const scan = JSON.parse(await readFile(values.detail, 'utf8')) as { detail: { root: string; sha: string; feature: string; admitted: Line[] }[] };

// One item per distinct trimmed text; the first occurrence supplies the context.
const distinct = new Map<string, Line & { root: string; sha: string; feature: string; occurrences: number }>();
for (const d of scan.detail) for (const l of d.admitted) {
  const seen = distinct.get(l.text.trim());
  if (seen) seen.occurrences++;
  else distinct.set(l.text.trim(), { ...l, root: d.root, sha: d.sha, feature: d.feature, occurrences: 1 });
}
// Fewer distinct lines than asked for are taken whole, and only with --allow-short: a short draw is never silent.
if (distinct.size < size && !values['allow-short']) throw new Error(`There are ${distinct.size} distinct admitted lines, fewer than ${size}; pass --allow-short to take them whole.`);
const drawn = sample([...distinct.values()], size, seed);
if (!drawn.length) throw new Error(`No admitted line in ${values.detail}.`);
const byId = new Map(roots.map(r => [r.id, r]));
const files = new Map<string, string[]>();
const linesOf = (root: string, sha: string, path: string) => {
  const id = `${root}|${sha}|${path}`;
  if (!files.has(id)) files.set(id, execFileSync('git', ['-C', byId.get(root)!.path, 'show', `${sha}:${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 }).split(/\r?\n/));
  return files.get(id)!;
};
const entries = drawn.map(change => {
  const lines = linesOf(change.root, change.sha, change.path);
  if (lines[change.line - 1]?.slice(0, 300) !== change.text) throw new Error(`${change.root} ${change.path}:${change.line} does not match the scan.`);
  const from = Math.max(1, change.line - around);
  return {
    item: { repository: byId.get(change.root)!.repository, revision: change.sha, path: change.path, line: change.line, proposition: PROPOSITION,
      context: lines.slice(from - 1, change.line + around).map((text, index) => `${from + index}${from + index === change.line ? ' >' : '  '} ${text}`) },
    key: { root: change.root, feature: change.feature, definedId: change.id, occurrences: change.occurrences },
  };
});
const shuffled = sample(entries, entries.length, seed).map((e, i) => ({ id: `A${String(i + 1).padStart(3, '0')}`, ...e }));
await mkdir(values.out, { recursive: true, mode: 0o700 });
await writeFile(join(values.out, 'packet.json'), JSON.stringify({ version: 1, labels: ['positive', 'negative', 'unknown'], guide: GUIDE, items: shuffled.map(({ id, item }) => ({ id, ...item })) }, null, 2) + '\n');
await writeFile(join(values.out, 'key.json'), JSON.stringify(shuffled.map(({ id, key }) => ({ id, ...key })), null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ distinct: distinct.size, items: shuffled.length, seed }));
