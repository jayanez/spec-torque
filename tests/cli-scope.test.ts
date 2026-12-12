import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { analyze, contentHash, indexWorkspace, readScope } from '../src/integration.js';

const exec = promisify(execFile);
const cli = (...args: string[]) => exec(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args]);
const withoutTime = ({ createdAt, ...rest }: { createdAt: string }) => rest;

test('CLI --feature matches selectFeature and rejects unknown features', async () => {
  // H176 (#176): a folder argument inside a git work tree is read from its toplevel: feature IDs are reported repository-relative,
  // and --feature takes them as well as IDs relative to the folder.
  const index = await indexWorkspace(resolve('.'));
  const feature = index.features.find(f => f.id.startsWith('fixtures/es-draft/'))!.id;
  const expected = { ...await analyze(await readScope(index, { feature })), name: 'fixtures' };
  const scoped = JSON.parse((await cli('analyze', 'fixtures', '--feature', feature, '--json')).stdout);
  assert.deepEqual(JSON.parse((await cli('analyze', 'fixtures', '--feature', feature.slice('fixtures/'.length), '--json')).stdout).artifacts, scoped.artifacts);
  assert.deepEqual(withoutTime(scoped), withoutTime(expected as any));
  assert.ok(scoped.artifacts.every((a: any) => a.featureId === feature || a.role === 'instructions'));
  await assert.rejects(cli('analyze', 'fixtures', '--feature', 'missing/feature', '--json'), (e: any) => e.code === 1 && /Unknown feature: fixtures\/missing\/feature/.test(e.stderr));
});

test('CLI refine --expect-hash rejects a source changed since the assessment', async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-cli-'));
  try {
    await cp('fixtures/en-draft', root, { recursive: true });
    const file = join(root, 'specs/booking/spec.md');
    const hash = await contentHash(await readFile(file, 'utf8'));
    const args = ['refine', file, '--root', root, '--line', '5', '--replacement', 'FR-001: The system MUST respond. [NEEDS CLARIFICATION: response-time limit?]'];
    const ok = JSON.parse((await cli(...args, '--expect-hash', hash)).stdout);
    assert.equal(ok.proposal.baseHash, hash);
    await assert.rejects(cli(...args, '--expect-hash', '0'.repeat(64)), (e: any) => /Source changed since this assessment/.test(e.stderr));
    assert.equal(await contentHash(await readFile(file, 'utf8')), hash);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CLI help states the reachable maximum (#125)', async () => {
  const { stdout } = await cli('help');
  assert.match(stdout, /highest reachable total for a full scope is 23\.1\. Choose --min at or below it\./);
});

// 98b (#98): only `report` takes --language; the JSON assessment stays the English canonical record.
test('report --language es writes the Spanish report; other commands and values are refused', async () => {
  const english = (await cli('report', 'fixtures/es-draft')).stdout;
  const spanish = (await cli('report', 'fixtures/es-draft', '--language', 'es')).stdout;
  assert.match(english, /^# SpecTorque report: es-draft$/m);
  assert.match(spanish, /^# Informe de SpecTorque: es-draft$/m);
  assert.match(spanish, /^Informe traducido\./m);
  assert.equal((await cli('report', 'fixtures/es-draft', '--language', 'en')).stdout, english);
  for (const args of [['report', 'fixtures/es-draft', '--language', 'fr'], ['analyze', 'fixtures/es-draft', '--language', 'es'], ['analyze', 'fixtures/es-draft', '--json', '--language', 'en']])
    await assert.rejects(cli(...args), /--language takes en or es, and only with report, status, roadmap or impact\./, args.join(' '));
});
