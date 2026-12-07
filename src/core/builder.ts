import { requirementId } from './analyze.js';
import { classifyArtifact } from './artifacts.js';
import { definingId as changeDefinition } from './changes.js';
import { scoped } from './i18n.js';
import { definingId } from './line-start.js';
import { qualifierOf, textBefore } from './references.js';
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
const numberPrefix = /^(\d+)-/;
const parentOf = (folder: string) => folder.slice(0, folder.lastIndexOf('/') + 1);
const nameOf = (folder: string) => folder.slice(folder.lastIndexOf('/') + 1);
const fence = /^ {0,3}(?:`{3,}|~{3,})/;

interface Defined { prefix: string; digits: string; feature: string }
/**
 * The IDs a repository defines: requirement families (line-start.ts) and `SC-` on specification lines, `T###` on task
 * lines (the change report's grammar, changes.ts), each in a defining position and outside code fences.
 */
function definedIds(artifacts: readonly Artifact[]): Defined[] {
  const found: Defined[] = [];
  for (const artifact of artifacts) {
    if (artifact.archived || (artifact.role !== 'spec' && artifact.role !== 'tasks')) continue;
    let fenced = false;
    for (const text of artifact.content.split(/\r?\n/)) {
      if (fence.test(text)) { fenced = !fenced; continue; }
      if (fenced) continue;
      const change = changeDefinition(text)?.id;
      const id = artifact.role === 'spec' ? definingId(text) ?? (change?.startsWith('SC-') ? change : undefined) : change?.startsWith('T') ? change : undefined;
      const parts = id && /^([A-Za-z]+-?)(\d+)$/.exec(id);
      if (parts) found.push({ prefix: parts[1].toUpperCase(), digits: parts[2], feature: artifact.featureId });
    }
  }
  return found;
}

/**
 * The series of one prefix. IDs repeated across features mean per-feature numbering, so a new feature starts at 1; IDs
 * in several features without a repeat run on globally. In one feature only, requirement IDs run on (a new feature that
 * reused them would collide where they are numbered globally); success criteria and tasks start again, as in Spec Kit.
 */
function seriesOf(ids: Defined[], prefix: string, alone: IdSeries['numbering']): IdSeries {
  const own = ids.filter(id => id.prefix === prefix);
  const byNumber = new Map<number, Set<string>>();
  for (const id of own) byNumber.set(Number(id.digits), (byNumber.get(Number(id.digits)) ?? new Set()).add(id.feature));
  const features = new Set(own.map(id => id.feature)).size;
  const numbering = [...byNumber.values()].some(f => f.size > 1) ? 'feature' : features > 1 ? 'global' : alone;
  const highest = own.reduce((top, id) => Number(id.digits) > Number(top.digits) ? id : top, own[0]);
  return { prefix, width: highest?.digits.length ?? 3, next: numbering === 'global' ? Number(highest?.digits ?? 0) + 1 : 1, numbering };
}

/** The prefix written most often, first in the feature itself, then in the repository. */
function familyOf(ids: Defined[], feature: string): string | undefined {
  const count = (list: Defined[]) => [...list.reduce((n, id) => n.set(id.prefix, (n.get(id.prefix) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0];
  const requirements = ids.filter(id => id.prefix !== 'SC-' && !/^T-?$/.test(id.prefix));
  return count(requirements.filter(id => id.feature === feature)) ?? count(requirements);
}

/**
 * Reads the convention of `feature` and its sibling folders from the repository's documents (#191). Throws a BuilderError
 * when the feature is unknown or its layout is not a folder of Spec Kit or generic documents.
 */
export function readConvention(artifacts: readonly Artifact[], feature: string, language: BuilderAnswers['language'] = 'en'): DraftConvention {
  const text = scoped(language, 'builder');
  const own = artifacts.filter(a => a.featureId === feature && !a.archived);
  if (!own.length) throw new BuilderError('unknown-feature', text('unknownFeature', { feature }), { feature });
  const framework = own[0].framework;
  if (!supported.includes(framework) || !feature.includes('/')) throw new BuilderError('unsupported-layout', text('unsupportedLayout', { feature }), { feature });
  const parent = parentOf(feature);
  const digits = numberPrefix.exec(nameOf(feature))?.[1];
  const siblings = artifacts.map(a => a.featureId).filter(id => parentOf(id) === parent).map(id => Number(numberPrefix.exec(nameOf(id))?.[1] ?? 0));
  const folderPrefix = parent + (digits === undefined ? '' : String(Math.max(...siblings) + 1).padStart(digits.length, '0') + '-');
  const ids = definedIds(artifacts.filter(a => a.featureId.startsWith(parent)));
  const family = familyOf(ids, feature);
  const tasks = ids.some(id => id.prefix === 'T');
  return {
    feature, framework, folderPrefix,
    requirement: family ? seriesOf(ids, family, 'global') : { ...ownConvention.requirement },
    success: ids.some(id => id.prefix === 'SC-') ? seriesOf(ids, 'SC-', 'feature') : null,
    task: tasks ? seriesOf(ids, 'T', 'feature') : { ...ownConvention.task },
  };
}

/**
 * Qualifies each requirement ID that another feature defines with that feature's `SPEC-<n>` folder number (references.ts),
 * so it resolves instead of reading as undefined (#191). The feature drafted against is preferred; an ID defined in
 * several other features, in a folder without a number, already qualified, or defined nowhere, stays as written.
 */
function resolveReferences(line: string, definers: ReadonlyMap<string, ReadonlySet<string>>, feature: string, skip = 0): string {
  return line.replace(requirementId, (id, at: number) => {
    if (at < skip || qualifierOf(textBefore(line, at), id) !== undefined) return id;
    const owners = [...definers.get(id.toUpperCase()) ?? []];
    const owner = owners.includes(feature) ? feature : owners.length === 1 ? owners[0] : undefined;
    const number = owner && numberPrefix.exec(nameOf(owner))?.[1];
    return number ? `SPEC-${number}/${id}` : id;
  });
}

// One statement per line or array item, without its list marker: `-` or `*` as before (98b), or a number (#191).
const statements = (value: string | readonly string[]) => (typeof value === 'string' ? [value] : value).flatMap(s => s.split(/\n+/))
  .map(s => s.replace(/^[-*]\s*/, '').replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean);
const clarification = /\[NEEDS CLARIFICATION:\s*([^\]]*)\]/;

/**
 * The guided builder's spec, plan and tasks, with their text from `builder.*` in the answers' language (#165). Only the
 * Spec Kit marker `[NEEDS CLARIFICATION: …]`, `Schema: spectorque-1` and the IDs stay English in a Spanish draft: tools
 * and the engine parse them. With `answers.feature`, the draft follows that feature's convention in `repository` (#191).
 */
export function buildArtifacts(a: BuilderAnswers, repository: readonly Artifact[] = []): Artifact[] {
  const text = scoped(a.language, 'builder');
  const marker = (body: string) => `[NEEDS CLARIFICATION: ${body}]`;
  // #191: a prompt of the builder's template, marked apart from the user's own questions.
  const template = (prompt: string) => marker(`${text('template')}: ${prompt}`);
  const question = (value: string, prompt: string) => value.trim() || template(text(`prompt.${prompt}`));
  const behaviors = statements(a.behavior);
  if (!a.name.trim() || !a.purpose.trim() || !behaviors.length) throw new BuilderError('missing-answers', text('missingAnswers'));
  const convention = a.feature ? readConvention(repository, a.feature, a.language) : null;
  const { folderPrefix, requirement, success, task } = convention ?? ownConvention;
  const slug = a.name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
  const folder = folderPrefix + slug;
  if (repository.some(doc => doc.path.startsWith(folder + '/'))) throw new BuilderError('output-exists', text('outputExists', { folder }), { folder });
  const definers = new Map<string, Set<string>>();
  if (convention) for (const d of definedIds(repository)) definers.set(d.prefix + d.digits, (definers.get(d.prefix + d.digits) ?? new Set()).add(d.feature));
  const resolve = (line: string, skip = 0) => convention ? resolveReferences(line, definers, convention.feature, skip) : line;
  const user = (value: string) => value.split('\n').map(line => resolve(line)).join('\n');

  // Statements that start with an ID keep it (#191); the others take the next free numbers of their series.
  const numbered = (series: IdSeries, lines: string[]) => {
    const kept = lines.map(line => definingId(line) ?? changeDefinition(line)?.id);
    const taken = new Set(kept.filter(id => id?.toUpperCase().startsWith(series.prefix)).map(id => Number(id!.slice(series.prefix.length))));
    let next = series.next;
    return lines.map((line, i) => {
      if (kept[i]) return { id: kept[i]!, line: resolve(line, kept[i]!.length) };
      while (taken.has(next)) next++;
      const id = series.prefix + String(next++).padStart(series.width, '0');
      return { id, line: `${id}: ${resolve(line)}` };
    });
  };
  const requirements = numbered(requirement, behaviors);
  const acceptance = success && a.success.trim() ? numbered(success, statements(a.success)).map(s => `- ${s.line}`).join('\n') : question(user(a.success), 'success');
  const taskIds = numbered(task, requirements.map(() => '')).map(s => s.id);

  // Open questions: the user's own first, then the template prompts left unanswered. Only when neither exists, and no answer
  // carries a marker of its own, are no decisions declared.
  const asked = statements(a.questions ?? '').map(q => marker(resolve(clarification.exec(q)?.[1].trim() ?? q)));
  const answered = { acceptance: a.success, exclusions: a.exclusions, dependencies: a.dependencies, failures: a.failures, privacy: a.privacy };
  const unresolved = Object.entries(answered).filter(([, value]) => !value).map(([key]) => template(text(`unresolved.${key}`)));
  const open = [...asked, ...unresolved].map(s => `- ${s}`);
  const markedAbove = [a.actors, a.success, a.exclusions, a.failures, a.privacy, ...behaviors].some(value => clarification.test(value));
  const spec = `# ${a.name}\n\nSchema: spectorque-1\n\n## ${text('heading.purpose')}\n${user(a.purpose)}\n\n## ${text('heading.actors')}\n${question(user(a.actors), 'actors')}\n\n## ${text('heading.requirements')}\n${requirements.map(r => `- ${r.line}`).join('\n')}\n\n## ${text('heading.acceptance')}\n${acceptance}\n\n## ${text('heading.outOfScope')}\n${question(user(a.exclusions), 'exclusions')}\n\n## ${text('heading.exceptional')}\n${question(user(a.failures), 'failures')}\n\n## ${text('heading.security')}\n${question(user(a.privacy), 'privacy')}\n\n## ${text('heading.openQuestions')}\n${open.length ? open.join('\n') : text(markedAbove ? 'questionsAbove' : 'noOpenQuestions')}\n`;
  const plan = `# ${a.name} — ${text('title.plan')}\n\nSchema: spectorque-1\n\n[${text('link.specification')}](spec.md) · [${text('link.tasks')}](tasks.md)\n\n## ${text('heading.technicalContext')}\n${template(text('prompt.architecture'))}\n\n## ${text('heading.dependencies')}\n${question(user(a.dependencies), 'dependencies')}\n\n## ${text('heading.delivery')}\n${requirements.map(r => `- ${text('implement')} ${r.id}.`).join('\n')}\n\n## ${text('heading.dataModel')}\n${template(text('prompt.dataModel'))}\n`;
  const tasks = `# ${a.name} — ${text('title.tasks')}\n\n[${text('link.specification')}](spec.md) · [${text('link.plan')}](plan.md)\n\n${requirements.map((r, i) => `- [ ] ${taskIds[i]}: ${text('implement')} ${r.id}.`).join('\n')}\n\n## ${text('heading.definitionOfDone')}\n${text('done')}\n\n## ${text('heading.verification')}\n${template(text('prompt.verification'))}\n`;
  return [classifyArtifact(`${folder}/spec.md`, spec), classifyArtifact(`${folder}/plan.md`, plan), classifyArtifact(`${folder}/tasks.md`, tasks)];
}
