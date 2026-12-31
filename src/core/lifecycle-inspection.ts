import { t } from './i18n.js';
import {
  formatUnprovenText, inspectSourceSnapshot, snapshotJson, snapshotText, unprovenFormats, type SourceSnapshotV1,
} from './lifecycle.js';
import { checkSourceProfile, type FileStates, type rebindProfile, type SourceProfileV1 } from './lifecycle-profile.js';
import { checkFeatures } from './lifecycle-features.js';
import { lifecycleImpact } from './lifecycle-impact.js';
import { lifecycleStatus, lifecycleStatusText, type LifecycleView } from './lifecycle-status.js';
import type { Language } from './types.js';

export function inspectLifecycle(snapshot: SourceSnapshotV1, itemId?: string, profile?: SourceProfileV1, base?: SourceSnapshotV1,
  report?: LifecycleView, files?: FileStates) {
  const view = inspectSourceSnapshot(snapshot, itemId);
  const checks = profile && {
    ...checkSourceProfile(profile, snapshot, files),
    ...(profile.features && { features: checkFeatures(profile, snapshot, files) }),
  };
  return {
    ...view,
    ...(checks && { profile: itemId === undefined ? checks : {
      fields: checks.fields.filter(field => field.itemKind === view.items[0]?.kind),
      bindings: checks.bindings.filter(binding => binding.itemId === itemId),
      ...(checks.features && { features: checks.features.filter(feature => feature.id === itemId ||
        feature.items?.some(entry => entry.itemId === itemId) ||
        (feature.plan?.from === 'item' && feature.plan.itemId === itemId)) }),
    } }),
    ...(base && { impact: lifecycleImpact(snapshot, base, itemId) }),
    ...(report && { status: lifecycleStatus(snapshot, report, itemId, profile) }),
  };
}

const associationKeys = {
  matched: 'lifecycle.binding-matched',
  ambiguous: 'lifecycle.binding-ambiguous',
  unknown: 'lifecycle.binding-unknown',
  missing: 'lifecycle.binding-missing',
} as const;
const fileKeys = {
  present: 'lifecycle.file-present',
  missing: 'lifecycle.file-missing',
  unreadable: 'lifecycle.file-unreadable',
  unchecked: 'lifecycle.file-unchecked',
} as const;
const changeKeys = {
  scope: 'lifecycle.rebind.kept',
  origin: 'lifecycle.rebind.domain',
  project: 'lifecycle.rebind.project',
  provider: 'lifecycle.rebind.provider',
} as const;

export function lifecycleRebindText(result: ReturnType<typeof rebindProfile>, language: Language) {
  if (result.change === 'none') return t(language, 'lifecycle.rebind.none');
  const identity = ({ source, scope }: typeof result.previous) => t(language, 'lifecycle.rebind.identity', {
    provider: snapshotJson(source.provider), origin: snapshotJson(source.origin),
    project: snapshotJson(source.projectId), scope: snapshotJson(scope),
  });
  return [
    t(language, 'lifecycle.rebind.previous', { identity: identity(result.previous) }),
    t(language, 'lifecycle.rebind.next', { identity: identity(result.next) }),
    t(language, result.change === 'origin' && result.next.source.provider === 'jira-cloud'
      ? 'lifecycle.rebind.site' : changeKeys[result.change], { ...result.dropped }),
    t(language, 'lifecycle.rebind.proposed'),
    snapshotJson(result.profile, 2),
  ].join('\n');
}

const fieldStateKeys = {
  changed: 'lifecycle.field-changed',
  'revision-changed': 'lifecycle.revision-changed',
  'presence-changed': 'lifecycle.presence-changed',
  unknown: 'lifecycle.unknown',
} as const;

/** `capture` is the snapshot that the view comes from: the view of a selected item does not list the other items. */
export function lifecycleInspectionText(view: ReturnType<typeof inspectLifecycle>, language: Language,
  capture: Pick<SourceSnapshotV1, 'items'>) {
  // One state, two facts: the capture does not hold the item, or holds it without its content.
  const captured = new Set(capture.items.map(item => item.id));
  const association = (itemId: string, state: keyof typeof associationKeys) => t(language,
    state === 'unknown' && !captured.has(itemId) ? 'lifecycle.binding-uncaptured' : associationKeys[state]);
  // A report lists the items itself, under the header of the capture.
  const lines = view.status
    ? [snapshotText({ ...view, items: [] }, language), lifecycleStatusText(view.status, language)]
    : [snapshotText(view, language)];
  if (view.status) {
    const reported = new Set(view.status.items.map(item => item.id));
    for (const item of capture.items.filter(item => reported.has(item.id))) {
      for (const id of unprovenFormats(item)) lines.push(`- ${snapshotJson(item.id)} ${formatUnprovenText(id, language)}`);
    }
  }
  if (view.profile) {
    lines.push(t(language, 'lifecycle.profile-heading'));
    for (const entry of view.profile.bindings) {
      const label = entry.currentKey ? `${snapshotJson(entry.itemId)} · ${snapshotJson(entry.currentKey)}` : snapshotJson(entry.itemId);
      const file = entry.file ? ` · ${snapshotJson(entry.localPath)}: ${t(language, fileKeys[entry.file])}` : '';
      lines.push(`- ${label} ${association(entry.itemId, entry.state)}${file}`);
    }
    for (const field of view.profile.fields) {
      lines.push(t(language, 'lifecycle.field-authority', {
        field: snapshotJson(field.fieldId), itemKind: field.itemKind,
        authority: t(language, field.authority === 'local' ? 'lifecycle.local-authority' : 'lifecycle.external-authority'),
      }));
    }
    if (view.profile.features?.length) lines.push(t(language, 'lifecycle.features-heading'));
    for (const feature of view.profile.features ?? []) {
      const member = (itemId: string, state: keyof typeof associationKeys, shared?: true) => ({
        item: snapshotJson(itemId),
        state: association(itemId, state) + (shared ? ` · ${t(language, 'lifecycle.feature-shared')}` : ''),
      });
      lines.push(t(language, 'lifecycle.feature', member(feature.id, feature.state, feature.shared)));
      for (const entry of feature.items ?? []) {
        lines.push(t(language, 'lifecycle.feature-item', member(entry.itemId, entry.state, entry.shared)));
      }
      if (!feature.items) lines.push(t(language, 'lifecycle.feature-default'));
      const plan = feature.plan;
      if (!plan) lines.push(t(language, 'lifecycle.feature-no-plan'));
      else if (plan.from === 'item') lines.push(t(language, 'lifecycle.feature-plan-item', member(plan.itemId, plan.state)));
      else {
        lines.push(t(language, 'lifecycle.feature-plan-file', { path: snapshotJson(plan.path), state: t(language, fileKeys[plan.file]) }));
      }
    }
  }
  if (view.impact) {
    lines.push(t(language, 'lifecycle.impact-heading', { revision: snapshotJson(view.impact.baseline.value) }));
    for (const field of view.impact.fields) {
      lines.push(`- ${snapshotJson(field.itemId)} / ${snapshotJson(field.fieldId)} ${t(language, fieldStateKeys[field.state])}`);
    }
    for (const itemId of view.impact.itemsUnavailable) {
      lines.push(t(language, 'lifecycle.item-unavailable', { item: snapshotJson(itemId) }));
    }
    for (const link of view.impact.links.filter(link => link.coverage === 'unknown')) {
      lines.push(t(language, 'lifecycle.link-unknown', { from: snapshotJson(link.from), to: snapshotJson(link.to) }));
    }
    for (const { itemId, before, after } of view.impact.parentChanges ?? []) {
      const none = t(language, 'lifecycle.view.noParent');
      lines.push(t(language, 'lifecycle.view.parentChanged',
        { item: snapshotJson(itemId), before: before === null ? none : snapshotJson(before), after: after === null ? none : snapshotJson(after) }));
    }
    for (const { itemId, added, removed } of view.impact.linkChanges ?? []) {
      lines.push(t(language, 'lifecycle.view.linksChanged', { item: snapshotJson(itemId), added: added.length, removed: removed.length }));
    }
    for (const entry of view.impact.affected) {
      lines.push(t(language, 'lifecycle.affected', { item: snapshotJson(entry.itemId), via: snapshotJson(entry.via) }));
    }
  }
  return lines.join('\n');
}
