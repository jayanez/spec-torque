import { classifyArtifact } from './artifacts.js';
import { render } from './i18n.js';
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
  const d = (key: string) => render(a.language, `document.${key}`);
  const question = (value: string, prompt: string) => value.trim() || `[NEEDS CLARIFICATION: ${d(`prompt.${prompt}`)}]`;
  const reqs = a.behavior.split(/\n+/).map(s => s.replace(/^[-*]\s*/, '').trim()).filter(Boolean);
  if (!a.name.trim() || !a.purpose.trim() || !reqs.length) throw new BuilderError('missing-answers', d('missingAnswers'));
  const slug = a.name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
  const id = (i: number) => String(i + 1).padStart(3, '0');
  const requirements = reqs.map((s, i) => `- FR-${id(i)}: ${s}`);
  const unresolved = [!a.success && 'acceptance', !a.exclusions && 'exclusions', !a.dependencies && 'dependencies', !a.failures && 'failures', !a.privacy && 'privacy']
    .filter((key): key is string => Boolean(key)).map(key => d(`unresolved.${key}`));
  const spec = `# ${a.name}\n\nSchema: spectorque-1\n\n## ${d('heading.purpose')}\n${a.purpose}\n\n## ${d('heading.actors')}\n${question(a.actors, 'actors')}\n\n## ${d('heading.requirements')}\n${requirements.join('\n')}\n\n## ${d('heading.acceptance')}\n${question(a.success, 'success')}\n\n## ${d('heading.outOfScope')}\n${question(a.exclusions, 'exclusions')}\n\n## ${d('heading.exceptional')}\n${question(a.failures, 'failures')}\n\n## ${d('heading.security')}\n${question(a.privacy, 'privacy')}\n\n## ${d('heading.openQuestions')}\n${unresolved.length ? unresolved.map(s => `- [NEEDS CLARIFICATION: ${s}]`).join('\n') : d('noOpenQuestions')}\n`;
  const plan = `# ${a.name} — ${d('title.plan')}\n\nSchema: spectorque-1\n\n[${d('link.specification')}](spec.md) · [${d('link.tasks')}](tasks.md)\n\n## ${d('heading.technicalContext')}\n[NEEDS CLARIFICATION: ${d('prompt.architecture')}]\n\n## ${d('heading.dependencies')}\n${question(a.dependencies, 'dependencies')}\n\n## ${d('heading.delivery')}\n${requirements.map((_, i) => `- ${d('implement')} FR-${id(i)}.`).join('\n')}\n\n## ${d('heading.dataModel')}\n[NEEDS CLARIFICATION: ${d('prompt.dataModel')}]\n`;
  const tasks = `# ${a.name} — ${d('title.tasks')}\n\n[${d('link.specification')}](spec.md) · [Plan](plan.md)\n\n${requirements.map((_, i) => `- [ ] T-${id(i)}: ${d('implement')} FR-${id(i)}.`).join('\n')}\n\n## ${d('heading.definitionOfDone')}\n${d('done')}\n\n## ${d('heading.verification')}\n[NEEDS CLARIFICATION: ${d('prompt.verification')}]\n`;
  return [classifyArtifact(`specs/${slug}/spec.md`, spec), classifyArtifact(`specs/${slug}/plan.md`, plan), classifyArtifact(`specs/${slug}/tasks.md`, tasks)];
}
