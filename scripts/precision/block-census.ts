/**
 * H52d (#52) census: counts, no text and no model call, of the block units of the spec artifacts of pinned public roots
 * (`block-units.ts`), by lineage, to fix the sizes of the gates in docs/precision-h52d.md.
 *
 *   block-census.ts --roots <roots.json> [--engine <ref>]
 *
 * Prints the number of lineages and the totals of `censusOf`: units by kind, nested units, units by ID source, modal units, units
 * under an `RF`/`RNF` ID and modal-less units the engine rule does not admit. The engine is used only
 * to classify files and group features, as the other replay scripts do.
 */
import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { archiveEngine, commit } from './engines.js';
import type { Artifact } from '../../src/core/types.js';
import { censusOf } from './block-units.js';
import { classifyAll, lineageOf, rootSchema, snapshot, targetsOf } from './sources.js';

const { values } = parseArgs({ options: { roots: { type: 'string' }, engine: { type: 'string', default: 'HEAD' } } });
if (!values.roots) throw new Error('Use: block-census.ts --roots <roots.json> [--engine <ref>]');
const temp = await mkdtemp(join(tmpdir(), 'spectorque-h52d-'));
process.on('exit', () => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* best effort */ } });
const engine = await archiveEngine(commit(values.engine!), join(temp, 'e'));
const roots = rootSchema.parse(JSON.parse(await readFile(values.roots, 'utf8')));
if (roots.some(root => root.restricted)) throw new Error('The H52d census takes public roots only.');

const artifacts: Artifact[] = [];
const lineages = new Set<string>();
for (const root of roots) {
  for (const artifact of targetsOf(classifyAll(engine, snapshot(root).files))) {
    artifacts.push(artifact);
    lineages.add(`${root.repository}|${lineageOf(artifact.path, artifact.framework, artifact.featureId)}`);
  }
}
console.log(JSON.stringify({ kind: 'h52d-census', engine: engine.ENGINE_VERSION, roots: roots.length, lineages: lineages.size, ...censusOf(artifacts) }, null, 2));
