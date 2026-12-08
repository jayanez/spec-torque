import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { analyze, classifyArtifact, ENGINE_VERSION, presentation, selectFeature } from '../src/core.js';
import type { Assessment } from '../src/core.js';
import { discoverWorkspace } from '../src/node/workspace.js';
import { indexWorkspace } from '../src/node/scope.js';
import { definedBy, judgeFeature, outsideDefinitions, OUTSIDE, UNDEFINED, type Doc } from '../scripts/precision/h189-judge.js';

// H189 (#189): a reference defined outside the analyzed scope says where (docs/precision-h189.md). Frozen with the B189 pin:
// on B189 (develop 7729904, engine 0.1.28) the H189 expectations run only with SPECTORQUE_H189_TESTS=1 (and fail
// there); from the candidate on they are always on, and the B189 pin runs with SPECTORQUE_H189_BASELINE=1 on a B189 engine.
type Twin = { id: string; construct: 'target' | 'control' | 'limit'; language: 'en' | 'es'; baseline: 'met' | 'unmet'; scope: string | null;
  files: Record<string, string[]>; findings: string[]; note: string };
const cases = (JSON.parse(readFileSync(new URL('../fixtures/precision/h189-pairs.json', import.meta.url), 'utf8')) as { cases: Twin[] }).cases;
const onBaseline = (ENGINE_VERSION as string) === '0.1.28';
const contents = (twin: Twin) => Object.entries(twin.files).map(([path, lines]) => [path, lines.join('\n') + '\n'] as const);
const keys = (a: Assessment) => a.findings.map(f => `${f.code}|${f.evidence[0]?.path}|${f.evidence[0]?.line}|${JSON.stringify(Object.fromEntries(Object.entries(f.params).sort()))}`);

/** The scope's findings read by the core (`selectFeature` on the whole set). */
const byCore = async (twin: Twin) => keys(await analyze(selectFeature({ name: twin.id, artifacts: contents(twin).map(([p, c]) => classifyArtifact(p, c)) }, twin.scope)));
/** The scope's findings read by the node layer, from a temporary work tree. */
async function byNode(twin: Twin) {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h189-'));
  try {
    for (const [path, content] of contents(twin)) { await mkdir(join(root, dirname(path)), { recursive: true }); await writeFile(join(root, path), content); }
    return keys(await analyze(await discoverWorkspace(root, twin.scope === null ? {} : { feature: twin.scope })));
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}
const meets = async (twin: Twin) => {
  const expected = [...twin.findings].sort();
  const [core, node] = await Promise.all([byCore(twin), byNode(twin)]);
  return isDeepStrictEqual([...core].sort(), expected) && isDeepStrictEqual([...node].sort(), expected);
};

test('H189 twins have unique IDs and an EN/ES twin of the same construct; targets are unmet and controls met on B189', () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of cases) {
    assert.equal(entry.id.endsWith(`-${entry.language}`), true, entry.id);
    const other = cases.find(c => c.id === entry.id.replace(/-(en|es)$/u, entry.language === 'en' ? '-es' : '-en'));
    assert.equal(other?.construct, entry.construct, entry.id);
    assert.equal(entry.baseline, entry.construct === 'target' ? 'unmet' : 'met', entry.id);
    // A target names a location outside its scope; every other case keeps B189's findings.
    assert.equal(entry.findings.some(f => f.startsWith(OUTSIDE + '|')), entry.construct === 'target', entry.id);
  }
});

test('B189 meets the cases its fixture says it meets', { skip: process.env.SPECTORQUE_H189_BASELINE === '1' ? false : 'the B189 pin: set SPECTORQUE_H189_BASELINE=1 on a B189 engine' }, async () => {
  for (const twin of cases) assert.equal(await meets(twin), twin.baseline === 'met', twin.id);
});

test('every H189 twin meets its findings, read by the node layer and by the core', { skip: !onBaseline || process.env.SPECTORQUE_H189_TESTS === '1' ? false : 'H189 expectations: before the candidate set SPECTORQUE_H189_TESTS=1 (they fail there by design)' }, async () => {
  const unmet: string[] = [];
  for (const twin of cases) if (!await meets(twin)) unmet.push(twin.id);
  assert.deepEqual(unmet, []);
});

// ---- The judge's grammar and its checks ----------------------------------------------------------------------------
test('the judge reads an ID in defining position by its own grammar', () => {
  for (const [text, id] of [['- FR-032: The system MUST limit.', 'FR-032'], ['### rf-7: Límite', 'RF-7'], ['1. **REQ-2** The system', 'REQ-2'],
    ['- [x] `NFR-01` latency', 'NFR-01'], ['   -    FR-9   x', 'FR-9']] as const) assert.equal(definedBy(text), id, text);
  for (const text of ['See FR-032.', '| FR-032 | yes |', '- REQ-2.1 sub-item', '> FR-032: quoted', 'SPEC-FR-032: x']) assert.equal(definedBy(text), undefined, text);
});

const doc = (path: string, content: string, role = 'spec', archived = false): Doc => ({ path, role, archived, content });

test('the judge lists the definitions of active specs outside the scope, in path and line order, fences skipped', () => {
  const docs = [doc('specs/003-c/spec.md', '- FR-032: Third.\n'), doc('specs/002-b/spec.md', '```\n- FR-032: Fenced.\n```\n- FR-032: Second.\n'),
    doc('specs/002-b/plan.md', '- FR-032: Plan.\n', 'plan'), doc('specs/archive/x/spec.md', '- FR-032: Old.\n', 'spec', true), doc('specs/001-a/spec.md', '- FR-032: Own.\n')];
  assert.deepEqual(outsideDefinitions(docs, new Set(['specs/001-a/spec.md'])).get('FR-032'), [{ path: 'specs/002-b/spec.md', line: 4 }, { path: 'specs/003-c/spec.md', line: 1 }]);
});

test('the judge accepts the predicted replacement and rejects any other change', async () => {
  const docs = [doc('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST log.\n'), doc('specs/001-a/plan.md', '# Plan\n\n- Reuse FR-032.\n', 'plan'),
    doc('specs/002-b/spec.md', '# B\n\n- FR-032: The system MUST limit.\n')];
  const scope = new Set(['specs/001-a/spec.md', 'specs/001-a/plan.md']);
  const b = await analyze({ name: 'x', artifacts: docs.filter(d => scope.has(d.path)).map(d => classifyArtifact(d.path, d.content)) });
  const undefinedAt = b.findings.findIndex(f => f.code === UNDEFINED);
  assert.ok(undefinedAt >= 0);
  const replace = (params: Record<string, string | number>) => ({ ...b, findings: b.findings.map((f, i) => i === undefinedAt ? { ...f, code: OUTSIDE, severity: 'warning' as const, params: { ...f.params, ...params } } : f) });
  assert.deepEqual(judgeFeature(b, b, docs, scope).violations, []);
  const good = judgeFeature(b, replace({ path: 'specs/002-b/spec.md', line: 3 }), docs, scope);
  assert.deepEqual(good.violations, []);
  assert.equal(good.counts.replaced, 1);
  assert.match(judgeFeature(b, replace({ path: 'specs/002-b/spec.md', line: 1 }), docs, scope).violations.join(), /does not define FR-032/u);
  assert.match(judgeFeature(b, replace({ path: 'specs/001-a/plan.md', line: 3 }), docs, scope).violations.join(), /in the scope/u);
  assert.match(judgeFeature(b, replace({ id: 'FR-033', path: 'specs/002-b/spec.md', line: 3 }), docs, scope).violations.join(), /3b/u);
  assert.match(judgeFeature(b, { ...b, findings: b.findings.slice(1) }, docs, scope).violations.join(), /3b: findings/u);
  assert.match(judgeFeature(b, { ...b, decisions: [...b.decisions, { path: 'x', line: 1, text: 'x' }] }, docs, scope).violations.join(), /3a: decisions/u);
  // A kept undefined reference whose ID the judge sees defined outside is counted, not a violation.
  assert.equal(judgeFeature(b, b, docs, scope).counts.keptWithOutside.length, 1);
});

test('the defined-outside-scope finding carries exactly its template params and renders in English and Spanish', { skip: onBaseline ? 'H189 candidate only' : false }, async () => {
  const twin = cases.find(c => c.id === 'sibling-es')!;
  const a = await analyze(selectFeature({ name: twin.id, artifacts: contents(twin).map(([p, c]) => classifyArtifact(p, c)) }, twin.scope));
  const finding = a.findings.find(f => f.code === OUTSIDE)!;
  assert.deepEqual(Object.keys(finding.params).sort(), ['id', 'line', 'path']);
  assert.equal(finding.severity, 'warning');
  assert.equal(finding.message, 'Reference RF-032 has no definition in this scope; it is defined outside it, at specs/002-platform/spec.md:6.');
  const spanish = presentation('es').findingText(finding);
  assert.match(spanish, /La referencia RF-032 no tiene definición en este alcance; está definida fuera de él, en specs\/002-platform\/spec\.md:6\./u);
});

test('the node layer reads no definition from an outside document over 1 MB or gone since indexing', { skip: onBaseline ? 'H189 candidate only' : false }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h189-limits-'));
  try {
    const put = async (path: string, content: string) => { await mkdir(join(root, dirname(path)), { recursive: true }); await writeFile(join(root, path), content); };
    await put('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST log.\n');
    await put('specs/001-a/plan.md', '# Plan\n\n- Reuse FR-032 and FR-033.\n');
    await put('specs/002-b/spec.md', '# B\n\n- FR-032: The system MUST limit.\n' + 'x'.repeat(1_000_001));
    await put('specs/003-c/spec.md', '# C\n\n- FR-033: The system MUST export.\n');
    const index = await indexWorkspace(root);
    await rm(join(root, 'specs/003-c/spec.md'));
    const set = await discoverWorkspace(root, { feature: 'specs/001-a' }, index);
    assert.equal(set.outside, undefined);
    assert.deepEqual((await analyze(set)).findings.filter(f => f.practiceId === 'I2.3').map(f => f.code), [UNDEFINED, UNDEFINED]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the node layer reads outside definitions with the discovery options, in path scopes, and never through a link out of the tree', { skip: onBaseline ? 'H189 candidate only' : false }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-h189-node-'));
  const elsewhere = await mkdtemp(join(tmpdir(), 'spectorque-h189-out-'));
  try {
    const put = async (path: string, content: string) => { await mkdir(join(root, dirname(path)), { recursive: true }); await writeFile(join(root, path), content); };
    await put('.spectorque.json', JSON.stringify({ specs: { folders: ['requisitos'] } }));
    await put('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST log.\n');
    await put('specs/001-a/plan.md', '# Plan\n\n- Reuse FR-032, FR-033 and FR-034.\n');
    await put('requisitos/plataforma/limites.md', '# Límites\n\n- FR-032: El sistema DEBE limitar.\n');
    await writeFile(join(elsewhere, 'spec.md'), '# X\n\n- FR-033: The system MUST export.\n');
    await mkdir(join(root, 'specs/003-c'), { recursive: true });
    await symlink(join(elsewhere, 'spec.md'), join(root, 'specs/003-c/spec.md'));
    const codes = async (scope: Parameters<typeof discoverWorkspace>[1]) => (await analyze(await discoverWorkspace(root, scope))).findings
      .filter(f => f.practiceId === 'I2.3').map(f => `${f.code}|${f.params.id}|${f.params.path ?? ''}`);
    const expected = [`${OUTSIDE}|FR-032|requisitos/plataforma/limites.md`, `${UNDEFINED}|FR-033|`, `${UNDEFINED}|FR-034|`];
    assert.deepEqual(await codes({ feature: 'specs/001-a' }), expected);
    assert.deepEqual(await codes({ paths: ['specs/001-a'] }), expected);
    assert.deepEqual(await codes({ features: ['specs/001-a'] }), expected);
  } finally { await rm(root, { recursive: true, force: true }); await rm(elsewhere, { recursive: true, force: true }); }
});

test('selectFeature keeps a set\'s outside definitions and the assessment ID covers them', { skip: onBaseline ? 'H189 candidate only' : false }, async () => {
  const docs = [classifyArtifact('specs/001-a/spec.md', '# A\n\n- FR-001: The system MUST log.\n'), classifyArtifact('specs/001-a/plan.md', '# Plan\n\n- Reuse FR-032 and FR-040.\n'),
    classifyArtifact('specs/002-b/spec.md', '# B\n\n- FR-032: The system MUST limit.\n')];
  const set = { name: 'x', artifacts: docs, outside: [{ id: 'fr-040', path: 'specs/009-z/spec.md', line: 7 }, { id: 'FR-032', path: 'specs/000-first/spec.md', line: 9 }] };
  const selected = selectFeature(set, 'specs/001-a');
  assert.deepEqual(selected.outside, [...set.outside, { id: 'FR-032', path: 'specs/002-b/spec.md', line: 3 }]);
  const a = await analyze(selected);
  assert.deepEqual(a.findings.filter(f => f.code === OUTSIDE).map(f => [f.params.id, f.params.path]), [['FR-032', 'specs/000-first/spec.md'], ['FR-040', 'specs/009-z/spec.md']]);
  const plain = { name: 'x', artifacts: selected.artifacts };
  assert.notEqual(a.id, (await analyze({ ...selected, outside: selected.outside!.slice(1) })).id);
  assert.equal((await analyze({ ...plain, outside: [] })).id, (await analyze(plain)).id);
});
