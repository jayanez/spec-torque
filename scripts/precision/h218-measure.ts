/**
 * H218 (#218) measurement, frozen with docs/precision-h218.md. Applies the outcome-observability predicate
 * (`h218-predicate.ts`) to the twins, to the documents of `fixtures/calibration`, and to the active specifications of pinned
 * roots; and builds the blind-label packet. No model call, no network call, nothing written to a root. Counts only, except
 * `sample`, which writes the packet and its key to the given folder (git-ignored).
 *
 *   h218-measure.ts twins
 *   h218-measure.ts documents
 *   h218-measure.ts roots --roots <roots.json> [--roots <roots.json> ...] [--out <file>]
 *   h218-measure.ts sample --roots <roots.json> [--roots ...] --out <dir> [--items 100] [--seed 218218]
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { classifyArtifact, isSpecCandidate } from '../../src/core/artifacts.js';
import { repository } from './engines.js';
import { rootSchema, snapshot } from './sources.js';
import { drawSample, observability, outcomesOf, type Kind } from './h218-predicate.js';

/** Where one group of documents stands: outcomes read, accepted, by kind, by language. */
export interface Tally { documents: number; outcomes: number; accepted: number; kinds: Record<Kind, number>; spanish: { outcomes: number; accepted: number } }
const emptyTally = (): Tally => ({ documents: 0, outcomes: 0, accepted: 0, kinds: { state: 0, artifact: 0, refusal: 0, 'exit-code': 0 }, spanish: { outcomes: 0, accepted: 0 } });
const spanish = /[áéíóúñ¿¡]|(?<![\p{L}])(?:el|la|los|las|se|que|con|para|una?)(?![\p{L}])/iu;
const share = (a: number, b: number) => b ? Number((a / b).toFixed(4)) : null;

export interface Item { path: string; line: number; text: string; context: string[]; kinds: Kind[] }
/** Reads the active specification documents of a file map; `add` receives every outcome. */
export function measure(files: Iterable<[string, string]>, add: (item: Item) => void): Tally {
  const tally = emptyTally();
  for (const [path, content] of files) {
    if (!isSpecCandidate(path)) continue;
    const artifact = classifyArtifact(path, content);
    if (artifact.role !== 'spec' || artifact.archived) continue;
    const found = outcomesOf(content);
    if (!found.length) continue;
    tally.documents++;
    const lines = content.split(/\r?\n/);
    for (const outcome of found) {
      const { kinds } = observability(outcome.text);
      tally.outcomes++;
      if (kinds.length) tally.accepted++;
      for (const kind of kinds) tally.kinds[kind]++;
      if (spanish.test(outcome.text)) { tally.spanish.outcomes++; if (kinds.length) tally.spanish.accepted++; }
      add({ path, line: outcome.line, text: outcome.text, kinds, context: lines.slice(Math.max(0, outcome.line - 4), outcome.line + 3) });
    }
  }
  return tally;
}
const sum = (tallies: Tally[]) => tallies.reduce((total, t) => {
  total.documents += t.documents; total.outcomes += t.outcomes; total.accepted += t.accepted;
  for (const k of Object.keys(total.kinds) as Kind[]) total.kinds[k] += t.kinds[k];
  total.spanish.outcomes += t.spanish.outcomes; total.spanish.accepted += t.spanish.accepted;
  return total;
}, emptyTally());
const report = (t: Tally) => ({ ...t, share: share(t.accepted, t.outcomes), spanishShare: share(t.spanish.accepted, t.spanish.outcomes) });

function walk(folder: string): string[] {
  return readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  roots: { type: 'string', multiple: true }, out: { type: 'string' }, items: { type: 'string', default: '100' }, seed: { type: 'string', default: '218218' },
} });
const mode = positionals[0];

if (import.meta.url === `file://${process.argv[1]}`) {
  if (mode === 'twins') {
    const { cases } = JSON.parse(readFileSync(join(repository, 'fixtures/precision/h218-twins.json'), 'utf8')) as { cases: { id: string; outcome: string; kinds: Kind[] }[] };
    const failed = cases.filter(c => JSON.stringify(observability(c.outcome).kinds) !== JSON.stringify(c.kinds));
    console.log(JSON.stringify({ cases: cases.length, failed: failed.map(c => c.id) }, null, 2));
    if (failed.length) process.exitCode = 1;
  } else if (mode === 'documents') {
    const base = join(repository, 'fixtures/calibration');
    const perCase = new Map<string, [string, string][]>();
    for (const file of walk(base).filter(f => /\.md$/iu.test(f))) {
      const [split, name, ...rest] = relative(base, file).split('/');
      if (!rest.length) continue;
      const key = `${split}/${name}`;
      (perCase.get(key) ?? perCase.set(key, []).get(key)!).push([rest.join('/'), readFileSync(file, 'utf8')]);
    }
    const rows = [...perCase].map(([key, files]) => ({ case: key, ...report(measure(files, () => {})) }));
    const total = report(sum(rows.map(r => ({ documents: r.documents, outcomes: r.outcomes, accepted: r.accepted, kinds: r.kinds, spanish: r.spanish }))));
    console.log(JSON.stringify({ cases: rows.length, withOutcomes: rows.filter(r => r.outcomes).length, ...total, rows: rows.filter(r => r.outcomes) }, null, 2));
  } else if (mode === 'roots' || mode === 'sample') {
    if (!values.roots?.length) throw new Error('Use: h218-measure.ts roots|sample --roots <roots.json> [--roots <roots.json> ...]');
    const rows: (ReturnType<typeof report> & { id: string; set: string })[] = [];
    const items: (Item & { id: string })[] = [];
    const unread: string[] = [];
    for (const rootsFile of values.roots) {
      const set = rootsFile.replace(/^.*\//u, '').replace(/\.json$/u, '');
      for (const root of rootSchema.parse(JSON.parse(readFileSync(rootsFile, 'utf8')))) {
        try {
          const found: Item[] = [];
          const tally = measure(snapshot(root).files, item => found.push(item));
          rows.push({ id: root.id, set, ...report(tally) });
          items.push(...found.map(item => ({ ...item, id: `${root.id}:${item.path}:${item.line}` })));
        } catch (error) { unread.push(`${root.id}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`); }
      }
    }
    const bySet = (set: string) => report(sum(rows.filter(r => r.set === set)));
    const summary = { roots: rows.length, withOutcomes: rows.filter(r => r.outcomes).length, unread, ...report(sum(rows)), sets: Object.fromEntries([...new Set(rows.map(r => r.set))].map(set => [set, bySet(set)])) };
    if (mode === 'roots') {
      const out = { ...summary, rows };
      if (values.out) writeFileSync(values.out, JSON.stringify(out, null, 2) + '\n'); else console.log(JSON.stringify(out, null, 2));
      if (values.out) console.log(JSON.stringify(summary, null, 2));
    } else {
      if (!values.out) throw new Error('sample needs --out <dir>');
      // Distinct texts, one per document first; ids are opaque so the packet shows no path.
      const seen = new Set<string>();
      const pool = items.filter(item => { const key = item.text.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; })
        .map((item, index) => ({ ...item, handle: `item-${String(index + 1).padStart(4, '0')}` }));
      const drawn = drawSample(pool.map(p => ({ id: p.handle, text: p.text, kinds: p.kinds })), Number(values.items), Number(values.seed));
      const byHandle = new Map(pool.map(p => [p.handle, p]));
      mkdirSync(values.out, { recursive: true });
      writeFileSync(join(values.out, 'packet.json'), JSON.stringify(drawn.packet.map(p => ({ id: p.id, outcome: p.text, context: byHandle.get(p.id)!.context })), null, 2) + '\n');
      writeFileSync(join(values.out, 'key.json'), JSON.stringify(drawn.key.map(k => ({ ...k, source: byHandle.get(k.id)!.id })), null, 2) + '\n');
      console.log(JSON.stringify({ ...summary, distinctOutcomes: pool.length, sampled: drawn.packet.length, accepted: drawn.key.filter(k => k.accepted).length }, null, 2));
    }
  } else throw new Error('Use: h218-measure.ts twins|documents|roots|sample (see the file header)');
}
