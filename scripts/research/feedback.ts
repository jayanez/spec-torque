import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { eventId, eventV2, expiresAt, exportEvent, feedbackEvent, sha256, uuid } from './feedback-schema.js';

const { values, positionals: [action, ...extra] } = parseArgs({ allowPositionals: true, options: {
  store: { type: 'string' }, id: { type: 'string' }, input: { type: 'string' }, set: { type: 'string' },
} });
if (extra.length || !action || !['validate', 'record', 'list', 'export', 'delete', 'delete-set', 'purge'].includes(action)) {
  throw new Error('Use validate, record, list, export, delete, delete-set or purge');
}
const now = Date.now();
const includeInput = action === 'validate' || action === 'record';
if (includeInput !== Boolean(values.input) || (action === 'validate') === Boolean(values.store) ||
  (action === 'delete') !== Boolean(values.id) || (action === 'delete-set') !== Boolean(values.set)) {
  throw new Error('Use --input for validate/record, --store for storage actions, --id for delete and --set for delete-set');
}
const row = values.input && (action === 'record' ? eventV2 : feedbackEvent)
  .parse(JSON.parse(await readFile(values.input, 'utf8')));
if (row && action === 'validate') {
  console.log(JSON.stringify(row));
} else {
  const store = resolve(values.store!);
  if (row) await mkdir(store, { recursive: true, mode: 0o700 });
  const info = await lstat(store);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0) {
    throw new Error('Use a real private store directory with mode 0700');
  }
  const lockPath = join(store, '.feedback-lock');
  const lock = await open(lockPath, 'wx', 0o600);
  try {
    if (row) {
      if (expiresAt(row) <= now || Date.parse(row.createdAt) > now) throw new Error('Feedback timestamp is expired or in the future');
      const id = eventId(row);
      const target = join(store, id + '.json');
      const existing = await lstat(target).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      let retainExisting = false;
      if (existing) {
        if (!existing.isFile()) throw new Error('Stored feedback must be a regular file');
        const prior = feedbackEvent.parse(JSON.parse(await readFile(target, 'utf8')));
        if (eventId(prior) !== id) throw new Error('Stored feedback ID does not match its event');
        retainExisting = expiresAt(prior) > now;
      }
      if (!retainExisting) {
        const pending = join(store, randomUUID() + '.tmp');
        const file = await open(pending, 'wx', 0o600);
        try {
          try {
            await file.writeFile(JSON.stringify(row) + '\n');
          } finally {
            await file.close();
          }
          await rename(pending, target);
        } finally {
          try {
            await unlink(pending);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
        }
      }
      console.log(id);
    } else if (action === 'delete') {
      await unlink(join(store, sha256.parse(values.id) + '.json'));
    } else {
      const set = action === 'delete-set' ? uuid.parse(values.set) : undefined;
      const files = (await readdir(store, { withFileTypes: true })).filter(file =>
        file.isFile() && /^[a-f0-9]{64}\.json$/u.test(file.name)).map(file => file.name).sort();
      const results = [];
      let deleted = 0;
      for (const file of files) {
        const path = join(store, file);
        const event = feedbackEvent.parse(JSON.parse(await readFile(path, 'utf8')));
        const id = file.slice(0, -5);
        if (eventId(event) !== id) throw new Error('Stored feedback ID does not match its event');
        const expired = expiresAt(event) <= now;
        if (action === 'purge' ? expired : set && event.schemaVersion === 2 && event.set === set) {
          await unlink(path);
          deleted++;
        } else if (!expired) {
          if (action === 'list') results.push({ id, ...event, expiresAt: new Date(expiresAt(event)).toISOString() });
          if (action === 'export') results.push(exportEvent(event));
        }
      }
      console.log(JSON.stringify(action === 'delete-set' || action === 'purge' ? { deleted } : results, null, 2));
    }
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}
