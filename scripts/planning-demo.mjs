import { readFile, mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { readPlanning } from '../src/node/planning.ts';
import { planningText } from '../src/core/planning.ts';
const projects = JSON.parse(await readFile(new URL('../tests/fixtures/planning/projects.json', import.meta.url), 'utf8'));
for (const [family, docs] of Object.entries(projects)) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-demo-'));
  try {
    for (const [path, data] of Object.entries(docs)) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), data);
    }
    console.log(
      '\n## ' +
        family +
        '\n' +
        planningText(await readPlanning(root, 'roadmap'), process.argv.includes('--es') ? 'es' : 'en'),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
