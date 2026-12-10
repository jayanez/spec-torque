/**
 * H187 (#187) twins, frozen with docs/precision-h187.md: a Spec Kit feature's contracts/ and research.md are read with the
 * feature (contracts as plan documents, research as context-only lines), and a requested path with no analyzed document says
 * so. EN and ES, the issue's reproduction first. Each case fails on B187 (engine 0.1.25) or is its opposite-outcome control.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { classifyPath, isSpecCandidate, listFeatures } from '../src/core/artifacts.js';
import { analyze } from '../src/core/analyze.js';
import { hasFeature, indexWorkspace } from '../src/node/scope.js';
import { readChanges, readScope } from '../src/node/workspace.js';

const exec = promisify(execFile);
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });

interface Language {
  lang: 'en' | 'es';
  spec: string; plan: string;
  /** The contract file name and its line (the issue's record). */
  contract: [string, string];
  /** A contract named with a name word that B187 reads as a role. */
  named: string;
  companion: string;
  /** A C2.4 data-model line, and a bound that E1.2 would credit on a spec line. */
  dataModel: string; bound: string;
  /** A modal line with an unbounded word (E1.2 finding) and an open-decision marker. */
  vague: string; marker: string;
}
const LANGUAGES: Language[] = [
  { lang: 'en', spec: 'FR-001: The system MUST record event 1.', plan: 'Use FR-001.', contract: ['record.md', 'The record MUST state the cost basis.'],
    named: 'api-spec.md', companion: 'The record MUST hold the basis.', dataModel: 'The record schema: id, amount, basis.',
    bound: 'The record MUST be written within 2 seconds.', vague: 'The record MUST be stored quickly.', marker: '[NEEDS CLARIFICATION: basis currency?]' },
  { lang: 'es', spec: 'RF-001: El sistema DEBE registrar el evento 1.', plan: 'Usar RF-001.', contract: ['registro.md', 'El registro DEBE indicar la base de coste.'],
    named: 'especificacion-api.md', companion: 'El registro DEBE conservar la base.', dataModel: 'Modelo de datos del registro: id, importe, base.',
    bound: 'El registro DEBE escribirse en 2 segundos.', vague: 'El registro DEBE guardarse rápido.', marker: '[NEEDS CLARIFICATION: ¿moneda de la base?]' },
];
const FEATURE = 'specs/001-x';

/** The issue's reproduction as a committed git work tree, plus extra files. */
async function repro(l: Language, extra: Record<string, string> = {}, base = true) {
  const root = await mkdtemp(join(tmpdir(), `spectorque-h187-${l.lang}-`));
  const files: Record<string, string> = {
    [`${FEATURE}/spec.md`]: `# F\n\n${l.spec}\n`,
    [`${FEATURE}/plan.md`]: `# Plan\n\n${l.plan}\n`,
    [`${FEATURE}/contracts/${l.contract[0]}`]: `# Record\n\n${l.contract[1]}\n`,
    ...(base ? Object.fromEntries(['data-model', 'research', 'quickstart'].map(f => [`${FEATURE}/${f}.md`, `# ${f}\n\n${l.companion}\n`])) : {}),
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
  await git(root, 'init', '-q'); await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'i');
  return root;
}
const withRepro = async (l: Language, extra: Record<string, string>, run: (root: string) => Promise<void>, base = true) => {
  const root = await repro(l, extra, base);
  try { await run(root); } finally { await rm(root, { recursive: true, force: true }); }
};
const assess = async (root: string) => analyze(await readScope(await indexWorkspace(root), { feature: FEATURE }));
const practice = (a: Awaited<ReturnType<typeof analyze>>, id: string) => a.practices.find(p => p.id === id)!;

for (const l of LANGUAGES) {
  const contractPath = `${FEATURE}/contracts/${l.contract[0]}`;

  test(`H187 ${l.lang}: the issue's reproduction reads contracts and research with the feature`, () => withRepro(l, {}, async root => {
    const set = await readScope(await indexWorkspace(root), { feature: FEATURE });
    const roles = Object.fromEntries(set.artifacts.map(a => [a.path, a.role]));
    assert.deepEqual(roles, {
      [contractPath]: 'plan', [`${FEATURE}/data-model.md`]: 'context', [`${FEATURE}/plan.md`]: 'plan',
      [`${FEATURE}/quickstart.md`]: 'context', [`${FEATURE}/research.md`]: 'context', [`${FEATURE}/spec.md`]: 'spec',
    });
    const contracts = await readScope(await indexWorkspace(root), { paths: [`${FEATURE}/contracts`] });
    assert.deepEqual(contracts.artifacts.map(a => a.path), [contractPath]);
  }));

  test(`H187 ${l.lang}: a contract is a plan document whatever its name`, () => {
    for (const name of [l.named, 'tasks-api.md', 'nested/plan-events.md', l.contract[0]]) {
      const path = `${FEATURE}/contracts/${name}`;
      assert.equal(classifyPath(path).role, 'plan', path);
      assert.equal(classifyPath(`.specify/${path}`).role, 'plan', `.specify/${path}`);
    }
    assert.equal(classifyPath(`${FEATURE}/research.md`).role, 'context');
    // Controls: outside a Spec Kit feature folder, the name rules still decide.
    assert.equal(classifyPath(`docs/contracts/${l.named}`).role, 'spec');
    assert.equal(isSpecCandidate('docs/contracts/record.md', true), false);
    assert.equal(isSpecCandidate('docs/research.md', true), false);
  });

  test(`H187 ${l.lang}: work-tree and GitHub modes discover the same companions`, () => {
    for (const path of [contractPath, `${FEATURE}/contracts/nested/events.md`, `${FEATURE}/research.md`, `.specify/${FEATURE}/research.md`]) {
      assert.equal(isSpecCandidate(path, true), true, path);
      assert.equal(isSpecCandidate(path, false), true, path);
    }
    // Template folders stay excluded (H92a).
    assert.equal(isSpecCandidate(`.specify/templates/${FEATURE}/contracts/record.md`, true), false);
  });

  test(`H187 ${l.lang}: a contract line with data-model vocabulary is C2.4 evidence at its path and line`, async () => {
    await withRepro(l, { [contractPath]: `# Record\n\n${l.dataModel}\n` }, async root => {
      const c24 = practice(await assess(root), 'C2.4');
      assert.equal(c24.status, 'partial');
      assert.deepEqual(c24.evidence.map(e => [e.path, e.line, e.text]), [[contractPath, 3, l.dataModel]]);
    });
    // Control: a contract without that vocabulary leaves C2.4 missing.
    await withRepro(l, {}, async root => assert.equal(practice(await assess(root), 'C2.4').status, 'missing'));
  });

  test(`H187 ${l.lang}: a bound stated only in a contract does not move E1.2`, async () => {
    let without: string | undefined;
    await withRepro(l, { [contractPath]: `# Record\n\n${l.contract[1]}\n` }, async root => { without = practice(await assess(root), 'E1.2').status; });
    await withRepro(l, { [contractPath]: `# Record\n\n${l.bound}\n` }, async root => {
      const a = await assess(root);
      assert.equal(practice(a, 'E1.2').status, without);
      assert.ok(a.artifacts.some(x => x.path === contractPath));
    });
  });

  test(`H187 ${l.lang}: research lines are no requirement and no decision; the same lines in data-model are`, () => withRepro(l, {
    [`${FEATURE}/research.md`]: `# Research\n\n${l.vague}\n${l.marker}\n`,
    [`${FEATURE}/data-model.md`]: `# Data model\n\n${l.vague}\n${l.marker}\n`,
  }, async root => {
    const a = await assess(root);
    assert.ok(a.artifacts.some(x => x.path === `${FEATURE}/research.md`), 'research.md is read');
    const on = (path: string) => (e: { path: string }) => e.path === `${FEATURE}/${path}`;
    assert.equal(a.findings.filter(f => f.evidence.some(on('research.md'))).length, 0);
    assert.equal(a.decisions.filter(on('research.md')).length, 0);
    assert.ok(a.findings.some(f => f.code === 'E1.2.unbounded-wording' && f.evidence.some(on('data-model.md'))));
    assert.ok(a.decisions.some(on('data-model.md')));
    // Research counts as context evidence: its marker supports E1.1 like any context line.
    assert.ok(practice(a, 'E1.1').evidence.some(on('research.md')));
  }, false));

  test(`H187 ${l.lang}: a requested path with no analyzed document says so`, () => withRepro(l, {
    'AGENTS.md': '# Agents\n',
    [`${FEATURE}/notes.txt`]: 'notes\n',
    '.specify/templates/spec-template.md': '# Spec template\n',
  }, async root => {
    const index = await indexWorkspace(root);
    for (const path of [`${FEATURE}/missing`, `${FEATURE}/notes.txt`, 'docs']) {
      await assert.rejects(readScope(index, { paths: [path] }), { message: new RegExp(`^${path} holds no analyzed document\\. `) });
      await assert.rejects(readChanges(index, { base: 'HEAD', paths: [path] }), { message: new RegExp(`^${path} holds no analyzed document\\. `) });
    }
    // One path with no analyzed document among several still says so.
    await assert.rejects(readScope(index, { paths: [`${FEATURE}/contracts`, `${FEATURE}/missing`] }), { message: `${FEATURE}/missing holds no analyzed document. It does not exist.` });
    // Controls: the template reason is kept; a folder or file with documents reads them.
    await assert.rejects(readScope(index, { paths: ['.specify/templates'] }), /template folder/);
    assert.ok((await readScope(index, { paths: [`${FEATURE}/spec.md`] })).artifacts.some(a => a.path === `${FEATURE}/spec.md`));
    assert.ok((await readScope(index, { paths: [`${FEATURE}/`] })).artifacts.length > 1);
  }));

  test(`H187 ${l.lang}: companions add to a feature's count and never make a feature`, () => withRepro(l, {
    [`specs/002-y/contracts/${l.named}`]: `# API\n\n${l.contract[1]}\n`,
    'specs/003-z/research.md': `# Research\n\n${l.companion}\n`,
  }, async root => {
    const index = await indexWorkspace(root);
    assert.deepEqual(index.features.map(f => [f.id, f.artifacts]), [[FEATURE, 6]]);
    assert.deepEqual(listFeatures(index.entries), index.features);
    assert.equal(hasFeature(index.features, FEATURE), true);
    for (const id of ['specs/002-y', 'specs/003-z', `${FEATURE}/contracts`]) assert.equal(hasFeature(index.features, id), false, id);
  }));
}
