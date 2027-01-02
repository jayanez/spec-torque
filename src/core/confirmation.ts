import { byCodePoint, contentHash } from './artifacts.js';
import { dimensionScore, RUBRIC_VERSION, totalOf } from './analyze.js';
import { PRACTICES } from './catalog.js';
import type { Assessment, Evidence, Status } from './types.js';

/**
 * Human confirmation of practices (#216, increment 2 of #172). A reviewer confirms a practice that a deterministic check
 * cannot verify; the confirmation is a person's act, never a model's, and is stored apart from the canonical assessment,
 * so an assessment without confirmations scores exactly as before. A confirmation is bound to the hashes of the
 * artifacts it cites: when one changes the confirmation is stale and gives no credit. Browser-safe: no Node APIs.
 */
export const CONFIRMATION_SCHEMA = '1.0';
export const MAX_CITED_LINES = 20;
export const MAX_REVIEWER = 100;

export interface ConfirmedArtifact { path: string; hash: string }
/** The stored record: what was cited, by whom, when, and the artifact hashes and assessment revision it is bound to. */
export interface Confirmation {
  practiceId: string;
  /** The cited lines, sorted by path and line, with their text as the engine cuts evidence (300 characters). */
  evidence: Evidence[];
  reviewer: string;
  confirmedAt: string;
  /** The assessment ID the reviewer saw; informational, since staleness follows the artifact hashes. */
  revision: string;
  artifacts: ConfirmedArtifact[];
  /** Only of provider text: the `featureId` it was made in, which names the provider, origin, project and feature. */
  feature?: string;
}
/** The stored file `.spectorque/confirmations.json`: versioned, and validated whenever it is read. */
export interface ConfirmationFile { schemaVersion: typeof CONFIRMATION_SCHEMA; confirmations: Confirmation[] }

/** `credited` counts; `pending` is current but earns nothing yet; `stale` and `outside` are no longer bound to what is read. */
export type ConfirmationState = 'credited' | 'pending' | 'stale' | 'outside';
export interface ConfirmationView extends Confirmation { state: ConfirmationState }
/** A confirmation that belongs to the scope read: one that cites a document outside it is left out of every text. */
export type ShownConfirmation = ConfirmationView & { state: Exclude<ConfirmationState, 'outside'> };
export const isShown = (c: ConfirmationView): c is ShownConfirmation => c.state !== 'outside';
export interface DimensionCredit { id: string; automatic: number | null; score: number | null }
/** Automatic and confirmed credit, kept apart: `total = automatic + confirmed` whenever every dimension is scored. */
export interface Credit {
  automatic: number | null; total: number | null; confirmed: number;
  dimensions: DimensionCredit[]; records: ConfirmationView[];
  /** Why the stored confirmations could not be read; the credit is then the automatic one. */
  problem?: string;
}

export type ConfirmationErrorCode = 'unknownPractice' | 'noEvidence' | 'tooMuchEvidence' | 'missingLine' | 'noReviewer';
export class ConfirmationError extends Error {
  constructor(readonly code: ConfirmationErrorCode, message: string) { super(message); this.name = 'ConfirmationError'; }
}

export interface ConfirmationInput {
  practiceId: string; evidence: readonly { path: string; line: number }[];
  reviewer: string; revision: string; confirmedAt: string;
}

/**
 * Builds the record for a reviewer's confirmation from the documents it cites. Refuses an unknown practice, an empty or
 * oversized citation, a line that does not exist or is blank, and a reviewer that is blank, long or multi-line.
 * The cited text and the artifact hashes come from `artifacts`, never from the caller.
 */
export async function createConfirmation(artifacts: readonly { path: string; content: string }[], input: ConfirmationInput): Promise<Confirmation> {
  if (!PRACTICES.some(p => p.id === input.practiceId)) throw new ConfirmationError('unknownPractice', `Unknown practice: ${input.practiceId}.`);
  const reviewer = input.reviewer.trim();
  if (!reviewer || reviewer.length > MAX_REVIEWER || /\p{Cc}/u.test(reviewer)) throw new ConfirmationError('noReviewer', `The reviewer must be a name of 1 to ${MAX_REVIEWER} characters on one line.`);
  if (!input.evidence.length) throw new ConfirmationError('noEvidence', 'Cite at least one line of evidence.');
  if (input.evidence.length > MAX_CITED_LINES) throw new ConfirmationError('tooMuchEvidence', `Cite at most ${MAX_CITED_LINES} lines.`);
  const cited = new Map<string, Evidence>();
  for (const { path, line } of input.evidence) {
    const text = artifacts.find(a => a.path === path)?.content.split(/\r?\n/)[line - 1];
    if (!Number.isInteger(line) || text === undefined || !text.trim()) throw new ConfirmationError('missingLine', `${path}:${line} is not a line of a document in this scope.`);
    cited.set(`${path}\0${line}`, { path, line, text: text.slice(0, 300) });
  }
  const evidence = [...cited.values()].sort((a, b) => byCodePoint(a.path, b.path) || a.line - b.line);
  const paths = [...new Set(evidence.map(e => e.path))].sort(byCodePoint);
  const hashed = await Promise.all(paths.map(async path => ({ path, hash: await contentHash(artifacts.find(a => a.path === path)!.content) })));
  return { practiceId: input.practiceId, evidence, reviewer, confirmedAt: input.confirmedAt, revision: input.revision, artifacts: hashed };
}

/**
 * Applies confirmations to an assessment. A confirmation is `stale` when a cited artifact it was made against has
 * changed, `outside` when a cited artifact is not in this scope, and otherwise current. A current confirmation counts as
 * verification (`supported`) for a practice with a signal (`partial`), and only once every applicable practice of its
 * dimension has a signal, as in `dimensionScore`: confirmation never raises the credit for presence (#172).
 */
export function creditFor(assessment: Assessment, confirmations: readonly Confirmation[]): Credit {
  const hashes = new Map(assessment.artifacts.map(a => [a.path, a.hash]));
  // Provider text is assessed under its `featureId`; the name of a local set is a folder, with no slash. A repository
  // plan has the same path in every project, so only this keeps a confirmation in the one it was made in.
  const feature = assessment.name.startsWith('external/') ? assessment.name : undefined;
  const stateOf = (c: Confirmation): 'current' | 'stale' | 'outside' =>
    c.feature !== feature ? 'outside' : c.artifacts.some(a => hashes.has(a.path) && hashes.get(a.path) !== a.hash) ? 'stale' : c.artifacts.some(a => !hashes.has(a.path)) ? 'outside' : 'current';
  const views = confirmations.map(c => ({ c, current: stateOf(c) }));
  // An assessment of another rubric scored its dimensions differently: its automatic scores stand and nothing is credited.
  const countable = assessment.rubricVersion === RUBRIC_VERSION;
  const confirmed = new Set(views.filter(v => countable && v.current === 'current').map(v => v.c.practiceId));
  const credited = new Set<string>();
  const dimensions = assessment.dimensions.map(({ id, score }): DimensionCredit => {
    const rows = assessment.practices.filter(p => p.dimension === id && p.status !== 'not_applicable');
    // The same condition as the automatic score: no applicable practice, or an unknown one, leaves it unscored.
    if (score === null || !rows.length) return { id, automatic: score, score };
    const signals = rows.filter(p => p.status === 'partial' || p.status === 'supported').length;
    const statuses = rows.map((p): Status => {
      if (p.status !== 'partial' || !confirmed.has(p.id) || signals < rows.length) return p.status;
      credited.add(p.id);
      return 'supported';
    });
    return { id, automatic: score, score: dimensionScore(statuses) };
  });
  const tenths = (n: number | null) => Math.round((n ?? 0) * 10);
  const delta = dimensions.reduce((n, d) => n + tenths(d.score) - tenths(d.automatic), 0);
  return {
    automatic: assessment.summary.score,
    total: dimensions.every(d => d.score !== null) ? totalOf(dimensions.map(d => d.score!)) : null,
    confirmed: delta / 10, dimensions,
    records: views.map(({ c, current }) => ({ ...c, state: current !== 'current' ? current : credited.has(c.practiceId) ? 'credited' : 'pending' })),
  };
}

/**
 * The stored confirmations after adding `next`: it replaces an earlier confirmation of the same practice that cites one of
 * the same documents (a re-confirmation after an edit), and the list stays in a stable order for reviewable diffs.
 */
export function addConfirmation(existing: readonly Confirmation[], next: Confirmation): Confirmation[] {
  const shares = (c: Confirmation) => c.practiceId === next.practiceId && c.artifacts.some(a => next.artifacts.some(b => b.path === a.path));
  return [...existing.filter(c => !shares(c)), next].sort((a, b) => byCodePoint(a.practiceId, b.practiceId) || byCodePoint(a.evidence[0]?.path ?? '', b.evidence[0]?.path ?? '') || byCodePoint(a.confirmedAt, b.confirmedAt));
}
