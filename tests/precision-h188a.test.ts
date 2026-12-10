/**
 * H188a (#188) twins, frozen with docs/precision-h188a.md (second attempt after H188's gate-4 stop): project decision markers and headings declared in
 * `.spectorque.json` (`specs.decisions`) count as open decisions and stay out of the requirement rules (I1.2 first).
 * EN and ES, the two #8 pilot shapes first (a bullet headed "Open for the owner" under a decisions section, and an
 * `OD-nn` convention). Each case fails on B188 or is its opposite-outcome control.
 */
import baseTest from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { analyze } from '../src/core/analyze.js';
import { indexWorkspace } from '../src/node/scope.js';
import { readChanges, readScope } from '../src/node/workspace.js';
import type { Assessment } from '../src/core/types.js';

// Frozen before the candidate exists: until `src/core/decisions.ts` is there the twins are skipped (they fail on B188a, which rejects
// `specs.decisions` as a config error). They run with the candidate and from then on.
const candidateExists = existsSync(resolve('src/core/decisions.ts'));
const test = ((name: string, run: () => Promise<void>) => baseTest(name, { skip: candidateExists ? false : 'H188a candidate not built yet (frozen twins)' }, run)) as typeof baseTest;

const exec = promisify(execFile);
const tsx = import.meta.resolve('tsx');
const git = (cwd: string, ...args: string[]) => exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd });
const cli = (cwd: string, ...args: string[]) => exec(process.execPath, ['--import', tsx, resolve('src/cli.ts'), ...args], { cwd });

interface Language {
  lang: 'en' | 'es';
  /** The feature folder and its spec, with the pilot shapes at fixed lines (see `lines`). */
  feature: string; spec: string;
  /** Configured markers and headings. */
  markers: string[]; headings: string[];
  /** 1-based lines: the identified requirement, the decided item, the "open for the owner" bullet, two OD lines, the heading section item, and the near-miss control. */
  lines: { requirement: number; decided: number; owner: number; od1: number; od2: number; section: number; nearMiss: number };
}

const LANGUAGES: Language[] = [
  {
    lang: 'en', feature: 'specs/001-export', markers: ['Open for the owner', 'OD-'], headings: ['Open for the owner'],
    spec: [
      '# Feature: Export', // 1
      '', // 2
      '## Requirements', // 3
      '- FR-001: The system MUST export the ledger as CSV within 5 seconds.', // 4
      '', // 5
      '## Decisions', // 6
      '- D-01: CSV is the only format.', // 7
      '- **Open for the owner:** whether the export MUST include archived accounts.', // 8
      '- OD-01: Should exports be limited to 10,000 rows?', // 9
      '- OD-02: The owner MUST choose the retention period quickly.', // 10
      '- Open for the ownership review, the system MUST log each export.', // 11
      '', // 12
      '## Open for the owner', // 13
      '- Whether admins MUST approve each export.', // 14
      '', // 15
    ].join('\n'),
    lines: { requirement: 4, decided: 7, owner: 8, od1: 9, od2: 10, section: 14, nearMiss: 11 },
  },
  {
    lang: 'es', feature: 'specs/001-exportar', markers: ['Pendiente del responsable', 'DP-'], headings: ['Pendiente del responsable'],
    spec: [
      '# Funcionalidad: Exportar', // 1
      '', // 2
      '## Requisitos', // 3
      '- RF-001: El sistema DEBE exportar el libro como CSV en menos de 5 segundos.', // 4
      '', // 5
      '## Decisiones', // 6
      '- D-01: CSV es el único formato.', // 7
      '- **Pendiente del responsable:** si la exportación DEBE incluir cuentas archivadas.', // 8
      '- DP-01: ¿Las exportaciones deben limitarse a 10.000 filas?', // 9
      '- DP-02: El responsable DEBE elegir el periodo de retención rápido.', // 10
      '- Pendiente del responsablemente, el sistema DEBE registrar cada exportación.', // 11
      '', // 12
      '## Pendiente del responsable', // 13
      '- Si los administradores DEBEN aprobar cada exportación.', // 14
      '', // 15
    ].join('\n'),
    lines: { requirement: 4, decided: 7, owner: 8, od1: 9, od2: 10, section: 14, nearMiss: 11 },
  },
];

const config = (l: Language, extra: Record<string, unknown> = {}) => JSON.stringify({ specs: { decisions: { markers: l.markers, headings: l.headings }, ...extra } });

async function repo(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h188-'));
  for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); }
  await git(root, 'init', '-q'); await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'i');
  return root;
}
async function assess(files: Record<string, string>, feature: string): Promise<Assessment> {
  const root = await repo(files);
  try { return await analyze(await readScope(await indexWorkspace(root), { feature })); } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}
const decisionLines = (a: Assessment) => a.decisions.map(e => e.line);
/** Lines that carry a finding from a requirement-line rule (I1.2, E1.2, E1.3, E2.1, opposite obligations). */
const requirementFindings = (a: Assessment, line: number) => a.findings.filter(f => f.evidence[0]?.line === line).map(f => f.code);

for (const l of LANGUAGES) {
  const spec = `${l.feature}/spec.md`;

  test(`H188a ${l.lang}: configured markers and headings count as open decisions (both pilot shapes)`, async () => {
    const a = await assess({ '.spectorque.json': config(l), [spec]: l.spec }, l.feature);
    assert.deepEqual(decisionLines(a), [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section]);
    assert.ok(a.decisions.every(e => e.path === spec));
  });

  test(`H188a ${l.lang}: a decision line is no requirement line, so it gets no I1.2 or other requirement finding`, async () => {
    const a = await assess({ '.spectorque.json': config(l), [spec]: l.spec }, l.feature);
    for (const line of [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section]) assert.deepEqual(requirementFindings(a, line), [], `line ${line}`);
    // The near miss is a requirement as before: a marker ends at a word boundary.
    assert.ok(requirementFindings(a, l.lines.nearMiss).includes('I1.2.missing-identifier'));
  });

  test(`H188a ${l.lang}: without configuration the same lines are requirements and no decision (control, B188 behaviour)`, async () => {
    const a = await assess({ [spec]: l.spec }, l.feature);
    assert.deepEqual(a.decisions, []);
    for (const line of [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section]) assert.ok(requirementFindings(a, line).includes('I1.2.missing-identifier'), `line ${line}`);
  });

  test(`H188a ${l.lang}: decision lines are E1.1 and P2.5 evidence, and leave the spec ratios`, async () => {
    const configured = await assess({ '.spectorque.json': config(l), [spec]: l.spec }, l.feature);
    const plain = await assess({ [spec]: l.spec }, l.feature);
    const practice = (a: Assessment, id: string) => a.practices.find(p => p.id === id)!;
    for (const id of ['E1.1', 'P2.5']) {
      assert.equal(practice(plain, id).status, 'missing', id);
      assert.equal(practice(configured, id).status, 'partial', id);
      assert.ok(practice(configured, id).evidence.every(e => [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section].includes(e.line)), id);
    }
    // I1.2: every remaining spec requirement (the identified FR/RF line and the near miss) is counted as before.
    assert.equal(practice(configured, 'I1.2').status, 'partial');
    assert.ok(!practice(configured, 'I1.2').evidence.some(e => [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section].includes(e.line)));
  });

  test(`H188a ${l.lang}: markers do not match headings, fenced lines, or lines of context documents`, async () => {
    const fenced = `${l.spec}\n\`\`\`text\n${l.markers[1]}09: inside a fence\n\`\`\`\n`;
    const a = await assess({
      '.spectorque.json': config(l), [spec]: fenced,
      [`${l.feature}/research.md`]: `# Research\n\n- ${l.markers[1]}05: decided long ago.\n`,
      'AGENTS.md': `# Rules\n\n- ${l.markers[1]}07: agents MUST ask.\n`,
    }, l.feature);
    assert.deepEqual(decisionLines(a), [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section]);
    assert.ok(!a.decisions.some(e => e.path !== spec));
  });

  test(`H188a ${l.lang}: a heading section ends at the next heading of the same or a higher level`, async () => {
    const extended = `${l.spec}### ${l.lang === 'en' ? 'Context' : 'Contexto'}\n- ${l.lang === 'en' ? 'Exports MUST be signed.' : 'Las exportaciones DEBEN firmarse.'}\n## ${l.lang === 'en' ? 'Notes' : 'Notas'}\n- ${l.lang === 'en' ? 'The system MUST keep a copy.' : 'El sistema DEBE guardar una copia.'}\n`;
    const a = await assess({ '.spectorque.json': config(l), [spec]: extended }, l.feature);
    // The nested ### subsection stays inside the decision section; the next ## ends it.
    assert.deepEqual(decisionLines(a), [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section, 16]);
    assert.ok(requirementFindings(a, 18).includes('I1.2.missing-identifier'));
  });

  test(`H188a ${l.lang}: NEEDS CLARIFICATION markers stay decisions next to configured ones`, async () => {
    const marked = `${l.spec}- ${l.lang === 'en' ? 'The retention MUST be [NEEDS CLARIFICATION: how long?]' : 'La retención DEBE ser [NEEDS CLARIFICATION: ¿cuánto tiempo?]'}\n`;
    const a = await assess({ '.spectorque.json': config(l), [spec]: marked }, l.feature);
    assert.deepEqual(decisionLines(a), [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section, 15]);
  });

  test(`H188a ${l.lang}: an ID defined on a decision line still defines it, so a reference to it still resolves`, async () => {
    const id = l.lang === 'en' ? 'FR-009' : 'RF-009';
    const text = `${l.spec}- ${id}: ${l.lang === 'en' ? 'Exports MUST be signed.' : 'Las exportaciones DEBEN firmarse.'}\n`;
    const a = await assess({ '.spectorque.json': config(l), [spec]: text, [`${l.feature}/plan.md`]: `# Plan\n\nUses ${id}.\n` }, l.feature);
    assert.ok(decisionLines(a).includes(15));
    assert.deepEqual(requirementFindings(a, 15), []);
    assert.ok(!a.findings.some(f => f.code === 'I2.3.undefined-reference'));
  });

  test(`H188a ${l.lang}: the CLI reads the configuration, so its JSON and summary carry the decisions`, async () => {
    const root = await repo({ '.spectorque.json': config(l), [spec]: l.spec });
    try {
      const { stdout } = await cli(root, 'analyze', '--feature', l.feature, '--json');
      assert.deepEqual(decisionLines(JSON.parse(stdout) as Assessment), [l.lines.owner, l.lines.od1, l.lines.od2, l.lines.section]);
      const text = await cli(root, 'analyze', '--feature', l.feature);
      assert.match(text.stdout, / · 4 recognized decision markers · /);
    } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
  });
}

test('H188a: the revision changes with the configured markers, and stays put without them', async () => {
  const [l] = LANGUAGES;
  const spec = `${l.feature}/spec.md`;
  const plain = await assess({ [spec]: l.spec }, l.feature);
  const empty = await assess({ '.spectorque.json': JSON.stringify({ specs: { decisions: {} } }), [spec]: l.spec }, l.feature);
  const configured = await assess({ '.spectorque.json': config(l), [spec]: l.spec }, l.feature);
  assert.equal(empty.id, plain.id);
  assert.notEqual(configured.id, plain.id);
});

test('H188a: invalid decision configuration is an error that names the field', async () => {
  const cases: [unknown, RegExp][] = [
    [{ specs: { decisions: [] } }, /specs\.decisions: expected an object/],
    [{ specs: { decisions: { markers: 'OD-' } } }, /specs\.decisions\.markers: expected at most 20 strings/],
    [{ specs: { decisions: { markers: [''] } } }, /specs\.decisions\.markers\.0: expected/],
    [{ specs: { decisions: { markers: ['a\nb'] } } }, /specs\.decisions\.markers\.0: expected/],
    [{ specs: { decisions: { headings: Array.from({ length: 21 }, (_, i) => 'h' + i) } } }, /specs\.decisions\.headings: expected at most 20 strings/],
    [{ specs: { decisions: { owners: [] } } }, /specs\.decisions: 1 unrecognized key \(allowed: markers, headings\)/],
  ];
  for (const [value, message] of cases) {
    const root = await repo({ '.spectorque.json': JSON.stringify(value), 'specs/001-a/spec.md': '# A\n\n- FR-001: The system MUST work.\n' });
    try { await assert.rejects(indexWorkspace(root), message, JSON.stringify(value)); } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
  }
});

// ---- Review additions (tests only: the rules and the harness are those frozen with the pre-registration) ----

const EN = LANGUAGES[0];
const ENSPEC = `${EN.feature}/spec.md`;

test('H188a: a decision line leaves the opposite-obligation pairing, E2.1 and the actor context', async () => {
  // A requirement line is added after line 4, so the decision lines appended to the last section are lines 16 and 17.
  const text = EN.spec.replace('within 5 seconds.', 'within 5 seconds.\n- The exporter MUST NOT keep files.') + '- The exporter MUST keep files.\n- The exporter MUST keep files and MUST delete files.\n';
  const withConfig = await assess({ '.spectorque.json': config(EN), [ENSPEC]: text }, EN.feature);
  const without = await assess({ [ENSPEC]: text }, EN.feature);
  assert.ok(!withConfig.findings.some(f => f.code === 'I2.3.opposite-obligations'));
  assert.ok(without.findings.some(f => f.code === 'I2.3.opposite-obligations'));
  assert.deepEqual(requirementFindings(withConfig, 17), []);
  assert.ok(requirementFindings(without, 17).includes('E2.1.compound-obligation'));
});

test('H188a: a decision line is listed and is E1.1 and P2.5 evidence whatever its wording', async () => {
  const text = `${EN.spec.replace('- Whether admins MUST approve each export.', '- the retention period\n- Whether admins MUST approve each export.')}- OD-03: retention period\n`;
  const a = await assess({ '.spectorque.json': config(EN), [ENSPEC]: text }, EN.feature);
  assert.deepEqual(decisionLines(a), [8, 9, 10, 14, 15, 16]);
  for (const id of ['E1.1', 'P2.5']) assert.ok(a.practices.find(p => p.id === id)!.evidence.some(e => e.line === 14), id);
});

test('H188a: a section skips fences and blank lines, ignores # inside a fence, and a higher-level heading ends it', async () => {
  const text = ['# Spec', '', '## Open for the owner', '- first', '', '```text', '# not a heading', '- inside the fence', '```', '- after the fence', '---', '# Next', '- FR-005: The system MUST work.', ''].join('\n');
  const a = await assess({ '.spectorque.json': config(EN), [ENSPEC]: text }, EN.feature);
  assert.deepEqual(decisionLines(a), [4, 10]);
  assert.ok(requirementFindings(a, 13).length === 0 || !requirementFindings(a, 13).includes('I1.2.missing-identifier'));
  assert.deepEqual(a.decisions.map(d => d.line), [4, 10]);
});

test('H188a: a configured heading nested inside an open section does not reset its level', async () => {
  const text = ['# Spec', '## Open for the owner', '- a', '### Open for the owner', '- b', '### Other', '- c', '## Next', '- FR-001: The system MUST work.', ''].join('\n');
  const a = await assess({ '.spectorque.json': config(EN), [ENSPEC]: text }, EN.feature);
  assert.deepEqual(decisionLines(a), [3, 5, 7]);
});

test('H188a: plan and tasks documents carry decision lines too, research and instruction files do not', async () => {
  const a = await assess({
    '.spectorque.json': config(EN), [ENSPEC]: '# Spec\n\n- FR-001: The system MUST work.\n',
    [`${EN.feature}/plan.md`]: '# Plan\n\n- OD-01: Which store?\n',
    [`${EN.feature}/tasks.md`]: '# Tasks\n\n## Open for the owner\n- T001 pick a store\n',
    [`${EN.feature}/research.md`]: '# Research\n\n## Open for the owner\n- decided already\n',
  }, EN.feature);
  assert.deepEqual(a.decisions.map(d => `${d.path.split('/').pop()}:${d.line}`), ['plan.md:3', 'tasks.md:4']);
});

test('H188a: a duplicate ID between a decision line and a requirement line is still a duplicate; its namespace still counts', async () => {
  const text = '# Spec\n\n- FR-001: The system MUST work.\n\n## Open for the owner\n- FR-001: The system MUST also work.\n';
  const a = await assess({ '.spectorque.json': config(EN), [ENSPEC]: text }, EN.feature);
  assert.deepEqual(decisionLines(a), [6]);
  assert.ok(a.findings.some(f => f.code === 'I1.2.duplicate-identifier'));
});

test('H188a: the revision covers the configuration, whatever the order of its keys', async () => {
  const id = async (decisions: unknown) => (await assess({ '.spectorque.json': JSON.stringify({ specs: { decisions } }), [ENSPEC]: EN.spec }, EN.feature)).id;
  const a = await id({ markers: ['OD-'], headings: ['Open for the owner'] });
  assert.equal(await id({ headings: ['Open for the owner'], markers: ['OD-'] }), a);
  assert.notEqual(await id({ markers: ['OD-'] }), a);
  assert.notEqual(await id({ markers: ['DP-'], headings: ['Open for the owner'] }), a);
  assert.equal(await id({ markers: [], headings: [] }), await id({}));
});

test('H188a: a change report applies the configuration on both sides, so unchanged decision lines are no findings', async () => {
  const files = { '.spectorque.json': config(EN), [ENSPEC]: EN.spec };
  const root = await repo(files);
  try {
    await writeFile(join(root, ENSPEC), EN.spec.replace('within 5 seconds', 'within 6 seconds') + '- OD-03: Which format after CSV?\n');
    const report = await readChanges(await indexWorkspace(root), { base: 'HEAD' });
    const decisionRows = [8, 9, 10, 14, 15];
    const cited = [...report.findings.added, ...report.findings.removed, ...report.checks, ...report.outOfScope].filter(x => decisionRows.includes('evidence' in x ? x.evidence[0].line : x.line));
    assert.deepEqual(cited, []);
    assert.ok(!report.findings.added.some(f => f.code === 'I1.2.missing-identifier'));
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
});

// New in H188a (R4): a heading that matches the E1.1/P2.5 pattern stays evidence when decision lines sit under it.
for (const heading of [{ lang: 'en', title: 'Open questions', marker: 'OD-', file: 'specs/001-export' }, { lang: 'es', title: 'Decisiones pendientes', marker: 'DP-', file: 'specs/001-exportar' }]) {
  test(`H188a ${heading.lang}: a "${heading.title}" heading above decision lines is still E1.1 and P2.5 evidence, with the decision lines`, async () => {
    const text = ['# Spec', '', `## ${heading.title}`, `- ${heading.marker}01: first`, `- ${heading.marker}02: second`, ''].join('\n');
    const configuration = JSON.stringify({ specs: { decisions: { markers: [heading.marker], headings: [heading.title] } } });
    const a = await assess({ '.spectorque.json': configuration, [`${heading.file}/spec.md`]: text }, heading.file);
    assert.deepEqual(decisionLines(a), [4, 5]);
    for (const id of ['E1.1', 'P2.5']) {
      const lines = a.practices.find(p => p.id === id)!.evidence.map(e => e.line);
      assert.deepEqual(lines, [3, 4, 5], id);
    }
  });
}
