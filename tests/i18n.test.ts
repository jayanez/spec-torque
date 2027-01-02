import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import en from '../src/locales/en.json' with { type: 'json' };
import es from '../src/locales/es.json' with { type: 'json' };
import { hasMessage, label, render, t } from '../src/core/i18n.js';
import { analyze, FINDING_CODES, REASON_CODES } from '../src/core/analyze.js';
import { CLARIFY_QUESTIONS, CLARIFY_REASONS } from '../src/core/clarify.js';
import { markdownReport } from '../src/core/report.js';
import { presentation } from '../src/core/presentation.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import { buildArtifacts } from '../src/core/builder.js';
import { DIMENSIONS, PRACTICES } from '../src/core/catalog.js';
import { TEMPLATES_NOT_ANALYZED } from '../src/core/artifacts.js';
import { LABELS } from '../src/core/presentation.js';

type Tree = { [key: string]: string | Tree };
const locales: Record<string, Tree> = { en, es };
const PLURAL = /_(zero|one|two|few|many|other)$/;
// Keys built at render from an engine ID; each is checked against the engine catalog instead of the source.
// 98b (#98): engine message groups are built from codes and checked against the engine below.
const DYNAMIC = ['lifecycle.meaning.', 'planning.', 'dimension.', 'practice.', 'status.', 'role.', 'finding.', 'reason.', 'fix.', 'report.', 'presentation.', 'builder.', 'clarify.', 'preservation.',
  // Chosen by a source, an item kind or a source status at run time.
  'lifecycle.connection.about.', 'lifecycle.connection.kind.', 'ui.source.status.'];

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') out.set(prefix + key, value);
    else for (const [k, v] of leaves(value, prefix + key + '.')) out.set(k, v);
  }
  return out;
}
const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]).sort();
const base = (key: string) => key.replace(PLURAL, '');

async function webSources() {
  const dir = 'src/web';
  const files = (await readdir(dir)).filter(name => /\.tsx?$/.test(name));
  return Promise.all(files.map(async name => ({ name, text: await readFile(join(dir, name), 'utf8') })));
}

test('every locale has the same keys as en.json', () => {
  const reference = [...leaves(en).keys()].sort();
  for (const [name, tree] of Object.entries(locales)) assert.deepEqual([...leaves(tree).keys()].sort(), reference, name);
});

test('no message is empty', () => {
  for (const [name, tree] of Object.entries(locales)) for (const [key, text] of leaves(tree)) assert.notEqual(text.trim(), '', `${name}: ${key}`);
});

test('every key has the same placeholders in every locale', () => {
  const reference = leaves(en);
  for (const [name, tree] of Object.entries(locales)) {
    for (const [key, text] of leaves(tree)) assert.deepEqual(placeholders(text), placeholders(reference.get(key) ?? ''), `${name}: ${key}`);
  }
});

test('every plural key has an _other form', () => {
  const keys = [...leaves(en).keys()];
  for (const key of keys.filter(k => PLURAL.test(k))) assert.ok(keys.includes(base(key) + '_other'), key);
});

test('dimension, practice, status and role keys, and shared English text, match the engine', () => {
  const keys = [...leaves(en).keys()];
  const group = (prefix: string) => keys.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)).sort();
  assert.deepEqual(group('dimension.'), DIMENSIONS.map(([id]) => id).sort());
  assert.deepEqual(group('practice.'), PRACTICES.map(p => p.id).sort());
  assert.deepEqual(group('status.'), ['missing', 'not_applicable', 'partial', 'supported', 'unknown']);
  assert.deepEqual(group('role.'), ['context', 'instructions', 'plan', 'spec', 'tasks']);
  // The Workbench builds these from a source, an item kind and a source status.
  assert.deepEqual(group('lifecycle.connection.about.'), ['azure-devops', 'draft', 'examples', 'files', 'folder',
    'github-projects', 'jira-cloud', 'public-github', 'repository', 'snapshot']);
  assert.deepEqual(group('lifecycle.connection.kind.'), ['decision', 'requirement', 'specification', 'task']);
  assert.deepEqual(group('ui.source.status.'), ['demo', 'disk', 'memory', 'noToken', 'offline', 'readOnly', 'unsaved']);
  // English display names are the engine's canonical titles, so the two cannot drift.
  for (const [id, title] of DIMENSIONS) assert.equal(label('en', 'dimension', id), title);
  for (const p of PRACTICES) assert.equal(label('en', 'practice', p.id), p.title);
  assert.ok(t('en', 'ui.source.onlyTemplates').endsWith(' ' + TEMPLATES_NOT_ANALYZED));
  // The workbench and the host adapters name the whole set the same way.
  assert.equal(t('en', 'ui.common.allDocuments'), LABELS.allDocuments);
});

test('every static locale key is used by a surface or shared presenter', async () => {
  const sources = await webSources();
  for (const name of ['src/core/lifecycle.ts', 'src/core/lifecycle-profile.ts', 'src/core/lifecycle-inspection.ts', 'src/core/lifecycle-status.ts', 'src/core/lifecycle-review.ts', 'src/core/lifecycle-report.ts', 'src/core/lifecycle-defaults.ts', 'src/core/lifecycle-assessment.ts', 'src/node/lifecycle-sync-confirm.ts', 'src/node/lifecycle-azure.ts', 'src/core/lifecycle-list.ts', 'src/node/lifecycle-cli.ts', 'src/node/lifecycle-jira.ts', 'src/cli.ts']) sources.push({ name, text: await readFile(name, 'utf8') });
  const source = sources.map(f => f.text).join('\n');
  const unused = [...new Set([...leaves(en).keys()].map(base))]
    .filter(key => !DYNAMIC.some(prefix => key.startsWith(prefix)))
    .filter(key => !source.includes(`'${key}'`));
  assert.deepEqual(unused, []);
});

test('src/web has no inline language choices and no separate dictionary', async () => {
  const sources = await webSources();
  assert.equal(sources.some(f => f.name === 'i18n.ts'), false, 'src/web/i18n.ts is folded into the catalogs');
  // Only the toggle picks a language, and the samples pick their document text; everything else renders through t().
  const offenders = sources.filter(f => !['LanguageToggle.tsx', 'samples.ts'].includes(f.name))
    .flatMap(f => f.text.split('\n').map((line, i) => ({ at: `${f.name}:${i + 1}`, line })))
    .filter(({ line }) => /\bes\s*\?|'es'/.test(line));
  assert.deepEqual(offenders.map(o => o.at), []);
});

test('t interpolates parameters and selects plural forms with Intl.PluralRules', () => {
  assert.equal(t('en', 'ui.common.findings', { count: 1 }), '1 finding');
  assert.equal(t('en', 'ui.common.findings', { count: 2 }), '2 findings');
  assert.equal(t('es', 'ui.common.findings', { count: 1 }), '1 hallazgo');
  assert.equal(t('es', 'ui.common.findings', { count: 0 }), '0 hallazgos');
  assert.equal(t('es', 'ui.app.title'), 'Banco de trabajo de especificaciones');
});

test('a count parameter also fills a message without plural forms, and only own parameters count', () => {
  assert.equal(t('en', 'ui.app.reachable', { value: 3, count: 3 }), 'Highest reachable: 3');
  assert.throws(() => t('en', 'ui.panels.expand', {} as never), /name/);
  assert.throws(() => t('en', 'ui.panels.expand', Object.create({ name: 'inherited' })), /name/);
});

test('outside node --test a missing key or parameter stays visible instead of throwing', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const script = "import { label, t } from './src/core/i18n.ts';" +
    "console.log(JSON.stringify([label('es', 'role', 'unknown'), t('es', 'ui.panels.expand'), t('es', 'ui.app.title')]));";
  const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), ['role.unknown', 'Expandir {{name}}', 'Banco de trabajo de especificaciones']);
});

test('a missing key or parameter throws under test instead of falling back silently', () => {
  assert.throws(() => t('en', 'ui.missing.key' as never), /ui\.missing\.key/);
  assert.throws(() => t('en', 'ui.common.findings'), /count/);
});

test('labels translate engine IDs', () => {
  assert.equal(label('es', 'dimension', 'E1'), 'Sin ambigüedad');
  assert.equal(label('es', 'practice', 'E1.2'), 'Requisitos cuantificados y medibles');
  assert.equal(label('es', 'status', 'not_applicable'), 'no aplicable');
  assert.equal(label('en', 'status', 'not_applicable'), 'not applicable');
  assert.equal(label('es', 'role', 'spec'), 'especificación');
});

// 98b (#98): message codes are a public contract; the catalogs hold exactly the codes the engine emits.
const group = (prefix: string, tree: Tree = en) => [...leaves(tree).keys()].filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
const codesOf = (prefix: string, suffix: string) => group(prefix).filter(k => k.endsWith(suffix)).map(k => k.slice(0, -suffix.length)).sort();

test('the catalogs hold exactly the finding, reason, fix and clarification codes the engine uses', () => {
  assert.deepEqual(codesOf('finding.', '.message'), [...FINDING_CODES, 'P2.5.open-decision'].sort());
  assert.deepEqual(codesOf('finding.', '.suggestion'), [...FINDING_CODES, 'P2.5.open-decision'].sort());
  // `reason.unread-text` is added by the assessment of provider text (#276), not by the engine.
  assert.deepEqual(group('reason.').map(k => 'reason.' + k).sort(), [...REASON_CODES, 'reason.unread-text'].sort());
  assert.deepEqual(group('fix.').sort(), PRACTICES.map(p => p.id).sort());
  assert.deepEqual(group('clarify.reason.').sort(), [...CLARIFY_REASONS, 'open'].sort());
  assert.deepEqual(group('clarify.question.').sort(), [...CLARIFY_QUESTIONS, 'disappearance'].sort());
  for (const code of FINDING_CODES) assert.ok(PRACTICES.some(p => code.startsWith(p.id + '.')), code);
});

// The English text of engine 0.1.22, copied: a catalog edit fails here before it reaches the corpus.
const SAMPLE = { term: 'fast', id: 'FR-001', path: 'specs/a/spec.md', line: 4, reason: 'Not part of this release scope.', roles: ['plan', 'tasks'], count: 2, ids: 'PERF-1, SEC-1' } as const;
const ENGLISH: Record<string, string> = {
  'finding.E1.2.unbounded-wording.message': 'Unbounded wording: “fast”.',
  'finding.E1.2.unbounded-wording.suggestion': 'Specify observable behavior and its conditions. Ask for any missing limit.',
  'finding.E1.3.pronoun-subject.message': 'The subject depends on a pronoun.',
  'finding.E1.3.pronoun-subject.suggestion': 'Name the responsible actor or component.',
  'finding.I1.2.missing-identifier.message': 'Requirement has no stable identifier.',
  'finding.I1.2.missing-identifier.suggestion': 'Assign a stable requirement ID and reference it from tasks.',
  'finding.E2.1.compound-obligation.message': 'This statement may contain independent obligations.',
  'finding.E2.1.compound-obligation.suggestion': 'Check whether the obligations can fail independently; split them if so.',
  'finding.I1.2.duplicate-identifier.message': 'Duplicate requirement identifier FR-001.',
  'finding.I1.2.duplicate-identifier.suggestion': 'Give distinct obligations distinct IDs within this feature.',
  'finding.I2.3.undefined-reference.message': 'Reference FR-001 has no definition in the supplied specs.',
  'finding.I2.3.undefined-reference.suggestion': 'Correct the reference or include the defining specification.',
  'finding.I2.3.defined-outside-scope.message': 'Reference FR-001 has no definition in this scope; it is defined outside it, at specs/a/spec.md:4.',
  'finding.I2.3.defined-outside-scope.suggestion': 'If that is the requirement meant, include its specification in the scope or qualify the reference; otherwise correct the reference.',
  'finding.I2.3.opposite-obligations.message': 'Opposite obligations describe the same behavior.',
  'finding.I2.3.opposite-obligations.suggestion': 'Resolve the conflict with specs/a/spec.md:4.',
  'finding.P2.5.open-decision.message': 'Unresolved product decision',
  'finding.P2.5.open-decision.suggestion': 'Record the explicit product decision. Use the source editor to enter new approved values.',
  'reason.not-applicable': 'Not part of this release scope.',
  'reason.select-one-feature': 'Select one feature to assess companion-document completeness and cross-artifact consistency.',
  'reason.missing-roles': 'Not assessed: supply plan, tasks artifacts.',
  'reason.check-satisfied': 'The deterministic check is satisfied; semantic review may still find gaps.',
  'reason.signals-found': 'Textual signals found. Presence does not establish completeness or correctness.',
  'reason.no-evidence': 'No evidence found by this check in the supplied artifacts.',
  // H366 (#366, engine 0.1.38).
  'reason.unrecognized-requirements': 'Identifiers in no recognized form (FR, NFR, REQ, R, RF or RNF and a number) on requirement lines or headings: 2 (up to five shown: PERF-1, SEC-1). Whether tasks reach them cannot be established; if they are requirements, use one of those forms.',
  // H429 (#429, engine 0.1.40).
  'reason.uncited-success-criteria': 'Success criteria with a normative modal that no task cites: 2 (up to five shown: PERF-1, SEC-1). Cite them in the tasks that meet or verify them.',
  // H367 (#367, engine 0.1.41).
  'reason.unresolved-kiro-references': 'Kiro requirement references that SpecTorque could not match to a single criterion or to a task: 2 (up to five shown: PERF-1, SEC-1). Check that they exist, and write each number in full, for example 1.2, 1.3.',
  'reason.uncited-kiro-criteria': 'Acceptance criteria that no task cites: 2 (up to five shown: PERF-1, SEC-1). Cite them in the tasks that implement them.',
  'reason.unread-kiro-criteria': 'Requirements whose acceptance criteria could not be read in full: 2 (up to five shown: PERF-1, SEC-1). Number them under one Acceptance Criteria heading.',
  'reason.unread-text': 'Not assessed: some plan, tasks text was not read.',
};

test('every finding and reason code renders its English text (0.1.22, or the engine that added it), and Spanish without placeholders', () => {
  const keys = [...FINDING_CODES, 'P2.5.open-decision'].flatMap(c => [`finding.${c}.message`, `finding.${c}.suggestion`]).concat(REASON_CODES, 'reason.unread-text');
  assert.deepEqual(keys.sort(), Object.keys(ENGLISH).sort());
  for (const key of keys) {
    assert.equal(render('en', key, SAMPLE), ENGLISH[key], key);
    const spanish = render('es', key, SAMPLE);
    assert.ok(!spanish.includes('{{'), key);
    if (key !== 'reason.not-applicable') assert.notEqual(spanish, ENGLISH[key], key);
  }
  // A list parameter goes through the role labels: the English IDs, the Spanish names, joined with ', '.
  assert.equal(render('es', 'reason.missing-roles', SAMPLE), 'No evaluada: aporta artefactos de tipo plan, tareas.');
  // User text is never translated.
  assert.equal(render('es', 'reason.not-applicable', SAMPLE), SAMPLE.reason);
  assert.equal(hasMessage('en', 'finding.X9.9.unknown.message'), false);
});

test('an empty scope names every role its practices need', async () => {
  const a = await analyze({ name: 'empty', artifacts: [] });
  for (const p of a.practices) {
    assert.equal(p.reasonCode, 'reason.missing-roles', p.id);
    assert.deepEqual(p.reasonParams.roles, PRACTICES.find(d => d.id === p.id)!.roles, p.id);
    assert.ok(!p.reason.includes('source'), p.id);
  }
});

test('one assessment renders to an English and a Spanish report with the same revision', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n')] });
  const revision = (report: string) => /`([0-9a-f]{64})`/.exec(report)?.[1];
  const [english, spanish] = [markdownReport(a), markdownReport(a, 'es')];
  assert.equal(revision(english), a.id);
  assert.equal(revision(spanish), a.id);
  assert.match(spanish, /^Informe traducido\./m);
  assert.doesNotMatch(english, /Translated report/);
  assert.ok(spanish.includes('Expresión sin límite: «fast».'));
});

test('the builder and clarification text choose no language inline', async () => {
  for (const file of ['src/core/builder.ts', 'src/core/clarify.ts']) {
    const text = await readFile(file, 'utf8');
    assert.deepEqual(text.split('\n').flatMap((line, i) => /\bes\s*\?|'es'|locale === 1/.test(line) ? [`${file}:${i + 1}`] : []), [], file);
  }
});

// #165: the builder's text lives in the `builder` namespace, and a Spanish draft carries no English text from it. The
// Spec Kit marker `[NEEDS CLARIFICATION: …]` stays English on purpose: tools parse it (docs/es.md).
test('the builder namespace has the same keys in English and Spanish, and translates all but the shared words', () => {
  const english = leaves(en.builder as Tree), spanish = leaves(es.builder as Tree);
  assert.deepEqual([...spanish.keys()].sort(), [...english.keys()].sort());
  // "Plan" is the same word in both languages.
  assert.deepEqual([...english].filter(([key, text]) => spanish.get(key) === text).map(([key]) => key).sort(), ['link.plan', 'title.plan']);
});

test('a Spanish builder draft has no English text but the clarification marker', () => {
  const spanish = leaves(es.builder as Tree);
  const english = [...leaves(en.builder as Tree)].filter(([key, text]) => spanish.get(key) !== text).map(([, text]) => text);
  // English written into builder.ts itself, outside the catalog, is caught by these words.
  const words = /\b(?:Purpose|Actors|Requirements|Acceptance|Specification|Tasks|Implement|Delivery|Dependencies|Verification|Definition|Open questions)\b/;
  const base = { name: 'Reserva', purpose: 'Reservar una sala', behavior: 'El servicio DEBE rechazar reservas solapadas.', language: 'es' as const };
  const empty = { actors: '', success: '', exclusions: '', dependencies: '', failures: '', privacy: '' };
  const full = { actors: 'Visitantes', success: 'Se rechaza la reserva solapada.', exclusions: 'Pagos.', dependencies: 'Calendario.', failures: 'Sin cambios.', privacy: 'Solo participantes.' };
  const open = (docs: { path: string; content: string }[]) => docs.find(d => d.path.endsWith('spec.md'))!.content.match(/^- \[NEEDS CLARIFICATION: .*\]$/gm) ?? [];
  for (const answers of [empty, { ...empty, exclusions: 'Pagos.' }, full]) {
    const docs = buildArtifacts({ ...answers, ...base });
    for (const doc of docs) {
      assert.deepEqual(english.filter(text => doc.content.includes(text)), [], doc.path);
      assert.doesNotMatch(doc.content.replaceAll('[NEEDS CLARIFICATION: ', '['), words, doc.path);
    }
  }
  assert.deepEqual(open(buildArtifacts({ ...empty, ...base })), ['Resultados de aceptación', 'Exclusiones de alcance', 'Dependencias', 'Comportamiento ante fallos', 'Aplicabilidad de seguridad y privacidad'].map(s => `- [NEEDS CLARIFICATION: Pregunta de la plantilla: ${s}]`));
  assert.match(buildArtifacts({ ...full, ...base })[0].content, /^Sin decisiones pendientes declaradas\./m);
});

test('a Spanish report leaves no English engine text, status or severity, and keeps evidence and caller text', async () => {
  const set = { name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- fr-001: The system MUST be fast.\n- fr-001: The system MUST respond.\n- [NEEDS CLARIFICATION: owner?]\n')] };
  const a = await analyze(set, { notApplicable: { 'E2.5': 'No personal data is processed by this feature.' } });
  const spanish = markdownReport(a, 'es');
  const english = [...leaves(en)].filter(([key]) => /^(?:finding|reason|fix)\./.test(key) && key !== 'reason.not-applicable')
    .map(([, text]) => text.split(/\{\{\s*\w+\s*\}\}/)[0]).filter(prefix => prefix.length > 12);
  assert.deepEqual(english.filter(prefix => spanish.includes(prefix)), []);
  assert.doesNotMatch(spanish, /— (?:supported|partial|missing|unknown|not_applicable)$|\*\*(?:warning|info)\*\*/m);
  assert.match(spanish, /\*\*error\*\* Identificador de requisito duplicado: fr-001\./);
  assert.match(spanish, /^No personal data is processed by this feature\.$/m);
  assert.match(spanish, /^- specs\/001-a\/spec\.md:5: - \[NEEDS CLARIFICATION: owner\?\]$/m);
});

test('the open-decision card renders in Spanish', () => {
  const es = presentation('es');
  const card = es.decisionFinding({ path: 'specs/001-a/spec.md', line: 3, text: '[NEEDS CLARIFICATION: owner?]' }, 0);
  assert.equal(card.message, 'Unresolved product decision');
  assert.equal(es.findingText(card), 'Decisión de producto sin resolver');
  assert.notEqual(es.findingSuggestion(card), card.suggestion);
});

test('a coded record without its params keeps its stored text, in English always', async () => {
  const a = await analyze({ name: 'x', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n')] });
  const f = a.findings.find(x => x.code === 'E1.2.unbounded-wording')!;
  // Message and suggestion fall back together: the suggestion has no placeholder, yet stays English with its message (#11).
  for (const locale of ['en', 'es'] as const) {
    const view = presentation(locale);
    assert.deepEqual([view.findingText({ ...f, params: {} }), view.findingSuggestion({ ...f, params: {} })], [f.message, f.suggestion], locale);
  }
  assert.notEqual(presentation('es').findingSuggestion(f), f.suggestion, 'a complete record is translated');
  // English is the stored text even when it differs from this build's catalog (a later engine's edited wording).
  assert.equal(presentation('en').findingText({ ...f, message: 'Later wording.' }), 'Later wording.');
  assert.equal(markdownReport({ ...a, findings: [{ ...f, message: 'Later wording.' }] }).includes('Later wording.'), true);
});
