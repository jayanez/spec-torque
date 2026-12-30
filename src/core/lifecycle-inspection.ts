import { t } from './i18n.js';
import { inspectSourceSnapshot, snapshotJson, snapshotText, type SourceSnapshotV1 } from './lifecycle.js';
import { checkSourceProfile, type SourceProfileV1 } from './lifecycle-profile.js';
import { lifecycleImpact } from './lifecycle-impact.js';
import { lifecycleStatus, lifecycleStatusText, type LifecycleView } from './lifecycle-status.js';
import type { Language } from './types.js';

export function inspectLifecycle(snapshot: SourceSnapshotV1, itemId?: string, profile?: SourceProfileV1, base?: SourceSnapshotV1,
  report?: LifecycleView) {
  const view = inspectSourceSnapshot(snapshot, itemId);
  const checks = profile && checkSourceProfile(profile, snapshot);
  return {
    ...view,
    ...(checks && { profile: itemId === undefined ? checks : {
      fields: checks.fields.filter(field => field.itemKind === view.items[0]?.kind),
      bindings: checks.bindings.filter(binding => binding.itemId === itemId),
    } }),
    ...(base && { impact: lifecycleImpact(snapshot, base, itemId) }),
    ...(report && { status: lifecycleStatus(snapshot, report, itemId, profile) }),
  };
}

const associationKeys = {
  matched: 'lifecycle.binding-matched',
  ambiguous: 'lifecycle.binding-ambiguous',
  unknown: 'lifecycle.unknown',
  missing: 'lifecycle.binding-missing',
} as const;
const fieldStateKeys = {
  changed: 'lifecycle.field-changed',
  'revision-changed': 'lifecycle.revision-changed',
  'presence-changed': 'lifecycle.presence-changed',
  unknown: 'lifecycle.unknown',
} as const;

export function lifecycleInspectionText(view: ReturnType<typeof inspectLifecycle>, language: Language) {
  // A report lists the items itself, under the header of the capture.
  const lines = view.status
    ? [snapshotText({ ...view, items: [] }, language), lifecycleStatusText(view.status, language)]
    : [snapshotText(view, language)];
  if (view.profile) {
    lines.push(t(language, 'lifecycle.profile-heading'));
    for (const entry of view.profile.bindings) {
      const label = entry.currentKey ? `${snapshotJson(entry.itemId)} · ${snapshotJson(entry.currentKey)}` : snapshotJson(entry.itemId);
      lines.push(`- ${label} ${t(language, associationKeys[entry.state])}`);
    }
    for (const field of view.profile.fields) {
      lines.push(t(language, 'lifecycle.field-authority', {
        field: snapshotJson(field.fieldId), itemKind: field.itemKind,
        authority: t(language, field.authority === 'local' ? 'lifecycle.local-authority' : 'lifecycle.external-authority'),
      }));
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
