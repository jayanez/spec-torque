import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import en from '../src/locales/en.json' with { type: 'json' };
import es from '../src/locales/es.json' with { type: 'json' };
import { label, t } from '../src/core/i18n.js';
import { DIMENSIONS, PRACTICES } from '../src/core/catalog.js';
import { TEMPLATES_NOT_ANALYZED, COMMANDS_NOT_ANALYZED } from '../src/core/artifacts.js';
import { featureLabel, LABELS } from '../src/core/presentation.js';

type Tree = { [key: string]: string | Tree };
const locales: Record<string, Tree> = { en, es };
const PLURAL = /_(zero|one|two|few|many|other)$/;
// Keys built at render from an engine ID; each is checked against the engine catalog instead of the source.
const DYNAMIC = ['dimension.', 'practice.', 'status.', 'role.'];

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
  // English display names are the engine's canonical titles, so the two cannot drift.
  for (const [id, title] of DIMENSIONS) assert.equal(label('en', 'dimension', id), title);
  for (const p of PRACTICES) assert.equal(label('en', 'practice', p.id), p.title);
  assert.ok(t('en', 'ui.source.onlyTemplates').endsWith(` ${TEMPLATES_NOT_ANALYZED} ${COMMANDS_NOT_ANALYZED}`));
  // The workbench and the host adapters name the same scope controls the same way.
  assert.equal(t('en', 'ui.common.allDocuments'), LABELS.allDocuments);
  assert.equal(t('en', 'ui.source.otherFeature', { id: 'x' }), featureLabel({ id: 'x', layout: false }));
});

test('every other key is used in src/web, and no key is unused', async () => {
  const source = (await webSources()).map(f => f.text).join('\n');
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
