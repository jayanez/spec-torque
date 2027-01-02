// The thresholds of a check, the same for local specifications and for the features of a capture.
export interface Thresholds { min?: number; requireComplete?: boolean; failOnOpen?: boolean }
export type FailedGate = 'min' | 'require-complete' | 'fail-on-open';

/** The minimum of `--min`, or undefined when the text is not an integer from 0 to 30. */
export function minimumScore(value: string): number | undefined {
  const minimum = Number(value);
  return Number.isInteger(minimum) && minimum >= 0 && minimum <= 30 ? minimum : undefined;
}

/** The thresholds that a result fails. A result without a total fails `min` and `requireComplete`. */
export function failedGates(score: number | null, openDecisions: number, { min, requireComplete, failOnOpen }: Thresholds): FailedGate[] {
  return [
    ...min !== undefined && (score === null || score < min) ? ['min' as const] : [],
    ...requireComplete && score === null ? ['require-complete' as const] : [],
    ...failOnOpen && openDecisions > 0 ? ['fail-on-open' as const] : [],
  ];
}
