/**
 * #367: cases of src/core/kiro-trace.ts beside the frozen twins of tests/precision-h367.test.ts, each from the text of
 * docs/precision-h367.md (R2, R4, R5, R6, R9).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/core/analyze.js';
import { classifyArtifact } from '../src/core/artifacts.js';
import { kiroTrace } from '../src/core/kiro-trace.js';
import { rangePattern } from '../src/core/references.js';

const DIR = '.kiro/specs/demo/';
const criteria = (...numbers: (number | string)[]) => '# Requirements\n\n## Requirement 1\n\n### Acceptance Criteria\n\n' + numbers.map(n => `${n}. WHEN x ${n}`).join('\n') + '\n';
const two = criteria(1, 2);
const fr = (...numbers: string[]) => '\n## Functional\n\n' + numbers.map(n => `- FR-${n}: The system MUST do ${n}.`).join('\n') + '\n';
const task = (...notes: string[]) => '# Tasks\n\n- [ ] 1. Do it\n' + notes.map(n => `  - _Requirements: ${n}_\n`).join('');

async function read(requirements: string, tasks: string, design?: string) {
  const files = { 'requirements.md': requirements, 'tasks.md': tasks, ...(design === undefined ? {} : { 'design.md': design }) };
  const assessment = await analyze({ name: 'kiro', artifacts: Object.entries(files).map(([name, text]) => classifyArtifact(DIR + name, text)) });
  const of = (id: string) => assessment.practices.find(p => p.id === id)!;
  const summary = (id: string) => {
    const p = of(id);
    return [p.status, p.reasonCode.replace('reason.', ''), p.reasonParams?.ids].filter(Boolean).join(' ');
  };
  return { c13: summary('C1.3'), c23: summary('C2.3'), of };
}
const SUPPORTED = 'supported check-satisfied';
const unresolved = (ids: string) => `partial unresolved-kiro-references ${ids}`;

test('R4: the bare end of an ID range is an ID of that range, also when the range does not expand', async () => {
  const requirements = two + fr('001', '003');
  for (const [part, shown] of [['FR-001..300', 'FR-001..300'], ['FR-003–999', 'FR-003–999']]) {
    const got = await read(requirements, task(`1.1, 1.2, FR-003, ${part}`));
    assert.equal(got.c13, unresolved(shown), part);
    assert.equal(got.c23, unresolved(shown), part);
  }
  assert.equal((await read(requirements, task('1.1, 1.2, FR-003..001'))).c13, SUPPORTED);
});

test('R4: only spaces may follow the closing underscore', async () => {
  for (const end of ['\t', '\u00a0']) {
    const got = await read(two, `# Tasks\n\n- [ ] 1. Do it\n  - _Requirements: 1.1, 1.2_${end}\n`);
    assert.equal(got.c13, 'missing no-evidence', JSON.stringify(end));
  }
  assert.equal((await read(two, '# Tasks\n\n- [ ] 1. Do it\n  - _Requirements: 1.1, 1.2_  \n')).c13, SUPPORTED);
});

test('R2: a numbered item held by an outer criteria heading is not outside every criteria heading', async () => {
  const got = await read('# Acceptance Criteria\n\n## Requirement 1\n\n1. a\n- FR-001: x MUST y\n', task('FR-001'));
  assert.equal(got.c13, 'partial unread-kiro-criteria Acceptance Criteria');
});

test('R2: the number of a requirement heading follows spaces, not a tab', async () => {
  const got = await read('# R\n\n## Requirement\t1\n\n### Acceptance Criteria\n\n1. a\n', task('1.1'));
  assert.equal(got.c13, 'missing unresolved-kiro-references 1.1');
});

test('R4: a part that is neither only IDs nor a range is unresolved and cites nothing', async () => {
  for (const part of ['SPEC-2/RF-9 FR-002', 'RF-001-FR-003']) {
    const got = await read(two + fr('001', '002', '003') + '- RF-001: El sistema DEBE x.\n', task(part));
    // What B367 reads on the line stays a hit; the reason names the part.
    assert.equal(got.of('C1.3').reasonCode, 'reason.unresolved-kiro-references', part);
  }
});

test('R4: a hyphen between two IDs of one family is a range, and between an ID and another is neither', async () => {
  const requirements = two + fr('001', '002', '003');
  assert.equal((await read(requirements, task('1.1, 1.2, FR-001-FR-003'))).c13, SUPPORTED);
  const part = 'RF-001-FR-002..003';
  assert.equal((await read(requirements, task(`1.1, 1.2, ${part}`))).c13, unresolved(part));
  // `SC-001` is the namespace of an ID of another specification there, as B367 reads it.
  assert.equal((await read(two, task('1.1, 1.2, SC-001-FR-002'))).c13, SUPPORTED);
});

test('R2: the text of an empty item starts one column after its marker and a space', async () => {
  const got = await read(two + '\n### Notes\n\n-\n 1. x\n', task('1.1, 1.2'));
  assert.equal(got.c13, 'partial unread-kiro-criteria Requirement 1');
});

test('R5: a list item is indented with spaces and tabs, not with a no-break space', async () => {
  const chain = await read(two, '# Tasks\n\n- [ ] 1. Do it\n\u00a0- plain\n   - _Requirements: 1.1, 1.2_\n');
  assert.equal(chain.c13, SUPPORTED);
  // The same in requirements.md: the line is no list item, so no criterion.
  assert.equal((await read(criteria(1) + '\u00a02. b\n', task('1.1'))).c13, SUPPORTED);
});

test('R4: an unresolved mixed part takes nothing from the budget of the recognized ranges of its line', async () => {
  // FR-100 is not defined: the second range names it only when it is expanded.
  const numbers = Array.from({ length: 150 }, (_, i) => String(i + 1).padStart(3, '0')).filter(n => n !== '100');
  const got = await read(fr(...numbers), task('FR-001..FR-150 and more, FR-001..FR-150'));
  assert.equal(got.c13, unresolved('FR-001..FR-150 and more, FR-001..FR-150'));
});

test('R4: a part with IDs of another specification and of the feature cites nothing and takes nothing from the budget', async () => {
  assert.equal((await read(two + fr('002'), task('OTHER-FR-900 FR-002'))).of('C1.3').reasonCode, 'reason.unresolved-kiro-references');
  const numbers = Array.from({ length: 150 }, (_, i) => String(i + 1).padStart(3, '0')).filter(n => n !== '100');
  const got = await read(fr(...numbers), task('SPEC-2/FR-001..150, FR-001..FR-150'));
  assert.equal(got.c13, unresolved('SPEC-2?FR-001..150, FR-001..FR-150'));
});

test('R4: the expanded recognized ranges of a line share one budget', async () => {
  const numbers = Array.from({ length: 150 }, (_, i) => String(i + 1).padStart(3, '0')).filter(n => n !== '100');
  // After 99 IDs, the second range is over the budget and names its ends only, so FR-100 is not asked for.
  const got = await read(fr(...numbers), task('FR-001..FR-099, FR-001..FR-150'));
  assert.doesNotMatch(got.c13, /unresolved/);
});

test('two native ranges with the same start each cite their criteria', async () => {
  assert.equal((await read(criteria(1, 2, 3), task('1.1-1.2', '1.1-1.3'))).c13, SUPPORTED);
});

test('the native and the recognized ranges of a line have their own budgets', async () => {
  const numbers = Array.from({ length: 150 }, (_, i) => String(i + 1).padStart(3, '0'));
  const requirements = criteria(...Array.from({ length: 150 }, (_, i) => i + 1)) + fr(...numbers);
  assert.equal((await read(requirements, task('1.1-1.150, FR-001..FR-150'))).c13, SUPPORTED);
  assert.equal((await read(requirements, task('FR-001..FR-150, 1.1-1.150'))).c13, SUPPORTED);
});

test('R4: spaces or tabs join the ends of a native range', async () => {
  for (const part of ['1.1\t-\t1.2', '1.1\tto\t1.2', '1.1 to 1.2']) assert.equal((await read(two, task(part))).c13, SUPPORTED, JSON.stringify(part));
});

test('R2: a decomposed accent reads as the accented heading', async () => {
  const got = await read('# R\n\n## Requisito 1\n\n### Criterios de aceptación\n\n1. a\n'.normalize('NFD'), task('1.1'));
  assert.equal(got.c13, SUPPORTED);
});

test('R5: a plain bullet beside a checkbox at its indentation takes the annotation below it from the checkbox', async () => {
  const got = await read(two, '# Tasks\n\n- [ ] 1. Do it\n- note\n  - _Requirements: 1.1, 1.2_\n');
  assert.equal(got.c13, 'missing unresolved-kiro-references 1.1, 1.2');
});

test('R2: an empty numbered item is no criterion and leaves its requirement unread', async () => {
  const got = await read(criteria(1) + '2.\n', task('1.1'));
  assert.equal(got.c13, 'partial unread-kiro-criteria Requirement 1');
});

test('R4: a success criterion in lower case is ignored as SC-001 is', async () => {
  assert.equal((await read(two, task('1.1, 1.2, sc-001'))).c13, SUPPORTED);
});

test('R9: uncited criteria are listed in numeric order whatever the order of the file', async () => {
  const got = await read(criteria(10, 1, 2, 3), task('1.3'));
  assert.equal(got.c13, 'partial uncited-kiro-criteria 1.1, 1.2, 1.10');
});

test('R6: a native citation is no evidence of I2.3, with a design.md too', async () => {
  const got = await read(two + fr('001'), task('1.1, 1.2, FR-001'), '# Design\n\nServes FR-001.\n');
  assert.equal(got.c13, SUPPORTED);
  assert.deepEqual(got.of('I2.3').evidence.map(e => e.path), [DIR + 'design.md']);
  const native = await read(two, task('1.1, 1.2'), '# Design\n\nThe design.\n');
  assert.equal(native.of('I2.3').status, 'missing');
});

test('R5: an annotation behind no-break spaces is wrapped text of the item above', async () => {
  for (const lines of ['\u00a0\u00a0_Requirements: 1.1, 1.2_', '\u00a0\u00a0- _Requirements: 1.1, 1.2_', '\u00a0\u00a0- do a\n\u00a0\u00a0- _Requirements: 1.1, 1.2_']) {
    const got = await read(two, `# Tasks\n\n- [ ] 1. Do it\n${lines}\n`);
    assert.deepEqual([got.c13, got.c23], [SUPPORTED, SUPPORTED], JSON.stringify(lines));
  }
});

test('R5: after a blank line, a rule, a heading or a fence there is nothing to wrap onto', async () => {
  for (const above of ['', '---', '## Phase 2', '```\nx\n```']) {
    for (const lead of ['\u00a0\u00a0', '\u00a0\u00a0- ']) {
      const got = await read(two, `# Tasks\n\n- [ ] 1. Do it\n${above}\n${lead}_Requirements: 1.1, 1.2_\n`);
      assert.equal(got.c13, 'missing unresolved-kiro-references 1.1, 1.2', JSON.stringify([above, lead]));
    }
  }
  // The bullet there is a line of text of its own, so it ends the chain.
  for (const above of ['', '---']) {
    const got = await read(two, `# Tasks\n\n- [ ] 1. Do it\n${above}\n\u00a0- plain\n  - _Requirements: 1.1, 1.2_\n`);
    assert.equal(got.c13, 'missing unresolved-kiro-references 1.1, 1.2', above);
  }
  // Nor onto a quote, so the bullet after it ends the chain.
  const quoted = await read(two, '# Tasks\n\n- [ ] 1. Do it\n  > said\n\u00a0- plain\n  - _Requirements: 1.1, 1.2_\n');
  assert.equal(quoted.c13, 'missing unresolved-kiro-references 1.1, 1.2');
});

test('R5: a wrapped annotation belongs to the item it is wrapped under, and nothing wraps onto a fence', async () => {
  const plan = (between: string) => `# Tasks\n\n- [ ] 1. Do it\n  - _Requirements: 1.1_\n  - [ ] 1.1 Sub\n${between}\u00a0- _Requirements: 1.2_\n`;
  assert.equal((await read(two, plan(''))).c23, SUPPORTED);
  assert.match((await read(two, plan('```\nx\n```\n'))).c23, /^partial /);
});

test('R4: a repeated part is read again when the budget left differs, and charges it every time', async () => {
  const numbers = Array.from({ length: 150 }, (_, i) => String(i + 1).padStart(3, '0')).filter(n => n !== '100');
  const notes = async (...lines: string[]) => (await read(fr(...numbers), task(...lines))).c13;
  assert.equal(await notes('FR-001..FR-099, FR-001..FR-150', 'FR-001..FR-150'), unresolved('FR-001..FR-150'));
  assert.doesNotMatch(await notes('FR-001..FR-099', 'FR-001..FR-099, FR-001..FR-150'), /unresolved/);
});

test('R2: the text column of an empty item follows its trailing spaces', async () => {
  assert.equal((await read(two + '\n### Notes\n\n-   \n  1. x\n', task('1.1, 1.2'))).c13, 'partial unread-kiro-criteria Requirement 1');
  assert.equal((await read(two + '\n### Notes\n\n-   \n    1. x\n', task('1.1, 1.2'))).c13, SUPPORTED);
});

test('R4: an ID of another specification has no ranges; alone it is ignored', async () => {
  assert.equal((await read(two, task('1.1, 1.2, SPEC-2/FR-004'))).c13, SUPPORTED);
  for (const part of ['SPEC-2/FR-004..005', 'SPEC-2/FR-004..300', 'SPEC-2/FR-004-FR-005', 'OTHER-FR-001..003']) {
    assert.match((await read(two, task(`1.1, 1.2, ${part}`))).c13, /unresolved-kiro-references /, part);
  }
});

test('R4: a qualified range is unresolved, also when all its IDs are of the feature', async () => {
  const requirements = two + fr('001', '002', '003');
  for (const part of ['SPEC-2/FR-001..FR-003', 'SPEC-2/FR-001..003', 'SPEC-2 FR-001-FR-003']) {
    const got = await read(requirements, task(`1.1, 1.2, ${part}`));
    assert.match(got.c13, /unresolved-kiro-references /, part);
    assert.match(got.c23, /^partial unresolved-kiro-references /, part);
  }
  assert.equal((await read(requirements, task('1.1, 1.2, FR-001..003'))).c13, SUPPORTED);
});

test('R4: a part repeated in two features is read in each', () => {
  // Through `analyze`, several features give `reason.select-one-feature`, so the pass is called directly.
  const lines = ['a', 'b'].flatMap(featureId => ['- [ ] 1. Do it', '  - _Requirements: FR-001_'].map(text =>
    ({ text, artifact: { path: `${featureId}/tasks.md`, featureId, framework: 'kiro' }, heading: false, fenced: false, continuation: false, unit: {} })));
  const trace = kiroTrace(lines, new Map(), (featureId, _prefix, id) => ({ id, resolved: featureId === 'a', external: false }), rangePattern('FR-', 'i', 'A-Za-z0-9_-'));
  assert.deepEqual(trace.unresolved, ['FR-001']);
  assert.deepEqual([...trace.reached], ['a:FR-001']);
});

test('R2: a definition on a heading gives its requirement something read', async () => {
  const got = await read(two + '\n## Requirement 2\n\n### FR-001: The system MUST x\n', task('1.1, 1.2, FR-001'));
  assert.equal(got.c13, SUPPORTED);
});

test('R2: a heading starts the text columns anew', async () => {
  const got = await read(two + '\n### Notes\n\n- n\n\n### More\n\n  1. x\n', task('1.1, 1.2'));
  assert.equal(got.c13, 'partial unread-kiro-criteria Requirement 1');
});

test('R2: a definition as a numbered item outside the criteria leaves its requirement read', async () => {
  const got = await read(two + '\n### Notes\n\n1. FR-001: The system MUST x\n', task('1.1, 1.2, FR-001'));
  assert.equal(got.c13, SUPPORTED);
});

test('R3: a number shared by a definition and a plain criterion is a native unit that nothing reaches', async () => {
  const requirements = criteria(2) + '1. FR-001: The system MUST x\n1. plain\n';
  assert.equal((await read(requirements, task('1.2, FR-001'))).c13, 'partial uncited-kiro-criteria 1.1');
  assert.equal((await read(requirements, task('1.1, 1.2, FR-001'))).c13, unresolved('1.1'));
});

test('R4: ranges may use up the budget of a line exactly', async () => {
  const native = criteria(...Array.from({ length: 200 }, (_, i) => i + 1));
  assert.equal((await read(native, task('1.1-1.150, 1.151-1.200'))).c13, SUPPORTED);
  assert.equal((await read(native, task('1.1-1.150, 1.150-1.200'))).c13, unresolved('1.150-1.200'));
  const numbers = Array.from({ length: 200 }, (_, i) => String(i + 1).padStart(3, '0'));
  assert.equal((await read(fr(...numbers), task('FR-001..FR-150, FR-151..FR-200'))).c13, SUPPORTED);
});
