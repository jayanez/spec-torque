import { classifyArtifact, directoryOf, listFeatures } from './artifacts.js';
import { definingId as changeDefinition, fenceStep } from './changes.js';
import { scoped } from './i18n.js';
import { definingId, definingPosition, requirementId } from './line-start.js';
import { qualifierOf, specNumber, textBefore } from './references.js';
import type { Artifact, BuilderAnswers, Framework } from './types.js';

export type BuilderErrorCode = 'missing-answers' | 'unknown-feature' | 'unsupported-layout' | 'output-exists';
/** The builder refused its answers (98b, #98; #191): `code` names why, and `message` is the text in the draft's language. */
export class BuilderError extends Error {
  constructor(readonly code: BuilderErrorCode, message: string, readonly params: Record<string, string> = {}) {
    super(message);
    this.name = 'BuilderError';
  }
}

/**
 * One ID series of a draft (#191): `prefix` and zero-padded `width` as the repository writes them, the first free number,
 * and whether the repository numbers it across features (`global`) or from 1 in each feature (`feature`).
 */
export interface IdSeries { prefix: string; width: number; next: number; numbering: 'global' | 'feature' }
/** The convention a draft follows when it is drafted against an existing feature (#191). */
export interface DraftConvention {
  /** The feature drafted against, and its framework. */
  feature: string; framework: Framework;
  /** The new feature's folder before its slug: the sibling folder and, when siblings use one, the next `NNN-` prefix. */
  folderPrefix: string;
  requirement: IdSeries;
  /** `SC-` success criteria, when the repository numbers them; otherwise acceptance criteria stay as written. */
  success: IdSeries | null;
  task: IdSeries;
}

// Without a feature to draft against, the builder keeps its own convention (98b): `specs/<slug>`, FR-001 and T-001.
const ownConvention = { folderPrefix: 'specs/', requirement: { prefix: 'FR-', width: 3, next: 1, numbering: 'feature' }, success: null, task: { prefix: 'T-', width: 3, next: 1, numbering: 'feature' } } as const;
const supported: Framework[] = ['spec-kit', 'generic'];
// The builder's own task IDs (`T-001`), which the change report's grammar does not read.
const dashTask = /T-\d+\b/y;
const taskId = (text: string) => { dashTask.lastIndex = definingPosition(text).at; return dashTask.exec(text)?.[0]; };

interface Defined { prefix: string; digits: string; feature: string }
/**
 * The IDs a repository defines: requirement families (line-start.ts) and `SC-` on specification lines, `T###` (the change
 * report's grammar, changes.ts) or `T-###` on task lines, each in a defining position and outside code fences (changes.ts).
 */
function definedIds(artifacts: readonly Artifact[]): Defined[] {
  const found: Defined[] = [];
  for (const artifact of artifacts) {
    if (artifact.archived || (artifact.role !== 'spec' && artifact.role !== 'tasks')) continue;
    let fence: string | null = null;
    for (const text of artifact.content.split(/\r?\n/)) {
      const step = fenceStep(fence, text);
      fence = step.fence;
      if (step.fenced) continue;
      const change = changeDefinition(text)?.id;
      const specId = () => definingId(text) ?? (change?.startsWith('SC-') ? change : undefined);
      const taskLineId = () => change?.startsWith('T') ? change : taskId(text);
      const id = artifact.role === 'spec' ? specId() : taskLineId();
      const parts = id && /^([A-Za-z]+-?)(\d+)$/.exec(id);
      if (parts) found.push({ prefix: parts[1].toUpperCase(), digits: parts[2], feature: artifact.featureId });
    }
  }
  return found;
}

/**
 * The series of one prefix. Where several features open with the series' lowest number (their first ID in document
 * order), each feature numbers from 1, so a new feature does too; where IDs span several features otherwise, they run on
 * globally, and an ID restated later in another feature does not change that. In one feature only, requirement IDs run
 * on (a new feature that reused them would collide where they are numbered globally); success criteria and tasks start
 * again, as in Spec Kit. Callers pass a prefix that `ids` holds.
 */
function seriesOf(ids: Defined[], prefix: string, alone: IdSeries['numbering']): IdSeries {
  const own = ids.filter(id => id.prefix === prefix);
  const lowest = Math.min(...own.map(id => Number(id.digits)));
  const first = new Map<string, Defined>();
  for (const id of own) if (!first.has(id.feature)) first.set(id.feature, id);
  const restarts = [...first.values()].filter(id => Number(id.digits) === lowest).length;
  const features = new Set(own.map(id => id.feature)).size;
  const numbering = restarts > 1 ? 'feature' : features > 1 ? 'global' : alone;
  const highest = own.reduce((top, id) => Number(id.digits) > Number(top.digits) ? id : top);
  return { prefix, width: highest.digits.length, next: numbering === 'global' ? Number(highest.digits) + 1 : 1, numbering };
}

/** The prefix written most often, first in the feature itself, then in the repository. */
function familyOf(ids: Defined[], feature: string): string | undefined {
  const count = (list: Defined[]) => {
    const tally = new Map<string, number>();
    for (const id of list) tally.set(id.prefix, (tally.get(id.prefix) ?? 0) + 1);
    return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const requirements = ids.filter(id => id.prefix !== 'SC-' && !/^T-?$/.test(id.prefix));
  return count(requirements.filter(id => id.feature === feature)) ?? count(requirements);
}

/**
 * Reads the convention of `feature` and its sibling folders from the repository's documents (#191), and from `folders`,
 * sibling folders that hold no document. Throws a BuilderError when the feature is unknown or its layout is not a folder
 * of Spec Kit or generic documents.
 */
export function readConvention(artifacts: readonly Artifact[], feature: string, language: BuilderAnswers['language'] = 'en', folders: readonly string[] = []): DraftConvention {
  return conventionOf(artifacts, definedIds(artifacts), feature, language, folders);
}

function conventionOf(artifacts: readonly Artifact[], ids: Defined[], feature: string, language: BuilderAnswers['language'], folders: readonly string[]): DraftConvention {
  const text = scoped(language, 'builder');
  const summary = listFeatures(artifacts).find(f => f.id === feature);
  if (!summary) throw new BuilderError('unknown-feature', text('unknownFeature', { feature }), { feature });
  const { framework } = summary;
  if (!supported.includes(framework) || feature === '(root)') throw new BuilderError('unsupported-layout', text('unsupportedLayout', { feature }), { feature });
  const parent = directoryOf(feature);
  const digits = specNumber(feature);
  const siblings = [...artifacts.map(a => a.featureId), ...folders].filter(id => directoryOf(id) === parent).map(id => Number(specNumber(id) ?? 0));
  const folderPrefix = parent + (digits === undefined ? '' : String(Math.max(...siblings) + 1).padStart(digits.length, '0') + '-');
  const family = familyOf(ids, feature);
  const tasks = ['T', 'T-'].find(prefix => ids.some(id => id.prefix === prefix));
  return {
    feature, framework, folderPrefix,
    requirement: family ? seriesOf(ids, family, 'global') : ownConvention.requirement,
    success: ids.some(id => id.prefix === 'SC-') ? seriesOf(ids, 'SC-', 'feature') : null,
    task: tasks ? seriesOf(ids, tasks, 'feature') : ownConvention.task,
  };
}

/**
 * Qualifies each requirement ID that another feature defines with that feature's `SPEC-<n>` folder number (references.ts),
 * so it resolves instead of reading as undefined (#191). The feature drafted against is preferred; an ID the draft defines
 * itself, defined in several other features, in a folder without a number, already qualified, or defined nowhere, stays
 * as written.
 */
function resolveReferences(line: string, definers: ReadonlyMap<string, ReadonlySet<string>>, feature: string, own: ReadonlySet<string>): string {
  return line.replace(requirementId, (id, at: number) => {
    if (own.has(id.toUpperCase()) || qualifierOf(textBefore(line, at), id) !== undefined) return id;
    const owners = [...definers.get(id.toUpperCase()) ?? []];
    const owner = owners.includes(feature) ? feature : owners.length === 1 ? owners[0] : undefined;
    const number = owner && specNumber(owner);
    return number ? `SPEC-${number}/${id}` : id;
  });
}

// One statement per line or array item, without its list marker: `-` or `*` as before (98b), or a number (#191).
const statements = (value: string | readonly string[]) => (typeof value === 'string' ? [value] : value).flatMap(s => s.split(/\n+/))
  .map(s => s.replace(/^[-*]\s*/, '').replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean);
// The question inside the first closed marker of a text, or undefined. Parsed with indexOf, in linear time: a regex search
// for an unclosed marker restarts at every repeated opening (CodeQL js/polynomial-redos).
const OPEN_MARKER = '[NEEDS CLARIFICATION:';
const markedQuestion = (text: string) => {
  const at = text.indexOf(OPEN_MARKER);
  const end = at < 0 ? -1 : text.indexOf(']', at + OPEN_MARKER.length);
  return end < 0 ? undefined : text.slice(at + OPEN_MARKER.length, end);
};

/**
 * The guided builder's spec, plan and tasks, with their text from `builder.*` in the answers' language (#165). Only the
 * Spec Kit marker `[NEEDS CLARIFICATION: …]`, `Schema: spectorque-1` and the IDs stay English in a Spanish draft: tools
 * and the engine parse them. With `answers.feature`, the draft follows that feature's convention in `repository` (#191).
 */
export function buildArtifacts(a: BuilderAnswers, repository: readonly Artifact[] = [], folders: readonly string[] = []): Artifact[] {
  return draftArtifacts(a, repository, folders).artifacts;
}

/** `buildArtifacts` with the convention the draft followed, when it was drafted against a feature (#191). */
export function draftArtifacts(a: BuilderAnswers, repository: readonly Artifact[] = [], folders: readonly string[] = []): { artifacts: Artifact[]; convention?: DraftConvention } {
  const text = scoped(a.language, 'builder');
  const marker = (body: string) => `[NEEDS CLARIFICATION: ${body}]`;
  // #191: a prompt of the builder's template, marked apart from the user's own questions.
  const template = (prompt: string) => marker(`${text('template')}: ${prompt}`);
  const question = (value: string, prompt: string) => value.trim() || template(text(`prompt.${prompt}`));
  const behaviors = statements(a.behavior);
  if (!a.name.trim() || !a.purpose.trim() || !behaviors.length) throw new BuilderError('missing-answers', text('missingAnswers'));
  const ids = a.feature ? definedIds(repository) : [];
  const convention = a.feature ? conventionOf(repository, ids, a.feature, a.language, folders) : undefined;
  const { folderPrefix, requirement, success, task } = convention ?? ownConvention;
  const slug = a.name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
  const folder = folderPrefix + slug;
  if (folders.includes(folder) || repository.some(doc => doc.path.startsWith(folder + '/'))) throw new BuilderError('output-exists', text('outputExists', { folder }), { folder });
  const definers = new Map<string, Set<string>>();
  for (const { prefix, digits, feature } of ids) definers.set(prefix + digits, (definers.get(prefix + digits) ?? new Set()).add(feature));

  // A statement that starts with an ID of its series and a colon keeps it (#191), unless the repository numbers that series
  // globally and another feature already defines the ID. Any other leading ID is a citation: the statement takes the
  // next free number of its series, like the others.
  const numbered = (series: IdSeries, lines: string[]) => {
    const kept = lines.map(line => {
      const at = definingPosition(line).at;
      const id = definingId(line) ?? changeDefinition(line)?.id;
      const defines = id?.toUpperCase().startsWith(series.prefix) && /^(?:\*\*|__|`)?\s*:/.test(line.slice(at + id.length));
      return defines && !(series.numbering === 'global' && definers.has(id!.toUpperCase())) ? id : undefined;
    });
    const taken = new Set(kept.filter(id => id !== undefined).map(id => Number(id.slice(series.prefix.length))));
    let next = series.next;
    return lines.map((line, i) => {
      if (kept[i]) return { id: kept[i]!, line };
      while (taken.has(next)) next++;
      const id = series.prefix + String(next++).padStart(series.width, '0');
      return { id, line: `${id}: ${line}` };
    });
  };
  const requirements = numbered(requirement, behaviors);
  const criteria = success && a.success.trim() ? numbered(success, statements(a.success)) : null;
  const taskIds = requirements.map((_, i) => task.prefix + String(task.next + i).padStart(task.width, '0'));
  // References resolve after numbering, so an ID the draft defines itself is never sent to another feature.
  const own = new Set([...requirements, ...criteria ?? []].map(r => r.id.toUpperCase()));
  const resolve = (line: string) => convention ? resolveReferences(line, definers, convention.feature, own) : line;
  const user = (value: string) => value.split('\n').map(resolve).join('\n');
  const acceptance = criteria ? criteria.map(s => `- ${resolve(s.line)}`).join('\n') : question(user(a.success), 'success');

  // Open questions: the user's own first, then the template prompts left unanswered. Only when neither exists, and no answer
  // carries a marker of its own, are no decisions declared.
  const asked = statements(a.questions ?? '').map(q => marker(resolve(markedQuestion(q)?.trim() ?? q)));
  const answered = { acceptance: a.success, exclusions: a.exclusions, dependencies: a.dependencies, failures: a.failures, privacy: a.privacy };
  const unresolved = Object.entries(answered).filter(([, value]) => !value.trim()).map(([key]) => template(text(`unresolved.${key}`)));
  const open = [...asked, ...unresolved].map(s => `- ${s}`);
  const markedAbove = [a.purpose, a.actors, a.success, a.exclusions, a.dependencies, a.failures, a.privacy, ...behaviors].some(value => markedQuestion(value) !== undefined);
  const spec = `# ${a.name}\n\nSchema: spectorque-1\n\n## ${text('heading.purpose')}\n${user(a.purpose)}\n\n## ${text('heading.actors')}\n${question(user(a.actors), 'actors')}\n\n## ${text('heading.requirements')}\n${requirements.map(r => `- ${resolve(r.line)}`).join('\n')}\n\n## ${text('heading.acceptance')}\n${acceptance}\n\n## ${text('heading.outOfScope')}\n${question(user(a.exclusions), 'exclusions')}\n\n## ${text('heading.exceptional')}\n${question(user(a.failures), 'failures')}\n\n## ${text('heading.security')}\n${question(user(a.privacy), 'privacy')}\n\n## ${text('heading.openQuestions')}\n${open.length ? open.join('\n') : text(markedAbove ? 'questionsAbove' : 'noOpenQuestions')}\n`;
  const plan = `# ${a.name} — ${text('title.plan')}\n\nSchema: spectorque-1\n\n[${text('link.specification')}](spec.md) · [${text('link.tasks')}](tasks.md)\n\n## ${text('heading.technicalContext')}\n${template(text('prompt.architecture'))}\n\n## ${text('heading.dependencies')}\n${question(user(a.dependencies), 'dependencies')}\n\n## ${text('heading.delivery')}\n${requirements.map(r => `- ${text('implement')} ${r.id}.`).join('\n')}\n\n## ${text('heading.dataModel')}\n${template(text('prompt.dataModel'))}\n`;
  const tasks = `# ${a.name} — ${text('title.tasks')}\n\n[${text('link.specification')}](spec.md) · [${text('link.plan')}](plan.md)\n\n${requirements.map((r, i) => `- [ ] ${taskIds[i]}: ${text('implement')} ${r.id}.`).join('\n')}\n\n## ${text('heading.definitionOfDone')}\n${text('done')}\n\n## ${text('heading.verification')}\n${template(text('prompt.verification'))}\n`;
  return { artifacts: [classifyArtifact(`${folder}/spec.md`, spec), classifyArtifact(`${folder}/plan.md`, plan), classifyArtifact(`${folder}/tasks.md`, tasks)], convention };
}
