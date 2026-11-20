import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';

const event = z.strictObject({
  schemaVersion: z.literal(1),
  revision: z.string().uuid(),
  unit: z.string().uuid(),
  engineSha: z.string().regex(/^[a-f0-9]{40}$/u),
  engineVersion: z.string().regex(/^\d+\.\d+\.\d+$/u),
  rule: z.string().regex(/^[EPIC]\d+\.\d+$/u),
  language: z.enum(['en', 'es', 'mixed', 'unknown']),
  format: z.enum(['openspec', 'spec-kit', 'spec-kitty', 'kiro', 'bmad', 'zeespec', 'generic']),
  source: z.enum(['finding', 'unflagged_review']),
  disposition: z.enum(['correct', 'false_positive', 'uncertain', 'missed']),
  createdAt: z.iso.datetime(),
}).refine(row => (row.disposition === 'missed') === (row.source === 'unflagged_review'));

async function checkStore(store: string) {
  const info = await lstat(store);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0) {
    throw new Error('Use a real private store directory with mode 0700');
  }
}

const { values, positionals: [action] } = parseArgs({ allowPositionals: true, options: {
  store: { type: 'string' }, id: { type: 'string' }, input: { type: 'string' },
} });

if (action === 'validate' || action === 'record') {
  if (!values.input) throw new Error('Provide --input <event.json>');
  const row = event.parse(JSON.parse(await readFile(values.input, 'utf8')));
  if (action === 'validate') {
    console.log(JSON.stringify(row));
  } else {
    if (!values.store) throw new Error('Persistence requires --store <new-or-existing-directory>');
    const store = resolve(values.store);
    await mkdir(store, { recursive: true, mode: 0o700 });
    await checkStore(store);
    const id = createHash('sha256').update(JSON.stringify([
      row.revision, row.unit, row.engineSha, row.rule, row.disposition,
    ])).digest('hex');
    const pending = join(store, randomUUID() + '.tmp');
    try {
      await writeFile(pending, JSON.stringify(row) + '\n', { flag: 'wx', mode: 0o600 });
      try {
        await link(pending, join(store, id + '.json'));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    } finally {
      await unlink(pending).catch(() => {});
    }
    console.log(id);
  }
} else {
  if (!values.store) throw new Error('Provide --store <directory>');
  const store = resolve(values.store);
  await checkStore(store);
  if (action === 'delete') {
    if (!values.id || !/^[a-f0-9]{64}$/u.test(values.id)) throw new Error('Provide a valid --id');
    await unlink(join(store, values.id + '.json'));
  } else if (action === 'list' || action === 'export') {
    const files = (await readdir(store, { withFileTypes: true })).filter(file =>
      file.isFile() && /^[a-f0-9]{64}\.json$/u.test(file.name)).sort((a, b) => a.name.localeCompare(b.name));
    const results = [];
    for (const file of files) {
      const row = event.parse(JSON.parse(await readFile(join(store, file.name), 'utf8')));
      results.push(action === 'list' ? { id: file.name.slice(0, -5), ...row } : {
        schemaVersion: row.schemaVersion, engineVersion: row.engineVersion, rule: row.rule,
        language: row.language, format: row.format, source: row.source, disposition: row.disposition,
      });
    }
    console.log(JSON.stringify(results, null, 2));
  } else {
    throw new Error('Use validate, record, list, export or delete');
  }
}
