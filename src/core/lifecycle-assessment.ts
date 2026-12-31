import { analyze, definitionsIn, dimensionScore, ENGINE_VERSION, RUBRIC_VERSION, totalOf } from './analyze.js';
import { byCodePoint, contentHash } from './artifacts.js';
import { PRACTICES } from './catalog.js';
import { ConfirmationError, createConfirmation, type Confirmation, type ConfirmationInput } from './confirmation.js';
import { render } from './i18n.js';
import { LimitError } from './limits.js';
import { redactedCard, unreadOf, type LifecycleItemV1, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import type { SourceProfileV1 } from './lifecycle-profile.js';
import {
  holdsPlanFields, itemPath, PROJECTION_VERSION, projectLifecycle, projectPlan, sourcePath,
  type LineOrigin, type ProjectedDocument,
} from './lifecycle-projection.js';
import type { Artifact, Assessment, PracticeResult, Role } from './types.js';

/** A feature to assess: its members are `id` and `items`. */
export interface FeatureChoice {
  id: string;
  items?: readonly string[];
  /** A repository plan is read by the host; one without content was not read. */
  plan?: { from: 'item'; itemId: string } | { from: 'repository'; path: string; content?: string };
}
export interface UnreadText {
  /** The roles that the text could belong to; none when it is only listed. */
  roles: Role[];
  reason: 'partial' | 'unknown' | 'unsupported' | 'forbidden' | 'not-mapped' | 'not-recorded'
    | 'type-not-mapped' | 'outside-scope' | 'not-received' | 'limit';
  itemIds: string[]; fieldId?: string; path?: string; count?: number; type?: { name: string; id?: string };
}
export interface LifecycleAssessment {
  featureId: string;
  /** The analyzer's result without what unread text could change. Its `id` is the hash of `identity`. */
  assessment: Assessment;
  identity: AssessmentIdentity;
  missing: ('spec' | 'plan' | 'tasks')[];
  unread: UnreadText[];
  /** Findings that unread text could contradict: code and number. */
  withheld: Record<string, number>;
  documents: ProjectedDocument[];
  repositoryPlan?: { path: string; content: string };
}
type FieldIdentity = [fieldId: string, role: string, state: string, revision: unknown, hash: string | null];
export interface AssessmentIdentity {
  projection: string; engine: string; rubric: string;
  source: SourceSnapshotV1['source']; scope: string; feature: string;
  members: [id: string, kind: string | null, fields: FieldIdentity[]][];
  plan: { from: 'item'; itemId: string; fields: FieldIdentity[] } | { from: 'repository'; path: string; hash: string | null } | null;
  unread: UnreadText[];
  content: string;
}

type RequiredRole = 'spec' | 'plan' | 'tasks';
const REQUIRED: readonly RequiredRole[] = ['spec', 'plan', 'tasks'];
const roleOfKind: Record<LifecycleItemV1['kind'], Role> = { specification: 'spec', requirement: 'spec', task: 'tasks', decision: 'context' };
/** Where the text of a member that was never seen could belong. */
const MEMBER_ROLES: Role[] = ['spec', 'tasks', 'context'];

/**
 * Whether a document makes its role present. Owner decision (#276): an item that was read but holds no text, such as a
 * task with only a title, does, as an empty local file does. To require text, return `document.content.trim() !== ''`.
 */
const makesRolePresent = (_document: ProjectedDocument): boolean => true;

/**
 * What becomes of a `partial` status when unread text meets the practice. `partial` is not safe by itself: unread text
 * can turn it into `supported` or `missing`.
 */
const ALWAYS_KEPT = new Set([
  'E1.2', 'E1.4', 'E2.1', // A line with the fault and a line without it are already there.
  'I2.3', 'I2.4', 'I3.1', 'C1.2',
]);
/** More text can make them `supported`. I1.1 too: the documents read in full can give `partial` without holding any
 *  specification, plan or tasks, whose shape is what it verifies. */
const NEVER_KEPT = new Set(['I1.1', 'C1.1', 'C1.3', 'C2.1', 'C2.2', 'C2.3']);
/** Kept only if the documents that were read in full also give `partial` by themselves. */
const ASKED_AGAIN = new Set(['I1.2', 'I2.2', 'P2.1']);

const rolesOf = new Map(PRACTICES.map(practice => [practice.id, practice.roles]));

/**
 * Whether a line of evidence stands whatever the unread text holds: any line but a heading does, and so does a heading
 * whose text follows it in the same field, when that field was read in full. Every line of a document read in full does.
 */
function stands(parts: readonly Part[], { path, line }: { path: string; line: number }): boolean {
  const part = parts.find(candidate => candidate.artifact.path === path);
  if (!part) return false;
  if (!part.document || readInFull(part.document)) return true;
  const lines = part.artifact.content.split('\n');
  if (!/^\s*#/.test(lines[line - 1])) return true;
  const origin = part.document.lines;
  const next = lines.findIndex((text, index) => index >= line && text.trim());
  const field = origin[line - 1]?.fieldId;
  return next >= 0 && origin[next]?.fieldId === field && !part.document.fields.some(f => f.fieldId === field && f.read && f.partial);
}
const readInFull = (document: ProjectedDocument) => document.fields.length > 0 &&
  document.fields.every(field => field.read ? !field.partial : field.coverage === 'absent' || field.coverage === 'not-applicable');

/** The practices and dimensions of `raw` without what the unread text could change. */
async function withoutUnread(raw: Assessment, parts: readonly Part[], unreadRoles: ReadonlySet<Role>,
  again: () => Promise<Assessment>): Promise<PracticeResult[]> {
  const present = new Set(parts.map(part => part.artifact.role));
  let second: Assessment | undefined;
  const practices: PracticeResult[] = [];
  for (const practice of raw.practices) {
    const needed = rolesOf.get(practice.id)!;
    const roles = needed.filter(role => unreadRoles.has(role));
    let unknown = false;
    if (roles.length) {
      if (practice.status === 'missing' || practice.status === 'supported') unknown = true;
      else if (practice.status === 'unknown') unknown = roles.some(role => !present.has(role));
      else if (practice.status === 'partial' && !ALWAYS_KEPT.has(practice.id)) {
        if (NEVER_KEPT.has(practice.id)) unknown = true;
        else if (ASKED_AGAIN.has(practice.id)) {
          second ??= await again();
          unknown = second.practices.find(p => p.id === practice.id)!.status !== 'partial';
        } else unknown = !practice.evidence.some(evidence => stands(parts, evidence));
      }
    }
    practices.push(!unknown ? practice : { ...practice, status: 'unknown', evidence: [],
      reasonCode: 'reason.unread-text', reasonParams: { roles }, reason: render('en', 'reason.unread-text', { roles }) });
  }
  return practices;
}

/** The dimensions and the summary that follow from the adjusted practices, by the engine's own rules. */
function totals(raw: Assessment, practices: PracticeResult[]): Pick<Assessment, 'practices' | 'dimensions' | 'summary'> {
  const dimensions = raw.dimensions.map(dimension => {
    const rows = practices.filter(p => p.dimension === dimension.id && p.status !== 'not_applicable');
    const evaluated = rows.filter(p => p.status !== 'unknown').length;
    const score = !rows.length || evaluated !== rows.length ? null : dimensionScore(rows.map(p => p.status));
    return { ...dimension, score, evaluated };
  });
  const count = (status: PracticeResult['status']) => practices.filter(p => p.status === status).length;
  return {
    practices, dimensions,
    summary: {
      ...raw.summary,
      score: dimensions.every(d => d.score !== null) ? totalOf(dimensions.map(d => d.score!)) : null,
      assessedDimensions: dimensions.filter(d => d.score !== null).length,
      supported: count('supported'), partial: count('partial'), missing: count('missing'), unknown: count('unknown'),
    },
  };
}

/** A document for the analyzer, with what was not read of it. */
interface Part { role: Role; document?: ProjectedDocument; artifact: Artifact }

async function fieldIdentities(item: LifecycleItemV1 | undefined, document: ProjectedDocument): Promise<FieldIdentity[]> {
  const rows = await Promise.all(document.fields.map(async (field): Promise<FieldIdentity> => {
    const value = item?.fields.find(candidate => candidate.id === field.fieldId);
    const evidence = value?.coverage === 'observed' ? value.evidence : undefined;
    return [field.fieldId, field.role, field.read ? field.partial ? 'partial' : 'read' : field.coverage,
      evidence?.revision ?? null, evidence ? await contentHash(evidence.original) : null];
  }));
  return rows.sort((a, b) => byCodePoint(a[0], b[0]));
}

/** What the analyzer could not see of one item, as the role that its document has. */
function unreadFields(document: ProjectedDocument, role: Role): UnreadText[] {
  const itemIds = [document.itemId];
  if (!document.fields.length) return [{ roles: [role], reason: 'not-mapped', itemIds }];
  return document.fields.flatMap((field): UnreadText[] => {
    const reason = field.read ? field.partial && 'partial'
      : field.coverage !== 'absent' && field.coverage !== 'not-applicable' && field.coverage;
    return reason ? [{ roles: [role], reason, itemIds, fieldId: field.fieldId }] : [];
  });
}

async function assessFeature(snapshot: SourceSnapshotV1, profile: SourceProfileV1, feature: FeatureChoice,
  projected: ReadonlyMap<string, ProjectedDocument>, specDefinitions: ReturnType<typeof definitionsIn>): Promise<() => Promise<LifecycleAssessment>> {
  // A redacted card discloses nothing, not even its kind: no item was seen, and the reason is that access is missing.
  const cards = new Set(snapshot.items.filter(item => redactedCard(snapshot.source.provider, item)).map(item => item.id));
  const items = new Map(snapshot.items.filter(item => !cards.has(item.id)).map(item => [item.id, item]));
  const featureId = itemPath(snapshot.source, feature.id);
  const members = [...new Set([feature.id, ...feature.items ?? []])].sort(byCodePoint);
  const left = unreadOf(snapshot) ?? [];
  const asArtifact = (path: string, content: string, role: Role): Artifact =>
    ({ path, content, role, framework: 'generic', featureId, archived: false });
  const unread: UnreadText[] = [];
  const parts: Part[] = [];
  const identities: AssessmentIdentity['members'] = [];
  const neverSeen = (itemId: string, roles: Role[]): UnreadText => {
    if (cards.has(itemId)) return { roles, reason: 'forbidden', itemIds: [itemId] };
    const entry = left.find(candidate => candidate.itemIds.includes(itemId));
    return { roles, reason: entry?.reason ?? 'not-received', itemIds: [itemId], ...entry?.type && { type: entry.type } };
  };

  const chosen = feature.plan?.from === 'item' ? feature.plan.itemId : undefined;
  const chosenItem = chosen === undefined ? undefined : items.get(chosen);
  /** A plan item without plan fields gives its description and criteria to the plan, so they leave the specification. */
  const moved = chosenItem && !holdsPlanFields(profile, chosenItem.kind) ? chosen : undefined;
  for (const id of members) {
    const item = items.get(id);
    if (!item) {
      unread.push(neverSeen(id, MEMBER_ROLES));
      identities.push([id, null, []]);
      continue;
    }
    const document = projected.get(id)!;
    for (const mapping of profile.fields) {
      if (id === chosen || mapping.itemKind !== item.kind || (mapping.role !== 'design' && mapping.role !== 'plan')) continue;
      const field = item.fields.find(candidate => candidate.id === mapping.fieldId);
      if (field && field.coverage !== 'absent' && field.coverage !== 'not-applicable')
        unread.push({ roles: [], reason: 'not-mapped', itemIds: [id], fieldId: field.id });
    }
    if (id === moved) { identities.push([id, item.kind, []]); continue; }
    const role = roleOfKind[item.kind];
    unread.push(...unreadFields(document, role));
    parts.push({ role, document, artifact: asArtifact(document.path, document.content, role) });
    identities.push([id, item.kind, await fieldIdentities(item, document)]);
  }

  let plan: AssessmentIdentity['plan'] = null;
  let repositoryPlan: LifecycleAssessment['repositoryPlan'];
  if (feature.plan?.from === 'repository') {
    const { path, content } = feature.plan;
    if (content === undefined) unread.push({ roles: ['plan'], reason: 'not-received', itemIds: [], path });
    else {
      repositoryPlan = { path, content };
      parts.push({ role: 'plan', artifact: asArtifact(path, content, 'plan') });
    }
    plan = { from: 'repository', path, hash: content === undefined ? null : await contentHash(content) };
  } else if (chosen !== undefined) {
    let fields: FieldIdentity[] = [];
    if (!chosenItem) unread.push(neverSeen(chosen, ['plan']));
    else {
      const document = projectPlan(snapshot, profile, chosen);
      unread.push(...unreadFields(document, 'plan'));
      parts.push({ role: 'plan', document, artifact: asArtifact(document.path, document.content, 'plan') });
      fields = await fieldIdentities(chosenItem, document);
    }
    plan = { from: 'item', itemId: chosen, fields };
  }

  // What the capture left out. A named member is above; a named item that is not a member was left out by the person.
  for (const entry of left) {
    const type = entry.type && { type: entry.type };
    const others = entry.itemIds.filter(id => !members.includes(id) && id !== chosen).sort(byCodePoint);
    if (others.length) unread.push({ roles: [], reason: entry.reason, itemIds: others, ...type });
    const unnamed = entry.count === undefined ? undefined : entry.count - entry.itemIds.length;
    if (unnamed === 0) continue;
    unread.push({ roles: entry.reason === 'outside-scope' ? [] : MEMBER_ROLES, reason: entry.reason, itemIds: [],
      ...unnamed !== undefined && { count: unnamed }, ...type });
  }
  if (snapshot.schemaVersion === '1.0' && snapshot.coverage !== 'complete') unread.push({ roles: MEMBER_ROLES, reason: 'not-recorded', itemIds: [] });
  unread.sort((a, b) => byCodePoint(JSON.stringify(a), JSON.stringify(b)));
  parts.sort((a, b) => byCodePoint(a.artifact.path, b.artifact.path));

  const own = new Set([...members, ...chosen === undefined ? [] : [chosen]].map(id => `${itemPath(snapshot.source, id)}.md`));
  const outside = specDefinitions.filter(definition => !own.has(definition.path));
  const refuse = (reason: string) => { throw new LimitError('analysis', `Feature ${feature.id}: ${reason}`); };
  if (parts.length > 500) refuse(`${parts.length} documents; the analysis limit is 500.`);
  for (const { document, artifact } of parts) if (artifact.content.length > 1_000_000)
    refuse(`${document ? `item ${document.itemId}` : artifact.path} has a document of ${artifact.content.length} characters; the analysis limit is 1000000.`);

  return async () => {
    const present = parts.filter(part => !part.document || makesRolePresent(part.document));
    const run = (of: readonly Part[]) =>
      analyze({ name: featureId, artifacts: of.map(part => part.artifact), ...outside.length && { outside } });
    const raw = await run(present);
    const unreadRoles = new Set(unread.flatMap(entry => entry.roles));
    const holed = new Set(present.filter(part => part.document && !readInFull(part.document)).map(part => part.artifact.path));
    const practices = await withoutUnread(raw, present, unreadRoles, () => run(present.filter(part => !holed.has(part.artifact.path))));
    // A definition of a requirement, or the ID of a heading, may be in the unread text: what would deny it is withheld.
    const specUnread = unreadRoles.has('spec');
    const withheld: Record<string, number> = {};
    const findings = raw.findings.filter(finding => {
      const contradicted = specUnread && (finding.code === 'I2.3.undefined-reference' || finding.code === 'I2.3.defined-outside-scope') ||
        finding.code === 'I1.2.missing-identifier' && holed.has(finding.evidence[0].path);
      if (contradicted) withheld[finding.code] = (withheld[finding.code] ?? 0) + 1;
      return !contradicted;
    });
    const assessment: Assessment = {
      ...raw, ...totals(raw, practices), findings,
      traceability: specUnread ? raw.traceability.filter(entry => entry.resolved) : raw.traceability,
    };
    const identity: AssessmentIdentity = {
      projection: PROJECTION_VERSION, engine: ENGINE_VERSION, rubric: RUBRIC_VERSION,
      source: { provider: snapshot.source.provider, origin: snapshot.source.origin, projectId: snapshot.source.projectId },
      scope: snapshot.scope, feature: featureId, members: identities, plan, unread, content: raw.id,
    };
    return {
      featureId,
      assessment: { ...assessment, id: await contentHash(JSON.stringify(identity)) },
      identity,
      missing: REQUIRED.filter(role => !present.some(part => part.role === role) && !unreadRoles.has(role)),
      unread,
      withheld,
      documents: parts.flatMap(part => part.document ? [part.document] : []),
      ...repositoryPlan && { repositoryPlan },
    };
  };
}

/**
 * Assesses features of one capture with the local analyzer, one analysis per feature. Text that was not read never
 * moves a score. Nothing is stored. A feature that exceeds the analysis limits refuses the whole call before any
 * analysis: nothing is cut.
 */
export async function assessLifecycle(snapshot: SourceSnapshotV1, profile: SourceProfileV1, features: readonly FeatureChoice[]): Promise<LifecycleAssessment[]> {
  const projected = new Map(projectLifecycle(snapshot, profile).map(document => [document.itemId, document]));
  const specIds = new Set(snapshot.items.filter(item => roleOfKind[item.kind] === 'spec').map(item => item.id));
  const specDefinitions = definitionsIn([...projected.values()].filter(document => specIds.has(document.itemId))
    .sort((a, b) => byCodePoint(a.path, b.path))
    .map(({ path, content }) => ({ path, content, role: 'spec', framework: 'generic', featureId: sourcePath(snapshot.source), archived: false })));
  const runs = [];
  for (const feature of features) runs.push(await assessFeature(snapshot, profile, feature, projected, specDefinitions));
  const results = [];
  for (const run of runs) results.push(await run());
  return results;
}

/** Where a line of evidence comes from; nothing for a line that only shapes a document, or of a repository plan. */
export function evidenceOrigin(result: LifecycleAssessment, at: { path: string; line: number }): LineOrigin | undefined {
  return result.documents.find(document => document.path === at.path)?.lines[at.line - 1] ?? undefined;
}

/** A confirmation of a practice of provider text, with the provider revisions of the lines it cites. */
export type LifecycleConfirmation = Confirmation &
  { sources: { path: string; line: number; itemId: string; fieldId: string; revision: SourceEvidenceV1['revision'] }[] };

/**
 * A person's confirmation of a practice, bound to the projected documents it cites: the same text keeps it current
 * whatever the provider revision. A line that only shapes a document cannot be cited. Nothing is stored.
 */
export async function confirmLifecyclePractice(result: LifecycleAssessment, input: ConfirmationInput): Promise<LifecycleConfirmation> {
  const confirmation = await createConfirmation([...result.documents, ...result.repositoryPlan ? [result.repositoryPlan] : []], input);
  const sources = confirmation.evidence.flatMap(({ path, line }) => {
    if (path === result.repositoryPlan?.path) return [];
    const origin = evidenceOrigin(result, { path, line });
    if (!origin) throw new ConfirmationError('missingLine', `${path}:${line} only shapes the document: it is no line of the provider's text.`);
    return [{ path, line, itemId: origin.itemId, fieldId: origin.fieldId, revision: origin.revision }];
  });
  return { ...confirmation, sources };
}
