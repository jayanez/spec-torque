import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  inspectSourceSnapshot, LIFECYCLE_SNAPSHOT_LIMIT, LifecycleSnapshotError, parseSourceSnapshot, sourceExcerpt,
} from '../src/core/lifecycle.js';
import { readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

const fixtures = 'fixtures/lifecycle';
const cli = (...args: string[]) => promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'lifecycle-snapshot', ...args]);
const snapshotFile = join(fixtures, 'jira-cloud-es.json');
const failsWith = (code: LifecycleSnapshotError['code']) => (error: unknown) =>
  error instanceof LifecycleSnapshotError && error.code === code;

test('paired Lifecycle fixtures have stable hashes and preserve original field citations', async () => {
  const sums = (await readFile(join(fixtures, 'SHA256SUMS'), 'utf8')).trim().split('\n');
  for (const entry of sums) {
    const [sha, file] = entry.trim().split(/\s+/);
    const bytes = await readFile(join(fixtures, file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, file);
  }
  const reference = JSON.parse(await readFile(join(fixtures, 'reference.json'), 'utf8'));
  for (const provider of ['azure-devops', 'jira-cloud', 'github-projects']) {
    for (const language of ['en', 'es']) {
      const fixture = await readSourceSnapshot(join(fixtures, `${provider}-${language}.json`));
      assert.equal(fixture.source.provider, provider);
      assert.equal(fixture.language, language);
      for (const mode of ['external-only', 'hybrid'] as const) {
        const snapshot = parseSourceSnapshot(JSON.stringify({ ...fixture, mode }));
        assert.equal(snapshot.mode, mode);
        assert.equal(snapshot.coverage, 'partial');
        const [booking, billing, pending, hidden, design] = snapshot.items;
        assert.equal(booking.dependencies[1], hidden.id);
        assert.equal(hidden.fields[0].coverage, 'unknown');
        assert.equal(pending.dependencies[0], booking.id);
        // A terminal item keeps an open task.
        const state = (item: typeof booking) => {
          const field = item.fields.find(entry => entry.id === 'state');
          return field?.coverage === 'observed' ? field.evidence.original : undefined;
        };
        assert.match(state(booking) ?? '', /^(Closed|Done|CLOSED)$/);
        assert.match(state(pending) ?? '', /^(Active|To Do|OPEN)$/);
        const [bookingTitle, billingTitle] = [booking.fields[0], billing.fields[0]];
        assert.equal(bookingTitle.coverage, 'observed');
        assert.equal(billingTitle.coverage, 'observed');
        assert.equal(bookingTitle.evidence.original, billingTitle.evidence.original);
        assert.notEqual(booking.id, billing.id);
        const criteria = booking.fields[1];
        assert.equal(criteria.coverage, 'observed');
        const { evidence } = criteria;
        const lastLine = evidence.firstLine + evidence.original.split('\n').length - 1;
        const excerpt = sourceExcerpt(evidence, evidence.firstLine, lastLine);
        assert.equal(excerpt, evidence.original);
        assert.ok(excerpt?.includes(reference.language[language].remote));
        assert.ok(excerpt?.includes(reference.language[language].negative));
        assert.equal(sourceExcerpt(evidence, lastLine + 1), undefined);
        assert.equal(sourceExcerpt(evidence, 0), undefined);
        const designField = design.fields[0];
        assert.equal(designField.coverage, 'observed');
        assert.equal(sourceExcerpt(designField.evidence, 3), reference.language[language].design);
      }
    }
  }
});

test('rejects unusable, contradictory and oversized snapshots without echoing private input', async () => {
  const fixture = await readSourceSnapshot(snapshotFile);
  for (const input of [
    { ...fixture, schemaVersion: '2.0' },
    { ...fixture, credential: 'private-value' },
    { ...fixture, coverage: 'complete' },
    { ...fixture, items: [...fixture.items, fixture.items[0]] },
    { ...fixture, source: { ...fixture.source, origin: 'https://user:secret@example.com' } },
    { ...fixture, items: [{ ...fixture.items[0], fields: [...fixture.items[0].fields, fixture.items[0].fields[0]] }] },
    { ...fixture, items: [{ ...fixture.items[0], coverage: 'unknown' }] },
  ]) assert.throws(() => parseSourceSnapshot(JSON.stringify(input)), failsWith('snapshot-invalid'));
  assert.throws(() => parseSourceSnapshot('é'.repeat(500_001)), failsWith('snapshot-too-large'));
  assert.throws(() => parseSourceSnapshot('{private-data'), failsWith('snapshot-invalid'));
  assert.throws(() => inspectSourceSnapshot(fixture, 'missing'), failsWith('item-unknown'));
});

test('snapshot CLI keeps original criteria behind exact item selection and refuses scope flags', async () => {
  const listed = JSON.parse((await cli(snapshotFile, '--json')).stdout);
  assert.equal(listed.origin, 'synthetic');
  assert.equal(listed.items.length, 5);
  assert.ok(listed.items.every((item: object) => !('fields' in item)));
  const selected = JSON.parse((await cli(snapshotFile, '--item', '10042', '--json')).stdout);
  assert.deepEqual(selected, inspectSourceSnapshot(await readSourceSnapshot(snapshotFile), '10042'));
  const spanish = (await cli(snapshotFile, '--item', '10042', '--language', 'es')).stdout;
  assert.match(spanish, /cobertura parcial/);
  assert.match(spanish, /NO DEBE cobrar/);
  await assert.rejects(cli(snapshotFile, '--item', 'missing'), { code: 1 });
  await assert.rejects(cli(snapshotFile, '--path', 'elsewhere'), { code: 1 });
});

test('node snapshot reads reject links, malformed UTF-8 and files over the byte limit', async t => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-snapshot-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'snapshot.json');
  await writeFile(file, Buffer.from([0xff, 0xfe, 0x7b]));
  await assert.rejects(readSourceSnapshot(file), failsWith('snapshot-invalid'));
  await writeFile(file, Buffer.alloc(LIFECYCLE_SNAPSHOT_LIMIT + 1));
  await assert.rejects(readSourceSnapshot(file), failsWith('snapshot-too-large'));
  if (process.platform !== 'win32') {
    const link = join(root, 'link.json');
    await symlink(file, link);
    await assert.rejects(readSourceSnapshot(link), failsWith('snapshot-unreadable'));
  }
  await assert.rejects(readSourceSnapshot(join(root, 'missing.json')), failsWith('snapshot-unreadable'));
});

test('snapshot text and JSON preserve original values without raw terminal controls', async () => {
  const { snapshotJson, snapshotText } = await import('../src/core/lifecycle.js');
  const snapshot = await readSourceSnapshot(snapshotFile);
  const field = snapshot.items[0].fields[1];
  assert.equal(field.coverage, 'observed');
  field.evidence.original = 'Evidence\u009b31m\u202e';
  const view = inspectSourceSnapshot(snapshot, snapshot.items[0].id);
  for (const rendered of [snapshotJson(view, 2), snapshotText(view, 'en')]) {
    assert.doesNotMatch(rendered, /[\u009b\u202e]/);
    assert.match(rendered, /Evidence\\u009b31m\\u202e/);
  }
  assert.deepEqual(JSON.parse(snapshotJson(view)), view);
});

test('multiline citations return the original CRLF bytes', () => {
  const evidence = { format: 'text', revision: { kind: 'provider', value: '3' },
    firstLine: 10, original: 'first\r\nsecond\rthird\n' } as const;
  assert.equal(sourceExcerpt(evidence, 10, 11), 'first\r\nsecond');
  assert.equal(sourceExcerpt(evidence, 11, 12), 'second\rthird');
  assert.equal(sourceExcerpt(evidence, 13), '');
  assert.equal(sourceExcerpt(evidence, 14), undefined);
});

test('a capture written to a file can be read back, also when it is as large as a snapshot allows', async () => {
  const { fittingItems, snapshotFile, snapshotJson } = await import('../src/core/lifecycle.js');
  const base = parseSourceSnapshot(await readFile('fixtures/lifecycle/github-projects-en.json', 'utf8'));
  // A small capture stays easy to read.
  assert.equal(snapshotFile(base), snapshotJson(base, 2) + '\n');
  const revision = { kind: 'provider' as const, value: '1' };
  const card = (index: number, length = 3_000) => ({ id: 'card-' + index, kind: 'task' as const, coverage: 'observed' as const, dependencies: [],
    fields: [{ id: 'body', coverage: 'observed' as const, evidence: { format: 'text' as const, original: 'x'.repeat(length), firstLine: 1, revision } }] });
  const all = Array.from({ length: 400 }, (_, index) => card(index));
  const items = all.slice(0, fittingItems(all, base));
  assert.ok(items.length < all.length);
  // Filled to the last byte: not even a line break fits after it.
  const size = (value: object) => Buffer.byteLength(snapshotJson(value));
  items[items.length - 1] = card(items.length - 1, 3_000 + LIFECYCLE_SNAPSHOT_LIMIT - size({ ...base, items }));
  const full = { ...base, items };
  assert.equal(size(full), LIFECYCLE_SNAPSHOT_LIMIT);
  assert.throws(() => parseSourceSnapshot(snapshotJson(full, 2)), LifecycleSnapshotError);
  assert.deepEqual(parseSourceSnapshot(snapshotFile(full)), full);
});

test('the text output says that dependencies were not read, in both languages', async () => {
  const { snapshotText } = await import('../src/core/lifecycle.js');
  const view: Parameters<typeof snapshotText>[0] = { schemaVersion: '1.0', origin: 'export', mode: 'external-only', language: 'en', scope: 'fixture#7', capturedAt: '2026-12-17T10:00:00Z',
    coverage: 'partial', source: { provider: 'github-projects', origin: 'https://github.com', projectId: 'PVT_1' }, revision: { kind: 'provider', value: '1' },
    items: [{ id: 'PVTI_1', kind: 'requirement', coverage: 'partial', dependencies: [], fields: [{ id: 'dependencies', coverage: 'unknown' }] }] };
  assert.equal(snapshotText(view, 'en').split('\n').at(-1), '  - Its dependencies were not read.');
  assert.equal(snapshotText(view, 'es').split('\n').at(-1), '  - Sus dependencias no se han leído.');
});
