export interface EvidenceResult { met: boolean; problems: string[]; text: string }
export function formatEvidence(options: Record<string, string | undefined>): Promise<EvidenceResult>;
