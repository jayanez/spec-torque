import { classifyArtifact } from './artifacts.js';
import { scoped } from './i18n.js';
import type { Artifact, BuilderAnswers } from './types.js';

/** The builder refused its answers (98b, #98): `code` names why, and `message` is the text in the draft's language. */
export class BuilderError extends Error {
  constructor(readonly code: 'missing-answers', message: string) {
    super(message);
    this.name = 'BuilderError';
  }
}

/**
 * The guided builder's spec, plan and tasks, with their text from `document.*` in the answers' language. The Spanish
 * documents keep today's mixed text byte for byte: English clarification markers and open-question entries,
 * `— Plan` and `[Plan](plan.md)`. Translating them changes generated documents and is a separate change.
 */
export function buildArtifacts(a: BuilderAnswers): Artifact[] {
  const text = scoped(a.language, 'document');
  const marker = (body: string) => `[NEEDS CLARIFICATION: ${body}]`;
  const question = (value: string, prompt: string) => value.trim() || marker(text(`prompt.${prompt}`));
  const reqs = a.behavior.split(/\n+/).map(s => s.replace(/^[-*]\s*/, '').trim()).filter(Boolean);
  if (!a.name.trim() || !a.purpose.trim() || !reqs.length) throw new BuilderError('missing-answers', text('missingAnswers'));
  const slug = a.name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
  const id = (i: number) => String(i + 1).padStart(3, '0');
  const requirements = reqs.map((s, i) => `- FR-${id(i)}: ${s}`);
  const answered = { acceptance: a.success, exclusions: a.exclusions, dependencies: a.dependencies, failures: a.failures, privacy: a.privacy };
  const unresolved = Object.entries(answered).filter(([, value]) => !value).map(([key]) => text(`unresolved.${key}`));
  const spec = `# ${a.name}\n\nSchema: spectorque-1\n\n## ${text('heading.purpose')}\n${a.purpose}\n\n## ${text('heading.actors')}\n${question(a.actors, 'actors')}\n\n## ${text('heading.requirements')}\n${requirements.join('\n')}\n\n## ${text('heading.acceptance')}\n${question(a.success, 'success')}\n\n## ${text('heading.outOfScope')}\n${question(a.exclusions, 'exclusions')}\n\n## ${text('heading.exceptional')}\n${question(a.failures, 'failures')}\n\n## ${text('heading.security')}\n${question(a.privacy, 'privacy')}\n\n## ${text('heading.openQuestions')}\n${unresolved.length ? unresolved.map(s => `- ${marker(s)}`).join('\n') : text('noOpenQuestions')}\n`;
  const plan = `# ${a.name} — ${text('title.plan')}\n\nSchema: spectorque-1\n\n[${text('link.specification')}](spec.md) · [${text('link.tasks')}](tasks.md)\n\n## ${text('heading.technicalContext')}\n${marker(text('prompt.architecture'))}\n\n## ${text('heading.dependencies')}\n${question(a.dependencies, 'dependencies')}\n\n## ${text('heading.delivery')}\n${requirements.map((_, i) => `- ${text('implement')} FR-${id(i)}.`).join('\n')}\n\n## ${text('heading.dataModel')}\n${marker(text('prompt.dataModel'))}\n`;
  const tasks = `# ${a.name} — ${text('title.tasks')}\n\n[${text('link.specification')}](spec.md) · [Plan](plan.md)\n\n${requirements.map((_, i) => `- [ ] T-${id(i)}: ${text('implement')} FR-${id(i)}.`).join('\n')}\n\n## ${text('heading.definitionOfDone')}\n${text('done')}\n\n## ${text('heading.verification')}\n${marker(text('prompt.verification'))}\n`;
  return [classifyArtifact(`specs/${slug}/spec.md`, spec), classifyArtifact(`specs/${slug}/plan.md`, plan), classifyArtifact(`specs/${slug}/tasks.md`, tasks)];
}
