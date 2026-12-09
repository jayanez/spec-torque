/**
 * H52d (#52) census: counts, no text and no model call, of the block units of the spec artifacts of pinned public roots
 * (`block-units.ts`), by lineage, to fix the sizes of the gates in docs/precision-h52d.md.
 *
 *   block-census.ts --roots <roots.json> [--engine <ref>]
 *
 * Prints per-set totals and the number of lineages with at least one modal-less unit the engine rule does not admit
 * (`modalLessUnadmitted`), nested units, units by ID source and the units under an `RF`/`RNF` ID. The engine is used only
 * to classify files and group features, as the other replay scripts do.
 */
import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { archiveEngine, commit } from './engines.js';
import { censusOf, type Census } from './block-units.js';
import { classifyAll, lineageOf, rootSchema, snapshot, targetsOf } from './sources.js';

const { values } = parseArgs({ options: { roots: { type: 'string' }, engine: { type: 'string', default: 'HEAD' } } });
if (!values.roots) throw new Error('Use: block-census.ts --roots <roots.json> [--engine <ref>]');
const temp = await mkdtemp(join(tmpdir(), 'spectorque-h52d-'));
process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
const engine = await archiveEngine(commit(values.engine!), join(temp, 'e'));
const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
if (roots.some(root => root.restricted)) throw new Error('The H52d census takes public roots only.');

const total: Census = { units: 0, byKind: { item: 0, paragraph: 0, 'table-row': 0 }, nested: 0, byIdSource: { own: 0, parent: 0, heading: 0, none: 0 }, withModal: 0, spanishId: 0, modalLessUnadmitted: 0 };
const lineages = new Set<string>();
const lineagesWithCandidates = new Set<string>();
for (const root of roots) {
  const { files } = snapshot(root);
  for (const artifact of targetsOf(classifyAll(engine, files))) {
    const lineage = `${root.repository}|${lineageOf(artifact.path, artifact.framework, artifact.featureId)}`;
    lineages.add(lineage);
    const c = censusOf([artifact]);
    total.units += c.units; total.nested += c.nested; total.withModal += c.withModal; total.spanishId += c.spanishId; total.modalLessUnadmitted += c.modalLessUnadmitted;
    for (const kind of Object.keys(c.byKind) as (keyof Census['byKind'])[]) total.byKind[kind] += c.byKind[kind];
    for (const source of Object.keys(c.byIdSource) as (keyof Census['byIdSource'])[]) total.byIdSource[source] += c.byIdSource[source];
    if (c.modalLessUnadmitted) lineagesWithCandidates.add(lineage);
  }
}
console.log(JSON.stringify({ kind: 'h52d-census', engine: engine.ENGINE_VERSION, roots: roots.length, lineages: lineages.size, lineagesWithCandidates: lineagesWithCandidates.size, ...total }, null, 2));
