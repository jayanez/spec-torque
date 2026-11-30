/**
 * 98b (#98) golden outputs: what the engine and its presentation produce for the committed fixtures.
 * scripts/capture-golden.ts writes fixtures/golden/98b.json from the tree it runs on (captured from engine 0.1.22
 * before any 98b change); tests/golden.test.ts requires every later commit to reproduce it.
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { analyze, buildArtifacts, clarifyE12, classifyArtifact, markdownReport } from '../src/core.js';
import { dimensionsLine, findingCard, findingChoice, scoreText, summaryLine, titleLine, workbenchLine } from '../src/core/presentation.js';
import { dimensionLines, terminalSummary } from '../src/integration.js';
import type { ArtifactSet, Assessment, BuilderAnswers } from '../src/core/types.js';

const root = new URL('..', import.meta.url).pathname;
async function folder(name: string): Promise<ArtifactSet> {
  const base = join(root, 'fixtures', name);
  const paths = (await readdir(base, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(e => join(e.parentPath, e.name).slice(base.length + 1)).sort();
  return { name, artifacts: await Promise.all(paths.map(async p => classifyArtifact(p, await readFile(join(base, p), 'utf8')))) };
}

/**
 * The Codex viewer's Spanish lines before 98b (integrations/codex/spanish.ts, deleted by 98b), frozen here so the
 * golden capture and tests/presentation.test.ts can check presentation('es') against them.
 */
export const spanishLine = (line: string) => line
  .replace(/^Finding (\d+) of (\d+)/, 'Hallazgo $1 de $2').replace(/^Evidence: /, 'Evidencia: ').replace(/^Fix: /, 'Corrección: ')
  .replace(/^Incomplete assessment/, 'Evaluación incompleta').replace(/ \(highest reachable (\d+)\)/, ' (máximo alcanzable $1)').replace(/ (\d+) findings?/, (_, n) => ` ${n} hallazgo${n === '1' ? '' : 's'}`)
  .replace(/ (\d+) open decisions?/, (_, n) => ` ${n} decisi${n === '1' ? 'ón pendiente' : 'ones pendientes'}`).replace(/ · engine /, ' · motor ');

/** The assessment without its creation time. */
export const stable = (a: Assessment) => ({ ...a, createdAt: undefined });

export async function goldenSets(): Promise<ArtifactSet[]> {
  const layouts = JSON.parse(await readFile(join(root, 'fixtures/formats/layouts.json'), 'utf8')) as { cases: { id: string; artifacts: { path: string; content: string }[] }[] };
  const sets = [await folder('en-complete'), await folder('en-draft'), await folder('es-draft')];
  for (const c of layouts.cases) sets.push({ name: c.id, artifacts: c.artifacts.map(a => classifyArtifact(a.path, a.content)) });
  return sets;
}

export async function goldenAnswers(): Promise<BuilderAnswers[]> {
  const en = JSON.parse(await readFile(join(root, 'fixtures/builder-en.json'), 'utf8')) as BuilderAnswers;
  const es: BuilderAnswers = { name: 'Reserva de salas', purpose: 'Reservar una sala disponible', actors: '', behavior: 'El servicio DEBE rechazar reservas solapadas.\nEl servicio DEBE notificar al organizador.', success: '', exclusions: 'El pago queda fuera de alcance.', dependencies: '', failures: '', privacy: '', language: 'es' };
  const sparse: BuilderAnswers = { ...en, actors: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '' };
  return [en, es, sparse];
}

const emptyAnswers: BuilderAnswers = { name: '', purpose: '', actors: '', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'en' };

export async function capture() {
  const out: Record<string, unknown> = {};
  for (const set of await goldenSets()) {
    const a = await analyze(set);
    out[set.name] = {
      assessment: stable(a), report: markdownReport(a), terminal: terminalSummary(a), dimensions: dimensionLines(a),
      presentation: [titleLine('0.0.0', a.name), scoreText(a), summaryLine(a), dimensionsLine(a), ...a.findings.flatMap((_, i) => [...findingCard(a, i), findingChoice(a, i)])],
      // The Spanish lines the Codex viewer shows today (98b replaces spanishLine with presentation('es')).
      spanish: [summaryLine(a), ...a.findings.flatMap((_, i) => findingCard(a, i))].map(spanishLine),
      clarify: Object.fromEntries(await Promise.all(a.findings.filter(f => f.practiceId === 'E1.2').flatMap(f => (['en', 'es'] as const).map(async language =>
        [`${f.id}:${language}`, await clarifyE12(set, a, f.id, language) ?? null] as const)))),
    };
  }
  out.builder = (await goldenAnswers()).map(answers => buildArtifacts(answers).map(x => ({ path: x.path, content: x.content })));
  out.builderErrors = (['en', 'es'] as const).map(language => { try { buildArtifacts({ ...emptyAnswers, language }); return null; } catch (e) { return (e as Error).message; } });
  out.workbench = [workbenchLine('http://127.0.0.1:4317/'), workbenchLine('http://127.0.0.1:4317/', 'specs/001-a')];
  return out;
}
