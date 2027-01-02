import { analyze, type NotEvaluated } from './analyze.js';
import { t } from './i18n.js';
import { LifecycleSnapshotError, snapshotJson, sourceExcerpt, type SourceEvidenceV1, type SourceSnapshotV1 } from './lifecycle.js';
import { requireMatchingSource, type SourceProfileV1 } from './lifecycle-profile.js';
import { mappingsOf } from './lifecycle-projection.js';
import { lifecycleTextBlocks, type SourceBlock } from './lifecycle-text.js';
import { presentation } from './presentation.js';
import type { Artifact, Finding, Language } from './types.js';

/** These checks apply to source lines without assuming a complete set of documents or an ID namespace. */
const localCodes = new Set(['E1.2.unbounded-wording', 'E1.3.pronoun-subject', 'I1.2.missing-identifier', 'E2.1.compound-obligation']);
interface ReviewCitation {
  itemId: string;
  fieldId: string;
  revision: SourceEvidenceV1['revision'];
  format: SourceEvidenceV1['format'];
  text: string;
  firstLine: number;
  lastLine: number;
  pointer?: string;
  lineInBlock?: number;
  startOffset?: number;
  endOffset?: number;
}
type FieldCoverage = 'reviewed' | 'partial' | 'unsupported' | 'empty' | 'absent' | 'unknown' | 'forbidden' | 'not-applicable';
export interface LifecycleReviewV1 {
  schemaVersion: '1.0';
  engineVersion: string;
  rubricVersion: string;
  itemId: string;
  /** `notEvaluated`: the quotes, code blocks and headings of the field that the review skips, as `notEvaluatedIn` counts them. Zero
   *  means none in the markup that was read; with `partial` or `unsupported` there may be more. Absent means unknown: the field was not read, or the review was made before the count existed. */
  coverage: { fieldId: string; state: FieldCoverage; notEvaluated?: NotEvaluated }[];
  findings: (Pick<Finding, 'code' | 'params' | 'message' | 'suggestion' | 'practiceId' | 'severity'> & { evidence: ReviewCitation[] })[];
}

function cite(itemId: string, fieldId: string, evidence: SourceEvidenceV1, block: SourceBlock, line: number): ReviewCitation {
  const common = { itemId, fieldId, revision: evidence.revision, format: evidence.format };
  const loc = block.location;
  if (loc.kind === 'lines') {
    const sourceLine = evidence.firstLine + line - 1;
    return { ...common, text: sourceExcerpt(evidence, sourceLine)!, firstLine: sourceLine, lastLine: sourceLine };
  }
  const text = block.text.split(/\r?\n/)[line - 1];
  if (loc.kind === 'html') {
    return { ...common, text, firstLine: loc.firstLine, lastLine: loc.lastLine, lineInBlock: line,
      startOffset: loc.startOffset, endOffset: loc.endOffset };
  }
  return { ...common, text, pointer: loc.pointer, lineInBlock: line,
    firstLine: evidence.firstLine, lastLine: evidence.firstLine + evidence.original.split(/\r\n|\n|\r/).length - 1 };
}

/** A wording review of mapped requirement and criteria fields on one item. */
export async function reviewLifecycleItem(snapshot: SourceSnapshotV1, profile: SourceProfileV1, itemId: string): Promise<LifecycleReviewV1> {
  requireMatchingSource(snapshot, profile);
  const item = snapshot.items.find(entry => entry.id === itemId);
  if (!item) throw new LifecycleSnapshotError('item-unknown');

  const artifacts: Artifact[] = [];
  const citations = new Map<string, { fieldId: string; evidence: SourceEvidenceV1; block: SourceBlock }>();
  const coverage: LifecycleReviewV1['coverage'] = [];
  const observed = new Map(item.fields.map(field => [field.id, field]));
  for (const mapping of mappingsOf(snapshot.source.provider, profile, item)) {
    if (mapping.role !== 'requirement' && mapping.role !== 'criteria') continue;
    const field = observed.get(mapping.fieldId);
    if (field?.coverage !== 'observed') {
      coverage.push({ fieldId: mapping.fieldId, state: field?.coverage ?? 'unknown' });
      continue;
    }
    const result = lifecycleTextBlocks(field.evidence);
    const prose = result.blocks.filter(block => block.text.trim());
    const blocks = prose.slice(0, 500 - artifacts.length);
    const partial = result.partial || blocks.length < prose.length;
    coverage.push({ fieldId: field.id,
      state: blocks.length ? partial ? 'partial' : 'reviewed' : partial ? 'unsupported' : 'empty',
      ...result.notEvaluated && { notEvaluated: result.notEvaluated } });
    for (const block of blocks) {
      // The private analysis address never becomes a requirement ID, heading, task or public citation.
      const path = `external/field-${artifacts.length}.md`;
      artifacts.push({ path, content: block.text, role: 'spec', featureId: 'item', framework: 'generic', archived: false });
      citations.set(path, { fieldId: field.id, evidence: field.evidence, block });
    }
  }

  const assessment = await analyze({ name: 'External field review', artifacts });
  const findings = assessment.findings.filter(finding => localCodes.has(finding.code)).map(finding => {
    const { severity, practiceId, code, params, message, suggestion } = finding;
    const evidence = finding.evidence.map(line => {
      const field = citations.get(line.path)!;
      return cite(item.id, field.fieldId, field.evidence, field.block, line.line);
    });
    return { severity, practiceId, code, params, message, suggestion, evidence };
  });
  return { schemaVersion: '1.0', engineVersion: assessment.engineVersion, rubricVersion: assessment.rubricVersion,
    itemId: item.id, coverage, findings };
}

const reviewCoverageKeys = {
  reviewed: 'lifecycle.field-reviewed', partial: 'lifecycle.partial', unsupported: 'lifecycle.unsupported',
  empty: 'lifecycle.field-empty', absent: 'lifecycle.absent', unknown: 'lifecycle.unknown',
  forbidden: 'lifecycle.forbidden', 'not-applicable': 'lifecycle.not-applicable',
} as const;

const notEvaluatedKeys = {
  quotes: 'lifecycle.not-evaluated.quotes', codeBlocks: 'lifecycle.not-evaluated.code-blocks', headings: 'lifecycle.not-evaluated.headings',
} as const;
/** "2 quotes, 1 code block", or nothing when no text was left out or the count is unknown. */
export function notEvaluatedList(counts: NotEvaluated | undefined, language: Language): string {
  return (['quotes', 'codeBlocks', 'headings'] as const).flatMap(kind => {
    const count = counts?.[kind];
    return count ? [t(language, notEvaluatedKeys[kind], { count })] : [];
  }).join(', ');
}

export function lifecycleReviewText(review: LifecycleReviewV1, language: Language) {
  const messages = presentation(language);
  const lines = [t(language, 'lifecycle.review-heading')];
  if (!review.coverage.length) lines.push(t(language, 'lifecycle.review-no-fields'));
  for (const field of review.coverage) {
    lines.push(`- ${snapshotJson(field.fieldId)} · ${t(language, reviewCoverageKeys[field.state])}`);
    const skipped = notEvaluatedList(field.notEvaluated, language);
    if (skipped) lines.push('  ' + t(language, 'lifecycle.not-evaluated.line', { list: skipped }));
  }
  for (const finding of review.findings) {
    lines.push(`- ${finding.practiceId} · ${messages.findingText(finding)}`);
    for (const citation of finding.evidence) {
      const location = citation.pointer ?? (citation.firstLine === citation.lastLine ? citation.firstLine : `${citation.firstLine}–${citation.lastLine}`);
      lines.push(`  ${snapshotJson(citation.fieldId)} @ ${snapshotJson(citation.revision.value)} · ${location} · ${snapshotJson(citation.text)}`);
    }
  }
  if (review.coverage.some(field => field.state === 'reviewed' || field.state === 'partial') && !review.findings.length) {
    lines.push(t(language, 'lifecycle.review-no-findings'));
  }
  return lines.join('\n');
}
