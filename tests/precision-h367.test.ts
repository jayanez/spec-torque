import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze, classifyArtifact, ENGINE_VERSION } from '../src/core.js';
import type { Assessment, Evidence, MessageParams, Status } from '../src/core.js';
import { render } from '../src/core/i18n.js';
import { predictedTenths } from '../scripts/precision/h172-judge.js';
import { snapshot } from '../scripts/precision/sources.js';
import { annotationBody, annotationsIn, check, gate4Failures, gate4Run, judgeH367, readAnnotation, readKiro, readRequirements, requirementNumber, unread as unreadHeading } from '../scripts/precision/h367-judge.js';

// H367 (#367): in a feature under `.kiro/specs/`, C1.3 and C2.3 read the numbered acceptance criteria of `requirements.md` and the
// `_Requirements: …_` annotations of `tasks.md` (docs/precision-h367.md). Frozen before the candidate. Every expectation is derived by hand
// from R1–R10 and amendments A1 and A2. Every twin also pins what B367 (230667b8, engine 0.1.40) says; that pin runs with SPECTORQUE_H367_BASELINE=1 on a B367
// engine. The candidate expectations run from engine 0.1.41, or with SPECTORQUE_H367_TESTS=1.
type Lang = 'en' | 'es';
type Kind = 'unresolved' | 'uncited' | 'unread';
type Reason = 'check-satisfied' | 'signals-found' | 'no-evidence' | 'select-one-feature' | readonly ['missing-roles', role: 'spec' | 'tasks'] | readonly [Kind, count: number, ids: string] | readonly [Older, count: number, ids: string];
type Older = 'unrecognized-requirements' | 'uncited-success-criteria';
type Reading = readonly [Status, Reason];
interface Expected { c13: Reading; c23: Reading; hits: number[] }
interface Twin { id: string; lang: Lang; files: Record<string, string>; want: Expected; was: Expected }

// The three new texts, as R9 writes them, except `unresolved`: after gate 4 the owner corrected its wording (docs/precision-decisions.md,
// H367). The judge stays frozen, so what it is given carries the text R9 froze (`FROZEN_UNRESOLVED`).
const TEXT: Record<Kind, [code: string, text: (count: number, ids: string) => string]> = {
  unresolved: ['reason.unresolved-kiro-references', (count, ids) => `Kiro requirement references that SpecTorque could not match to a single criterion or to a task: ${count} (up to five shown: ${ids}). Check that they exist, and write each number in full, for example 1.2, 1.3.`],
  uncited: ['reason.uncited-kiro-criteria', (count, ids) => `Acceptance criteria that no task cites: ${count} (up to five shown: ${ids}). Cite them in the tasks that implement them.`],
  unread: ['reason.unread-kiro-criteria', (count, ids) => `Requirements whose acceptance criteria could not be read in full: ${count} (up to five shown: ${ids}). Number them under one Acceptance Criteria heading.`],
};

const FROZEN_UNRESOLVED = (count: number, ids: string) => `Kiro requirement references that resolve to no single criterion, or belong to no task: ${count} (up to five shown: ${ids}). Correct them in tasks.md.`;

const words = {
  en: { req: 'Requirement', ac: 'Acceptance Criteria', story: '**User Story:** As a user, I want a summary.', c: (i: number) => `WHEN case ${i} happens THEN the system SHALL handle it.`, label: '_Requirements:', task: 'Do the work', id: 'FR', must: 'The system MUST show the summary.', all: 'All', and: 'and', to: 'to', note: 'Notes', reqs: 'Requirements', one: 'Acceptance Criterion', plain: 'Acceptance Criteria' },
  es: { req: 'Requisito', ac: 'Criterios de aceptación', story: '**Historia de usuario:** Como usuario quiero un resumen.', c: (i: number) => `CUANDO ocurre el caso ${i} EL sistema DEBE atenderlo.`, label: '_Requisitos:', task: 'Hacer el trabajo', id: 'RF', must: 'El sistema DEBE mostrar el resumen.', all: 'Todos', and: 'y', to: 'a', note: 'Notas', reqs: 'Requisitos', one: 'Criterio de aceptacion', plain: 'Criterios de aceptacion' },
} as const;
const dir = '.kiro/specs/summary/';
const doc = (title: string, lines: string[]) => [title, '', ...lines, ''].join('\n');
/** `n` numbered criteria, or these item lines. */
const items = (l: Lang, of: number | string[]) => typeof of === 'number' ? Array.from({ length: of }, (_, i) => `${i + 1}. ${words[l].c(i + 1)}`) : of;
/** One requirement: its heading, a user story, the criteria heading and its items. */
const requirement = (l: Lang, n: number, of: number | string[] = 2) => [`### ${words[l].req} ${n}`, '', words[l].story, '', `#### ${words[l].ac}`, '', ...items(l, of), ''];
const own = (l: Lang, number: number, id = 1) => `${number}. ${words[l].id}-00${id}: ${words[l].must}`;
const listed = (l: Lang) => ['## Glossary', '', `- ${words[l].id}-001: ${words[l].must}`, ''];
/** An unrecognized requirement ID (H366). */
const unlisted = (l: Lang) => ['## Glossary', '', `- PERF-1: ${words[l].must}`, ''];
/** The annotation of these parts, as a sub-bullet of a task. */
const note = (l: Lang, parts: string, indent = '  ') => `${indent}- ${words[l].label} ${parts}_`;
/** A checkbox item; `mark` is what stands in its brackets and after them. */
const item = (l: Lang, n: string, mark = '[ ]', indent = '') => `${indent}- ${mark} ${n}. ${words[l].task}`;
const cites = (l: Lang, parts: string) => [item(l, '1'), note(l, parts)];
/** A feature: the lines of requirements.md and of tasks.md. The first line of `tasks` is line 3 of its file. */
const files = (spec: string[], tasks: string[], at = dir): Record<string, string> => ({ [at + 'requirements.md']: doc('# Requirements Document', spec), [at + 'tasks.md']: doc('# Implementation Plan', tasks) });
const basic = (l: Lang, parts: string) => files(requirement(l, 1), cites(l, parts));
/** Requirement 1, cited in full, and after it a criteria heading under this heading with one uncited item. */
const beside = (l: Lang, heading: string) => files([...requirement(l, 1), heading, '', `#### ${words[l].ac}`, '', ...items(l, 1)], cites(l, '1.1, 1.2'));

const met: Reading = ['supported', 'check-satisfied'], signals: Reading = ['partial', 'signals-found'], none: Reading = ['missing', 'no-evidence'];
const listing = (status: Status, kind: Kind | Older, ids: string[]): Reading => [status, [kind, ids.length, ids.slice(0, 5).join(', ')] as Reason];
const unresolved = (...parts: string[]) => listing('partial', 'unresolved', parts);
const lost = (...parts: string[]) => listing('missing', 'unresolved', parts);
const uncited = (...ids: string[]) => listing('partial', 'uncited', ids);
const unread = (...names: string[]) => listing('partial', 'unread', names);
const unknown = (role: 'spec' | 'tasks'): Reading => ['unknown', ['missing-roles', role]];
const select: Reading = ['unknown', 'select-one-feature'];
const at = (c13: Reading, c23: Reading, ...hits: number[]): Expected => ({ c13, c23, hits });
/** Nothing read on either side. */
const nothing = at(none, none);
const supported = (...hits: number[]) => at(met, met, ...hits);

// [construct, files, expected on the candidate, on B367]
type PerLang<T> = T | ((l: Lang) => T);
type Construct = [string, (l: Lang) => Record<string, string>, PerLang<Expected>, PerLang<Expected>?];
const range = (l: Lang, join: string) => files(requirement(l, 1, 3), cites(l, `1.1${join}1.3`));
const constructs: Construct[] = [
  // The example of #367, with a range and with a list.
  ['example-range', l => basic(l, '1.1–1.2'), supported(4)],
  ['example-list', l => basic(l, '1.1, 1.2'), supported(4)],
  ['one-uncited', l => files(requirement(l, 1), [...cites(l, '1.1'), item(l, '2'), note(l, '1.1')]), at(uncited('1.2'), met, 4, 6)],
  ['task-cites-nothing', l => files(requirement(l, 1), [...cites(l, '1.1, 1.2'), item(l, '2')]), at(met, signals, 4)],
  // Ten criteria, six of them uncited: numeric order puts 1.10 last, so it is the one not shown.
  ['six-uncited', l => files(requirement(l, 1, 10), cites(l, '1.1, 1.3, 1.5, 1.7')), at(uncited('1.2', '1.4', '1.6', '1.8', '1.9', '1.10'), met, 4)],
  ['range-hole', l => files(requirement(l, 1, items(l, 4).filter((_, i) => i !== 2)), cites(l, '1.1..1.4')), at(lost('1.1..1.4'), lost('1.1..1.4'))],
  ['range-missing-endpoint', l => basic(l, '1.1-1.3'), at(lost('1.1-1.3'), lost('1.1-1.3'))],
  ['range-reversed', l => basic(l, '1.2-1.1'), at(lost('1.2-1.1'), lost('1.2-1.1'))],
  ['range-across', l => files([...requirement(l, 1), ...requirement(l, 2)], cites(l, '1.1-2.2')), at(lost('1.1-2.2'), lost('1.1-2.2'))],
  ['join-en-dash', l => range(l, '–'), supported(4)],
  ['join-hyphen', l => range(l, '-'), supported(4)],
  ['join-dots', l => range(l, '..'), supported(4)],
  ['join-spaced-dash', l => range(l, ' – '), supported(4)],
  ['join-spaced-hyphen', l => range(l, ' - '), supported(4)],
  ['join-spaced-dots', l => range(l, ' .. '), supported(4)],
  ['join-word', l => range(l, ` ${words[l].to} `), supported(4)],
  ['join-word-upper', l => range(l, ` ${words[l].to.toUpperCase()} `), supported(4)],
  ['repeated-number', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `1. ${words[l].c(2)}`, `2. ${words[l].c(3)}`]), cites(l, '1.1, 1.2')), at(unresolved('1.1'), unresolved('1.1'), 4)],
  ['whole-requirement', l => files([...requirement(l, 1), ...requirement(l, 2)], cites(l, '1.1, 1.2, 2')), at(unresolved('2'), unresolved('2'), 4)],
  ['all', l => basic(l, words[l].all), l => at(lost(words[l].all), lost(words[l].all))],
  ['worded-pair', l => basic(l, `1.1 ${words[l].and} 1.2`), l => at(lost(`1.1 ${words[l].and} 1.2`), lost(`1.1 ${words[l].and} 1.2`))],
  ['unresolved-beside-complete', l => basic(l, '1.1, 1.2, 1.9'), at(unresolved('1.9'), unresolved('1.9'), 4)],
  // Nested tasks: the parent, a child and a sibling get nothing.
  ['nested-child', l => files(requirement(l, 1), [item(l, '1'), item(l, '1.1', '[ ]', '  '), note(l, '1.1, 1.2', '    '), item(l, '1.2', '[ ]', '  ')]), at(met, signals, 5)],
  ['nested-parent', l => files(requirement(l, 1), [...cites(l, '1.1, 1.2'), item(l, '1.1', '[ ]', '  ')]), at(met, signals, 4)],
  ['plain-bullet', l => files(requirement(l, 1), [item(l, '1'), `  - ${words[l].note}`, note(l, '1.1, 1.2', '    ')]), supported(5)],
  ['no-task', l => files(requirement(l, 1), [`- ${words[l].note}`, note(l, '1.1, 1.2')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  ['no-task-beside-task', l => files(requirement(l, 1), [`- ${words[l].note}`, note(l, '1.1, 1.2'), ...cites(l, '1.1, 1.2')]), at(unresolved('1.1', '1.2'), unresolved('1.1', '1.2'), 6)],
  ['after-heading', l => files(requirement(l, 1), [item(l, '1'), `## ${words[l].note}`, note(l, '1.1, 1.2')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  ['after-prose', l => files(requirement(l, 1), [item(l, '1'), '', `${words[l].note}.`, note(l, '1.1, 1.2')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  // `[-]`, `[~]` and `[ ]*` cite, and are no tasks.
  ['in-progress-item', l => files(requirement(l, 1), [item(l, '1', '[-]'), note(l, '1.1, 1.2')]), at(met, signals, 4)],
  ['queued-item', l => files(requirement(l, 1), [item(l, '1', '[~]'), note(l, '1.1, 1.2')]), at(met, signals, 4)],
  ['optional-item', l => files(requirement(l, 1), [item(l, '1', '[ ]*'), note(l, '1.1, 1.2')]), at(met, signals, 4)],
  ['optional-uncited', l => files(requirement(l, 1), [...cites(l, '1.1, 1.2'), item(l, '2', '[ ]*')]), supported(4)],
  // A criterion with its own ID: two names, one unit.
  ['own-id-by-number', l => files(requirement(l, 1, [own(l, 1), `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['own-id-not-last', l => files(requirement(l, 1, [own(l, 1), `2. ${words[l].c(2)}`]), cites(l, `${words[l].id}-001, 1.2`)), supported(4), at(met, signals, 4)],
  ['own-id-last', l => files(requirement(l, 1, [own(l, 1), `2. ${words[l].c(2)}`]), cites(l, `1.2, ${words[l].id}-001`)), supported(4)],
  ['own-id-sub-bullet-annotation', l => files(requirement(l, 1, [own(l, 1), `2. ${words[l].c(2)}`]), [item(l, '1'), `  - ${words[l].note}`, note(l, `1.2, ${words[l].id}-001`, '    ')]), supported(5)],
  // The ID on a sub-bullet of a criterion is a requirement of its own.
  ['id-on-sub-bullet', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `   - ${words[l].id}-001: ${words[l].must}`, `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), at(signals, met, 4)],
  ['own-id-beside-sc', l => files(requirement(l, 1, [own(l, 1), `2. ${words[l].c(2)}`]), cites(l, `${words[l].id}-001, SC-001, 1.2`)), supported(4), at(met, signals, 4)],
  ['listed-cited-native-uncited', l => files([...listed(l), ...requirement(l, 1)], [`${item(l, '1')} (${words[l].id}-001)`]), at(uncited('1.1', '1.2'), met, 3), supported(3)],
  ['mixed-parts-id-last', l => files([...listed(l), ...requirement(l, 1)], cites(l, `1.1, 1.2, ${words[l].id}-001`)), supported(4)],
  ['mixed-parts-id-first', l => files([...listed(l), ...requirement(l, 1)], cites(l, `${words[l].id}-001, 1.1, 1.2`)), supported(4), at(met, signals, 4)],
  ['wrapped-criterion', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `   ${words[l].must}`, `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['crlf', l => Object.fromEntries(Object.entries(basic(l, '1.1-1.2')).map(([path, text]) => [path, text.replaceAll('\n', '\r\n')])), supported(4)],
  ['wrapped-annotation-nested', l => files(requirement(l, 1), [item(l, '1'), item(l, '1.1', '[ ]', '  '), `    ${words[l].label} 1.1, 1.2_`]), at(met, signals, 5)],
  ['unindented-wrapped-annotation', l => files(requirement(l, 1), [item(l, '1'), item(l, '1.1', '[ ]', '  '), `${words[l].label} 1.1, 1.2_`]), at(met, signals, 5)],
  ['chain-through-fence', l => files(requirement(l, 1), [item(l, '1'), words[l].note, '  ```', 'code', '  ```', note(l, '1.1, 1.2')]), supported(8)],
  // `1.` throughout.
  ['all-ones', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `1. ${words[l].c(2)}`]), cites(l, '1.1')), at(lost('1.1'), lost('1.1'))],
  ['all-ones-uncited', l => files([...requirement(l, 1, [`1. ${words[l].c(1)}`, `1. ${words[l].c(2)}`]), ...requirement(l, 2)], cites(l, '2.1, 2.2')), at(uncited('1.1'), met, 4)],
  ['all-ones-own-ids', l => files(requirement(l, 1, [own(l, 1), own(l, 1, 2)]), cites(l, `${words[l].id}-001, ${words[l].id}-002`)), supported(4), at(signals, signals, 4)],
  ['all-ones-own-ids-by-number', l => files(requirement(l, 1, [own(l, 1), own(l, 1, 2)]), cites(l, '1.1')), at(lost('1.1'), lost('1.1'))],
  ['one-id-two-criteria-one-cited', l => files(requirement(l, 1, [own(l, 1), own(l, 2)]), cites(l, '1.1')), at(signals, met, 4)],
  ['one-id-two-criteria-both-cited', l => files(requirement(l, 1, [own(l, 1), own(l, 2)]), cites(l, '1.1, 1.2')), supported(4)],
  // The outer heading holds the criteria only through the inner one.
  ['nested-requirements', l => files([`## ${words[l].req} 1`, '', ...requirement(l, 2)], cites(l, '2.1, 2.2')), at(unread('Requirement 1'), met, 4)],
  ['two-headings-repeated', l => files([...requirement(l, 1), ...requirement(l, 1, 1)], cites(l, '1.1, 1.2')), at(unresolved('1.1'), unresolved('1.1'), 4)],
  ['two-headings-distinct', l => files([...requirement(l, 1, 1), ...requirement(l, 1, [`2. ${words[l].c(2)}`])], cites(l, '1.1, 1.2')), supported(4)],
  // Criteria that are not read.
  ['bulleted-uncited', l => files([...requirement(l, 1), ...requirement(l, 2, [`- ${words[l].c(1)}`, `- ${words[l].c(2)}`])], cites(l, '1.1, 1.2')), at(unread('Requirement 2'), met, 4)],
  ['bulleted-cited', l => files([...requirement(l, 1), ...requirement(l, 2, [`- ${words[l].c(1)}`])], cites(l, '1.1, 1.2, 2.1')), at(unresolved('2.1'), unresolved('2.1'), 4)],
  ['subheading-uncited', l => files([...requirement(l, 1), ...requirement(l, 2, [`##### ${words[l].note}`, `1. ${words[l].c(1)}`])], cites(l, '1.1, 1.2')), at(unread('Requirement 2'), met, 4)],
  ['subheading-cited', l => files([...requirement(l, 1), ...requirement(l, 2, [`##### ${words[l].note}`, `1. ${words[l].c(1)}`])], cites(l, '1.1, 1.2, 2.1')), at(unresolved('2.1'), unresolved('2.1'), 4)],
  ['empty-requirement-uncited', l => files([...requirement(l, 1), `### ${words[l].req} 2`, '', words[l].story], cites(l, '1.1, 1.2')), at(unread('Requirement 2'), met, 4)],
  ['empty-requirement-cited', l => files([...requirement(l, 1), `### ${words[l].req} 2`, '', words[l].story], cites(l, '1.1, 1.2, 2.1')), at(unresolved('2.1'), unresolved('2.1'), 4)],
  // Two annotations on one line: the text holds other underscores.
  ['two-on-one-line', l => files(requirement(l, 1), [item(l, '1'), `${note(l, '1.1')} ${words[l].label} 1.2_`]), nothing],
  // A range that would take the line over 200 criteria; one that does not resolve takes nothing from the 200.
  ['range-over-budget', l => files(requirement(l, 1, 150), cites(l, '1.1-1.150, 1.1-1.60')), at(unresolved('1.1-1.60'), unresolved('1.1-1.60'), 4)],
  ['range-budget-unspent', l => files(requirement(l, 1, 150), cites(l, '1.1-1.151, 1.1-1.150, 1.1-1.50')), at(unresolved('1.1-1.151'), unresolved('1.1-1.151'), 4)],
  ['fenced-criteria-cited', l => files([...requirement(l, 1, ['```', `1. ${words[l].c(1)}`, '```']), ...requirement(l, 2)], cites(l, '1.1, 2.1, 2.2')), at(unresolved('1.1'), unresolved('1.1'), 4)],
  ['other-feature-same-numbers', l => ({ ...basic(l, '1.1, 1.2'), ...files(requirement(l, 1), cites(l, '1.1'), '.kiro/specs/other/') }), at(select, select), at(select, select)],
  ['tasks-only-feature-beside', l => ({ ...basic(l, '1.1, 1.2'), '.kiro/specs/other/tasks.md': doc('# Implementation Plan', cites(l, '1.1')) }), at(unresolved('1.1'), unresolved('1.1'), 4)],
  ['tasks-only-feature-alone-cites', l => ({ ...files(requirement(l, 1), [item(l, '1')]), '.kiro/specs/other/tasks.md': doc('# Implementation Plan', cites(l, '1.1')) }), at(lost('1.1'), lost('1.1'))],
  ['missing-with-unrecognized', l => files([...listed(l).map(x => x.replace(`${words[l].id}-001`, 'PERF-1')), ...requirement(l, 1)], cites(l, '1.9')), at(lost('1.9'), lost('1.9'))],
  // Only letters, digits, spaces and `.-–_` are shown, and at most 40 code points.
  ['markup-and-long', l => basic(l, `1.1, 1.2, **1.1**, ${'abcdefghij'.repeat(5)}`), at(listing('partial', 'unresolved', ['??1.1??', 'abcdefghij'.repeat(4)]), listing('partial', 'unresolved', ['??1.1??', 'abcdefghij'.repeat(4)]), 4)],
  // ---- Amendment A1 ----
  // A criteria heading that no requirement heading holds, named by the heading above it, is unread.
  ['orphan-numbered-heading', l => beside(l, '### 2. Export'), at(unread('2. Export'), met, 4)],
  ['orphan-bold-heading', l => beside(l, `### **${words[l].req} 2: Export**`), l => at(unread(`??${words[l].req} 2? Export??`), met, 4)],
  ['orphan-dotted-heading', l => beside(l, `### ${words[l].req} 1.1: Export`), l => at(unread(`${words[l].req} 1.1? Export`), met, 4)],
  ['orphan-same-level', l => files([...requirement(l, 2), `## ${words[l].reqs}`, '', `### ${words[l].req} 1`, '', `### ${words[l].ac}`, '', ...items(l, 2)], cites(l, '2.1, 2.2')), l => at(unread('Requirement 1', words[l].reqs), met, 4)],
  ['orphans-after-numbered', l => files([...requirement(l, 1), '### Zeta', '', `#### ${words[l].ac}`, '', ...items(l, 1), '', '### Alpha', '', `#### ${words[l].ac}`, '', `- ${words[l].note}`, '', `### ${words[l].req} 3`, '', words[l].story], cites(l, '1.1, 1.2')), at(unread('Requirement 3', 'Zeta', 'Alpha'), met, 4)],
  ['orphan-with-definitions', l => files([...requirement(l, 1), '## Export', '', `### ${words[l].ac}`, '', own(l, 1)], cites(l, `1.1, 1.2, ${words[l].id}-001`)), supported(4)],
  // Indentation drift: an item above the least indentation that reaches no earlier item's text column.
  ['drift-one-space', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, ` 2. ${words[l].c(2)}`]), cites(l, '1.1')), at(unread('Requirement 1'), met, 4)],
  ['drift-two-spaces', l => files(requirement(l, 1, [...items(l, 2), `  3. ${words[l].c(3)}`]), cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['drift-bullet', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `  - ${words[l].note}`, `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['nested-ordered', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `   1. ${words[l].note}`, `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['nested-tab', l => files(requirement(l, 1, [`1. ${words[l].c(1)}`, `\t- ${words[l].note}`, `2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['tab-counts-four', l => files(requirement(l, 1, [`    1. ${words[l].c(1)}`, `\t2. ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  // A numbered item of a requirement's section outside every criteria heading.
  ['additional-criteria', l => files([...requirement(l, 1), `#### ${words[l].note}: ${words[l].ac}`, '', `1. ${words[l].c(3)}`], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['numbered-before-criteria', l => files([`### ${words[l].req} 1`, '', `1. ${words[l].c(3)}`, '', `#### ${words[l].ac}`, '', ...items(l, 2)], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['bold-label-with-definition', l => files([...requirement(l, 1), `### ${words[l].req} 2`, '', `- ${words[l].id}-001: ${words[l].must}`, '', `**${words[l].ac}**`, '', ...items(l, 1)], cites(l, `1.1, 1.2, ${words[l].id}-001`)), at(unread('Requirement 2'), met, 4)],
  ['numbered-under-bullet', l => files([...requirement(l, 1), `- ${words[l].note}`, `  1. ${words[l].c(3)}`], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['numbered-definition-outside', l => files([...requirement(l, 1), `#### ${words[l].note}`, '', own(l, 1)], cites(l, `1.1, 1.2, ${words[l].id}-001`)), supported(4)],
  ['prose-bullets-table-outside', l => files([...requirement(l, 1), `#### ${words[l].note}`, '', words[l].story, `- ${words[l].note}`, '', '| a | b |', '|---|---|'], cites(l, '1.1, 1.2')), supported(4)],
  // A recognized ID that does not resolve, in any position.
  ['broken-id-first', l => files([...listed(l), ...requirement(l, 1)], cites(l, `${words[l].id}-999, ${words[l].id}-001, 1.1, 1.2`)), l => at(unresolved(`${words[l].id}-999`), unresolved(`${words[l].id}-999`), 4), at(met, signals, 4)],
  ['broken-id-last', l => files([...listed(l), ...requirement(l, 1)], cites(l, `${words[l].id}-001, 1.1, 1.2, ${words[l].id}-999`)), l => at(unresolved(`${words[l].id}-999`), unresolved(`${words[l].id}-999`), 4), at(met, signals, 4)],
  ['two-ids-one-part', l => files([...listed(l), ...requirement(l, 1)], cites(l, `${words[l].id}-001 SC-001, 1.1, 1.2`)), l => at(unresolved(`${words[l].id}-001 SC-001`), unresolved(`${words[l].id}-001 SC-001`), 4), at(met, signals, 4)],
  // R5: the nearest item, its own indentation and what is no checkbox item.
  ['parent-and-child', l => files(requirement(l, 1), [...cites(l, '1.1'), item(l, '1.1', '[ ]', '  '), note(l, '1.2', '    ')]), supported(4, 6)],
  ['own-indentation', l => files(requirement(l, 1), [item(l, '1'), note(l, '1.1, 1.2', '')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  ['link-item', l => files(requirement(l, 1), ['- [x](http://a)', note(l, '1.1, 1.2')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  ['reference-item', l => files(requirement(l, 1), ['- [1](http://a)', note(l, '1.1, 1.2')]), at(lost('1.1', '1.2'), lost('1.1', '1.2'))],
  ['tab-after-checkbox', l => files(requirement(l, 1), [`- [ ]\t1. ${words[l].task}`, note(l, '1.1, 1.2')]), supported(4)],
  // The other forms of the headings and of the numbers.
  ['requerimiento-singular', l => files([`### Requerimiento 1`, '', `#### ${words[l].one}:`, '', ...items(l, 2)], cites(l, '1.1, 1.2')), supported(4)],
  ['unaccented-upper', l => files([`### ${words[l].req} 1`, '', `#### ${words[l].plain.toUpperCase()}:`, '', ...items(l, 2)], cites(l, '1.1, 1.2')), supported(4)],
  ['closing-parenthesis', l => files(requirement(l, 1, [`1) ${words[l].c(1)}`, `2) ${words[l].c(2)}`]), cites(l, '1.1, 1.2')), supported(4)],
  ['leading-zeros', l => files(requirement(l, 1, [`01. ${words[l].c(1)}`, `02. ${words[l].c(2)}`]), cites(l, '1.01, 01.2')), supported(4)],
  ['leading-zeros-range', l => files(requirement(l, 1), cites(l, '01.01-1.002')), supported(4)],
  // The older blockers and the order of the reasons.
  ['unrecognized-beside-complete', l => files([...unlisted(l), ...requirement(l, 1)], cites(l, '1.1, 1.2')), at(listing('partial', 'unrecognized-requirements', ['PERF-1']), met, 4)],
  ['success-criterion-beside-complete', l => files([...requirement(l, 1), '## Success Criteria', '', `- SC-001: ${words[l].must}`], cites(l, '1.1, 1.2')), at(listing('partial', 'uncited-success-criteria', ['SC-001']), met, 4)],
  ['unread-before-uncited', l => files([...requirement(l, 1), ...requirement(l, 2, [`- ${words[l].c(1)}`])], cites(l, '1.1')), at(unread('Requirement 2'), met, 4)],
  ['unrecognized-before-unresolved', l => files([...unlisted(l), ...requirement(l, 1)], cites(l, '1.1, 1.2, 1.9')), at(listing('partial', 'unrecognized-requirements', ['PERF-1']), unresolved('1.9'), 4)],
  ['repeated-part', l => basic(l, '1.9, 1.1, 1.2, 1.9'), at(unresolved('1.9'), unresolved('1.9'), 4)],
  ['five-hits', l => files(requirement(l, 1), ['1', '2', '3', '4', '5'].flatMap(n => [item(l, n), note(l, '1.1, 1.2')])), supported(4, 6, 8, 10)],
  ['definition-only-requirement', l => files([...requirement(l, 1), `### ${words[l].req} 2`, '', `- ${words[l].id}-001: ${words[l].must}`], cites(l, `1.1, 1.2, ${words[l].id}-001`)), supported(4)],
  // ---- Amendment A2 ----
  // A criterion that an inner heading reads leaves the criteria heading above the requirement as it is; a loose item does not.
  ['criteria-heading-above-requirement', l => files([`## ${words[l].ac}`, '', ...requirement(l, 1)], cites(l, '1.1, 1.2')), supported(4)],
  ['criteria-heading-above-with-loose', l => files([`## ${words[l].ac}`, '', `- ${words[l].note}`, '', ...requirement(l, 1)], cites(l, '1.1, 1.2')), l => at(unread('Requirements Document'), met, 4)],
  // Outside the criteria headings, a number short of the text column of the item above is nested under nothing.
  ['numbered-nested-outside', l => files([...requirement(l, 1), `#### ${words[l].note}`, '', `- ${words[l].note}`, `  1. ${words[l].c(3)}`], cites(l, '1.1, 1.2')), supported(4)],
  ['numbered-short-of-bullet', l => files([...requirement(l, 1), `#### ${words[l].note}`, '', `- ${words[l].note}`, ` 1. ${words[l].c(3)}`], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['numbered-notes', l => files([...requirement(l, 1), `#### ${words[l].note}`, '', `1. ${words[l].note}`], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  // Forms that a wrong reading of the text would miss.
  ['accented-singular', l => files([`### ${words[l].req} 1`, '', '#### Criterio de aceptación', '', ...items(l, 2)], cites(l, '1.1, 1.2')), supported(4)],
  ['closing-marks', l => files([`### ${words[l].req} 1 ###`, '', `#### ${words[l].ac} ####`, '', ...items(l, 2)], cites(l, '1.1, 1.2')), supported(4)],
  ['two-ids-only-part', l => files([...listed(l), ...requirement(l, 1)], cites(l, `${words[l].id}-001 SC-001`)), l => at(unresolved(`${words[l].id}-001 SC-001`), unresolved(`${words[l].id}-001 SC-001`), 4), at(met, signals, 4)],
  ['external-beside', l => basic(l, `1.1, OTHER-${words[l].id}-009, 1.2`), supported(4), l => l === 'en' ? at(signals, signals, 4) : nothing],
  ['chain-through-rule', l => files(requirement(l, 1), [item(l, '1'), '', '---', '', note(l, '1.1, 1.2')]), supported(7)],
  ['unresolved-line-order', l => basic(l, '1.9, 1.1, 1.5, 1.2'), at(unresolved('1.9', '1.5'), unresolved('1.9', '1.5'), 4)],
  ['unread-numeric-order', l => files([...requirement(l, 1), ...requirement(l, 10, [`- ${words[l].c(1)}`]), ...requirement(l, 2, [`- ${words[l].c(1)}`])], cites(l, '1.1, 1.2')), at(unread('Requirement 2', 'Requirement 10'), met, 4)],
  ['trailing-spaces', l => files(requirement(l, 1), [item(l, '1'), `${note(l, '1.1, 1.2')}   `]), supported(4)],
  ['ordered-annotation', l => files(requirement(l, 1), [...cites(l, '1.1'), `  1. ${words[l].label} 1.2_`]), at(uncited('1.2'), met, 4)],
  ['capital-file-name', l => ({ [dir + 'Requirements.md']: doc('# Requirements Document', requirement(l, 1)), [dir + 'tasks.md']: doc('# Implementation Plan', cites(l, '1.1, 1.2')) }), supported(4)],
  ['underscore-name', l => beside(l, '### data_export'), at(unread('data_export'), met, 4)],
  // The items of an inner criteria heading are judged there alone.
  ['inner-sub-bullet', l => files([`## ${words[l].ac}`, '', ...requirement(l, 1, [`1. ${words[l].c(1)}`, `   - ${words[l].note}`, `2. ${words[l].c(2)}`])], cites(l, '1.1, 1.2')), supported(4)],
  ['inner-loose-bullet', l => files([`## ${words[l].ac}`, '', ...requirement(l, 1, [...items(l, 2), `- ${words[l].note}`])], cites(l, '1.1, 1.2')), at(unread('Requirement 1'), met, 4)],
  ['inner-orphan-loose', l => files([`## ${words[l].ac}`, '', `### ${words[l].ac}`, '', `- ${words[l].note}`, '', ...requirement(l, 1)], cites(l, '1.1, 1.2')), l => at(unread(words[l].ac), met, 4)],
  ['below-inner-notes', l => files([`## ${words[l].ac}`, '', ...requirement(l, 1, [...items(l, 2), `##### ${words[l].note}`, `- ${words[l].note}`])], cites(l, '1.1, 1.2')), at(unread('Requirement 1', 'Requirements Document'), met, 4)],
  ['inner-requirement-sub-bullet', l => files([`## ${words[l].req} 1`, '', `### ${words[l].ac}`, '', ...items(l, 2), '', `#### ${words[l].req} 2`, '', `##### ${words[l].ac}`, '', `1. ${words[l].c(1)}`, `   - ${words[l].note}`], cites(l, '1.1, 1.2, 2.1')), supported(4)],
  ['below-notes-two-orphans', l => files([`## ${words[l].ac}`, '', `### ${words[l].ac}`, '', `#### ${words[l].note}`, '', `- ${words[l].note}`, '', ...requirement(l, 1)], cites(l, '1.1, 1.2')), l => at(unread('Requirements Document', words[l].ac), met, 4)],
  // Controls: the same on B367 and on the candidate.
  ['numbers-in-prose', l => files(requirement(l, 1), [`- [ ] 1.1 ${words[l].task} v1.2 (1.1)`, `  - ${words[l].note}: 1.2`]), nothing],
  ['fenced-annotation', l => files(requirement(l, 1), [item(l, '1'), '```', note(l, '1.1, 1.2'), '```']), nothing],
  ['specs-folder', l => files(requirement(l, 1), cites(l, '1.1, 1.2'), 'specs/001-summary/'), nothing],
  ['design-annotation', l => ({ ...files(requirement(l, 1), [item(l, '1')]), [dir + 'design.md']: doc('# Design', cites(l, '1.1, 1.2')) }), nothing],
  ['archived-requirements', l => ({ [dir + 'archive/requirements.md']: doc('# Requirements Document', requirement(l, 1)), [dir + 'tasks.md']: doc('# Implementation Plan', cites(l, '1.1')) }), at(unknown('spec'), unknown('spec')), at(unknown('spec'), unknown('spec'))],
  ['no-tasks', l => ({ [dir + 'requirements.md']: doc('# Requirements Document', requirement(l, 1)) }), at(unknown('tasks'), unknown('tasks')), at(unknown('tasks'), unknown('tasks'))],
];
const twins: Twin[] = constructs.flatMap(([name, make, want, was = nothing]) => (['en', 'es'] as const).map(l => ({
  id: `${name}-${l}`, lang: l, files: make(l), want: typeof want === 'function' ? want(l) : want, was: typeof was === 'function' ? was(l) : was,
})));

const selectionOf = (set: Record<string, string>) => ({ name: 'h367', artifacts: Object.entries(set).map(([path, text]) => classifyArtifact(path, text)) });
const run = (set: Record<string, string>) => analyze(selectionOf(set));
/** The fields of a practice that an expectation gives. */
function practice(twin: Twin, expected: Expected, reading: Reading) {
  const [status, reason] = reading;
  const tasks = twin.files[dir + 'tasks.md'] ?? '';
  const evidence: Evidence[] = status === 'unknown' ? [] : expected.hits.map(line => ({ path: dir + 'tasks.md', line, text: tasks.split(/\r?\n/)[line - 1] }));
  let reasonCode: string, reasonParams: MessageParams = {}, text: string | undefined;
  if (typeof reason === 'string') reasonCode = 'reason.' + reason;
  else if (reason[0] === 'missing-roles') { reasonCode = 'reason.missing-roles'; reasonParams = { roles: [reason[1]] }; }
  else if (reason[0] === 'unrecognized-requirements' || reason[0] === 'uncited-success-criteria') { reasonCode = 'reason.' + reason[0]; reasonParams = { count: reason[1], ids: reason[2] }; }
  else { const [kind, count, ids] = reason; reasonCode = TEXT[kind][0]; reasonParams = { count, ids }; text = TEXT[kind][1](count, ids); }
  return { status, reasonCode, reasonParams, reason: text ?? render('en', reasonCode as 'reason.no-evidence', reasonParams), evidence };
}
const FIELDS = ['status', 'reasonCode', 'reasonParams', 'reason', 'evidence'] as const;
const shownOf = (p: ReturnType<typeof practice> | Assessment['practices'][number]) => Object.fromEntries(FIELDS.map(f => [f, p[f]]));
const both = (twin: Twin, expected: Expected) => ({ c13: shownOf(practice(twin, expected, expected.c13)), c23: shownOf(practice(twin, expected, expected.c23)) });
const observed = (a: Assessment) => ({ c13: shownOf(a.practices.find(p => p.id === 'C1.3')!), c23: shownOf(a.practices.find(p => p.id === 'C2.3')!) });
const mismatches = async (side: 'want' | 'was') => {
  const out: string[] = [];
  for (const twin of twins) {
    const got = observed(await run(twin.files)), want = both(twin, twin[side]);
    if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`${twin.id}: ${JSON.stringify(got)}`);
  }
  return out;
};
const [major, minor, patch] = (ENGINE_VERSION as string).split('.').map(Number);
const landed = major > 0 || minor > 1 || (minor === 1 && patch >= 41);
const onBaseline = (ENGINE_VERSION as string) === '0.1.40';

test('B367 reads every H367 twin as its pin says', { skip: process.env.SPECTORQUE_H367_BASELINE === '1' || onBaseline ? false : 'the B367 pin: set SPECTORQUE_H367_BASELINE=1 on a B367 engine' }, async () => {
  assert.deepEqual(await mismatches('was'), []);
});

test('every H367 twin has the expected C1.3 and C2.3', { skip: !landed && process.env.SPECTORQUE_H367_TESTS !== '1' ? 'the baseline engine fails the target cases by design' : false }, async () => {
  assert.deepEqual(await mismatches('want'), []);
});

// ---- The judge ---------------------------------------------------------------------------------------------------------
const engineOf = async () => ({ lineScope: (await import('../src/core/artifacts.js')).lineScope, definitionsIn: (await import('../src/core/analyze.js')).definitionsIn }) as unknown as Parameters<typeof judgeH367>[0];
/** An assessment with these readings of C1.3 and C2.3, its scores and counts following the statuses. */
function withReadings(raw: Assessment, engineVersion: string, c13: object, c23: object): Assessment {
  const practices = raw.practices.map(p => p.id === 'C1.3' ? { ...p, ...c13 } : p.id === 'C2.3' ? { ...p, ...c23 } : p) as Assessment['practices'];
  const dimensions = raw.dimensions.map(d => { const t = predictedTenths(practices.filter(p => p.dimension === d.id).map(p => p.status)); return { ...d, score: t === null ? null : t / 10 }; });
  const score = dimensions.every(d => d.score !== null) ? Math.round(dimensions.reduce((n, d) => n + d.score! * 10, 0)) / 10 : null;
  const count = (status: Status) => practices.filter(p => p.status === status).length;
  return { ...raw, engineVersion, practices, dimensions, summary: { ...raw.summary, score, supported: count('supported'), partial: count('partial'), missing: count('missing'), unknown: count('unknown') } };
}
/** A reading as the frozen judge words it. */
const asFrozen = (p: ReturnType<typeof shownOf>) => p.reasonCode === TEXT.unresolved[0]
  ? { ...p, reason: FROZEN_UNRESOLVED((p.reasonParams as { count: number }).count, (p.reasonParams as { ids: string }).ids) } : p;
/** The B367 assessment (from the pin) and the candidate's (from the expectation) of one twin, on whatever engine runs. */
async function sides(twin: Twin) {
  const raw = await run(twin.files), was = both(twin, twin.was), now = both(twin, twin.want), want = { c13: asFrozen(now.c13), c23: asFrozen(now.c23) };
  return { selection: selectionOf(twin.files), before: withReadings(raw, '0.1.40', was.c13, was.c23), after: withReadings(raw, '0.1.41', want.c13, want.c23), want };
}

test('the judge predicts every twin from the B367 assessment, and judges it without a violation', async () => {
  const engine = await engineOf(), wrong: string[] = [];
  for (const twin of twins) {
    const { selection, before, after, want } = await sides(twin);
    const predicted = readKiro(engine, selection, before);
    const got = { c13: shownOf(predicted.c13), c23: shownOf(predicted.c23) };
    if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${twin.id}: predicted ${JSON.stringify(got)}`);
    const violations = judgeH367(engine, selection, before, after);
    if (violations.length) wrong.push(`${twin.id}: ${violations.join('; ')}`);
  }
  assert.deepEqual(wrong, []);
});

test('the judge rejects a reading that breaks a prediction', async () => {
  const engine = await engineOf();
  const { selection, before, after } = await sides(twins.find(t => t.id === 'one-uncited-en')!);
  const judged = (then: Assessment, first = before) => check.judge!(engine, selection, first, then, check.predict(engine, selection, first)).join('\n');
  const change = (id: string, patch: object) => ({ ...after, practices: after.practices.map(p => p.id === id ? { ...p, ...patch } : p) }) as Assessment;
  assert.equal(judged(after), '');
  assert.match(judged({ ...after, engineVersion: '0.1.40' }), /P1: the candidate is engine 0\.1\.40/);
  assert.match(judged({ ...after, rubricVersion: 'other' } as unknown as Assessment), /P1: a field/);
  assert.match(judged({ ...after, extra: 1 } as unknown as Assessment), /P1: a field/);
  assert.match(judged({ ...after, summary: { ...after.summary, extra: 1 } } as unknown as Assessment), /P1: a field/);
  assert.equal(judged({ ...after, createdAt: 'later' }), '');
  assert.match(judged({ ...after, decisions: [{ path: 'x', line: 1, text: 'x' }] }), /P1: a field/);
  assert.match(judged(change('C2.3', { title: 'Other' })), /P1: C2\.3 title or suggestion/);
  assert.match(judged(change('I2.3', { status: 'supported' })), /P1: practice I2\.3 changed/);
  assert.match(judged(change('C1.3', { status: 'supported' })), /P2: C1\.3 status "supported"/);
  assert.match(judged(change('C1.3', { reasonCode: 'reason.signals-found' })), /P2: C1\.3 reasonCode/);
  assert.match(judged(change('C1.3', { reasonParams: { count: 1, ids: '1.1' } })), /P2: C1\.3 reasonParams/);
  assert.match(judged(change('C1.3', { reason: 'Other.' })), /P2: C1\.3 reason "/);
  assert.match(judged(change('C2.3', { evidence: [] })), /P2: C2\.3 evidence/);
  assert.match(judged({ ...after, dimensions: after.dimensions.map(d => d.id === 'C2' ? { ...d, score: 0 } : d) }), /P3: dimension C2/);
  assert.match(judged({ ...after, summary: { ...after.summary, score: 30 } }), /P3: total 30/);
  for (const key of ['maximum', 'assessedDimensions', 'reachable', 'notApplicable'] as const) assert.match(judged({ ...after, summary: { ...after.summary, [key]: 99 } }), new RegExp(`P3: summary\\.${key}`));
  assert.match(judged({ ...after, summary: { ...after.summary, supported: 99 } }), /P3: summary\.supported/);
  assert.match(judged(change('C2.3', { evidence: [{ path: dir + 'tasks.md', line: 4, text: 'not there' }] })), /P4: invalid evidence/);
  assert.match(judged(after, { ...before, practices: before.practices.map(p => p.id === 'C1.3' ? { ...p, status: 'supported' as const } : p) }), /J0: C1\.3 status/);
  assert.throws(() => judged(after, { ...before, engineVersion: '0.1.39' }), /0\.1\.40/);
});

test('the judge reads requirement headings, criteria and annotations', () => {
  for (const [text, n] of [['Requirement 1', '1'], ['REQUISITO 007: x', '7'], ['Requerimiento 2 – x', '2'], ['Requirement 3.', '3'], ['Requirement  4-x', '4'], ['Requirement 1.2', undefined], ['Requirements 1', undefined], ['Requirement1', undefined], ['Requirement 1x', undefined]] as const) assert.equal(requirementNumber(text), n, text);
  const doc = ['## Requirement 1 ##', '### acceptance criterion:', '1) a', '\t2. deeper', '- loose', '### Other', '## Requirement 2', '### CRITERIOS DE ACEPTACION', '02. b', '   continuation', '  | c |'];
  const read = readRequirements(doc.join('\r\n'));
  assert.deepEqual(read.criteria.map(c => c.id), ['1.1', '2.2']);
  assert.deepEqual(read.requirements.filter(unreadHeading).map(r => r.n), ['1']);
  for (const [text, body] of [['  - _Requirements: 1.1_', ' 1.1'], ['_requisitos:1.1_  ', '1.1'], ['* _Requerimientos: _', ' '], ['- - _Requirements: 1.1_', undefined], ['- _Requirements: 1.1_.', undefined], ['- _Requirements: a_b_', undefined], ['- [ ] _Requirements: 1.1_', undefined], ['1. _Requirements: 1.1_', undefined]] as const) assert.equal(annotationBody(text), body, text);
  assert.deepEqual(annotationsIn('- [ ] a\n\n  ---\n\n  _Requirements: 1.1_').map(a => a.item), [1]);
  const context = { criteria: new Map(Array.from({ length: 300 }, (_, i) => [`1.${i + 1}`, 1])), specs: { resolvable: new Set(['f:FR-001']), own: new Set<string>() }, feature: 'f' };
  const parts = readAnnotation('1.1-1.201, 1.1-1.200, , XY-1 SC-2, OTHER-FR-009, FR-001..FR-002, FR-001 SC-1', true, context);
  assert.equal(parts.native.length, 200);
  assert.deepEqual(parts.unresolved.map(u => u.part), ['1.1-1.201', 'FR-001..FR-002', 'FR-001 SC-1']);
  assert.deepEqual(parts.ids, ['FR-001']);
});

test('the judge reads criteria headings outside a requirement and numbered lists under other headings', () => {
  const read = readRequirements(['## Acceptance Criteria', '- loose', '# Spec', '### 2. Export', '1. a', '#### Acceptance Criteria', '1. b', '##### Deeper', '- c'].join('\n'));
  assert.deepEqual(read.orphans.map(o => [o.name, o.bad]), [['Acceptance Criteria', true], ['2. Export', true]]);
  assert.deepEqual(read.lists, ['numbered heading']);
});

test('gate 4 counts only selected repositories, and skips what is over 1 MB', () => {
  const root = (id: string) => ({ id, repository: `github.com/o/${id}` });
  const run = gate4Run({ selected: ['github.com/o/a', 'github.com/o/b', 'github.com/o/c'], roots: [root('a'), root('b'), root('x')], unreadable: ['b'],
    overLimit: ['a#.kiro/specs/f', 'a#specs/g'], oversized: ['a#.Kiro/specs/h/Tasks.md', 'a#x/.kiro/specs/h/requirements.md', 'a#.kiro/specs/h/design.md',
      'a#.kiro/specs/h/sub/tasks.md', 'a#.kiro/specs/archive/tasks.md', 'x#docs/big.md'] });
  assert.deepEqual(run, { repositoriesRead: 1, absent: ['github.com/o/b', 'github.com/o/c'],
    kiroSkipped: ['a#.kiro/specs/f', 'a#.Kiro/specs/h/Tasks.md', 'a#x/.kiro/specs/h/requirements.md'],
    otherOversized: ['a#.kiro/specs/h/design.md', 'a#.kiro/specs/h/sub/tasks.md', 'a#.kiro/specs/archive/tasks.md'] });
});

test('snapshot names the files over 1 MB when asked, and leaves them out either way', () => {
  const path = mkdtempSync(join(tmpdir(), 'h367-snapshot-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-C', path, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
    git('init', '-q');
    mkdirSync(join(path, '.kiro/specs/f'), { recursive: true });
    writeFileSync(join(path, '.kiro/specs/f/tasks.md'), 'x'.repeat(1_000_001));
    writeFileSync(join(path, 'a.md'), 'a');
    git('add', '-A');
    git('commit', '-q', '-m', 'files');
    const root = { id: 'r', repository: 'r', path, ref: 'HEAD', restricted: false }, oversized: string[] = [];
    assert.deepEqual([...snapshot(root, oversized).files.keys()], ['a.md']);
    assert.deepEqual(oversized, ['.kiro/specs/f/tasks.md']);
    assert.deepEqual([...snapshot(root).files.keys()], ['a.md']);
  } finally { rmSync(path, { recursive: true, force: true }); }
});

test('gate 4 holds only with every minimum', () => {
  const enough = { repositoriesRead: 15, features: 30, resolved: 20, kiroSkipped: [] };
  assert.deepEqual(gate4Failures(enough), []);
  for (const short of [{ repositoriesRead: 14 }, { features: 29 }, { resolved: 19 }, { kiroSkipped: ['r#.kiro/specs/a'] }]) assert.equal(gate4Failures({ ...enough, ...short }).length, 1);
});
