import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, ENGINE_VERSION } from '../src/core/analyze.js';
import { PRACTICES } from '../src/core/catalog.js';
import { createConfirmation, creditFor, type Confirmation } from '../src/core/confirmation.js';
import {
  assessLifecycle, confirmLifecyclePractice, evidenceOrigin, type FeatureChoice, type LifecycleAssessment,
} from '../src/core/lifecycle-assessment.js';
import { ineligibleCard, parseSourceSnapshot, snapshotJson, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { itemCoverage } from '../src/core/lifecycle-provider.js';
import { contentHash } from '../src/core/artifacts.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { readPersonalGitHubProject } from '../src/node/lifecycle-github-read.js';
import type { Artifact, Assessment } from '../src/core/types.js';
import { adfBlock, escapeHtml, htmlBlock, para, text, written, type Format } from './lifecycle-written.js';

type Kind = LifecycleItemV1['kind'];
type Field = LifecycleItemV1['fields'][number];
type Unread = NonNullable<SourceSnapshotV1['unread']>[number];

const source = { provider: 'github-projects', origin: 'https://github.com', projectId: 'PVT_x' } as const;
const mapping = (itemKind: Kind, fieldId: string, role: SourceProfileV1['fields'][number]['role']) => ({ itemKind, fieldId, role });
const baseFields = [
  mapping('requirement', 'body', 'requirement'), mapping('requirement', 'criteria', 'criteria'), mapping('requirement', 'design', 'design'),
  mapping('specification', 'body', 'requirement'), mapping('specification', 'criteria', 'criteria'),
  mapping('task', 'body', 'requirement'), mapping('decision', 'body', 'requirement'),
];
const profileOf = (fields = baseFields): SourceProfileV1 =>
  ({ schemaVersion: '1.1', mode: 'external-only', source, scope: 'all', fields, bindings: [] });
const profile = profileOf();

const value = (id: string, format: SourceEvidenceV1['format'], original: string, revision = '1'): Field =>
  ({ id, coverage: 'observed', evidence: { format, original, revision: { kind: 'provider', value: revision }, firstLine: 1 } });
const item = (id: string, kind: Kind, ...fields: Field[]): LifecycleItemV1 => ({
  id, kind, coverage: fields.every(f => f.coverage === 'observed' || f.coverage === 'absent') ? 'observed' : 'partial', fields, dependencies: [],
});
const capture = (items: LifecycleItemV1[], unread: Unread[] = []): SourceSnapshotV1 => ({
  schemaVersion: '1.1', origin: 'synthetic', source, mode: 'external-only', language: 'en', capturedAt: '2026-12-31T10:00:00Z',
  revision: { kind: 'provider', value: 'c1' }, scope: 'all', coverage: 'partial', items, unread, milestones: { coverage: 'unknown', entries: [] },
});

const field = (id: string, format: Format, markdown: string, revision?: string) =>
  value(id, format, written(format, markdown.split('\n\n')), revision);

const description = '# Booking\n\n## Requirements\n\n- FR-001: The system MUST store a booking within 2 seconds.\n- FR-002: The system MUST NOT charge a user twice.\n\nUsers see their bookings.';
const criteria = '## Acceptance criteria\n\n- Given a user, when payment fails, then the system shows an error.';
const planText = '# Plan\n\n## Technical context\n\nThe architecture has one booking service.\n\n- Phase 1: store bookings for FR-001 and FR-002.';
const tasksText = '# Tasks\n\n## Work\n\n- [ ] T001 Store bookings (FR-001)\n- [ ] T002 Refuse a second charge (FR-002)';

const booking = (format: Format = 'markdown', revision?: string) => item('booking', 'requirement', field('body', format, description, revision), field('criteria', format, criteria, revision));
const design = (format: Format = 'markdown') => item('design', 'requirement', field('design', format, planText));
const work = (format: Format = 'markdown') => item('work', 'task', field('body', format, tasksText));
const feature: FeatureChoice = { id: 'booking', items: ['work'], plan: { from: 'item', itemId: 'design' } };
const shared = (format?: Format) => capture([booking(format), design(format), work(format)]);

const assess = async (snapshot: SourceSnapshotV1, choice: FeatureChoice = feature, mappings = profile) =>
  (await assessLifecycle(snapshot, mappings, [choice]))[0];
const statuses = (a: Assessment) => Object.fromEntries(a.practices.map(p => [p.id, p.status]));
const status = (result: LifecycleAssessment, id: string) => statuses(result.assessment)[id];
const scores = (a: Assessment) => Object.fromEntries(a.dimensions.map(d => [d.id, d.score]));
const local = (documents: (readonly [string, Artifact['role'], string])[]) => analyze({ name: 'x', artifacts: documents.map(([name, role, content]) =>
  ({ path: `specs/001-booking/${name}.md`, content, role, framework: 'generic' as const, featureId: 'specs/001-booking', archived: false })) });

test('1. the same EN and ES text gives the same assessment from local files and from a capture in any format', async () => {
  const spanish = {
    description: '# Reservas\n\n## Requisitos\n\n- RF-001: El sistema DEBE guardar una reserva en 2 segundos.\n- RF-002: El sistema NO DEBE cobrar dos veces a un usuario.\n\nLos usuarios ven sus reservas.',
    criteria: '## Criterios de aceptación\n\n- Dado un usuario, cuando falla el pago, entonces el sistema muestra un error.',
    plan: '# Plan\n\n## Contexto técnico\n\nLa arquitectura tiene un servicio de reservas.\n\n- Fase 1: guardar reservas para RF-001 y RF-002.',
    tasks: '# Tareas\n\n## Trabajo\n\n- [ ] T001 Guardar reservas (RF-001)\n- [ ] T002 Rechazar un segundo cargo (RF-002)',
  };
  for (const words of [{ description, criteria, plan: planText, tasks: tasksText }, spanish]) {
    const files = await local([['spec', 'spec', `${words.description}\n\n${words.criteria}`], ['plan', 'plan', words.plan], ['tasks', 'tasks', words.tasks]]);
    if (words.description === description) assert.equal(files.summary.score, 11.5);
    for (const format of ['markdown', 'html', 'adf-json'] as const) {
      const result = await assess(capture([
        item('booking', 'requirement', field('body', format, words.description), field('criteria', format, words.criteria)),
        item('design', 'requirement', field('design', format, words.plan)),
        item('work', 'task', field('body', format, words.tasks)),
      ]));
      assert.deepEqual(statuses(result.assessment), statuses(files), format);
      assert.deepEqual(result.assessment.dimensions, files.dimensions, format);
      assert.deepEqual(result.assessment.summary, files.summary, format);
      assert.deepEqual(result.missing, []);
      assert.deepEqual(result.unread, []);
      assert.deepEqual(result.withheld, {});
    }
  }
});

test('2. unread criteria make their practices unknown, not missing, and give no total', async () => {
  const snapshot = capture([item('booking', 'requirement', field('body', 'markdown', description), { id: 'criteria', coverage: 'unknown' }), design(), work()]);
  const result = await assess(snapshot);
  assert.equal(status(result, 'E3.1'), 'unknown');
  assert.equal(status(result, 'E1.2'), 'partial');
  assert.equal(result.assessment.summary.score, null);
  const practice = result.assessment.practices.find(p => p.id === 'E3.1')!;
  assert.deepEqual([practice.reasonCode, practice.reasonParams, practice.evidence], ['reason.unread-text', { roles: ['spec'] }, []]);
  assert.equal(practice.reason, 'Not assessed: some spec text was not read.');
  const count = (kind: string) => result.assessment.practices.filter(p => p.status === kind).length;
  assert.deepEqual([result.assessment.summary.unknown, result.assessment.summary.partial], [count('unknown'), count('partial')]);
  assert.deepEqual(result.unread, [{ roles: ['spec'], reason: 'unknown', itemIds: ['booking'], fieldId: 'criteria' }]);
  assert.deepEqual(result.missing, []);
});

test('3. a number survives when every affected practice stays partial', async () => {
  const body = 'Open questions: who pays?\n\nFR-001: The system MUST answer within 2 seconds.\n\nNFR-002: availability of the service.\n\nStates: open, closed.\n\nOut of scope: refunds.';
  for (const second of [{ id: 'criteria', coverage: 'unknown' } as const, field('criteria', 'markdown', 'The API MUST store it.')]) {
    const result = await assess(capture([item('booking', 'requirement', field('body', 'markdown', body), second), design(), work()]));
    assert.equal(scores(result.assessment).E1, 2);
  }
});

const intro = [...baseFields];
intro.unshift(mapping('requirement', 'intro', 'requirement'));

test('4. partial statuses that unread text could change are unknown', async () => {
  const one = async (id: string, hidden: LifecycleItemV1, full: LifecycleItemV1, mappings = profile) => {
    const run = (member: LifecycleItemV1) => assess(capture([member]), { id: 'booking' }, mappings);
    const [seen, all] = [await run(hidden), await run(full)];
    assert.notEqual(status(all, id), 'partial', `${id} counterexample`);
    assert.equal(status(seen, id), 'unknown', id);
  };
  const body = field('body', 'markdown', 'Users see it.\n\nNFR-004 availability');
  await one('C1.1', item('booking', 'requirement', body, { id: 'criteria', coverage: 'unknown' }),
    item('booking', 'requirement', body, field('criteria', 'markdown', 'The system MUST store it.')));
  const blocks = ['# Status', 'The operator reviews it.', 'The system MUST store it.'];
  await one('P2.1', item('booking', 'requirement', value('body', 'html', written('html', blocks, new Set([0])))),
    item('booking', 'requirement', value('body', 'html', written('html', blocks))));
  const purpose = [field('body', 'markdown', '# Purpose'), field('criteria', 'markdown', 'Book rooms.')];
  await one('I3.3', item('booking', 'requirement', { id: 'intro', coverage: 'unknown' }, ...purpose),
    item('booking', 'requirement', field('intro', 'markdown', '## Context\n\nRooms.'), ...purpose), profileOf(intro));
  // Found by test 5: the documents read in full give `partial` when none of them is a specification, plan or tasks.
  const notes = item('notes', 'decision', field('body', 'markdown', '### Detail\n\nWhy.'));
  const titled = (body: Field) => [item('booking', 'requirement', body, field('criteria', 'markdown', '## Overview')), notes];
  const run = (body: Field) => assess(capture(titled(body)), { id: 'booking', items: ['notes'] });
  assert.equal(status(await run(field('body', 'markdown', '# Purpose')), 'I1.1'), 'supported');
  assert.equal(status(await run({ id: 'body', coverage: 'unknown' }), 'I1.1'), 'unknown');
});

/** A small seeded generator, so that a failure can be repeated. */
function random(seed: number) {
  const next = () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return {
    chance: (p: number) => next() < p,
    below: (n: number) => Math.floor(next() * n),
    pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
  };
}

const pool = [
  '# Booking', '# Status', '# Purpose', '# Plan', '# Tasks', '## Requirements', '## Acceptance criteria', '## Open questions', '## Technical context',
  '## Risks', '## Overview', '## Verification', '### Detail', '## FR-001 Booking', '# Glossary', '## Out of scope', '## Definition of done',
  'FR-001: The system MUST answer within 2 seconds.', 'FR-002: The system MUST NOT charge a user twice.', 'FR-001: The system MUST charge a user twice.',
  'RF-003: El sistema DEBE guardar la reserva.', 'NFR-004 availability of the service.', 'The system MUST store it.', 'It MUST respond quickly.',
  'The API MUST log and MUST retry 3 times.', 'PERF-1: The system MUST answer.', 'SC-1: The system MUST answer.', 'The system MUST store it.',
  'Users see it.', 'The operator reviews it.', 'As a guest, I want to book.', 'Book rooms.', 'Who pays?', 'No open questions remain.',
  'States: open, closed.', 'Out of scope: refunds.', 'Dependency: the payment API may time out.', 'Assumption: the provider is up.',
  'Run npm test.', 'Ready when the checks pass.', 'Constraint: one region.', 'Data model: bookings.', 'Template: kit-1', 'Milestone: first release.',
  'See [the plan](plan.md).', 'Example: a guest books a room.', 'The architecture has one booking service.', 'Invalid input shows a failure.',
  '- Given a user, when payment fails, then the system shows an error.', '- The booking service stores it.', '- Risk: a double charge.',
  '- MUST encrypt personal data.', '- Phase 1: store bookings for FR-001.', '- [ ] T001 Store bookings (FR-001)', '- [ ] T002 Refuse (FR-002, RF-003)',
  '- [ ] T003 Test invalid input', '- Depends on T001.', '- item\n- FR-005: Retry 3 times.',
];
/** A block of a field: a text, a table row of two cells, or a paragraph or list item of two inline parts. */
type Block = string | { row: [string, string] } | { split: [string, string]; list: boolean };
/** What of a block the reader leaves out: all of it, or its first or second cell or inline part. */
type Hole = 'block' | 'first' | 'second';
type Member = { id: string; kind: Kind; fields: { id: string; format: Format; blocks: Block[] }[] };

const plain = (words: string) => words.replace(/^(#+ |- \[ \] |- )/, '').replaceAll('\n', ' ');
const htmlHidden = (words: string) => `<div hidden>${words}</div>`;
const adfHidden = (node: object) => ({ type: 'inlineExtension', attrs: { extensionKey: 'x' }, content: [node] });
/** The full text when `holes` is empty. Markdown is always read in full. */
function composed(format: Format, blocks: readonly Block[], holes: ReadonlyMap<number, Hole> = new Map()): string {
  const out = blocks.map((block, i): string | object => {
    const hole = holes.get(i);
    if (typeof block === 'string') {
      if (format === 'markdown') return block;
      if (format === 'html') return hole ? htmlHidden(htmlBlock(block)) : htmlBlock(block);
      return hole ? { type: 'extension', content: [adfBlock(block)] } : adfBlock(block);
    }
    const [first, second] = 'row' in block ? block.row : block.split;
    const drop = (which: Hole) => hole === 'block' || hole === which;
    if ('row' in block) {
      if (format === 'markdown') return `| ${first} | ${second} |`;
      if (format === 'html') return '<table><tr>' + [first, second].map((words, at) =>
        `<td>${drop(at ? 'second' : 'first') ? htmlHidden(escapeHtml(words)) : escapeHtml(words)}</td>`).join('') + '</tr></table>';
      return { type: 'table', content: [{ type: 'tableRow', content: [first, second].map((words, at) => ({ type: 'tableCell',
        content: [drop(at ? 'second' : 'first') ? { type: 'extension', content: [para(words)] } : para(words)] })) }] };
    }
    if (format === 'markdown') return `${block.list ? '- ' : ''}${first} ${second}`;
    if (format === 'html') {
      const inner = [first + ' ', second].map((words, at) => drop(at ? 'second' : 'first') ? htmlHidden(escapeHtml(words)) : escapeHtml(words)).join('');
      return block.list ? `<ul><li>${inner}</li></ul>` : `<p>${inner}</p>`;
    }
    const content = [first + ' ', second].map((words, at) => drop(at ? 'second' : 'first') ? adfHidden(text(words)) : text(words));
    const paragraph = { type: 'paragraph', content };
    return block.list ? { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph] }] } : paragraph;
  });
  if (format === 'markdown') return out.join('\n\n');
  if (format === 'html') return out.join('\n');
  return JSON.stringify({ type: 'doc', version: 1, content: out });
}

test('5. seeded: no kept status, dimension or undefined reference differs from what the full text gives', async () => {
  // A requirement has three fields, read in this order.
  const three = profileOf([baseFields[0], mapping('requirement', 'mid', 'requirement'), ...baseFields.slice(1)]);
  const without = profileOf(three.fields.filter(m => m.itemKind !== 'specification'));
  const headings = pool.filter(entry => entry.startsWith('#'));
  // Words that are a sign of little, so that a heading can be the only sign of a practice.
  const quiet = ['Book rooms.', 'Why.', 'Users see it.'];
  const run = () => Array.from({ length: 2 + rng.below(2) }, () => rng.pick(headings));
  const rng = random(276);
  let kept = 0, numbers = 0, lost = 0, added = 0;
  // A generator of its own: the cases above stay the same.
  const extra = random(281);
  const seen = new Set<string>();
  for (let index = 0; index < 500; index++) {
    const block = (): Block => {
      if (rng.chance(0.75)) return rng.pick(pool);
      const pair: [string, string] = [plain(rng.pick(pool)), plain(rng.pick(pool))];
      return rng.chance(0.5) ? { row: pair } : { split: pair, list: rng.chance(0.5) };
    };
    // Some cases hold little but headings: each field ends with them, and only the one in the middle, which starts with
    // one, is not received.
    const sparse = rng.chance(0.3);
    const blocks = (name?: string): Block[] => sparse
      ? [...name === 'mid' ? [rng.pick(headings)] : [], rng.pick(quiet), ...name === 'mid' ? [] : run()]
      // A field often ends with a run of headings.
      : [...Array.from({ length: rng.below(5) + (rng.chance(0.9) ? 1 : 0) }, block), ...rng.chance(0.4) ? run() : []];
    const member = (id: string, kind: Kind, ...fields: string[]): Member =>
      ({ id, kind, fields: fields.map(name => ({ id: name, format: rng.pick(['markdown', 'html', 'adf-json'] as const), blocks: blocks(name) })) });
    const members: Member[] = [member('a', 'requirement', 'body', 'mid', 'criteria')];
    if (rng.chance(0.3)) members.push(member('b', 'specification', 'body', 'criteria'));
    if (rng.chance(0.8)) members.push(member('t', 'task', 'body'));
    if (rng.chance(0.3)) members.push(member('c', 'decision', 'body'));
    const planMember = member('p', 'requirement', 'design');
    // An item of the capture outside the feature, which may define what the feature cites.
    const outside = rng.chance(0.4) ? [member('o', 'requirement', 'body', 'mid', 'criteria')] : [];
    const repository = rng.chance(0.3) ? composed('markdown', blocks()) : undefined;
    const hasPlan = repository !== undefined || rng.chance(0.8);
    // One in `rate` pieces of text is unread, so that some cases hide little and some hide a lot.
    const rate = rng.pick([0.05, 0.2, 0.5]);

    const items: LifecycleItemV1[] = [], full: LifecycleItemV1[] = [];
    const unread: Unread[] = [];
    const chosen = new Set(members.map(m => m.id));
    let notMapped = false;
    for (const m of [...members, ...hasPlan && repository === undefined ? [planMember] : [], ...outside]) {
      const whole = item(m.id, m.kind, ...m.fields.map(f => value(f.id, f.format, composed(f.format, f.blocks) || ' ')));
      full.push(whole);
      if (m.id !== 'a' && chosen.has(m.id) && rng.chance(rate / 3)) {
        const named = rng.chance(0.5);
        if (!named) chosen.delete(m.id);
        unread.push({ reason: 'limit', itemIds: named ? [m.id] : [], ...named ? {} : { count: 1 } });
        seen.add(named ? 'absent' : 'unnamed');
        continue;
      }
      // A card whose content GitHub did not send, or whose Issue could not be read: its kind is a placeholder.
      if (m.id !== 'a' && rng.chance(rate / 3)) {
        const [id, seenAs] = rng.chance(0.5) ? ['content-id', 'card without content'] : ['state', 'unreadable card'];
        items.push({ ...item(m.id, 'task', { id, coverage: 'unknown' }), type: { name: 'Issue' } });
        seen.add(seenAs);
        continue;
      }
      if (m.id === 'b' && rng.chance(rate)) { notMapped = true; seen.add('not-mapped'); }
      items.push(item(m.id, m.kind, ...m.fields.map((f): Field => {
        const original = composed(f.format, f.blocks) || ' ';
        if (sparse) {
          if (f.id !== 'mid') return value(f.id, f.format, original);
          seen.add('unknown');
          return { id: f.id, coverage: 'unknown' };
        }
        // The field in the middle is unread more often than the others.
        if (!rng.chance(f.id === 'mid' ? Math.max(rate, 0.4) : rate)) return value(f.id, f.format, original);
        if (f.format === 'markdown' && original.includes('\n') && rng.chance(0.6)) {
          seen.add('excerpt');
          const lines = original.split('\n'), from = 1 + rng.below(lines.length - 1);
          return { id: f.id, coverage: 'observed', evidence: { format: f.format, original: lines.slice(from).join('\n'),
            revision: { kind: 'provider', value: '1' }, firstLine: from + 1 } };
        }
        if (f.format !== 'markdown' && f.blocks.length && rng.chance(0.8)) {
          seen.add(`partial ${f.format}`);
          const holes = new Map<number, Hole>();
          const hole = (at: number) => {
            const written = f.blocks[at];
            const which: Hole = typeof written === 'string' ? 'block' : rng.pick(['first', 'second'] as const);
            if (typeof written !== 'string') seen.add('row' in written ? 'cell' : written.list ? 'list item' : 'inline');
            holes.set(at, which);
          };
          for (const at of f.blocks.keys()) if (rng.chance(0.4)) hole(at);
          hole(rng.below(f.blocks.length));
          return value(f.id, f.format, composed(f.format, f.blocks, holes));
        }
        const coverage = rng.pick(['unknown', 'forbidden', 'unsupported'] as const);
        seen.add(coverage);
        return { id: f.id, coverage };
      })));
    }
    if (members.some(m => m.kind === 'decision')) seen.add('context');
    const contentHidden = repository !== undefined && rng.chance(rate);
    const choice = (ids: Iterable<string>, content?: string): FeatureChoice => ({
      id: 'a', items: [...ids],
      ...repository !== undefined ? { plan: { from: 'repository' as const, path: 'docs/plan.md', ...content !== undefined && { content } } }
        : hasPlan ? { plan: { from: 'item' as const, itemId: 'p' } } : {},
    });
    const actual = await assess(capture(items, unread), choice(chosen, contentHidden ? undefined : repository), notMapped ? without : three);
    const expected = await assess(capture(full), choice(members.map(m => m.id), repository), three);
    const all = statuses(expected.assessment), allScores = scores(expected.assessment);
    const { practices, dimensions, summary } = actual.assessment;
    for (const practice of practices) if (practice.reasonCode === 'reason.unread-text') assert.deepEqual(practice.evidence, []);
    assert.equal(summary.assessedDimensions, dimensions.filter(d => d.score !== null).length);
    const context = () => `case ${index}: ${JSON.stringify({ items, members, outside, repository })}`;
    for (const practice of actual.assessment.practices) {
      if (practice.status === 'unknown') { if (all[practice.id] !== 'unknown') lost++; continue; }
      kept++;
      assert.equal(practice.status, all[practice.id], `${practice.id} ${context()}`);
    }
    for (const { id, score } of actual.assessment.dimensions) {
      if (score === null) continue;
      numbers++;
      assert.equal(score, allScores[id], `${id} ${context()}`);
    }
    const undefinedIds = (result: LifecycleAssessment) => result.assessment.findings
      .filter(f => f.code === 'I2.3.undefined-reference').map(f => String(f.params?.id));
    for (const id of undefinedIds(actual)) assert.ok(undefinedIds(expected).includes(id), `${id} ${context()}`);

    // Items that cannot be part of a feature, whatever they hold, change nothing as members, as the plan or outside.
    const others = Array.from({ length: 1 + extra.below(3) }, (_, at): LifecycleItemV1 => {
      const body: Field = extra.chance(0.3) ? { id: 'body', coverage: 'unknown' }
        : value('body', 'markdown', Array.from({ length: 1 + extra.below(5) }, () => extra.pick(pool)).join('\n\n'));
      return ineligible(`x${at}`, extra.pick(['pull-request', 'archived'] as const),
        extra.pick(['specification', 'requirement', 'task', 'decision'] as const), body);
    });
    const asMembers = others.filter(() => extra.chance(0.6)).map(other => other.id);
    const base = choice(chosen, contentHidden ? undefined : repository);
    const withOthers = await assess(capture([...items, ...others], unread), {
      ...base, items: [...base.items!, ...asMembers],
      ...!base.plan && extra.chance(0.5) && { plan: { from: 'item' as const, itemId: others[0].id } },
    }, notMapped ? without : three);
    added += others.length;
    const { createdAt, id } = actual.assessment;
    assert.deepEqual({ ...withOthers.assessment, createdAt, id }, actual.assessment, context());
    // The ID covers what the result lists: it is another one exactly when some card is listed.
    assert.equal(withOthers.assessment.id === id, !withOthers.ineligible.length, context());
    assert.deepEqual([withOthers.unread, withOthers.missing, withOthers.withheld], [actual.unread, actual.missing, actual.withheld], context());
  }
  assert.ok(added > 500, `${added}`);
  // The comparison is not empty: much is kept, much is hidden, and every way of hiding text appears.
  assert.ok(kept > 5_000 && numbers > 500 && lost > 2_000, `${kept} ${numbers} ${lost}`);
  assert.deepEqual([...seen].sort(), ['absent', 'card without content', 'cell', 'context', 'excerpt', 'forbidden', 'inline', 'list item',
    'not-mapped', 'partial adf-json', 'partial html', 'unknown', 'unnamed', 'unreadable card', 'unsupported']);
});

const unknownField = (id: string): Field => ({ id, coverage: 'unknown' });
/** An item without criteria, so that nothing of it is unread. */
const only = (...body: Field[]) => item('booking', 'requirement', ...body, { id: 'criteria', coverage: 'absent' });
const messages = (a: Assessment) => a.findings.map(f => `${f.code} ${f.evidence[0].text}`).sort();

test('6. with all specification text unread, references are withheld and not reported as undefined', async () => {
  const result = await assess(capture([item('booking', 'requirement', unknownField('body'), unknownField('criteria')), design(), work()]));
  assert.ok(!result.assessment.findings.some(f => f.code === 'I2.3.undefined-reference'));
  assert.deepEqual(result.withheld, { 'I2.3.undefined-reference': 4 });
  assert.ok(result.assessment.traceability.every(entry => entry.resolved));
  assert.deepEqual(result.missing, []);
  assert.equal(result.assessment.summary.score, null);
});

test('6. a missing identifier is withheld only in a document with unread text', async () => {
  const line = 'The system MUST store it.';
  const at = async (second: Field) =>
    assess(capture([item('booking', 'requirement', field('body', 'markdown', line), second)]), { id: 'booking' });
  assert.ok((await at(field('criteria', 'markdown', 'Why.'))).assessment.findings.some(f => f.code === 'I1.2.missing-identifier'));
  const holed = await at(unknownField('criteria'));
  assert.ok(!holed.assessment.findings.some(f => f.code === 'I1.2.missing-identifier'));
  assert.equal(holed.withheld['I1.2.missing-identifier'], 1);
  // A contradiction stays true whatever else there is.
  const opposite = await assess(capture([item('booking', 'requirement',
    field('body', 'markdown', 'FR-001: The system MUST charge a user twice.\n\nFR-002: The system MUST NOT charge a user twice.'), unknownField('criteria'))]), { id: 'booking' });
  assert.equal(opposite.assessment.findings.some(f => f.code === 'I2.3.opposite-obligations'),
    (await local([['spec', 'spec', 'FR-001: The system MUST charge a user twice.\n\nFR-002: The system MUST NOT charge a user twice.']])).findings.some(f => f.code === 'I2.3.opposite-obligations'));
});

test('7. a total needs the three roles, and names the one that is missing', async () => {
  const noPlan = await assess(capture([booking(), work()]), { id: 'booking', items: ['work'] });
  assert.deepEqual([noPlan.missing, noPlan.assessment.summary.score], [['plan'], null]);
  const noTasks = await assess(capture([booking(), design()]), { id: 'booking', plan: { from: 'item', itemId: 'design' } });
  assert.deepEqual([noTasks.missing, noTasks.assessment.summary.score], [['tasks'], null]);
  // A task with only a title: present, as a blank `tasks.md` is.
  const titled = item('work', 'task', value('title', 'text', 'Store bookings'), { id: 'body', coverage: 'absent' });
  const blank = await local([['spec', 'spec', `${description}\n\n${criteria}`], ['plan', 'plan', planText], ['tasks', 'tasks', '']]);
  const result = await assess(capture([booking(), design(), titled]));
  assert.deepEqual([result.missing, result.unread, result.assessment.summary.score], [[], [], 9.1]);
  assert.deepEqual(statuses(result.assessment), statuses(blank));
});

test('8. each way of not reading text names the roles it could belong to', async () => {
  const roles = ['spec', 'tasks', 'context'];
  const run = async (snapshot: SourceSnapshotV1, choice: FeatureChoice = { id: 'booking' }, mappings = profile) =>
    (await assess(snapshot, choice, mappings)).unread;
  assert.deepEqual(await run(capture([booking(), work()]), { id: 'booking', items: ['work'] }, profileOf(baseFields.filter(m => m.itemKind !== 'task'))),
    [{ roles: ['tasks'], reason: 'not-mapped', itemIds: ['work'] }]);
  assert.deepEqual(await run(capture([booking()]), { id: 'booking', items: ['gone'] }), [{ roles, reason: 'not-received', itemIds: ['gone'] }]);
  const type = { name: 'Bug' };
  assert.deepEqual(await run(capture([booking()], [{ reason: 'type-not-mapped', type, count: 1, itemIds: ['gone'] }]), { id: 'booking', items: ['gone'] }),
    [{ roles, reason: 'type-not-mapped', itemIds: ['gone'], type }]);
  assert.deepEqual(await run(capture([booking()], [{ reason: 'limit', count: 3, itemIds: [] }])), [{ roles, reason: 'limit', itemIds: [], count: 3 }]);
  assert.deepEqual(await run(capture([booking()], [{ reason: 'limit', itemIds: [] }])), [{ roles, reason: 'limit', itemIds: [] }]);
  assert.deepEqual(await run(capture([booking()], [{ reason: 'outside-scope', count: 2, itemIds: [] }])),
    [{ roles: [], reason: 'outside-scope', itemIds: [], count: 2 }]);
  assert.deepEqual(await run(capture([booking()], [{ reason: 'forbidden', count: 1, itemIds: ['other'] }])),
    [{ roles: [], reason: 'forbidden', itemIds: ['other'] }]);
  const old: SourceSnapshotV1 = { ...capture([booking()]), schemaVersion: '1.0', unread: undefined, milestones: undefined };
  assert.deepEqual(await run(old), [{ roles, reason: 'not-recorded', itemIds: [] }]);
  assert.deepEqual(await run({ ...old, coverage: 'complete' }), []);
  // A plan that was chosen and not read.
  assert.deepEqual(await run(capture([booking()]), { id: 'booking', plan: { from: 'repository', path: 'docs/plan.md' } }),
    [{ roles: ['plan'], reason: 'not-received', itemIds: [], path: 'docs/plan.md' }]);
  assert.deepEqual(await run(capture([booking()]), { id: 'booking', plan: { from: 'item', itemId: 'gone' } }),
    [{ roles: ['plan'], reason: 'not-received', itemIds: ['gone'] }]);
  // Design text of a member that is not the chosen plan is only listed.
  assert.deepEqual(await run(capture([booking(), design()]), { id: 'booking', items: ['design'] }),
    [{ roles: ['spec'], reason: 'unknown', itemIds: ['design'], fieldId: 'body' }, { roles: ['spec'], reason: 'unknown', itemIds: ['design'], fieldId: 'criteria' },
      { roles: [], reason: 'not-mapped', itemIds: ['design'], fieldId: 'design' }]);
});

test('9. a plan from an item takes its plan fields, or its text, which then leaves the specification', async () => {
  const both = item('booking', 'requirement', field('body', 'markdown', description), field('criteria', 'markdown', criteria), field('design', 'markdown', planText));
  const paths = (result: LifecycleAssessment) => result.documents.map(d => d.path.split('/').slice(4).join('/'));
  const own = await assess(capture([both]), { id: 'booking', plan: { from: 'item', itemId: 'booking' } });
  assert.deepEqual(paths(own), ['booking.md', 'booking/plan.md']);
  assert.deepEqual(own.unread, []);
  const notes = item('notes', 'specification', field('body', 'markdown', 'FR-001: The system MUST store a booking within 2 seconds.'), field('criteria', 'markdown', planText));
  const moved = await assess(capture([booking(), notes]), { id: 'booking', items: ['notes'], plan: { from: 'item', itemId: 'notes' } });
  assert.deepEqual(paths(moved), ['booking.md', 'notes/plan.md']);
  assert.deepEqual(moved.missing, ['tasks']);
  assert.ok(!moved.assessment.findings.some(f => f.code === 'I1.2.duplicate-identifier'));
});

test('9. a repository plan is read as the plan, and was not read without its content', async () => {
  const choice: FeatureChoice = { id: 'booking', items: ['work'], plan: { from: 'repository', path: 'docs/plan.md', content: planText } };
  const result = await assess(capture([booking(), work()]), choice);
  assert.equal(result.assessment.summary.score, 11.5);
  assert.deepEqual(result.repositoryPlan, { path: 'docs/plan.md', content: planText });
  assert.equal(evidenceOrigin(result, { path: 'docs/plan.md', line: 1 }), undefined);
});

test('10. what changes the assessment changes its identity, and nothing else does', async () => {
  const base = shared();
  const id = async (snapshot = base, choice = feature, mappings = profile) => (await assess(snapshot, choice, mappings)).assessment.id;
  const first = await id();
  const result = await assess(base);
  assert.deepEqual(Object.keys(result.identity), ['projection', 'engine', 'rubric', 'source', 'scope', 'feature', 'members', 'plan', 'unread', 'ineligible', 'unprovenFormats', 'outsideUnread', 'content']);
  const withBody = (make: (f: Field & { coverage: 'observed' }) => Field): SourceSnapshotV1 => ({ ...base, items: base.items.map(i => i.id !== 'booking' ? i
    : { ...i, fields: i.fields.map(f => f.id === 'body' && f.coverage === 'observed' ? make(f) : f) }) });
  const elsewhere = { ...source, projectId: 'PVT_y' };
  const changed = {
    source: await id({ ...base, source: elsewhere }, feature, { ...profile, source: elsewhere }),
    scope: await id({ ...base, scope: 'other' }, feature, { ...profile, scope: 'other' }),
    member: await id(base, { ...feature, items: ['work', 'gone'] }),
    feature: await id(base, { id: 'work', items: ['booking'], plan: feature.plan }),
    revision: await id(withBody(f => ({ ...f, evidence: { ...f.evidence, revision: { kind: 'provider', value: '2' } } }))),
    original: await id(withBody(f => ({ ...f, evidence: { ...f.evidence, original: f.evidence.original + '\n' } }))),
    state: await id(withBody(() => unknownField('body'))),
    plan: await id(base, { ...feature, plan: { from: 'repository', path: 'docs/plan.md', content: planText } }),
    planText: await id(base, { ...feature, plan: { from: 'repository', path: 'docs/plan.md', content: planText + '\n' } }),
    unread: await id({ ...base, unread: [{ reason: 'limit', count: 1, itemIds: [] }] }),
    outside: await id({ ...base, items: [...base.items, item('elsewhere', 'requirement', field('body', 'markdown', 'FR-009: The system MUST log.'), { id: 'criteria', coverage: 'absent' })] }),
  };
  assert.equal(new Set([first, ...Object.values(changed)]).size, Object.keys(changed).length + 1, JSON.stringify(changed));
  const titled = { ...base, items: [...base.items].reverse().map(i => ({ ...i, key: '7', fields: [value('title', 'text', 'A title'), ...[...i.fields].reverse()] })) };
  assert.equal(await id({ ...titled, capturedAt: '2027-01-01T00:00:00Z', revision: { kind: 'provider', value: 'c2' } }, { ...feature, items: ['work', 'booking'] }), first);
});

test('11. sources and features have separate namespaces', async () => {
  const one = item('42', 'requirement', field('body', 'markdown', 'FR-001: The system MUST store it.'), { id: 'criteria', coverage: 'absent' });
  const other = { ...source, origin: 'https://github.example.com' };
  const first = await assess(capture([one]), { id: '42' });
  const second = await assess({ ...capture([one]), source: other }, { id: '42' }, { ...profile, source: other });
  assert.notEqual(first.documents[0].path, second.documents[0].path);
  assert.notEqual(first.featureId, second.featureId);
  assert.notEqual(first.assessment.id, second.assessment.id);
  const confirmation = await confirmLifecyclePractice(first, { practiceId: 'E1.2', evidence: [{ path: first.documents[0].path, line: 1 }],
    reviewer: 'Ana', revision: first.assessment.id, confirmedAt: '2026-12-31T10:00:00Z' });
  assert.equal(creditFor(second.assessment, [confirmation]).records[0].state, 'outside');
  const two = await assessLifecycle(capture([one, { ...one, id: '43' }]), profile, [{ id: '42' }, { id: '43' }]);
  for (const result of two) assert.ok(!result.assessment.findings.some(f => f.code === 'I1.2.duplicate-identifier'));
  // A definition elsewhere in the capture is outside the scope, as for a local feature.
  const cites = item('t', 'task', field('body', 'markdown', '- [ ] T001 Store (FR-001)'));
  const [apart] = await assessLifecycle(capture([one, item('43', 'requirement', field('body', 'markdown', 'Why.'), { id: 'criteria', coverage: 'absent' }), cites]), profile, [{ id: '43', items: ['t'] }]);
  assert.deepEqual(apart.assessment.findings.map(f => f.code), ['I2.3.defined-outside-scope']);
});

test('11a. a confirmation is bound to its source and its feature, even when it cites only a repository plan', async () => {
  const plan = { from: 'repository' as const, path: 'docs/plan.md', content: planText };
  const of = (id: string, body: string) => item(id, 'requirement', field('body', 'markdown', body), { id: 'criteria', coverage: 'absent' });
  const items = [of('booking', description), of('search', 'FR-009: The system MUST list every booking.')];
  const otherSource = { ...source, projectId: 'PVT_y' };
  const first = await assess(capture(items), { id: 'booking', plan });
  const confirmation = await confirmLifecyclePractice(first, { practiceId: 'C2.4', evidence: [{ path: plan.path, line: 5 }],
    reviewer: 'Ana', revision: first.assessment.id, confirmedAt: '2026-12-31T10:00:00Z' });
  const record = (result: LifecycleAssessment, confirmed: Confirmation = confirmation) => creditFor(result.assessment, [confirmed]);
  assert.ok(['credited', 'pending'].includes(record(first).records[0].state));
  const second = await assess({ ...capture([of('booking', 'FR-001: The system MUST delete a booking.')]), source: otherSource },
    { id: 'booking', plan }, { ...profile, source: otherSource });
  const another = await assess(capture(items), { id: 'search', plan });
  for (const result of [second, another]) {
    assert.equal(record(result).records[0].state, 'outside', result.featureId);
    assert.equal(record(result).confirmed, 0, result.featureId);
  }
  const changed = await assess(capture(items), { id: 'booking', plan: { ...plan, content: planText + '\n\nMore.' } });
  assert.equal(record(changed).records[0].state, 'stale');
  // A record without the binding, as the local builder makes it, earns nothing for provider text.
  const unbound = await createConfirmation([plan], { practiceId: 'C2.4', evidence: [{ path: plan.path, line: 5 }],
    reviewer: 'Ana', revision: first.assessment.id, confirmedAt: '2026-12-31T10:00:00Z' });
  assert.equal(record(first, unbound).records[0].state, 'outside');
});

test('12. a confirmation follows the cited text, not the provider revision', async () => {
  const snapshot = (body: string, revision: string, second: Field = { id: 'criteria', coverage: 'absent' }) =>
    capture([item('booking', 'requirement', field('body', 'markdown', body, revision), second)]);
  const run = (s: SourceSnapshotV1) => assess(s, { id: 'booking' });
  const first = await run(snapshot(description, '1'));
  const path = first.documents[0].path;
  const input = { practiceId: 'E1.2', evidence: [{ path, line: 5 }], reviewer: 'Ana', revision: first.assessment.id, confirmedAt: '2026-12-31T10:00:00Z' };
  const confirmation = await confirmLifecyclePractice(first, input);
  assert.deepEqual(confirmation.sources, [{ path, line: 5, itemId: 'booking', fieldId: 'body', revision: { kind: 'provider', value: '1' } }]);
  const state = async (s: SourceSnapshotV1) => creditFor((await run(s)).assessment, [confirmation]).records[0].state;
  assert.notEqual(await state(snapshot(description, '2')), 'stale');
  assert.equal(await state(snapshot(description + '\n\nMore.', '1')), 'stale');
  assert.equal(await state(snapshot(description, '1', field('criteria', 'markdown', 'More.'))), 'stale');
  // Line 4 is blank; in HTML, a list marker alone is generated.
  await assert.rejects(confirmLifecyclePractice(first, { ...input, evidence: [{ path, line: 4 }] }), { name: 'ConfirmationError', code: 'missingLine' });
  const generated = await run(capture([item('booking', 'requirement', value('body', 'html', '<blockquote><p>One.</p><p>Two.</p></blockquote>'))]));
  const document = generated.documents[0];
  const line = document.content.split('\n').findIndex((text, i) => text.trim() && !document.lines[i]) + 1;
  assert.ok(line > 0, document.content);
  await assert.rejects(confirmLifecyclePractice(generated, { ...input, evidence: [{ path, line }] }), { name: 'ConfirmationError', code: 'missingLine' });
});

test('13. a scope fits the analysis limits, or is refused with its reason', async () => {
  const many = Array.from({ length: 500 }, (_, i) => item(`i${i}`, 'requirement', value('body', 'html', `<p>FR-${i}: The system MUST store it.</p>`), value('criteria', 'html', '<p>Why.</p>')));
  const choice: FeatureChoice = { id: 'i0', items: many.map(i => i.id) };
  const [all] = await assessLifecycle(capture(many), profile, [choice]);
  assert.equal(all.documents.length, 500);
  await assert.rejects(assessLifecycle(capture(many), profile, [{ ...choice, plan: { from: 'repository', path: 'plan.md', content: planText } }]),
    { name: 'LimitError', message: 'Feature i0: the plan does not fit: with it there are 501 documents; the analysis limit is 500. Choose fewer items.' });
  const fields = Array.from({ length: 11 }, (_, i) => `f${i}`);
  const big = item('big', 'requirement', ...fields.map(id => value(id, 'markdown', 'word '.repeat(19_000))));
  const mappings = profileOf(fields.map(id => mapping('requirement', id, 'requirement')));
  await assert.rejects(assessLifecycle(capture([booking(), big]), mappings, [{ id: 'booking' }, { id: 'big' }]),
    { name: 'LimitError', message: /^Feature big: item big has a document of 10\d{5} characters; the analysis limit is 1000000\.$/ });
});

test('14. evidence returns to the original text, and a generated line to nothing', async () => {
  const html = '<h2>Requirements</h2>\n<p>FR-001: The system MUST store it within 2 seconds.</p>';
  const adf = written('adf-json', ['## Requirements', 'FR-001: The system MUST store it within 2 seconds.']);
  for (const format of ['html', 'adf-json'] as const) {
    const result = await assess(capture([only(value('body', format, format === 'html' ? html : adf))]), { id: 'booking' });
    const evidence = result.assessment.practices.find(p => p.id === 'E1.2')!.evidence[0];
    const origin = evidenceOrigin(result, evidence)!;
    assert.deepEqual([origin.itemId, origin.fieldId], ['booking', 'body']);
    if (format === 'html') assert.ok(html.slice(origin.startOffset, origin.endOffset).includes('FR-001'), JSON.stringify(origin));
    else assert.match(origin.pointer!, /^\/content\/1/);
    assert.equal(evidenceOrigin(result, { path: evidence.path, line: 2 }), undefined);
    assert.equal(evidenceOrigin(result, { path: evidence.path, line: 99 }), undefined);
  }
});

test('14. the lines that only shape a document earn no credit and give no finding', async () => {
  const shapes = ['', '>', '-', '1.', '```', '```', '| --- |'].join('\n');
  for (const role of ['spec', 'plan', 'tasks', 'context'] as const) {
    const result = await local([['doc', role, shapes]]);
    assert.deepEqual(result.practices.filter(p => p.status === 'supported' || p.status === 'partial'), [], role);
    assert.deepEqual(result.findings, [], role);
  }
});

test('15. equal duplicates, a missing identifier and 30 against 60 give the findings of local files', async () => {
  const text = 'FR-001: The system MUST answer within 30 seconds.\n\nFR-001: The system MUST answer within 30 seconds.\n\nThe system MUST store it.\n\nFR-002: The system MUST answer within 60 seconds.';
  const spanish = 'RF-001: El sistema DEBE responder en 30 segundos.\n\nRF-001: El sistema DEBE responder en 30 segundos.\n\nEl sistema DEBE guardarlo.\n\nRF-002: El sistema DEBE responder en 60 segundos.';
  for (const words of [text, spanish]) {
    const files = await local([['spec', 'spec', words]]);
    assert.ok(files.findings.length);
    for (const format of ['markdown', 'html', 'adf-json'] as const) {
      const result = await assess(capture([only(field('body', format, words))]), { id: 'booking' });
      assert.deepEqual(messages(result.assessment), messages(files), format);
    }
  }
});

test('16. the engine and the local result are unchanged', async () => {
  assert.equal(ENGINE_VERSION, '0.1.41');
  const files = await local([['spec', 'spec', `${description}\n\n${criteria}`], ['plan', 'plan', planText], ['tasks', 'tasks', tasksText]]);
  assert.equal(files.summary.score, 11.5);
});

/** A card that GitHub does not disclose: its kind is a placeholder, and the profile maps nothing for it. */
const redacted: LifecycleItemV1 = { id: 'card', kind: 'task', coverage: 'unknown', type: { name: 'REDACTED' }, dependencies: [],
  fields: [{ id: 'title', coverage: 'forbidden' }, { id: 'body', coverage: 'forbidden' }] };
const requirementsOnly = profileOf([mapping('requirement', 'body', 'requirement'), mapping('requirement', 'criteria', 'criteria'), mapping('requirement', 'design', 'design')]);
const unreadCard = { roles: ['spec', 'tasks', 'context'], reason: 'forbidden', itemIds: ['card'] };

test('a redacted card beside a fully read spec, plan and tasks is unread, whatever its placeholder kind', async () => {
  for (const mappings of [requirementsOnly, profile]) {
    const result = await assess(capture([booking(), design(), work(), redacted]), { ...feature, items: ['work', 'card'] }, mappings);
    assert.deepEqual(result.unread.filter(entry => entry.itemIds.includes('card')), [unreadCard]);
    assert.ok(result.documents.every(document => document.itemId !== 'card'));
    assert.equal(result.assessment.summary.score, null);
    for (const id of ['C1.1', 'C2.2']) assert.equal(status(result, id), 'unknown', id);
    // The card could hold anything but a plan: no practice that looks there is missing or supported.
    for (const practice of PRACTICES.filter(p => p.roles.some(role => role === 'spec' || role === 'tasks' || role === 'context')))
      assert.doesNotMatch(status(result, practice.id), /missing|supported/, practice.id);
  }
});

test('a redacted card as the only task does not make tasks present', async () => {
  const result = await assess(capture([booking(), design(), redacted]), { ...feature, items: ['card'] }, requirementsOnly);
  assert.deepEqual(result.unread, [unreadCard]);
  assert.deepEqual(result.documents.map(document => document.itemId).sort(), ['booking', 'design']);
  assert.equal(result.assessment.summary.score, null);
  assert.equal(status(result, 'C2.2'), 'unknown');
  assert.ok(result.assessment.artifacts.every(artifact => artifact.role !== 'tasks'));
});

test('a redacted card chosen as the plan leaves the plan unread', async () => {
  const result = await assess(capture([booking(), redacted]), { id: 'booking', plan: { from: 'item', itemId: 'card' } });
  assert.deepEqual(result.unread, [{ roles: ['plan'], reason: 'forbidden', itemIds: ['card'] }]);
  assert.deepEqual(result.documents.map(document => document.itemId), ['booking']);
  assert.deepEqual(result.missing, ['tasks']);
});

test('a heading of a field that was read in part does not keep a partial status', async () => {
  const blocks = ['## Acceptance criteria', 'The booking is stored.', 'Hidden.'];
  const result = await assess(capture([only(value('body', 'html', written('html', blocks, new Set([2]))))]), { id: 'booking' });
  assert.equal(status(result, 'E3.1'), 'unknown');
});

test('the identifier finding of a document read in full stays beside one with unread text', async () => {
  const line = field('body', 'markdown', 'The system MUST store it.');
  const result = await assess(capture([only(line), item('other', 'requirement', line, unknownField('criteria'))]), { id: 'booking', items: ['other'] });
  assert.equal(result.assessment.findings.filter(f => f.code === 'I1.2.missing-identifier').length, 1);
  assert.equal(result.withheld['I1.2.missing-identifier'], 1);
});

test('the order of the profile, the items and the features does not change the identity, and a known absence does', async () => {
  const choice: FeatureChoice = { ...feature, items: ['work', 'design'] };
  const first = await assess(shared(), choice);
  assert.deepEqual(first.documents.map(d => d.path), first.documents.map(d => d.path).sort());
  assert.equal((await assess(shared(), { ...choice, items: ['design', 'work'] }, profileOf([...baseFields].reverse()))).assessment.id, first.assessment.id);
  const id = async (coverage: 'absent' | 'not-applicable') =>
    (await assess(capture([item('booking', 'requirement', field('body', 'markdown', description), { id: 'criteria', coverage })]), { id: 'booking' })).assessment.id;
  assert.notEqual(await id('absent'), await id('not-applicable'));
});

test('what a plan item defines is not defined outside the feature that reads it as its plan', async () => {
  const notes = item('notes', 'specification', field('body', 'markdown', 'FR-005: The system MUST log.'), { id: 'criteria', coverage: 'absent' });
  const cites = item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-005)'));
  const result = await assess(capture([only(field('body', 'markdown', 'Why.')), notes, cites]), { id: 'booking', items: ['work'], plan: { from: 'item', itemId: 'notes' } });
  assert.deepEqual(result.assessment.findings.map(f => f.code).filter(code => code.startsWith('I2.3')), ['I2.3.undefined-reference', 'I2.3.undefined-reference']);
});

/** A capture as the real GitHub reader writes it, from a fake response: a full Issue C0, C1 as given and a draft task. */
const time = '2026-12-31T10:00:00Z';
const pageInfo = { hasNextPage: false, endCursor: null };
const issueContent = (id: string, body: string) => ({ __typename: 'Issue', id, number: 1, repository: { nameWithOwner: 'fixture/repo' }, title: id,
  body, state: 'OPEN', updatedAt: time, parent: null, subIssues: { totalCount: 0 }, issueDependenciesSummary: { totalBlockedBy: 0 } });
const c0 = 'FR-001: The system MUST store a booking within 2 seconds.';
const c1 = '## Acceptance criteria\n\nThe user sees it.\n\nFR-002: The system MUST be fast.\n\nFR-003: availability';
async function githubCapture(second: { content: unknown }) {
  const cards = [{ id: 'C0', type: 'ISSUE', content: issueContent('I_0', c0) }, { id: 'C1', type: 'ISSUE', ...second },
    { id: 'D', type: 'DRAFT_ISSUE', content: { __typename: 'DraftIssue', id: 'DI_1', title: 'Work', body: '- [ ] T001 Store (FR-001, FR-002)', updatedAt: time } }];
  return readPersonalGitHubProject('fixture', '7', 'en', { SPECTORQUE_GITHUB_TOKEN: 'synthetic-read-token' }, async () =>
    Response.json({ data: { user: { login: 'fixture', projectV2: { id: 'PVT_fixture', updatedAt: time, items: { totalCount: cards.length, pageInfo,
      nodes: cards.map(card => ({ isArchived: false, fieldValues: { nodes: [], pageInfo }, ...card })) } } } } }));
}
const githubAssess = async (second: { content: unknown }) => {
  const snapshot = await githubCapture(second);
  const mappings: SourceProfileV1 = { schemaVersion: '1.1', mode: 'external-only', source: snapshot.source, scope: snapshot.scope, bindings: [],
    fields: [mapping('requirement', 'body', 'requirement'), mapping('task', 'body', 'requirement')] };
  return assess(snapshot, { id: 'C0', items: ['C1', 'D'], plan: { from: 'repository', path: 'docs/plan.md', content: planText } }, mappings);
};

/** What is kept of `seen` equals what the full text gives. */
function agrees(seen: LifecycleAssessment, full: LifecycleAssessment) {
  const [all, allScores] = [statuses(full.assessment), scores(full.assessment)];
  for (const { id, status } of seen.assessment.practices) if (status !== 'unknown') assert.equal(status, all[id], id);
  for (const { id, score } of seen.assessment.dimensions) if (score !== null) assert.equal(score, allScores[id], id);
}

for (const [name, content] of [['no access', null], ['unreadable Issue', { __typename: 'Issue', id: 'I_1', title: 'I_1' }]] as const) {
  test(`an Issue card whose content was not received is unread whatever its placeholder kind: ${name}`, async () => {
    const [seen, full] = [await githubAssess({ content }), await githubAssess({ content: issueContent('I_1', c1) })];
    agrees(seen, full);
    assert.deepEqual(seen.unread, [{ roles: ['spec', 'tasks', 'context'], reason: 'not-received', itemIds: ['C1'] }]);
    assert.ok(seen.documents.every(document => document.itemId !== 'C1'));
    assert.ok(!seen.assessment.findings.some(f => f.code === 'I2.3.undefined-reference'));
  });
}

test('an Issue card with no content outside the feature withholds undefined references', async () => {
  const snapshot = await githubCapture({ content: null });
  const mappings: SourceProfileV1 = { schemaVersion: '1.1', mode: 'external-only', source: snapshot.source, scope: snapshot.scope, bindings: [],
    fields: [mapping('requirement', 'body', 'requirement'), mapping('task', 'body', 'requirement')] };
  const result = await assess(snapshot, { id: 'C0', items: ['D'] }, mappings);
  assert.ok(!result.assessment.findings.some(f => f.code === 'I2.3.undefined-reference'));
  assert.equal(result.withheld['I2.3.undefined-reference'], 1);
});

test('unread specification text outside the feature withholds undefined references', async () => {
  const cites = item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-005)'));
  const run = async (other: LifecycleItemV1[], left: Unread[] = []) =>
    assess(capture([only(field('body', 'markdown', 'Why.')), cites, ...other], left), { id: 'booking', items: ['work'] });
  const codes = (result: LifecycleAssessment) => result.assessment.findings.map(f => f.code).filter(code => code.startsWith('I2.3'));
  const other = (kind: Kind) => [item('other', kind, unknownField('body'))];
  for (const result of [await run(other('requirement')), await run([], [{ reason: 'forbidden', count: 1, itemIds: ['gone'] }])]) {
    assert.deepEqual(codes(result), []);
    assert.equal(result.withheld['I2.3.undefined-reference'], 1);
  }
  // Text that defines nothing, or items of a type that is not read, leave the finding.
  for (const result of [await run(other('task')), await run([], [{ reason: 'type-not-mapped', count: 1, itemIds: ['gone'] }])])
    assert.deepEqual(codes(result), ['I2.3.undefined-reference']);
});

/** A table of two cells per row, in HTML or ADF. A cell with `true` is written so that the reader leaves it out. */
type Cell = string | [string, true];
const cellsOf = (row: readonly Cell[], open: boolean) => row.map(cell => typeof cell === 'string' ? { words: cell, hidden: false } : { words: cell[0], hidden: !open });
function table(format: 'html' | 'adf-json', before: readonly string[], rows: readonly (readonly Cell[])[], open = false): string {
  if (format === 'html') return before.map(htmlBlock).join('') + '<table>' + rows.map(row => '<tr>' + cellsOf(row, open)
    .map(({ words, hidden }) => hidden ? `<td><div hidden>${escapeHtml(words)}</div></td>` : `<td>${escapeHtml(words)}</td>`).join('') + '</tr>').join('') + '</table>';
  return JSON.stringify({ type: 'doc', version: 1, content: [...before.map(adfBlock), { type: 'table', content: rows.map(row => ({ type: 'tableRow',
    content: cellsOf(row, open).map(({ words, hidden }) => ({ type: 'tableCell', content: [hidden ? { type: 'extension', content: [para(words)] } : para(words)] })) })) }] });
}

test('a row that lost a cell does not keep a partial status that the whole row would change', async () => {
  const before = ['Open questions: who pays?', 'States: open, closed.', 'Out of scope: refunds.'];
  const cases: (readonly (readonly Cell[])[])[] = [
    [['FR-001 MUST answer within 2 seconds', ['The system MUST be fast and easily used', true]], ['FR-002 MUST be fast', 'x'], ['FR-003 availability', 'y']],
    [['FR-001 MUST answer within 2 seconds', 'x'], ['FR-002', ['The system MUST answer within 3 seconds.', true]]],
  ];
  for (const format of ['html', 'adf-json'] as const) for (const rows of cases) {
    const run = (open: boolean) => assess(capture([only(value('body', format, table(format, before, rows, open)))]), { id: 'booking' });
    agrees(await run(false), await run(true));
  }
});

test('an excerpt is read in part: the lines before it were not captured', async () => {
  const excerpt = value('body', 'markdown', 'FR-001: The system MUST answer within 2 seconds.') as Field & { coverage: 'observed' };
  excerpt.evidence.firstLine = 4;
  const result = await assess(capture([only(excerpt)]), { id: 'booking' });
  assert.deepEqual(result.unread, [{ roles: ['spec'], reason: 'partial', itemIds: ['booking'], fieldId: 'body' }]);
  assert.equal(status(result, 'E3.1'), 'unknown');
  assert.equal(status(result, 'E1.4'), 'unknown');
});

test('a feature read in full keeps its unresolved references, and a task elsewhere defines nothing outside it', async () => {
  const cites = item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-009)'));
  const elsewhere = item('other', 'task', field('body', 'markdown', 'FR-009: The system MUST log.'));
  const result = await assess(capture([only(field('body', 'markdown', 'Why.')), cites, elsewhere]), { id: 'booking', items: ['work'] });
  assert.deepEqual(result.assessment.findings.map(f => f.code).filter(code => code.startsWith('I2.3')), ['I2.3.undefined-reference']);
  assert.deepEqual(result.assessment.traceability.map(entry => entry.resolved), [false]);
});

test('unread text outside the feature changes its identity, though nothing else does', async () => {
  const id = async (criteria: Field) => (await assess(capture([only(field('body', 'markdown', 'Why.')),
    item('other', 'requirement', field('body', 'markdown', 'Why.'), criteria)]), { id: 'booking' })).assessment.id;
  assert.notEqual(await id(unknownField('criteria')), await id({ id: 'criteria', coverage: 'absent' }));
});

test('a practice the engine cannot assess keeps its reason while the unread role has a document', async () => {
  const reason = async (members: LifecycleItemV1[]) => (await assess(capture(members), { id: 'booking', items: members.slice(1).map(m => m.id) }))
    .assessment.practices.find(p => p.id === 'C1.2')!.reasonCode;
  const half = item('booking', 'requirement', field('body', 'markdown', description), unknownField('criteria'));
  assert.equal(await reason([half]), 'reason.missing-roles');
  assert.equal(await reason([half, item('work', 'task', unknownField('body'))]), 'reason.missing-roles');
  const gone = await assess(capture([half]), { id: 'booking', items: ['gone'] });
  assert.equal(gone.assessment.practices.find(p => p.id === 'C1.2')!.reasonCode, 'reason.unread-text');
});

test('a heading of an unread field can identify the lines of a read one, so identifiers need whole documents', async () => {
  const later = field('criteria', 'markdown', 'The system MUST store it.\n\n## FR-001 Booking\n\nThe system MUST answer within 2 seconds.');
  const run = async (body: Field) => assess(capture([item('booking', 'requirement', body, later)]), { id: 'booking' });
  const full = await run(field('body', 'markdown', '## FR-005 Retry\n\nThe system MUST retry 3 times.'));
  assert.equal(status(full, 'I1.2'), 'supported');
  agrees(await run(unknownField('body')), full);
});

test('P2.1 is kept only from documents with no text unread', async () => {
  const run = async (criteria: Field) => status(await assess(capture([item('booking', 'requirement',
    field('body', 'markdown', 'The system MUST store it.\n\nThe operator reviews it.'), criteria)]), { id: 'booking' }), 'P2.1');
  assert.equal(await run({ id: 'criteria', coverage: 'absent' }), 'partial');
  assert.equal(await run(unknownField('criteria')), 'unknown');
});

test('leaving out a heading that ends a field gives no evidence to the heading above it', async () => {
  const mappings = profileOf(['body', 'mid', 'crit'].map(id => mapping('requirement', id, id === 'crit' ? 'criteria' : 'requirement')));
  for (const [ending, id] of [['## Acceptance criteria\n\n## Success criteria', 'E3.1'], ['## Purpose\n\n## Example', 'I3.3']] as const) {
    const body = field('body', 'markdown', `Glossary: x\n\nExit criteria: y\n\nRun npm test for invalid input\n\n${ending}`);
    const run = (mid: Field) => assess(capture([item('booking', 'requirement', body, mid, field('crit', 'markdown', 'Book rooms.\n\n## Overview'))]),
      { id: 'booking' }, mappings);
    const [seen, full] = [await run(unknownField('mid')), await run(field('mid', 'markdown', '## Context\n\nRooms.'))];
    assert.equal(status(full, id), 'missing', id);
    assert.equal(status(seen, id), 'unknown', id);
    agrees(seen, full);
  }
});

test('a bare # is evidence of no practice', async () => {
  for (const role of ['spec', 'plan', 'tasks', 'context'] as const) {
    const result = await local([['doc', role, '#\n\n#']]);
    assert.deepEqual(result.practices.filter(p => p.status === 'supported' || p.status === 'partial'), [], role);
    assert.deepEqual(result.findings, [], role);
  }
});

test('opposite obligations are withheld when one of the two lines comes from a field read in part', async () => {
  const pairs = [['The system MUST charge the user', 'on a monthly plan'], ['The system MUST NOT charge the user', 'on a free plan']] as const;
  for (const format of ['html', 'adf-json'] as const) for (const lost of [[0, 1], [0], [1]]) {
    // Each row in its own field, so that only the lines of a field that lost a cell are read in part. A row that lost
    // none has an empty cell, so that it reads like the other.
    const rows = pairs.map(([words, plan], at) => value(at ? 'criteria' : 'body', format,
      table(format, [], [[words, lost.includes(at) ? [plan, true] : '']])));
    const result = await assess(capture([item('booking', 'requirement', ...rows)]), { id: 'booking' });
    assert.ok(!result.assessment.findings.some(f => f.code === 'I2.3.opposite-obligations'), `${format} ${lost}`);
    assert.equal(result.withheld['I2.3.opposite-obligations'], 1);
  }
  // Both lines read in full: the contradiction stands, whatever else was not read.
  const whole = await assess(capture([item('booking', 'requirement',
    field('body', 'markdown', 'The system MUST charge the user.\n\nThe system MUST NOT charge the user.'),
    value('criteria', 'html', written('html', ['Why.'], new Set([0]))))]), { id: 'booking' });
  assert.ok(whole.assessment.findings.some(f => f.code === 'I2.3.opposite-obligations'));
});

test('an imported requirement with an unknown state keeps its document, and so does a Jira issue', async () => {
  const state = unknownField('state');
  const github = await assess(capture([item('booking', 'requirement', field('body', 'markdown', description), state)]), { id: 'booking' });
  assert.deepEqual(github.documents.map(d => d.itemId), ['booking']);
  const jira = { ...source, provider: 'jira-cloud' } as const;
  const result = await assess({ ...capture([item('booking', 'task', field('body', 'markdown', tasksText), state)]), source: jira },
    { id: 'booking' }, { ...profile, source: jira });
  assert.deepEqual(result.documents.map(d => d.itemId), ['booking']);
});

test('the item chosen as the plan is not one outside the feature', async () => {
  // Its description is not recorded: as a specification outside the feature it could define any ID.
  const result = await assess(capture([only(field('body', 'markdown', 'Why.')),
    item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-009)')), design()]),
    { id: 'booking', items: ['work'], plan: { from: 'item', itemId: 'design' } });
  assert.ok(result.assessment.findings.some(f => f.code === 'I2.3.undefined-reference' && f.params?.id === 'FR-009'));
  assert.equal(result.withheld['I2.3.undefined-reference'], undefined);
});

test('a duplicate identifier is withheld when a definition of it comes from a field read in part', async () => {
  const body = value('body', 'html', '<h3>FR-001 Booking</h3><p>Why.</p><h3><div hidden>Not part of</div>FR-001 Refund</h3><p>Why.</p>');
  const duplicates = (result: Awaited<ReturnType<typeof assess>>) => result.assessment.findings.filter(f => f.code === 'I1.2.duplicate-identifier');
  const seen = await assess(capture([item('booking', 'requirement', body)]), { id: 'booking' });
  assert.deepEqual(duplicates(seen), []);
  assert.equal(seen.withheld['I1.2.duplicate-identifier'], 1);
  // Two definitions in a field read in full: the duplicate stands, whatever else was not read.
  const whole = await assess(capture([item('booking', 'requirement',
    field('body', 'markdown', 'FR-001: Book.\n\nFR-001: Refund.'), value('criteria', 'html', '<h3>FR-002 Refund</h3><p hidden>Why.</p>'))]), { id: 'booking' });
  assert.equal(duplicates(whole).length, 1);
});

test('a reference on a line of a field read in part is not denied', async () => {
  const code = (content: object[]) => JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'codeBlock', content }] });
  // Each loses the words that qualify the ID as one of another specification.
  const bodies = [
    ['html', '<h3><div hidden>SPEC-7</div>FR-009 log</h3>'],
    ['html', '<pre><span hidden>SPEC-7 </span>FR-009</pre>'],
    ['adf-json', code([{ type: 'mention', attrs: { text: 'SPEC-7' } }, { type: 'text', text: ' FR-009' }])],
  ] as const;
  const other = item('other', 'requirement', field('body', 'markdown', 'FR-009: The system MUST log.'));
  for (const [format, original] of bodies) for (const [items, finding] of [[[], 'I2.3.undefined-reference'], [[other], 'I2.3.defined-outside-scope']] as const) {
    const result = await assess(capture([only(field('body', 'markdown', 'FR-001: The system MUST book.')),
      item('work', 'task', value('body', format, original)), ...items]), { id: 'booking', items: ['work'] });
    assert.deepEqual(result.assessment.findings.filter(f => f.code === finding), [], `${finding} ${original}`);
    assert.equal(result.withheld[finding], 1, `${finding} ${original}`);
  }
});

/** A GitHub Project card that cannot be part of a feature, as the capture records it. */
const ineligible = (id: string, why: 'pull-request' | 'archived', kind: Kind = 'task', ...fields: Field[]): LifecycleItemV1 => item(id, kind,
  value('project-item-type', 'text', why === 'pull-request' ? 'PULL_REQUEST' : 'ISSUE'),
  value('project-archived', 'text', String(why === 'archived')), ...fields);

test('17. a field that does not apply to the type is read, and unknown is not', async () => {
  const read = field('body', 'markdown', description);
  const none: Field = { id: 'criteria', coverage: 'not-applicable' };
  assert.equal(itemCoverage([read, none], true), 'observed');
  assert.equal(itemCoverage([read, { id: 'criteria', coverage: 'absent' }, none], true), 'observed');
  assert.equal(itemCoverage([read, unknownField('criteria')], true), 'partial');
  assert.equal(itemCoverage([read, none], false), 'partial');
  const booked = { ...booking(), fields: [read, none], coverage: itemCoverage([read, none], true) };
  const result = await assess(capture([booked, design(), work()]));
  assert.deepEqual(result.unread, []);
  assert.notEqual(result.assessment.summary.score, null);
});

test('18. a pull request as the only task candidate makes no tasks and no total, and is not unread', async () => {
  const pull = ineligible('pr', 'pull-request', 'task', value('title', 'text', 'Store bookings'));
  const result = await assess(capture([booking(), design(), pull]), { ...feature, items: ['pr'] });
  assert.equal(result.assessment.summary.score, null);
  assert.deepEqual(result.missing, ['tasks']);
  assert.deepEqual(result.unread, []);
  assert.deepEqual(result.ineligible, [{ itemId: 'pr', reason: 'pull-request' }]);
  assert.ok(result.documents.every(document => document.itemId !== 'pr'));
  assert.ok(result.assessment.artifacts.every(artifact => artifact.role !== 'tasks'));
});

test('19. a pull request body defines no ID, as a member or outside the feature', async () => {
  const pull = ineligible('pr', 'pull-request', 'requirement', field('body', 'markdown', 'FR-001: The system MUST log.'));
  const cites = item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-001)'));
  const snapshot = capture([only(field('body', 'markdown', 'Why.')), pull, cites]);
  for (const items of [['work'], ['work', 'pr']]) {
    const result = await assess(snapshot, { id: 'booking', items });
    assert.deepEqual(result.assessment.findings.map(f => f.code).filter(code => code.startsWith('I2.3')), ['I2.3.undefined-reference']);
    assert.ok(result.documents.every(document => document.itemId !== 'pr'));
  }
});

test('20. an archived Issue with a body gives no specification, and unread text of one does not count', async () => {
  const old = ineligible('old', 'archived', 'requirement', field('body', 'markdown', description));
  const alone = await assess(capture([old, design(), work()]), { id: 'old', items: ['work'], plan: { from: 'item', itemId: 'design' } });
  assert.deepEqual(alone.missing, ['spec']);
  assert.deepEqual(alone.unread, []);
  assert.deepEqual(alone.ineligible, [{ itemId: 'old', reason: 'archived' }]);
  const unreadOld = ineligible('old', 'archived', 'requirement', unknownField('body'));
  const cites = item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-009)'));
  const result = await assess(capture([booking(), cites, unreadOld]), { id: 'booking', items: ['work'] });
  assert.equal(result.identity.outsideUnread, false);
  assert.ok(result.assessment.findings.some(f => f.code === 'I2.3.undefined-reference'));
  assert.deepEqual([result.unread, result.ineligible], [[], []]);
});

test('21. an ineligible item chosen as the plan is no plan', async () => {
  const old = ineligible('old', 'archived', 'requirement', field('design', 'markdown', planText));
  const result = await assess(capture([booking(), work(), old]), { ...feature, plan: { from: 'item', itemId: 'old' } });
  assert.deepEqual(result.missing, ['plan']);
  assert.deepEqual(result.unread, []);
  assert.equal(result.identity.plan, null);
  assert.deepEqual(result.ineligible, [{ itemId: 'old', reason: 'archived' }]);
  assert.deepEqual(result.documents.map(document => document.itemId).sort(), ['booking', 'work']);
});

test('22. drafts stay eligible, and only a GitHub capture is read this way', async () => {
  const draft = item('d', 'requirement', value('project-item-type', 'text', 'DRAFT_ISSUE'), value('project-archived', 'text', 'false'));
  assert.equal(ineligibleCard('github-projects', draft), undefined);
  assert.equal(ineligibleCard('github-projects', ineligible('p', 'pull-request')), 'pull-request');
  assert.equal(ineligibleCard('github-projects', ineligible('a', 'archived')), 'archived');
  for (const provider of ['jira-cloud', 'azure-devops'] as const) assert.equal(ineligibleCard(provider, ineligible('p', 'pull-request')), undefined);
  assert.equal(ineligibleCard('github-projects', undefined), undefined);
});

const issueCard = issueContent('I_1', c1);
const readCards = async (second: object) => githubCapture(second as { content: unknown });

test('23. an archived card that is also redacted or without content stays unread, which credits less', async () => {
  for (const [second, reason] of [[{ type: 'REDACTED', isArchived: true, content: null }, 'forbidden'],
    [{ isArchived: true, content: null }, 'not-received']] as const) {
    const snapshot = await readCards(second);
    assert.equal(ineligibleCard('github-projects', snapshot.items[1]), undefined);
    const mappings: SourceProfileV1 = { schemaVersion: '1.1', mode: 'external-only', source: snapshot.source, scope: snapshot.scope, bindings: [],
      fields: [mapping('requirement', 'body', 'requirement'), mapping('task', 'body', 'requirement')] };
    const result = await assess(snapshot, { id: 'C0', items: ['C1', 'D'] }, mappings);
    assert.deepEqual(result.ineligible, []);
    assert.deepEqual(result.unread.filter(entry => entry.itemIds.includes('C1')).map(entry => entry.reason), [reason]);
  }
});

test('24. eligibility changes nothing of the capture: its bytes and hash are those of before', async () => {
  const snapshot = await readCards({ isArchived: true, content: issueCard });
  const before = snapshotJson(snapshot);
  const mappings: SourceProfileV1 = { schemaVersion: '1.1', mode: 'external-only', source: snapshot.source, scope: snapshot.scope, bindings: [],
    fields: [mapping('requirement', 'body', 'requirement'), mapping('task', 'body', 'requirement')] };
  const result = await assess(snapshot, { id: 'C0', items: ['C1', 'D'] }, mappings);
  assert.deepEqual(result.ineligible, [{ itemId: 'C1', reason: 'archived' }]);
  assert.equal(snapshotJson(snapshot), before);
  assert.equal(snapshotJson(parseSourceSnapshot(before)), before);
  assert.equal(snapshot.items[1].kind, 'task');
  // Read on develop, before eligibility existed.
  assert.equal(snapshot.revision.value, 'b14ed13ab453a36e3ad20abbaf76922a5149dea8cf76fa5085f3fb1602a2ef41');
  assert.equal(await contentHash(snapshotJson({ ...snapshot, capturedAt: time })), '277439850ef34ead9ddfdabd5fceebd12fe0ce919d40d510d766ff7290f3ac18');
});

const log = 'FR-001: The system MUST log.';
const citesLog = () => item('work', 'task', field('body', 'markdown', '- [ ] T001 Log (FR-001)'));
const why = () => only(field('body', 'markdown', 'Why.'));
/** No body mapping for tasks: an archived Issue is read as a task, and what it defines still shows. */
const noTaskBody = profileOf(baseFields.filter(m => m.itemKind !== 'task'));

test('25. a card outside the feature that defines a cited, undefined ID is listed apart from the members', async () => {
  for (const kind of ['requirement', 'task'] as const) for (const mappings of [profile, noTaskBody]) {
    const old = ineligible('old', 'archived', kind, field('body', 'markdown', log));
    const spare = ineligible('spare', 'archived', kind, field('body', 'markdown', 'FR-002: The system MUST log.'));
    // The repository plan cites, so that the citation is read whatever the profile maps for tasks.
    const result = await assess(capture([why(), old, spare]),
      { id: 'booking', plan: { from: 'repository', path: 'docs/plan.md', content: '# Plan\n\n- Phase 1: log for FR-001.' } }, mappings);
    assert.deepEqual(result.assessment.findings.map(f => f.code).filter(code => code.startsWith('I2.3')), ['I2.3.undefined-reference']);
    assert.deepEqual(result.ineligible, [{ itemId: 'old', reason: 'archived', defines: ['FR-001'] }], `${kind} ${mappings === profile}`);
  }
  // A member keeps its mark; a card that defines an ID that the feature defines itself is not listed.
  const old = ineligible('old', 'archived', 'requirement', field('body', 'markdown', log));
  const member = await assess(capture([why(), old, citesLog()]), { id: 'booking', items: ['old', 'work'] });
  assert.deepEqual(member.ineligible, [{ itemId: 'old', reason: 'archived' }]);
  const defined = await assess(capture([only(field('body', 'markdown', log)), old, citesLog()]), { id: 'booking', items: ['work'] });
  assert.deepEqual(defined.ineligible, []);
  // Also when an item that can be part of the feature defines it too.
  const other = item('other', 'requirement', field('body', 'markdown', log));
  const both = await assess(capture([why(), old, other, citesLog()]), { id: 'booking', items: ['work'] });
  assert.deepEqual(both.ineligible, [{ itemId: 'old', reason: 'archived', defines: ['FR-001'] }]);
});

test('25b. a card with its definitions under a task mapping only is listed too', async () => {
  const old = ineligible('old', 'archived', 'task', field('notes', 'markdown', log));
  const result = await assess(capture([why(), old, citesLog()]), { id: 'booking', items: ['work'] },
    profileOf([...baseFields, mapping('task', 'notes', 'requirement')]));
  assert.deepEqual(result.ineligible.map(entry => entry.itemId), ['old']);
});

test('26. the ID covers the excluded cards, and a confirmation still follows the cited text', async () => {
  const snapshot = capture([booking(), design(), work(), ineligible('x', 'archived'), ineligible('p', 'pull-request')]);
  const without = await assess(snapshot);
  const archived = await assess(snapshot, { ...feature, items: ['work', 'x'] });
  const other = await assess(capture([booking(), design(), work(), ineligible('x', 'pull-request')]), { ...feature, items: ['work', 'x'] });
  assert.equal(new Set([without, archived, other].map(result => result.assessment.id)).size, 3);
  const confirmation = await confirmLifecyclePractice(without, { practiceId: 'E1.2', evidence: [{ path: without.documents[0].path, line: 1 }],
    reviewer: 'Ana', revision: without.assessment.id, confirmedAt: '2026-12-31T10:00:00Z' });
  const state = (result: LifecycleAssessment) => creditFor(result.assessment, [confirmation]).records[0].state;
  assert.notEqual(state(without), 'stale');
  assert.equal(state(archived), state(without));
});

test('27. an imported pull request is known by its type, and an archived card without content is unread', async () => {
  const of = (type: string, ...fields: Field[]) => ({ ...item('c', 'requirement', ...fields), type: { name: type } });
  const is = (card: LifecycleItemV1) => ineligibleCard('github-projects', card);
  assert.equal(is(of('PullRequest')), 'pull-request');
  assert.equal(is(of('PullRequest', unknownField('project-item-type'))), 'pull-request');
  // What the field records wins over the type.
  assert.equal(is(of('PullRequest', value('project-item-type', 'text', 'ISSUE'))), undefined);
  assert.equal(is(of('Issue')), undefined);
  // A limit: an archive state that was not received leaves the card eligible.
  assert.equal(is(of('Issue', unknownField('project-archived'))), undefined);
  // Both: the pull request is named, as archiving can be undone.
  assert.equal(is(ineligible('b', 'archived')), 'archived');
  assert.equal(is(of('Issue', value('project-item-type', 'text', 'PULL_REQUEST'), value('project-archived', 'text', 'true'))), 'pull-request');
  for (const kind of ['specification', 'requirement', 'task', 'decision'] as const) {
    const blank = ineligible('old', 'archived', kind, unknownField('content-id'), field('body', 'markdown', log));
    assert.equal(is(blank), undefined, kind);
    const result = await assess(capture([why(), blank]), { id: 'booking', items: ['old'] });
    assert.deepEqual([result.unread.map(entry => [entry.reason, entry.itemIds]), result.ineligible], [[['not-received', ['old']]], []], kind);
    assert.ok(result.documents.every(document => document.itemId !== 'old'), kind);
  }
});

test('28. a field that is forbidden leaves its item partial', () => {
  assert.equal(itemCoverage([{ id: 'body', coverage: 'forbidden' }], true), 'partial');
});
