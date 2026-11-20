import type { Evidence } from '../../src/core.js';
import type { Question } from './clarifications.js';
import { categories, type Label } from './replay-schema.js';

export interface Prediction {
  caseId: string;
  lineage: string;
  language: 'en' | 'es';
  rule: string;
  sourceHash: string;
  status: string;
  arm: 'F0' | 'F1';
  alerts: { origin: string; evidence: Evidence[]; messages: string[] }[];
  questions: Question[];
  validAlerts: number;
  validQuestions: number;
  reviewItems: number;
}

export function compare(predictions: Prediction[], labels: Label[]) {
  const key = (row: { caseId: string; rule: string }) => row.caseId + '/' + row.rule;
  const byCase = new Map(labels.map(label => [key(label), label]));
  if (byCase.size !== labels.length || predictions.length !== labels.length * 2) {
    throw new Error('Provide exactly one label per case and rule');
  }
  const groups = new Map<string, Prediction[]>();
  for (const row of predictions) {
    if (byCase.get(key(row))?.sourceHash !== row.sourceHash) throw new Error('Label does not match replay source');
    const group = [row.rule, row.language, row.arm].join('/');
    const existing = groups.get(group) ?? [];
    existing.push(row);
    groups.set(group, existing);
  }
  const baselines = new Map(predictions.filter(row => row.arm === 'F0').map(row => [key(row), row]));
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([group, rows]) => {
    const detector = {
      tp: 0, fp: 0, tn: 0, fn: 0, actionable: 0, duplicateAlerts: 0, alerts: 0, validAlerts: 0,
      engineUnknown: 0, labeledUnknown: 0, unknownWithAlert: 0, newlyAlertedUnknown: 0, abstentions: 0,
      baselineAlerted: 0, baselineUnalerted: 0, missedInBaselineUnalerted: 0,
    };
    const clarification = {
      labeled: 0, unknown: 0, unknownWithQuestions: 0, abstentions: 0, questions: 0, validQuestions: 0,
      categories: categories.map(category => ({ category, requested: 0, relevant: 0, extra: 0, missed: 0 })),
    };
    let reviewItems = 0;
    for (const row of rows) {
      const label = byCase.get(key(row))!;
      const alerted = row.alerts.length > 0;
      const baselineAlerted = Boolean(baselines.get(key(row))!.alerts.length);
      if (baselineAlerted) detector.baselineAlerted++;
      else {
        detector.baselineUnalerted++;
        if (label.detector === 'issue') detector.missedInBaselineUnalerted++;
      }
      if (row.status === 'unknown') detector.engineUnknown++;
      if (!alerted && row.status === 'unknown') detector.abstentions++;
      if (label.detector === 'unknown') {
        detector.labeledUnknown++;
        if (alerted) {
          detector.unknownWithAlert++;
          if (!baselineAlerted) detector.newlyAlertedUnknown++;
        }
      } else if (row.status !== 'unknown' || alerted) {
        if (label.detector === 'issue') {
          if (alerted) {
            detector.tp++;
            if (row.validAlerts) detector.actionable++;
          } else detector.fn++;
        } else if (alerted) detector.fp++;
        else detector.tn++;
      }
      detector.duplicateAlerts += Math.max(0, row.alerts.length - 1);
      detector.alerts += row.alerts.length;
      detector.validAlerts += row.validAlerts;
      clarification.questions += row.questions.length;
      clarification.validQuestions += row.validQuestions;
      if (!row.questions.length) clarification.abstentions++;
      if (label.clarification === null) {
        clarification.unknown++;
        if (row.questions.length) clarification.unknownWithQuestions++;
      } else clarification.labeled++;
      for (const counts of clarification.categories) {
        const asked = row.questions.some(item => item.category === counts.category);
        if (asked) counts.requested++;
        if (label.clarification === null) continue;
        const needed = label.clarification.includes(counts.category);
        if (asked && needed) counts.relevant++;
        if (asked && !needed) counts.extra++;
        if (!asked && needed) counts.missed++;
      }
      reviewItems += row.reviewItems;
    }
    return {
      group, cases: rows.length, detector: { ...detector,
        coverage: (detector.tp + detector.fp + detector.tn + detector.fn) / rows.length },
      clarification, effortProxy: { reviewItems, unit: 'one source inspection, alert or question' },
    };
  });
}
