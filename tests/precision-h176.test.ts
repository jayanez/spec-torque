/**
 * H176 (#176) twins, frozen with docs/precision-h176.md: Markdown below a generic `specs/` folder or a declared folder is a
 * specification, a lone `spec.md` is not Spec Kit, instruction files are context, preset command folders are scaffolding, and a
 * requested path says why it is not analyzed and is reported relative to the repository. EN and ES, the issue's reproductions
 * first. Each case fails on B176 (engine 0.1.26) or is its opposite-outcome control.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { classifyPath, isFrameworkTemplate, isSpecCandidate } from '../src/core/artifacts.js';
import { analyze } from '../src/core/analyze.js';
import { hasFeature, indexWorkspace } from '../src/node/scope.js';
import { readScope } from '../src/node/workspace.js';

const exec = promisify(execFile);
const tsx = import.meta.resolve('tsx');
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
const cli = (cwd: string, ...args: string[]) => exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), ...args], { cwd });

interface Language {
  lang: 'en' | 'es';
  /** A bounded requirement, and a modal line that carries an unbounded word and two obligations (findings on a spec line). */
  requirement: string; flawed: string; marker: string;
  /** Nested specification files and a declared folder. */
  area: [string, string]; topic: [string, string]; declared: string;
}
const LANGUAGES: Language[] = [
  { lang: 'en', requirement: '- The system MUST record each access within 2 seconds.', flawed: 'The agent MUST run the tests quickly and commit the result.',
    marker: '[NEEDS CLARIFICATION: which branch?]', area: ['identity', 'alpha.md'], topic: ['platform', 'limits.md'], declared: 'docs/requirements' },
  { lang: 'es', requirement: '- El sistema debe registrar cada acceso en menos de 2 segundos.', flawed: 'El agente DEBE ejecutar las pruebas rápido y confirmar el resultado.',
    marker: '[NEEDS CLARIFICATION: ¿qué rama?]', area: ['identidad', 'alfa.md'], topic: ['plataforma', 'limites.md'], declared: 'docs/requisitos' },
];

async function repo(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h176-'));
  for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
  await git(root, 'init', '-q'); await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'i');
  return root;
}
const withRepo = async (files: Record<string, string>, run: (root: string) => Promise<void>) => {
  const root = await repo(files);
  try { await run(root); } finally { await rm(root, { recursive: true, force: true }); }
};
/** The issue's reproduction (and the #8 session report), in one language. */
const reproduction = (l: Language): Record<string, string> => ({
  'AGENTS.md': `# Agent rules\n\n${l.flawed}\n${l.marker}\n`,
  [`docs/specs/${l.area[0]}/${l.area[1]}`]: `# ${l.area[0]}\n\n${l.requirement}\n`,
  [`docs/specs/${l.topic[0]}/${l.topic[1]}`]: `# ${l.topic[0]}\n\n${l.requirement}\n`,
  [`docs/specs/${l.topic[0]}/deep/paging.md`]: `# Paging\n\n${l.requirement}\n`,
  'docs/specs/search/spec.md': `# Search\n\n${l.requirement}\n`,
  'docs/specs/README.md': '# Specifications\n\nOne folder per area.\n',
});

for (const l of LANGUAGES) {
  test(`H176 ${l.lang}: nested Markdown below specs/ is a specification, grouped by the first folder below it`, async () => {
    await withRepo(reproduction(l), async root => {
      const index = await indexWorkspace(root);
      const role = (p: string) => index.entries.find(e => e.path === p)?.role;
      assert.equal(role(`docs/specs/${l.area[0]}/${l.area[1]}`), 'spec');
      assert.equal(role(`docs/specs/${l.topic[0]}/${l.topic[1]}`), 'spec');
      assert.equal(index.entries.find(e => e.path === `docs/specs/${l.topic[0]}/deep/paging.md`)?.featureId, `docs/specs/${l.topic[0]}`);
      assert.equal(role('docs/specs/README.md'), 'context');
      assert.deepEqual(index.features.map(f => [f.id, f.framework]), [
        [`docs/specs/${l.area[0]}`, 'generic'], [`docs/specs/${l.topic[0]}`, 'generic'], ['docs/specs/search', 'generic'],
      ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
      assert.ok(hasFeature(index.features, `docs/specs/${l.topic[0]}`));
      assert.ok(!hasFeature(index.features, 'docs/specs'), 'a README makes no feature');
      const set = await readScope(index, { feature: `docs/specs/${l.topic[0]}` });
      assert.deepEqual(set.artifacts.map(a => a.path), ['AGENTS.md', `docs/specs/${l.topic[0]}/${l.topic[1]}`, `docs/specs/${l.topic[0]}/deep/paging.md`]);
    });
  });

  test(`H176 ${l.lang}: a folder declared in .spectorque.json specs.folders holds specifications`, async () => {
    await withRepo({
      '.spectorque.json': JSON.stringify({ specs: { folders: [l.declared] } }),
      [`${l.declared}/billing/charge.md`]: `# Charge\n\n${l.requirement}\n`,
      [`${l.declared}/general.md`]: `# General\n\n${l.requirement}\n`,
      'docs/notes/meeting.md': '# Meeting\n\nNotes.\n',
    }, async root => {
      const index = await indexWorkspace(root);
      assert.deepEqual(index.features.map(f => f.id), [`${l.declared}/billing`, `${l.declared}/general.md`]);
      assert.equal(index.entries.find(e => e.path === `${l.declared}/billing/charge.md`)?.role, 'spec');
      assert.ok(!index.entries.some(e => e.path === 'docs/notes/meeting.md'), 'an undeclared folder is unchanged');
    });
    for (const config of [{ specs: { folders: ['../outside'] } }, { specs: { folders: ['/abs'] } }, { specs: { folders: ['docs/*'] } }, { specs: { folders: ['.'] } }, { specs: { unknown: true } }, { specs: ['docs'] }]) {
      await withRepo({ '.spectorque.json': JSON.stringify(config), [`${l.declared}/a.md`]: '# A\n' }, async root => {
        await assert.rejects(indexWorkspace(root), (error: Error & { reason?: string }) => error.reason === 'config' && /Invalid \.spectorque\.json: specs/.test(error.message));
      });
    }
  });

  test(`H176 ${l.lang}: instruction files at the root and in a feature get no finding and no decision`, async () => {
    await withRepo({
      'AGENTS.md': `# Agent rules\n\n${l.flawed}\n${l.marker}\n`,
      'specs/001-x/CLAUDE.md': `# Feature rules\n\n${l.flawed}\n${l.marker}\n`,
      'specs/001-x/spec.md': `# F\n\n- FR-001: ${l.flawed}\n${l.marker}\n`,
    }, async root => {
      const index = await indexWorkspace(root);
      assert.equal(index.entries.find(e => e.path === 'specs/001-x/CLAUDE.md')?.role, 'instructions');
      const set = await readScope(index, { feature: 'specs/001-x' });
      assert.deepEqual(set.artifacts.map(a => a.path), ['AGENTS.md', 'specs/001-x/CLAUDE.md', 'specs/001-x/spec.md']);
      const result = await analyze(set);
      const at = (path: string) => result.findings.filter(f => f.evidence[0].path === path).map(f => f.code);
      assert.deepEqual(at('AGENTS.md'), []);
      assert.deepEqual(at('specs/001-x/CLAUDE.md'), []);
      // The control: the same line in the specification keeps its findings and its decision.
      assert.ok(at('specs/001-x/spec.md').includes('E1.2.unbounded-wording'));
      assert.ok(at('specs/001-x/spec.md').includes('E2.1.compound-obligation'));
      assert.deepEqual(result.decisions.map(d => d.path), ['specs/001-x/spec.md']);
      assert.ok(!result.findings.some(f => f.code === 'I2.3.opposite-obligations'));
    });
  });

  test(`H176 ${l.lang}: a requested path with no analyzed document says why`, async () => {
    await withRepo({ ...reproduction(l), 'docs/notes/meeting.md': '# Notes\n', 'docs/data/table.txt': 'x\n' }, async root => {
      const index = await indexWorkspace(root);
      const reason = (path: string) => readScope(index, { paths: [path] }).then(() => assert.fail(`${path} was read`), (e: Error & { reason?: string }) => { assert.equal(e.reason, 'path'); return e.message; });
      assert.match(await reason('docs/missing'), /^docs\/missing holds no analyzed document\. It does not exist\.$/);
      assert.match(await reason('docs/data'), /^docs\/data holds no analyzed document\. Discovery lists no Markdown file there/);
      assert.match(await reason('docs/notes'), /^docs\/notes holds no analyzed document\. Its Markdown files are not specification candidates.*specs\/.*specs\.folders/);
      assert.match(await reason('docs/notes/meeting.md'), /^docs\/notes\/meeting\.md holds no analyzed document\. It is not a specification candidate/);
      // The control: a nested specification is now read.
      assert.deepEqual((await readScope(index, { paths: [`docs/specs/${l.topic[0]}/${l.topic[1]}`] })).artifacts.map(a => a.path), ['AGENTS.md', `docs/specs/${l.topic[0]}/${l.topic[1]}`]);
    });
  });

  test(`H176 ${l.lang}: analyze <folder> and analyze <file> report repository-relative paths, as --path does`, async () => {
    await withRepo({ ...reproduction(l), 'docs/notes/meeting.md': '# Notes\n' }, async root => {
      const folder = `docs/specs/${l.topic[0]}`, file = `${folder}/${l.topic[1]}`;
      const paths = async (...args: string[]) => JSON.parse((await cli(root, 'discover', ...args, '--json')).stdout).artifacts.map((a: { path: string; role: string }) => `${a.role}:${a.path}`);
      const expected = await paths('--path', folder);
      assert.deepEqual(expected, ['instructions:AGENTS.md', `spec:${file}`, `spec:${folder}/deep/paging.md`]);
      assert.deepEqual(await paths(folder), expected);
      assert.deepEqual(await paths(join(root, folder)), expected);
      assert.deepEqual(await paths(file), ['instructions:AGENTS.md', `spec:${file}`]);
      // A folder argument with nothing to analyze gets the notice; a file that is not a candidate is still read, with a note.
      await assert.rejects(cli(root, 'analyze', 'docs/specs/gone', '--json'), (e: { stderr: string }) => /docs\/specs\/gone holds no analyzed document\. It does not exist\./.test(e.stderr));
      await assert.rejects(cli(root, 'analyze', 'docs/notes', '--json'), (e: { stderr: string }) => /docs\/notes holds no analyzed document\. Its Markdown files are not specification candidates/.test(e.stderr));
      const note = await cli(root, 'discover', 'docs/notes/meeting.md', '--json');
      assert.deepEqual(JSON.parse(note.stdout).artifacts.map((a: { path: string }) => a.path), ['docs/notes/meeting.md']);
      assert.match(note.stderr, /docs\/notes\/meeting\.md holds no analyzed document\. It is not a specification candidate/);
      // features <folder> focuses on the folder, as running in it does.
      const listed = JSON.parse((await cli(root, 'features', folder, '--json')).stdout);
      assert.equal(listed.focus, folder);
      assert.deepEqual(listed.features.map((f: { id: string }) => f.id), JSON.parse((await cli(join(root, folder), 'features', '--json')).stdout).features.map((f: { id: string }) => f.id));
    });
  });
}

test('H176: a lone spec.md is generic; a Spec Kit feature folder or .specify/ keeps the spec-kit label', () => {
  assert.equal(classifyPath('docs/specs/search/spec.md').framework, 'generic');
  assert.equal(classifyPath('specs/search/spec.md').framework, 'generic');
  assert.equal(classifyPath('specs/busqueda/especificacion.md').framework, 'generic');
  assert.equal(classifyPath('specs/001-search/spec.md').framework, 'spec-kit');
  assert.equal(classifyPath('specs/1024-search/spec.md').framework, 'spec-kit');
  assert.equal(classifyPath('.specify/specs/search/spec.md').framework, 'spec-kit');
  // Feature IDs do not change with the label.
  assert.equal(classifyPath('docs/specs/search/spec.md').featureId, 'docs/specs/search');
  // A Spec Kit feature's other files are not R1 candidates.
  assert.equal(isSpecCandidate('specs/001-search/notes.md', true), false);
  assert.equal(isSpecCandidate('specs/search/notes.md', true), true);
  assert.equal(isSpecCandidate('specs/busqueda/notas.md', true), true);
  // Other layouts keep their rules.
  assert.equal(isSpecCandidate('.kiro/specs/x/notes.md', true), false);
  assert.equal(isSpecCandidate('openspec/specs/x/notes.md', true), false);
});

test('H176: preset and extension command folders are scaffolding, a project commands/ folder is not', async () => {
  for (const p of ['.specify/presets/acme/commands/plan.md', '.specify/extensions/jira/commands/tasks.md', '.specify/presets/acme/commands/revisar-especificacion.md']) {
    assert.ok(isFrameworkTemplate(p), p);
    assert.equal(isSpecCandidate(p, true), false, p);
    assert.equal(isSpecCandidate(p), false, p);
  }
  for (const p of ['tools/commands/plan.md', '.claude/commands/plan.md', 'specs/002-comandos/commands/plan.md']) assert.equal(isSpecCandidate(p, true), true, p);
  await withRepo({ 'specs/001-x/spec.md': '# F\n', '.specify/presets/acme/commands/plan.md': '# Plan command\n' }, async root => {
    const index = await indexWorkspace(root);
    assert.ok(!index.entries.some(e => e.path.startsWith('.specify/')));
    await assert.rejects(readScope(index, { paths: ['.specify/presets/acme/commands'] }), /Spec Kit command files are not analyzed/);
  });
});

test('H176: work-tree and GitHub modes classify generic specification paths alike', () => {
  for (const p of ['docs/specs/platform/limits.md', 'docs/specs/plataforma/limites.md', 'docs/specs/README.md', 'specs/search/notes.md']) {
    assert.equal(isSpecCandidate(p, true), isSpecCandidate(p), p);
    assert.equal(isSpecCandidate(p), true, p);
  }
  assert.equal(classifyPath('docs/specs/platform/limits.md').role, 'spec');
  assert.equal(classifyPath('docs/specs/README.md').role, 'context');
});
