/**
 * 98b (#98) golden outputs: what the engine and its presentation produce for the committed fixtures.
 * scripts/capture-golden.ts writes fixtures/golden/98b.json from the tree it runs on (captured from engine 0.1.22
 * before any 98b change); tests/golden.test.ts requires every later commit to reproduce it.
 */
import { readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_VERSION } from '../src/core/analyze.js';
import { PRODUCT_VERSION } from '../src/version.js';
import { analyze, buildArtifacts, clarifyE12, classifyArtifact, markdownReport } from '../src/core.js';
import { dimensionsLine, findingCard, findingChoice, scoreText, summaryLine, titleLine, workbenchLine } from '../src/core/presentation.js';
import { dimensionLines, terminalSummary } from '../src/integration.js';
import type { ArtifactSet, Assessment, BuilderAnswers } from '../src/core/types.js';

// fileURLToPath, not URL.pathname: on Windows the pathname is `/D:/…`, which `join` turns into `D:\\D:\\…`.
const root = fileURLToPath(new URL('..', import.meta.url));
// A Windows checkout may convert the fixtures to CRLF (core.autocrlf); the golden outputs were captured from LF text.
const lf = (text: string) => text.replaceAll('\r\n', '\n');
async function folder(name: string): Promise<ArtifactSet> {
  const base = join(root, 'fixtures', name);
  const paths = (await readdir(base, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(e => relative(base, join(e.parentPath, e.name)).replaceAll('\\', '/')).sort();
  return { name, artifacts: await Promise.all(paths.map(async p => classifyArtifact(p, lf(await readFile(join(base, p), 'utf8'))))) };
}

/**
 * The Codex viewer's Spanish lines before 98b (integrations/codex/spanish.ts, deleted by 98b), frozen here so the
 * golden capture and tests/presentation.test.ts can check presentation('es') against them.
 */
export const spanishLine = (line: string) => line
  .replace(/^Finding (\d+) of (\d+)/, 'Hallazgo $1 de $2').replace(/^Evidence: /, 'Evidencia: ').replace(/^Fix: /, 'Corrección: ')
  .replace(/^Incomplete assessment/, 'Evaluación incompleta').replace(/ \(highest reachable ([\d.]+)\)/, ' (máximo alcanzable $1)').replace(/ (\d+) findings?/, (_, n) => ` ${n} hallazgo${n === '1' ? '' : 's'}`)
  .replace(/ (\d+) recognized decision markers?/, (_, n) => n === '1' ? ' 1 marcador de decisión reconocido' : ` ${n} marcadores de decisión reconocidos`).replace(/ · engine /, ' · motor ');

/** The 98b fields (#98), additive: the golden files hold the output without them. */
const ADDED = new Set(['code', 'params', 'reasonCode', 'reasonParams']);
export const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([k]) => !ADDED.has(k)).map(([k, v]) => [k, k === 'schemaVersion' ? '1.0' : strip(v)])) : value;
// The engine and product versions move with every rule change and release (docs/releases.md); the golden outputs pin
// message bytes, so the running versions are read as the captured ones.
const CAPTURED_ENGINE = '0.1.22';
const CAPTURED_PRODUCT = '0.3.1';
/** The capture as the golden files compare it: running versions read as the captured ones, 98b fields kept. */
export const normalizedCapture = async () => JSON.parse(JSON.stringify(await capture()).replaceAll(ENGINE_VERSION, CAPTURED_ENGINE).replaceAll(PRODUCT_VERSION, CAPTURED_PRODUCT)) as Record<string, unknown>;
/** A pinned golden file. */
export const readGolden = (name: string) => JSON.parse(readFileSync(join(root, 'fixtures/golden', name + '.json'), 'utf8')) as Record<string, unknown>;

/** The assessment without its creation time. */
export const stable = (a: Assessment) => ({ ...a, createdAt: undefined });

export async function goldenSets(): Promise<ArtifactSet[]> {
  const layouts = JSON.parse(await readFile(join(root, 'fixtures/formats/layouts.json'), 'utf8')) as { cases: { id: string; artifacts: { path: string; content: string }[] }[] };
  const sets = [await folder('en-complete'), await folder('en-draft'), await folder('es-draft')];
  for (const c of layouts.cases) sets.push({ name: c.id, artifacts: c.artifacts.map(a => classifyArtifact(a.path, a.content)) });
  // Error findings (duplicate ID as written, undefined reference, opposite obligations) and compound obligations, EN and ES.
  const set = (name: string, files: Record<string, string>) => ({ name, artifacts: Object.entries(files).map(([path, content]) => classifyArtifact(path, content)) });
  sets.push(set('errors-en', {
    'specs/001-a/spec.md': '# A\n\n- fr-001: The system MUST export the report.\n- fr-001: The system MUST import the report.\n- FR-002: The system MUST delete expired records.\n- FR-003: The system MUST NOT delete expired records.\n- FR-004: The system MUST log the event and the operator MUST confirm it.\n',
    'specs/001-a/tasks.md': '# Tasks\n\n- [ ] T001 Implement FR-001 and FR-009.\n',
  }));
  sets.push(set('errors-es', {
    'specs/001-a/spec.md': '# A\n\n- fr-001: El sistema DEBE exportar el informe.\n- fr-001: El sistema DEBE importar el informe.\n- FR-002: El sistema DEBE borrar los registros caducados.\n- FR-003: El sistema NO DEBE borrar los registros caducados.\n- FR-004: El sistema DEBE registrar el evento y el operador DEBE confirmarlo.\n',
    'specs/001-a/tasks.md': '# Tareas\n\n- [ ] T001 Implementar FR-001 y FR-009.\n',
  }));
  // Several features: companion practices are unknown with the select-one-feature reason.
  sets.push(set('multi-feature', { 'specs/001-a/spec.md': '# A\n\n- FR-001: The system MUST be fast.\n', 'specs/002-b/spec.md': '# B\n\n- FR-001: El sistema DEBE responder.\n' }));
  // H366 (#366): the fixture of the issue; every recognized ID is cited, two requirements are in an unrecognized family.
  sets.push(set(UNRECOGNIZED_SET, {
    '.kiro/specs/001-summary/requirements.md': '## Functional Requirements\n- [ ] REQ-1: The system MUST display the summary.\n\n## Non-Functional Requirements\n- [ ] PERF-1: The summary MUST render in less than two seconds.\n- [ ] SEC-1: The system MUST enforce the existing access checks.\n',
    '.kiro/specs/001-summary/tasks.md': '- [ ] TASK-1: Display the summary (REQ-1).\n',
  }));
  // H366a (#366): the modal of an unrecognized requirement is on a hard-wrapped continuation line.
  sets.push(set(WRAPPED_SET, {
    '.kiro/specs/001-summary/requirements.md': '## Functional Requirements\n- [ ] REQ-1: The system MUST display the summary.\n\n## Non-Functional Requirements\nPERF-1: Page load under 2s for the\n  dashboard MUST hold at p95.\n',
    '.kiro/specs/001-summary/tasks.md': '- [ ] TASK-1: Display the summary (REQ-1).\n',
  }));
  // H429 (#429): the example of the issue; no task cites the success criterion with a modal, and the one without a modal does not count.
  sets.push(set(CRITERIA_SET, {
    'specs/001-summary/spec.md': '# Summary\n\n## Requirements\n\n- FR-001: The system MUST show the summary.\n\n## Success Criteria\n\n- SC-001: 95% of responses MUST arrive in under 2 seconds.\n- SC-002: Users complete sign-up in under 2 minutes.\n',
    'specs/001-summary/tasks.md': '# Tasks\n\n- [ ] T001 Show the summary (FR-001)\n',
  }));
  // H367 (#367): Kiro criteria and the annotations that cite them: a trace that holds (EN), then one set per new reason.
  const kiro = (name: string, requirements: string, tasks: string) => set(name, {
    '.kiro/specs/001-summary/requirements.md': '# Requirements Document\n\n### Requirement 1\n\n#### Acceptance Criteria\n\n' + requirements,
    '.kiro/specs/001-summary/tasks.md': '# Implementation Plan\n\n' + tasks,
  });
  const two = '1. WHEN the page opens THEN the system SHALL show the summary.\n2. WHEN there is no data THEN the system SHALL say so.\n';
  sets.push(kiro('kiro-traced', two, '- [ ] 1. Implement summary\n  - _Requirements: 1.1–1.2_\n'));
  sets.push(kiro('kiro-uncited', two, '- [ ] 1. Implement summary\n  - _Requirements: 1.1_\n'));
  sets.push(kiro('kiro-unresolved', two, '- [ ] 1. Implement summary\n  - _Requirements: 1.1, 1.2, 1.9_\n'));
  sets.push(kiro('kiro-unread', two + '\n### Requirement 2\n\n#### Acceptance Criteria\n\n- WHEN x THEN the system SHALL y.\n', '- [ ] 1. Implement summary\n  - _Requirements: 1.1, 1.2_\n'));
  return sets;
}
/**
 * H366, H366a (#366), H429 (#429) and H367 (#367): golden sets added after the earlier pins; their outputs are captured last, in the
 * order of 366.json, 366a.json, 429.json and 367.json (fixtures/golden).
 */
const UNRECOGNIZED_SET = 'unrecognized-requirements', WRAPPED_SET = 'unrecognized-wrapped', CRITERIA_SET = 'success-criteria';
export const KIRO_SETS = ['kiro-traced', 'kiro-uncited', 'kiro-unresolved', 'kiro-unread'];

export async function goldenAnswers(): Promise<BuilderAnswers[]> {
  const en = JSON.parse(await readFile(join(root, 'fixtures/builder-en.json'), 'utf8')) as BuilderAnswers;
  const es: BuilderAnswers = { name: 'Reserva de salas', purpose: 'Reservar una sala disponible', actors: '', behavior: 'El servicio DEBE rechazar reservas solapadas.\nEl servicio DEBE notificar al organizador.', success: '', exclusions: 'El pago queda fuera de alcance.', dependencies: '', failures: '', privacy: '', language: 'es' };
  const sparse: BuilderAnswers = { ...en, actors: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '' };
  return [en, es, sparse];
}

const emptyAnswers: BuilderAnswers = { name: '', purpose: '', actors: '', behavior: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '', language: 'en' };

/** Non-applicability: the caller's reason is stored and printed verbatim. */
const NOT_APPLICABLE = { 'E2.5': 'No personal data is processed by this feature.', 'C2.4': 'This feature exposes no data or interface contract.' };

export async function capture() {
  const out: Record<string, unknown> = {};
  const runs = (await goldenSets()).map(set => ({ name: set.name, set, options: {} }));
  runs.push({ name: 'not-applicable', set: runs[0].set, options: { notApplicable: NOT_APPLICABLE } });
  for (const { name, set, options } of runs) {
    const a = await analyze(set, options);
    out[name] = {
      assessment: stable(a), report: markdownReport(a), terminal: terminalSummary(a), dimensions: dimensionLines(a),
      presentation: [titleLine('0.0.0', a.name), scoreText(a), summaryLine(a), dimensionsLine(a), ...a.findings.flatMap((_, i) => [...findingCard(a, i), findingChoice(a, i)])],
      // The Spanish lines the Codex viewer shows today (98b replaces spanishLine with presentation('es')).
      spanish: [summaryLine(a), ...a.findings.flatMap((_, i) => findingCard(a, i))].map(spanishLine),
      clarify: Object.fromEntries(await Promise.all(a.findings.filter(f => f.practiceId === 'E1.2').flatMap(f => (['en', 'es'] as const).map(async language =>
        [`${f.id}:${language}`, await clarifyE12(set, a, f.id, language) ?? null] as const)))),
    };
  }
  // Every clarification focus the committed E1.2 cases reach, in both languages.
  const fresh = JSON.parse(await readFile(join(root, 'tests/fixtures/e12/fresh.json'), 'utf8')) as { lineage: string; path: string; source: string; companions?: Record<string, string> }[];
  const clarifications: Record<string, unknown> = {};
  for (const c of fresh) {
    const set = { name: c.lineage, artifacts: [classifyArtifact(c.path, c.source), ...Object.entries(c.companions ?? {}).map(([p, text]) => classifyArtifact(p, text))] };
    const a = await analyze(set);
    for (const f of a.findings.filter(f => f.practiceId === 'E1.2')) for (const language of ['en', 'es'] as const) clarifications[`${c.lineage}:${f.id}:${language}`] = await clarifyE12(set, a, f.id, language) ?? null;
  }
  out.clarifications = clarifications;
  out.builder = (await goldenAnswers()).map(answers => buildArtifacts(answers).map(x => ({ path: x.path, content: x.content })));
  out.builderErrors = (['en', 'es'] as const).map(language => { try { buildArtifacts({ ...emptyAnswers, language }); return null; } catch (e) { return (e as Error).message; } });
  out.workbench = [workbenchLine('http://127.0.0.1:4317/'), workbenchLine('http://127.0.0.1:4317/', 'specs/001-a')];
  // Sets added after the earlier pins come last, as their pin files add them to the golden outputs.
  for (const name of [UNRECOGNIZED_SET, WRAPPED_SET, CRITERIA_SET, ...KIRO_SETS]) {
    const later = out[name];
    delete out[name];
    out[name] = later;
  }
  return out;
}
