/**
 * H52d adjudication packet (#52), frozen with docs/precision-h52d.md (Amendment H52d-3) before the candidate. One packet for both
 * labelers with three samples, each one distinct unit per lineage drawn with the seeded generator of the earlier packets, then shuffled
 * and numbered, so neither order nor ID carries the sample, the root or the feature:
 *   precision   the block units the candidate newly admits (`admitted` of h52d-judge.ts scan --units), up to `--precision` lineages;
 *   recall      a uniform sample of all prose units (admitted or not: the requirements it finds are the recall population), up to `--recall` lineages;
 *   acceptance  the scenario steps without a modal, up to `--acceptance` lineages (each shown with its enclosing block).
 * A sample with fewer lineages than asked is taken whole and recorded as short (gate 5 decides). Writes `packet.json` (for labelers),
 * `key.json` (the sample and the lineage of each item, never shown to them) and `predictions.json` (the candidate's kind of each item).
 *
 *   h52d-packet.ts --units <h52d-units.json> --roots <roots.json> --out <dir> [--seed 52052] [--precision 150] [--recall 400] [--acceptance 100] [--context 2]
 */
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { headingChain, sample } from './prose.js';
import { rootSchema } from './sources.js';
import type { JudgedUnit } from './h52d-judge.js';
import type { Kind, Sample } from './score.js';

export const GUIDE = 'fixtures/precision/h52d-guide-v3.md';
export const LABELS = ['requirement', 'acceptance', 'other', 'unknown'] as const;
export const LANGUAGES = ['es', 'pt', 'en', 'other'] as const;
const PREDICTED = { precision: 'requirement', acceptance: 'acceptance' } as const;

interface Population { root: string; repository: string; sha: string; feature: string; lineage: string; admitted: JudgedUnit[]; acceptance: JudgedUnit[]; prose: JudgedUnit[] }
type Candidate = JudgedUnit & { root: string; repository: string; sha: string; feature: string; lineage: string };
export interface Drawn { sample: Sample; short: boolean; lineages: number; candidates: number }

/**
 * One unit per lineage (the seeded draw over the lineage's units in path and line order), the first of each text kept, then at most
 * `size` of those, drawn with the same seed. Texts already drawn for another sample are left out, so no unit is labeled twice.
 */
export function draw(units: Candidate[], size: number, seed: number, taken: Set<string>): { picked: Candidate[]; short: boolean; lineages: number } {
  const byLineage = new Map<string, Candidate[]>();
  for (const unit of [...units].sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)) byLineage.set(unit.lineage, [...byLineage.get(unit.lineage) ?? [], unit]);
  const onePerLineage: Candidate[] = [];
  for (const lineage of [...byLineage.keys()].sort()) {
    const pool = byLineage.get(lineage)!.filter(unit => !taken.has(unit.text.trim()));
    const [unit] = sample(pool, 1, seed);
    if (unit && !onePerLineage.some(other => other.text.trim() === unit.text.trim())) onePerLineage.push(unit);
  }
  const picked = sample(onePerLineage, size, seed);
  for (const unit of picked) taken.add(unit.text.trim());
  return { picked, short: onePerLineage.length < size, lineages: onePerLineage.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { values } = parseArgs({ options: {
    units: { type: 'string' }, roots: { type: 'string' }, out: { type: 'string' }, seed: { type: 'string', default: '52052' },
    precision: { type: 'string', default: '150' }, recall: { type: 'string', default: '400' }, acceptance: { type: 'string', default: '100' }, context: { type: 'string', default: '2' },
  } });
  if (!values.units || !values.roots || !values.out) throw new Error('Use: h52d-packet.ts --units <h52d-units.json> --roots <roots.json> --out <dir> [--seed 52052] [--precision 150] [--recall 400] [--acceptance 100] [--context 2]');
  const [seed, precision, recall, acceptance, around] = [values.seed, values.precision, values.recall, values.acceptance, values.context].map(Number);
  if (![seed, precision, recall, acceptance, around].every(n => Number.isInteger(n) && n >= 0)) throw new Error('The seed, the sample sizes and --context must be non-negative integers.');
  const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
  if (roots.some(root => root.restricted)) throw new Error('Packets are built from public roots only.');
  const populations = (JSON.parse(await readFile(values.units, 'utf8')) as { populations: Population[] }).populations;
  const pool = (field: 'admitted' | 'prose' | 'acceptance') => populations.flatMap(p => p[field].map(unit => ({ ...unit, root: p.root, repository: p.repository, sha: p.sha, feature: p.feature, lineage: p.lineage })));
  const taken = new Set<string>();
  const drawn: { sample: Sample; unit: Candidate }[] = [];
  const report: Record<string, Drawn> = {};
  for (const [name, field, size] of [['precision', 'admitted', precision], ['acceptance', 'acceptance', acceptance], ['recall', 'prose', recall]] as const) {
    const { picked, short, lineages } = draw(pool(field), size, seed, taken);
    report[name] = { sample: name, short, lineages, candidates: pool(field).length };
    for (const unit of picked) drawn.push({ sample: name, unit });
  }
  if (!drawn.length) throw new Error(`No unit in ${values.units}.`);
  const byId = new Map(roots.map(r => [r.id, r]));
  const files = new Map<string, string[]>();
  const linesOf = (root: string, sha: string, path: string) => {
    const id = `${root}|${sha}|${path}`;
    if (!files.has(id)) files.set(id, execFileSync('git', ['-C', byId.get(root)!.path, 'show', `${sha}:${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 }).split(/\r?\n/));
    return files.get(id)!;
  };
  const entries = drawn.map(({ sample: name, unit }) => {
    const lines = linesOf(unit.root, unit.sha, unit.path);
    if (lines[unit.line - 1]?.slice(0, 300) !== unit.text) throw new Error(`${unit.root} ${unit.path}:${unit.line} does not match the scan.`);
    const from = Math.max(1, unit.line - around);
    return {
      item: {
        repository: byId.get(unit.root)!.repository, revision: unit.sha, path: unit.path, lines: [unit.line, unit.end],
        unit: lines.slice(unit.line - 1, unit.end), headings: headingChain(lines, unit.line),
        // The identifier a unit inherits is named when it has none of its own.
        ...(unit.id && unit.idSource !== 'own' ? { inherits: { id: unit.id, from: unit.idSource } } : {}),
        context: { before: lines.slice(from - 1, unit.line - 1), after: lines.slice(unit.end, unit.end + around) },
        occurrences: [{ lineage: unit.lineage }],
      },
      key: { sample: name, predicted: (name === 'recall' ? unit.predicted : PREDICTED[name]) as Kind, root: unit.root, feature: unit.feature, lineage: unit.lineage, revision: unit.sha, path: unit.path, line: unit.line },
    };
  });
  const shuffled = sample(entries, entries.length, seed).map((e, i) => ({ id: `U${String(i + 1).padStart(4, '0')}`, ...e }));
  await mkdir(values.out, { recursive: true, mode: 0o700 });
  await writeFile(join(values.out, 'packet.json'), JSON.stringify({ version: 1, labels: LABELS, languages: LANGUAGES, guide: GUIDE, items: shuffled.map(({ id, item }) => ({ id, ...item })) }, null, 2) + '\n');
  await writeFile(join(values.out, 'key.json'), JSON.stringify(shuffled.map(({ id, key }) => ({ id, ...key })), null, 2) + '\n', { mode: 0o600 });
  await writeFile(join(values.out, 'predictions.json'), JSON.stringify(Object.fromEntries(shuffled.map(({ id, key }) => [id, key.predicted])), null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ seed, items: shuffled.length, samples: report }, null, 2));
}
