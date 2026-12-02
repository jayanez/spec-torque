/**
 * H171a adjudication packet (#171), frozen with docs/precision-h171a.md before the candidate. One item per distinct
 * trimmed line text that carries an RF/RNF token, outside fences, in a feature whose assessment the candidate changes:
 * lines of spec documents (stratum `spec`) and of plan and tasks documents (stratum `trace`). Up to `--per-stratum`
 * items are drawn from each stratum with the seeded generator of the earlier packets, then shuffled and numbered, so
 * neither order nor ID carries the stratum, root or feature. Writes packet.json (for labelers) and key.json (never
 * shown to them).
 *
 *   h171a-packet.ts --detail <h171a-scan.json> --roots <roots.json> --out <dir> [--per-stratum 50] [--seed 71173] [--context 4] [--allow-short]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { sample } from './prose.js';
import { rootSchema } from './sources.js';

export const PROPOSITION = 'In this line, the token RF-nnn or RNF-nnn is used as a requirement identifier of this project\'s specification: the line defines a requirement under it, or cites a requirement by it. It is not something else (a radio-frequency or hardware code, a standard or part number, a placeholder or template field, an example of notation).';
export const GUIDE = 'docs/precision-h171a.md#labeling-guide';

const { values } = parseArgs({ options: {
  detail: { type: 'string' }, roots: { type: 'string' }, out: { type: 'string' },
  'per-stratum': { type: 'string', default: '50' }, 'allow-short': { type: 'boolean', default: false }, seed: { type: 'string', default: '71173' }, context: { type: 'string', default: '4' },
} });
if (!values.detail || !values.roots || !values.out) throw new Error('Use: h171a-packet.ts --detail <h171a-scan.json> --roots <roots.json> --out <dir> [--per-stratum 50] [--seed 71173] [--context 4] [--allow-short]');
const [perStratum, seed, around] = [values['per-stratum'], values.seed, values.context].map(Number);
if (![perStratum, seed, around].every(n => Number.isInteger(n) && n >= 0) || perStratum < 1) throw new Error('--per-stratum must be a positive integer; --seed and --context must be non-negative integers.');
const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
if (roots.some(root => root.restricted)) throw new Error('Packets are built from public roots only.');
type Line = { path: string; line: number; text: string; role: string; stratum: 'spec' | 'trace' };
const scan = JSON.parse(await readFile(values.detail, 'utf8')) as { detail: { root: string; sha: string; feature: string; tokenLines: Line[] }[] };

// One item per distinct trimmed text; the first occurrence supplies the context.
const distinct = { spec: new Map<string, Line & { root: string; sha: string; feature: string; occurrences: number }>(), trace: new Map<string, Line & { root: string; sha: string; feature: string; occurrences: number }>() };
for (const d of scan.detail) for (const l of d.tokenLines) {
  const seen = distinct[l.stratum].get(l.text.trim());
  if (seen) seen.occurrences++;
  else distinct[l.stratum].set(l.text.trim(), { ...l, root: d.root, sha: d.sha, feature: d.feature, occurrences: 1 });
}
// A stratum with fewer distinct lines than asked for is taken whole, and only with --allow-short: a short draw is never silent.
for (const stratum of ['spec', 'trace'] as const) {
  if (distinct[stratum].size < perStratum && !values['allow-short']) throw new Error(`The ${stratum} stratum has ${distinct[stratum].size} distinct lines, fewer than ${perStratum}; pass --allow-short to take it whole.`);
}
const drawn = (['spec', 'trace'] as const).flatMap(stratum => sample([...distinct[stratum].values()], perStratum, seed + (stratum === 'trace' ? 1 : 0)));
if (!drawn.length) throw new Error(`No RF/RNF token line in ${values.detail}.`);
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
    key: { stratum: change.stratum, root: change.root, feature: change.feature, occurrences: change.occurrences },
  };
});
// Shuffle, then number, so neither order nor ID carries the stratum.
const shuffled = sample(entries, entries.length, seed).map((e, i) => ({ id: `T${String(i + 1).padStart(3, '0')}`, ...e }));
await mkdir(values.out, { recursive: true, mode: 0o700 });
await writeFile(join(values.out, 'packet.json'), JSON.stringify({ version: 1, labels: ['positive', 'negative', 'unknown'], guide: GUIDE, items: shuffled.map(({ id, item }) => ({ id, ...item })) }, null, 2) + '\n');
await writeFile(join(values.out, 'key.json'), JSON.stringify(shuffled.map(({ id, key }) => ({ id, ...key })), null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ spec: distinct.spec.size, trace: distinct.trace.size, items: shuffled.length, seed }));
