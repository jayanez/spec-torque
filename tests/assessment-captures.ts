// Invented captures of each provider for the tests of the assessment of a capture (#488).
import type { LifecycleItemV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';

export type Provider = SourceSnapshotV1['source']['provider'];
const revision = { kind: 'provider' as const, value: 'r41' };
const observed = (id: string, original: string) => ({ id, coverage: 'observed' as const, evidence: { format: 'markdown' as const, original, firstLine: 1, revision } });

export const SPEC = `## Goal

Guests confirm a room booking online without calling the hotel.

## Requirements

- FR-001: The system MUST send a confirmation email within 60 seconds of a paid booking.
- FR-002: The system MUST release an unpaid room after 15 minutes.
- The confirmation page should be fast.

## Out of scope

Group bookings of more than 8 rooms.

> "Just make it quick", said the front desk.`;
export const PLAN = `## Approach

Queue one email job for each paid booking (FR-001) and expire holds with a scheduled task (FR-002).

## Constitution Check

No new service is added.`;
export const TASKS = `- [ ] T001 Queue the confirmation email (FR-001)
- [ ] T002 Expire unpaid holds (FR-002)`;

interface Card { id: string; key?: string; kind: LifecycleItemV1['kind']; title: string; body?: string | null; parent?: string; children?: string[] }
export function capture(provider: Provider, cards: Card[], more: Partial<SourceSnapshotV1> = {}): SourceSnapshotV1 {
  const source = { 'jira-cloud': { origin: 'https://harbour-hotel.atlassian.net', projectId: '10200' },
    'azure-devops': { origin: 'https://harbour-hotel.visualstudio.com', projectId: 'bookings' },
    'github-projects': { origin: 'https://github.com', projectId: 'PVT_harbour' } }[provider];
  const body = 'body';
  return {
    schemaVersion: '1.1', origin: 'synthetic', source: { provider, ...source }, mode: 'external-only', language: 'en',
    capturedAt: '2026-12-30T09:15:00Z', revision: { kind: 'provider', value: 'c-77' }, scope: 'Online booking', coverage: more.unread?.length || cards.some(card => card.body === null) ? 'partial' : 'complete',
    items: cards.map(card => ({
      id: card.id, ...card.key && { key: card.key }, kind: card.kind, coverage: card.body === null ? 'partial' : 'observed', dependencies: [], type: { name: 'Any' },
      fields: [observed('title', card.title), card.body === null ? { id: body, coverage: 'unknown' as const } : observed(body, card.body ?? '')],
      parent: card.parent ? { coverage: 'observed', id: card.parent } : { coverage: 'absent' },
      links: { coverage: 'observed', entries: (card.children ?? []).map(target => ({ kind: 'child' as const, name: 'child', target })) },
      stateCategory: 'open', milestones: { coverage: 'unknown' },
    })),
    unread: [], milestones: { coverage: 'unknown', entries: [] }, ...more,
  };
}

const ids: Record<Provider, { spec: Card['id']; task: string; plan: string; key: (n: number) => string | undefined }> = {
  'jira-cloud': { spec: '20012', task: '20014', plan: '20013', key: n => 'BOOK-' + n },
  'azure-devops': { spec: '312', task: '314', plan: '313', key: () => undefined },
  'github-projects': { spec: 'PVTI_a12', task: 'PVTI_a14', plan: 'PVTI_a13', key: n => 'harbour/booking#' + n },
};

/** One feature with its tasks, and a document item to give as its plan. */
export function booking(provider: Provider, change: { spec?: string | null; tasks?: string | null; more?: Partial<SourceSnapshotV1> } = {}) {
  const { spec, task, plan, key } = ids[provider];
  const children = change.tasks === null ? [] : [task];
  const cards: Card[] = [
    { id: spec, key: key(12), kind: 'specification', title: 'Online booking confirmation', body: change.spec === undefined ? SPEC : change.spec, children },
    ...change.tasks === null ? [] : [{ id: task, key: key(14), kind: 'task' as const, title: 'Confirmation tasks', body: change.tasks ?? TASKS, parent: spec }],
    { id: plan, key: key(13), kind: 'decision', title: 'Confirmation design', body: PLAN },
  ];
  return { snapshot: capture(provider, cards, change.more), spec, task, plan };
}
