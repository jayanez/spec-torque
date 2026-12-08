import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classifyArtifact } from '../src/core.js';
import { languageFor, presentation } from '../src/core/presentation.js';
import { scopeChoices, scopeLabel, systemLanguage, terminalSummary } from '../src/integration.js';
import { languageParam } from '../src/web/LanguageToggle.js';
import { scopeItems } from '../integrations/vscode/src/scope-items.js';

// #166: each host picks the user's language; English stays the default and the canonical JSON.
const sample = () => analyze({ name: 'Sample', artifacts: [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST be fast.\n')] });
const index = { total: 2, limit: 500, features: [{ id: 'specs/001-a', layout: true }, { id: 'docs/notes', layout: false }] };

test('languageFor reads Spanish from locale tags and language names; anything else is English', () => {
  for (const tag of ['es', 'es-ES', 'es-419', 'ES_mx.UTF-8', 'es_ES@euro', 'spanish', 'Español', 'espanol', 'Spanish (Mexico)', 'spanish, please', 'español latino']) assert.equal(languageFor(tag), 'es', tag);
  for (const tag of [undefined, null, '', 'en-US', 'C', 'POSIX', 'japanese', 'fr', 'esperanto', 'est', 'eus', 'spanishy', 'españolito', 'not spanish']) assert.equal(languageFor(tag), 'en', String(tag));
});

test('systemLanguage: SPECTORQUE_LANGUAGE, then LC_ALL, LC_MESSAGES and LANG, then the Intl locale; the first one set decides', () => {
  assert.equal(systemLanguage({ LANG: 'es_ES.UTF-8' }, 'en-US'), 'es');
  assert.equal(systemLanguage({ LC_MESSAGES: 'es_MX.UTF-8', LANG: 'en_US.UTF-8' }, 'en-US'), 'es');
  assert.equal(systemLanguage({ LC_ALL: 'en_US.UTF-8', LANG: 'es_ES.UTF-8' }, 'es-ES'), 'en');
  assert.equal(systemLanguage({ SPECTORQUE_LANGUAGE: 'es', LC_ALL: 'en_US.UTF-8' }, 'en-US'), 'es');
  assert.equal(systemLanguage({ SPECTORQUE_LANGUAGE: 'en', LANG: 'es_ES.UTF-8' }, 'es-ES'), 'en');
  // An empty variable is unset, as POSIX reads it.
  assert.equal(systemLanguage({ LC_ALL: '', LANG: 'es_ES.UTF-8' }, 'en-US'), 'es');
  assert.equal(systemLanguage({}, 'es-ES'), 'es');
  assert.equal(systemLanguage({}, 'en-US'), 'en');
  assert.equal(systemLanguage({}, undefined), 'en');
});

test('OpenCode and Pi: terminalSummary renders Spanish engine text, and English by default', async () => {
  const a = await sample();
  const [finding] = a.findings;
  const english = terminalSummary(a), spanish = terminalSummary(a, 'es');
  assert.equal(english.join('\n'), terminalSummary(a, 'en').join('\n'));
  assert.match(english[1], / findings? · .* recognized decision markers? · engine /);
  assert.ok(english.some(line => line.endsWith(' · ' + finding.message)));
  assert.ok(english.some(line => line.startsWith('E1  Unambiguity')), english.join('\n'));
  assert.match(spanish[1], / hallazgos? · .* marcador(es)? de decisión reconocidos? · motor /);
  assert.ok(spanish.some(line => line.startsWith('Hallazgo 1 de ') && line.endsWith(' · ' + presentation('es').findingText(finding))), spanish.join('\n'));
  assert.ok(spanish.some(line => line.startsWith('E1  Sin ambigüedad')), spanish.join('\n'));
  // Spanish titles are longer; the bars still start in one column.
  const bars = spanish.filter(line => /^[A-Z]\d /.test(line)).map(line => line.search(/[▓█░]|no evaluada/));
  assert.equal(new Set(bars).size, 1, spanish.join('\n'));
  assert.ok(!spanish.join('\n').includes(finding.message));
  // A dimension this build does not name keeps its stored title.
  assert.ok(terminalSummary({ ...a, dimensions: [{ ...a.dimensions[0], id: 'Z9', title: 'Custom' }] }, 'es').some(line => line.startsWith('Z9  Custom ')));
  // The assessment itself stays the canonical English record.
  assert.equal(finding.message, 'Unbounded wording: “fast”.');
});

test('scope labels and choices follow the host language', () => {
  assert.equal(scopeLabel({ kind: 'all' }), 'All documents');
  assert.equal(scopeLabel({ kind: 'all' }, 'es'), 'Todos los documentos');
  assert.equal(scopeLabel({ kind: 'path', path: 'docs' }, 'es'), 'Carpeta · docs');
  assert.equal(scopeLabel({ kind: 'changed', base: 'develop' }, 'es'), 'Cambiado en esta rama (vs develop)');
  assert.deepEqual(scopeChoices(index, undefined, undefined, 'es').map(c => c.title), ['Todos los documentos', 'Cambiado en esta rama', 'specs/001-a', 'Otros · docs/notes']);
  assert.deepEqual(scopeChoices(index).map(c => c.title), ['All documents', 'Changed on this branch', 'specs/001-a', 'Other · docs/notes']);
});

test('VS Code: the scope QuickPick follows vscode.env.language', () => {
  const labels = (language?: string) => scopeItems(index, undefined, languageFor(language)).map(item => item.label);
  assert.deepEqual(labels('es-ES').slice(0, 2), ['Todos los documentos', 'Cambiado en esta rama']);
  assert.ok(labels('es').includes('Otros · docs/notes'));
  assert.deepEqual(labels('en').slice(0, 2), ['All documents', 'Changed on this branch']);
  assert.deepEqual(labels('de-CH').slice(0, 2), ['All documents', 'Changed on this branch']);
});

test('the workbench opens in the language a host asks for with ?lang=', () => {
  assert.equal(languageParam('?lang=es'), 'es');
  assert.equal(languageParam('?feature=x&lang=en'), 'en');
  for (const search of ['', '?lang=fr', '?lang=', '?language=es']) assert.equal(languageParam(search), undefined, search);
});
