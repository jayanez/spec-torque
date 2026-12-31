import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { lifecycleTextBlocks } from '../core/lifecycle-text.js';
import { contentHash } from '../core/artifacts.js';
import { snapshotJson, unprovenFormat, type SourceEvidenceV1, type SourceSnapshotV1 } from '../core/lifecycle.js';
import { requireMatchingSource, type SourceProfileV1 } from '../core/lifecycle-profile.js';
import { azureMarkdownCriteria, azureUnprovenCriteria } from './lifecycle-azure.js';
import { readSourceSnapshot } from './lifecycle-snapshot.js';

type Capture = SourceSnapshotV1;
const criteriaFields = {
  'azure-devops': 'Microsoft.VSTS.Common.AcceptanceCriteria',
  'jira-cloud': 'customfield_10042',
} as const;

function bookingText(evidence: SourceEvidenceV1) {
  const { blocks, partial } = lifecycleTextBlocks(evidence);
  if (partial) throw new Error('Cannot inspect the complete booking criteria.');
  return blocks.map(block => block.text).join(' ').replace(/\s+/gu, ' ').trim();
}

function raisedCriteria(evidence: SourceEvidenceV1) {
  const text = bookingText(evidence);
  const english = 'FR-001: The system MUST hold a booking for 30 minutes. The system MUST NOT charge an expired booking.';
  const spanish = 'RF-001: El sistema DEBE mantener una reserva durante 30 minutos. El sistema NO DEBE cobrar una reserva caducada.';
  if (text !== english && text !== spanish) throw new Error('Expected the English or Spanish lab booking criteria.');
  const duration = text === english ? '30 minutes' : '30 minutos';
  const original = evidence.original;
  const changed = original.replace(duration, duration.replace('30', '60'));
  if (original.split(duration).length !== 2 || bookingText({ ...evidence, original: changed }) !== text.replace('30', '60')) {
    throw new Error('Cannot isolate the duration in the booking criteria.');
  }
  return changed;
}

export async function makeRoundTrip(baseline: Capture, keys: string[], captured?: Capture) {
  const { provider } = baseline.source;
  if (provider === 'github-projects' || baseline.mode !== 'external-only') {
    throw new Error('Use an Azure DevOps or Jira Cloud provider capture.');
  }
  if (!keys.length || keys.some(key => !key) || new Set(keys).size !== keys.length) {
    throw new Error('Select unique story keys.');
  }
  const fieldId = criteriaFields[provider];
  const format = provider === 'azure-devops' ? 'html' : 'adf-json';
  if (captured) requireMatchingSource(captured, baseline);
  const items = [];
  for (const key of keys) {
    const matches = baseline.items.filter(item => item.key === key);
    const item = matches[0];
    const criterion = item?.fields.find(field => field.id === fieldId);
    if (provider === 'azure-devops' && criterion?.coverage === 'observed' && criterion.evidence.format === 'markdown') {
      throw new Error(azureMarkdownCriteria);
    }
    if (provider === 'azure-devops' && unprovenFormat(item, fieldId)) throw new Error(azureUnprovenCriteria);
    if (matches.length !== 1 || item.kind !== 'requirement' || criterion?.coverage !== 'observed' ||
        criterion.evidence.format !== format) {
      throw new Error('A selected story lacks an observed acceptance-criteria field.');
    }
    const original = criterion.evidence.original;
    const changed = raisedCriteria(criterion.evidence);
    if (!captured && provider === 'jira-cloud' && baseline.origin === 'export' &&
        (!criterion.evidence.historyIds || criterion.evidence.historyIds.length > 98)) {
      throw new Error('Jira history must have room for both the update and its restoration.');
    }
    if (captured) {
      const current = captured.items.find(entry => entry.id === item.id)?.fields.find(field => field.id === fieldId);
      if (provider === 'azure-devops' && unprovenFormat(captured.items.find(entry => entry.id === item.id), fieldId)) {
        throw new Error(azureUnprovenCriteria);
      }
      if (provider === 'azure-devops' && current?.coverage === 'observed' && current.evidence.format === 'markdown') {
        throw new Error(azureMarkdownCriteria);
      }
      if (current?.coverage !== 'observed' || current.evidence.format !== format) {
        throw new Error('The captured field is unavailable. Reconcile this story before proceeding.');
      }
      const observed = current.evidence.original;
      const equal = (expected: string) => expected === observed || (format === 'adf-json' &&
        isDeepStrictEqual(JSON.parse(expected), JSON.parse(observed)));
      if (!equal(changed) && !equal(original)) {
        throw new Error('The captured field differs from both approved values. Reconcile this story before proceeding.');
      }
    }
    const value = captured ? original : changed;
    items.push({ ...item, fields: [{ ...criterion, evidence: { ...criterion.evidence, original: value,
      revision: { kind: 'sha256' as const, value: await contentHash(value) } } }] });
  }
  const profile: SourceProfileV1 = {
    schemaVersion: '1.0', mode: 'hybrid', source: baseline.source, scope: baseline.scope,
    fields: [{ itemKind: 'requirement', fieldId, role: 'criteria' }],
    bindings: items.map(item => ({ itemId: item.id })),
  };
  const desired: Capture = {
    ...baseline, mode: 'hybrid', coverage: 'partial', items,
    revision: { kind: 'sha256', value: await contentHash(snapshotJson(items)) },
  };
  return { profile, desired };
}

export async function prepareLifecycleRoundTrip(args: string[]) {
  const [phase, baselinePath, keys, output, observedPath, ...extra] = args;
  if (!baselinePath || !keys || !output || extra.length ||
      (phase !== 'raise' && phase !== 'restore') || Boolean(observedPath) !== (phase === 'restore')) {
    throw new Error('Usage: spectorque lifecycle-round-trip <raise|restore> <baseline.json> <keys.csv> <new-output-dir> [observed.json]');
  }
  const baseline = await readSourceSnapshot(resolve(baselinePath));
  const observed = observedPath ? await readSourceSnapshot(resolve(observedPath)) : undefined;
  const { profile, desired } = await makeRoundTrip(baseline, keys.split(','), observed);
  await mkdir(output, { mode: 0o700 });
  await Promise.all([
    writeFile(join(output, 'profile.json'), snapshotJson(profile, 2), { flag: 'wx', mode: 0o600 }),
    writeFile(join(output, 'desired.json'), snapshotJson(desired, 2), { flag: 'wx', mode: 0o600 }),
  ]);
}
