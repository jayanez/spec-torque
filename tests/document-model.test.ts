import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyArtifact, documentUnits } from '../src/core/artifacts.js';
import { baseName, featureName, folderName, looseDocuments, nameIn, searchDocuments, searchUnits } from '../src/web/document-model.js';

const documents = [
  classifyArtifact('AGENTS.md', '# Agents\n\nFollow the specs.\n'),
  classifyArtifact('specs/001-rooms/spec.md', 'FR-001: The system MUST list rooms.\n'),
  classifyArtifact('specs/001-rooms/plan.md', 'Use a Lanzarote queue. Depura la sesión.\n'),
  classifyArtifact('specs/002-loose/spec.md', 'FR-002: The system MUST pay.\n'),
];
const units = documentUnits(documents);

test('a unit names the roles its feature holds, and the rest is outside a feature', () => {
  assert.deepEqual(units.map(({ id, roles }) => [id, roles]), [['specs/001-rooms', ['spec', 'plan']], ['specs/002-loose', ['spec']]]);
  assert.deepEqual(looseDocuments(documents, units).map(item => item.path), ['AGENTS.md']);
  assert.deepEqual(documentUnits([]), []);
});

test('documents are named as their feature sees them, and the top folder has a name in each language', () => {
  assert.equal(baseName('specs/a/spec.md'), 'spec.md');
  assert.equal(baseName('spec.md'), 'spec.md');
  assert.equal(folderName('spec.md'), '');
  assert.equal(nameIn('specs/001-a', 'specs/001-a/checklists/requirements.md'), 'checklists/requirements.md');
  assert.equal(nameIn('specs/001-a', 'specs/001-ab/spec.md'), 'specs/001-ab/spec.md');
  assert.equal(featureName('en', '(root)'), 'Top folder');
  assert.equal(featureName('es', '(root)'), 'Carpeta principal');
  assert.equal(featureName('es', 'specs/001-a'), 'specs/001-a');
});

test('every word must be found, whatever its case, accents or place, and a match in the text names its document', () => {
  assert.deepEqual([...searchUnits(units, documents, 'ROOMS sesion')], [['specs/001-rooms', { found: 'specs/001-rooms/plan.md' }]]);
  assert.deepEqual([...searchUnits(units, documents, '001 plan')], [['specs/001-rooms', {}]]);
  assert.equal(searchUnits(units, documents, 'rooms missing').size, 0);
  assert.equal(searchUnits(units, documents, '  ').size, units.length);
  // The text of the instructions belongs to no feature.
  assert.equal(searchUnits(units, documents, 'follow').size, 0);
  assert.deepEqual([...searchDocuments(documents, 'follow')], [['AGENTS.md', { found: 'AGENTS.md' }]]);
  // Without the text, only the names are searched.
  assert.equal(searchUnits(units, [], 'lanzarote').size, 0);
  assert.equal(searchUnits(units, [], 'loose').size, 1);
});

test('instructions and archived documents stay outside a feature even where their folder is one', () => {
  const top = [
    classifyArtifact('AGENTS.md', 'Follow the specs.\n'),
    classifyArtifact('spec.md', 'FR-001: The system MUST list rooms.\n'),
    { ...classifyArtifact('plan.md', 'An old queue.\n'), archived: true },
  ];
  assert.equal(new Set(top.map(item => item.featureId)).size, 1);
  const [unit, ...others] = documentUnits(top);
  assert.deepEqual([unit.id, unit.roles, others], ['(root)', ['spec'], []]);
  assert.deepEqual(looseDocuments(top, [unit]).map(item => item.path), ['AGENTS.md', 'plan.md']);
  assert.equal(searchUnits([unit], top, 'follow').size, 0);
  assert.equal(searchUnits([unit], top, 'queue').size, 0);
  assert.equal(searchUnits([unit], top, 'rooms').size, 1);
});

test('one word found in the text is not enough', () => {
  assert.equal(searchDocuments(documents, 'lanzarote missing').size, 0);
  assert.equal(searchDocuments(documents, 'lanzarote queue').size, 1);
});

test('an edited document is searched by its new text', () => {
  const before = classifyArtifact('spec.md', 'old words');
  assert.equal(searchDocuments([before], 'old').size, 1);
  assert.equal(searchDocuments([{ ...before, content: 'new words' }], 'old').size, 0);
});
