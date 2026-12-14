import assert from 'node:assert/strict';
import test from 'node:test';
import { selectMarkdownFiles, selectProjectFolder } from '../src/web/import-selection.js';

function projectFile(path: string, size = 1): File {
  const file = new File([], path.split('/').at(-1)!);
  Object.defineProperties(file, { size: { value: size }, webkitRelativePath: { value: 'project/' + path } });
  return file;
}

test('folder preflight keeps project-relative documents and planning files in path order', () => {
  const spec = projectFile('specs/booking/spec.md');
  const ticket = projectFile('_bmad-output/epic-booking/tickets/tickets.toml');
  const { name, selected } = selectProjectFolder([
    spec,
    projectFile('README.md', 20_000_000),
    projectFile('node_modules/dep/roadmap.md', 20_000_000),
    projectFile('.specify/templates/spec.md', 20_000_000),
    ticket,
  ]);
  assert.equal(name, 'project');
  assert.deepEqual(selected, [
    { file: ticket, path: '_bmad-output/epic-booking/tickets/tickets.toml', document: false },
    { file: spec, path: 'specs/booking/spec.md', document: true },
  ]);
  assert.deepEqual(selectProjectFolder([ticket]).selected.map(item => item.document), [false]);
  assert.throws(() => selectProjectFolder([projectFile('README.md')]), { key: 'ui.source.noFolderDocuments' });
  assert.throws(() => selectProjectFolder([spec, spec]), { key: 'ui.source.duplicateNames' });
});

test('folder preflight bounds the scanned list and the combined Markdown and planning selection', () => {
  // The list size can be rejected without inspecting even its first entry.
  const tooManyEntries = { length: 25_001, get 0(): File { throw new Error('Inspected an oversized file list'); } };
  assert.throws(() => selectProjectFolder(tooManyEntries), { key: 'ui.source.folderTooManyEntries' });
  const manyDocuments = Array.from({ length: 500 }, (_, i) => projectFile(`specs/item-${i}/spec.md`));
  assert.equal(selectProjectFolder(manyDocuments).selected.length, 500);
  const ticket = projectFile('_bmad-output/epic-booking/tickets/tickets.toml');
  assert.throws(() => selectProjectFolder([...manyDocuments, ticket]), { key: 'ui.source.folderTooManyDocuments' });
  assert.throws(() => selectProjectFolder([projectFile('spec.md', 1_000_001)]), { key: 'ui.source.folderFileTooLarge' });

  const largeDocuments = Array.from({ length: 16 }, (_, i) => projectFile(`specs/item-${i}/spec.md`, 1_000_000));
  assert.equal(selectProjectFolder(largeDocuments).selected.length, 16);
  assert.throws(() => selectProjectFolder([...largeDocuments, ticket]), { key: 'ui.source.folderTooLarge' });
});

test('direct Markdown selection keeps explicit template files and rejects duplicate names', () => {
  const file = new File(['# Explicit input'], 'speckit.plan.md');
  assert.deepEqual(selectMarkdownFiles([file]).selected, [{ file, path: file.name, document: true }]);
  assert.throws(() => selectMarkdownFiles([file, file]), { key: 'ui.source.duplicateNames' });
});
