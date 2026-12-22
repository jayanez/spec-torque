import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact } from '../src/core.js';
import { DISCLAIMER, presentation, findingCard, findingChoice, scoreText, summaryLine, titleLine, workbenchLine, workbenchUrl } from '../src/core/presentation.js';
import { choiceScope, scopeChoices, scopeValue, terminalSummary, type HostScope } from '../src/integration.js';
import { listFeatures } from '../src/core/artifacts.js';
import { markdownReport } from '../src/core/report.js';
import { t } from '../src/core/i18n.js';
import { spanishLine } from './golden-support.js';

const sample = () => analyze({ name: 'Sample', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n- FR-002: The system MUST respond as needed.\n')] });

test('summaryLine uses the summary maximum, singular counts and the engine version', async () => {
  const a = await sample();
  assert.equal(summaryLine(a), `${a.summary.score === null ? 'Incomplete assessment' : `${a.summary.score}/${a.summary.maximum} (highest reachable ${a.summary.reachable})`} · ${a.findings.length} findings · ${a.decisions.length} recognized decision markers · engine ${a.engineVersion}`);
  const one = { ...a, summary: { ...a.summary, score: 12 }, findings: a.findings.slice(0, 1), decisions: [a.findings[0].evidence[0]] };
  assert.equal(summaryLine(one), `12/30 (highest reachable ${a.summary.reachable}) · 1 finding · 1 recognized decision marker · engine ${a.engineVersion}`);
  // #125: the Markdown report states the reachable maximum next to the score.
  assert.ok(markdownReport(one).split('\n').includes(`Score: 12/30 · highest reachable for this scope: ${a.summary.reachable}`));
});

// #134: the Codex viewer translates the shared English score text with regular expressions. If either side
// changes its wording, the Spanish view would silently show English; this pins the shared text to the translation.
test('the Codex viewer Spanish text matches the shared English score text', async () => {
  const a = await sample();
  const scored = { ...a, summary: { ...a.summary, score: 12 } }, incomplete = { ...a, summary: { ...a.summary, score: null } };
  assert.equal(spanishLine(scoreText(scored)), `12/30 (máximo alcanzable ${a.summary.reachable})`);
  assert.equal(spanishLine(scoreText(incomplete)), 'Evaluación incompleta');
  assert.equal(spanishLine(summaryLine({ ...scored, findings: a.findings.slice(0, 1), decisions: [] })), `12/30 (máximo alcanzable ${a.summary.reachable}) · 1 hallazgo · 0 marcadores de decisión reconocidos · motor ${a.engineVersion}`);
});

// 98b (#98): presentation('es') replaces the Codex translation and keeps its fixed text; only engine messages change.
test("presentation('es') reproduces the Codex Spanish fixed text and translates coded messages", async () => {
  const a = await sample();
  const es = presentation('es');
  const scored = { ...a, summary: { ...a.summary, score: 12 } };
  assert.equal(es.scoreText(scored), spanishLine(scoreText(scored)));
  assert.equal(es.scoreText({ ...a, summary: { ...a.summary, score: null } }), 'Evaluación incompleta');
  for (const findings of [a.findings, a.findings.slice(0, 1)]) for (const decisions of [[], a.findings[0].evidence, [...a.findings[0].evidence, ...a.findings[0].evidence]]) {
    const view = { ...scored, findings, decisions };
    assert.equal(es.summaryLine(view), spanishLine(summaryLine(view)));
  }
  for (let i = 0; i < a.findings.length; i++) {
    const [heading, location, , evidence, fix] = es.findingCard(a, i);
    const english = findingCard(a, i).map(spanishLine);
    // The severity is the one part of the heading the Codex text left in English (D3); it reads as the report names it.
    const severity = ({ error: 'error', warning: 'aviso', info: 'información' } as const)[a.findings[i].severity];
    assert.deepEqual([heading, location, evidence], [english[0].replace(/ · \w+$/, ' · ' + severity), english[1], english[3]]);
    assert.ok(fix.startsWith('Corrección: ') && fix !== english[4], fix);
    assert.notEqual(es.findingText(a.findings[i]), a.findings[i].message);
  }
  for (const key of Object.keys(presentation('en')) as (keyof ReturnType<typeof presentation>)[]) assert.ok(key in es, key);
});

test('a record without a code, or with an unknown one, keeps its stored English text', async () => {
  const a = await sample();
  const es = presentation('es');
  const f = a.findings[0];
  const legacy = { ...f, code: undefined, params: undefined };
  assert.equal(es.findingText(legacy), f.message);
  assert.equal(es.findingSuggestion(legacy), f.suggestion);
  assert.equal(es.findingText({ ...f, code: 'X9.9.from-a-later-engine' }), f.message);
  const p = a.practices[0];
  assert.equal(es.reasonText({ id: p.id, reason: p.reason }), p.reason);
  assert.equal(es.suggestionText({ id: p.id, suggestion: p.suggestion }), p.suggestion);
  assert.notEqual(es.reasonText(p), p.reason);
  assert.notEqual(es.suggestionText(p), p.suggestion);
  // An unknown reason code keeps both the reason and the suggestion in English (#11).
  const later = { ...p, reasonCode: 'reason.from-a-later-engine' };
  assert.deepEqual([es.reasonText(later), es.suggestionText(later)], [p.reason, p.suggestion]);
  // So does a key outside the reason catalog, and a reason without the params it needs.
  const foreign = { ...p, reasonCode: 'presentation.disclaimer' };
  assert.deepEqual([es.reasonText(foreign), es.suggestionText(foreign)], [p.reason, p.suggestion]);
  const incomplete = { ...p, reasonCode: 'reason.missing-roles', reasonParams: {} };
  assert.deepEqual([es.reasonText(incomplete), es.suggestionText(incomplete)], [p.reason, p.suggestion]);
});

test('findingCard labels the position, practice, severity, location, evidence and fix', async () => {
  const a = await sample();
  const f = a.findings[1], e = f.evidence[0];
  assert.deepEqual(findingCard(a, 1), [`Finding 2 of ${a.findings.length} · ${f.practiceId} · ${f.severity}`, `${e.path}:${e.line}`, f.message, `Evidence: «${e.text}»`, `Fix: ${f.suggestion}`]);
  assert.equal(findingChoice(a, 1), `Finding 2 of ${a.findings.length} · ${f.practiceId} · ${f.severity} · ${e.path}:${e.line}`);
  assert.deepEqual(findingCard(a, a.findings.length), []);
  const other = { path: 'specs/001-a/plan.md', line: 9, text: 'Second citation.' };
  assert.deepEqual(findingCard(a, 1, other).slice(1, 4), ['specs/001-a/plan.md:9', f.message, 'Evidence: «Second citation.»']);
  const withoutEvidence = { findings: [{ ...f, evidence: [] }] };
  assert.deepEqual(findingCard(withoutEvidence, 0), [`Finding 1 of 1 · ${f.practiceId} · ${f.severity}`, f.message, `Fix: ${f.suggestion}`]);
});

test('workbenchLine always shows the localhost address and names the feature it opens on', () => {
  assert.equal(workbenchUrl('http://127.0.0.1:4321'), 'http://localhost:4321/');
  assert.equal(workbenchUrl('http://localhost:4321/'), 'http://localhost:4321/');
  assert.equal(workbenchLine('http://127.0.0.1:4321', 'specs/066-system-one-shadow'), 'Workbench: http://localhost:4321/ — opens on specs/066-system-one-shadow');
  assert.equal(workbenchLine('http://127.0.0.1:4321'), 'Workbench: http://localhost:4321/');
});

test('titles carry the product version, and the terminal summary is built from the helpers', async () => {
  const a = await sample();
  assert.equal(titleLine('0.2.2'), 'SpecTorque 0.2.2');
  assert.equal(titleLine('0.2.2', 'Sample'), 'SpecTorque 0.2.2 · Sample');
  const lines = terminalSummary(a);
  assert.match(lines[0], /^SpecTorque \d+\.\d+\.\d+ · Sample$/);
  assert.equal(lines[1], summaryLine(a));
  assert.ok(lines.includes(`${findingChoice(a, 0)} · ${a.findings[0].message}`));
  assert.equal(DISCLAIMER, 'Heuristic evidence, not a correctness certificate.');
});

test('scope choices keep a current folder or based branch scope selectable', () => {
  const features = listFeatures([
    { role: 'spec', framework: 'generic', featureId: 'templates', archived: false },
    { role: 'spec', framework: 'spec-kit', featureId: 'specs/001-a', archived: false },
    { role: 'spec', framework: 'generic', featureId: 'docs/notes', archived: false },
  ]);
  // Known layouts first, then generic groups by ID: a user folder named templates is not demoted.
  assert.deepEqual(features.map(f => [f.id, f.layout]), [['specs/001-a', true], ['docs/notes', false], ['templates', false]]);
  const index = { root: '/r', name: 'r', mode: 'git' as const, focus: null, entries: [], features };
  assert.deepEqual(scopeChoices(index).map(c => c.title), ['All documents', 'Changed on this branch', 'specs/001-a', 'Other · docs/notes', 'Other · templates']);
  for (const scope of [{ kind: 'path', path: 'docs/specs' }, { kind: 'changed', base: 'develop' }, { kind: 'feature', id: 'specs/001-a' }, { kind: 'all' }, { kind: 'changed' }] as HostScope[]) {
    const choices = scopeChoices(index, scope);
    assert.ok(choices.some(c => c.value === scopeValue(scope)), JSON.stringify(scope));
    assert.deepEqual(choiceScope(scopeValue(scope)), scope);
  }
  assert.equal(scopeChoices(index, { kind: 'path', path: 'docs/specs' })[0].title, 'Folder · docs/specs');
  // A based branch scope keeps the default one selectable too.
  assert.deepEqual(scopeChoices(index, { kind: 'changed', base: 'develop' }).filter(c => c.category === 'Scope').map(c => c.title),
    ['All documents', 'Changed on this branch', 'Changed on this branch (vs develop)']);
});

test('VS Code lists the remembered scope first, marked current, with the shared labels', async () => {
  const { scopeItems } = await import('../integrations/vscode/src/scope-items.js');
  const listing = { total: 12, features: [{ id: 'specs/001-a', layout: true }, { id: 'specs/066-b', layout: true }, { id: 'docs/notes', layout: false }] };
  assert.deepEqual(scopeItems(listing, undefined).map(i => [i.label, i.description]), [['All documents', undefined], ['Changed on this branch', 'Features changed since the default branch'], ['Changed on this branch, against another base…', 'Name the base branch, as --changed <base> does'], ['specs/001-a', undefined], ['specs/066-b', undefined], ['Other · docs/notes', undefined]]);
  const remembered = scopeItems(listing, 'f:specs/066-b');
  assert.deepEqual([remembered[0].label, remembered[0].value, remembered[0].description], ['specs/066-b', 'f:specs/066-b', 'current']);
  assert.equal(remembered.filter(i => i.value === 'f:specs/066-b').length, 1);
  assert.deepEqual(scopeItems(listing, 'all')[0], { label: 'All documents', value: 'all', category: 'Scope', description: 'current' });
  // The changed set is a scope of its own, so it can be the remembered one.
  assert.deepEqual(scopeItems(listing, 'changed')[0], { label: 'Changed on this branch', value: 'changed', category: 'Scope', description: 'current' });
  // #146: a changed set against a named base is remembered and listed like the other scopes.
  const based = scopeItems(listing, 'c:develop');
  assert.deepEqual(based[0], { label: 'Changed on this branch (vs develop)', value: 'c:develop', category: 'Scope', description: 'current' });
  assert.equal(based.filter(i => i.value === 'c:develop').length, 1);
  // Above the read limit there is no All documents entry, so a remembered "all" marks nothing.
  assert.equal(scopeItems({ ...listing, total: 900 }, 'all').some(i => i.description === 'current'), false);
});

test('VS Code starts the workbench on the chosen scope: everything, one feature, or the changed set', async () => {
  const { serveArgs } = await import('../integrations/vscode/src/scope-items.js');
  const base = ['serve', '--embedded', '--root', '/r', '--port', '0'];
  assert.deepEqual(serveArgs('/r', 'all'), base);
  assert.deepEqual(serveArgs('/r', 'f:specs/001-a'), [...base, '--feature', 'specs/001-a']);
  assert.deepEqual(serveArgs('/r', 'changed'), [...base, '--changed']);
  assert.deepEqual(serveArgs('/r', 'c:develop'), [...base, '--changed', '--base', 'develop']);
});

test('VS Code lists features for the chosen scope, with the base a changed set names (#146)', async () => {
  const { featureArgs, OTHER_BASE } = await import('../integrations/vscode/src/scope-items.js');
  assert.deepEqual(featureArgs('/r'), ['features', '/r', '--json']);
  assert.deepEqual(featureArgs('/r', 'changed'), ['features', '/r', '--json', '--changed']);
  assert.deepEqual(featureArgs('/r', 'c:develop'), ['features', '/r', '--json', '--changed', '--base', 'develop']);
  assert.deepEqual(featureArgs('/r', 'f:specs/001-a'), ['features', '/r', '--json']);
  assert.equal(OTHER_BASE, 'c:');
});

// #190: the native panels' new controls read the same in both languages.
test("presentation('es') names the panel filter, navigation and apply-or-keep controls", () => {
  const es = presentation('es');
  assert.equal(es.LABELS.applyToFile, 'Aplicar al archivo');
  assert.equal(es.LABELS.keepUnchanged, 'Dejar sin cambios');
  assert.equal(es.LABELS.backToFindings, 'Volver a los hallazgos');
  assert.equal(es.applyTo('specs/a/spec.md:5'), '¿Aplicar este cambio a specs/a/spec.md:5?');
  assert.equal(es.allUnavailable(640, 500), '«Todos los documentos» no está disponible: este proyecto tiene 640 documentos, más de 500 analizados a la vez.');
  assert.equal(es.featureMatches(1, 15, '013'), '1 de 15 funcionalidades coinciden con «013»');
  const en = presentation('en');
  assert.equal(en.applyTo('specs/a/spec.md:5'), 'Apply this change to specs/a/spec.md:5?');
  assert.equal(en.allUnavailable(640, 500), 'All documents is unavailable: this work tree has 640 documents, more than 500 analyzed at once.');
  const one = { findings: [{ practiceId: 'E2.1', severity: 'warning' as const, evidence: [{ path: 'specs/a/spec.md', line: 3, text: 'x' }] }] } as never;
  assert.deepEqual(es.findingFilters(one).map((o: { label: string }) => o.label), ['Todos los hallazgos (1)', 'Práctica E2.1 (1)', 'Severidad aviso (1)', 'Archivo specs/a/spec.md (1)']);
  assert.deepEqual(en.findingFilters(one).map((o: { label: string }) => o.label), ['All findings (1)', 'Practice E2.1 (1)', 'Severity warning (1)', 'File specs/a/spec.md (1)']);
  // A severity this build does not name keeps its stored value rather than a missing-key placeholder.
  const later = { findings: [{ practiceId: 'E2.1', severity: 'critical', evidence: [{ path: 'specs/a/spec.md', line: 3, text: 'x' }] }] } as never;
  assert.equal(es.findingFilters(later)[2].label, 'Severidad critical (1)');
});

// #188: a zero is a count of recognized markers, not a statement that no decision is open. Every surface labels it so,
// and each empty state names the markers that are recognized, in English and Spanish.
test('the decision count is labelled as recognized markers, and empty states name them', async () => {
  const a = await sample();
  const none = { ...a, decisions: [] };
  for (const locale of ['en', 'es'] as const) {
    const report = markdownReport(none, locale);
    assert.match(report, locale === 'en' ? /^## Open decisions \(recognized markers\)$/m : /^## Decisiones pendientes \(marcadores reconocidos\)$/m);
    assert.match(report, /NEEDS CLARIFICATION (?:or|o) PENDIENTE DE ACLARAR/);
    assert.match(t(locale, 'ui.app.noDecisions'), /NEEDS CLARIFICATION (?:or|o) PENDIENTE DE ACLARAR/);
    assert.match(t(locale, 'ui.app.noDecisions'), /specs\.decisions/);
  }
  assert.equal(t('en', 'ui.app.decisionMarkers', { count: 1 }), 'recognized decision marker');
  assert.equal(t('es', 'ui.app.decisionMarkers', { count: 2 }), 'marcadores de decisión reconocidos');
});
