import { readFile, readdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { analyze, classifyArtifact, contentHash, ENGINE_VERSION, RUBRIC_VERSION } from '../../src/core.js';
import type { Evidence } from '../../src/core.js';
import { eventId, expiresAt, sha256 } from './feedback-schema.js';
import { contextQuestions, question, type Question } from './clarifications.js';
import { freezeSchema, labelsSchema, packetSchema, selectionSchema, type Packet } from './replay-schema.js';
import { compare, type Prediction } from './replay-metrics.js';

const { values } = parseArgs({ options: {
  development: { type: 'string' }, freeze: { type: 'string' }, selection: { type: 'string' },
  holdout: { type: 'string' }, labels: { type: 'string' }, out: { type: 'string' },
  'month-engine': { type: 'string' }, receipt: { type: 'string' }, 'receipt-sha256': { type: 'string' },
} });
if (!values.development || !values.freeze || !values.selection || !values.out) {
  throw new Error('Provide --development, --freeze, --selection and --out');
}
const receiptHash = values['receipt-sha256'] && sha256.parse(values['receipt-sha256']);
const scoreHoldout = Boolean(values.holdout && values.labels);
if (scoreHoldout !== Boolean(values.receipt) || scoreHoldout !== Boolean(receiptHash)) {
  throw new Error('Scoring holdout labels requires --receipt and --receipt-sha256 from the blind prediction run');
}
const [freezeText, developmentText, selectionText] = await Promise.all(
  [values.freeze, values.development, values.selection].map(path => readFile(path, 'utf8')));
const freeze = freezeSchema.parse(JSON.parse(freezeText));
const monthEngine = freeze.monthEnumerationEngine;
if (Boolean(monthEngine) !== Boolean(values['month-engine'])) {
  throw new Error('The month engine manifest and bundle must be supplied together');
}
let analyzeMonths: typeof analyze | undefined;
if (monthEngine) {
  const bundle = await readFile(values['month-engine']!, 'utf8');
  if (await contentHash(bundle) !== monthEngine.bundleHash) throw new Error('Month engine bundle does not match the freeze manifest');
  const candidate = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
  if (candidate.ENGINE_VERSION !== monthEngine.version || candidate.RUBRIC_VERSION !== RUBRIC_VERSION ||
      typeof candidate.analyze !== 'function') {
    throw new Error('Month engine could not be loaded with the frozen version and rubric');
  }
  analyzeMonths = candidate.analyze;
}
const sourceRoot = new URL('../../src/', import.meta.url);
const sourcePaths = ['core.ts', ...(await readdir(new URL('core/', sourceRoot))).sort().map(name => 'core/' + name)];
const sourceFiles = await Promise.all(sourcePaths.map(async path => {
  const source = await readFile(new URL(path, sourceRoot), 'utf8');
  return [path, await contentHash(source.replaceAll('\r\n', '\n'))];
}));
if (await contentHash(JSON.stringify(sourceFiles)) !== freeze.engineSourceHash) {
  throw new Error('The shared engine sources do not match the frozen digest');
}
const development = packetSchema.parse(JSON.parse(developmentText));
const selections = selectionSchema.parse(JSON.parse(selectionText));
const selectionHash = await contentHash(selectionText);
const developmentHash = await contentHash(developmentText);
if (development.split !== 'development' || developmentHash !== freeze.developmentHash || selectionHash !== freeze.selectionHash) {
  throw new Error('Development or selection does not match the freeze manifest');
}

const scopedPhrases = {
  en: /\bwithin a reasonable time\b/giu,
  es: /\ben un plazo razonable\b/giu,
};
const durationRule = 'E1.2';
const candidateLanguages = new Set<'en' | 'es'>();
const developmentCases = await inspect(development);
let monthSelected = false;
const lineage = new Set(development.documents.map(doc => doc.lineage));
const developmentUnits = new Set(developmentCases.map(row => row.unit.id));
for (const { id, event, decision } of selections) {
  const entry = developmentCases.find(row => row.unit.id === event.unit);
  if (!entry || eventId(event) !== id || event.set !== development.set ||
    event.revision !== entry.doc.revision || event.sourceHash !== entry.sourceHash ||
    event.engineSha !== freeze.engineSha || event.engineVersion !== ENGINE_VERSION ||
    event.line !== entry.unit.line || event.rule !== entry.rule || event.language !== entry.doc.language ||
    event.format !== 'openspec' ||
    Date.parse(event.createdAt) > Date.parse(freeze.replayAsOf) || expiresAt(event) <= Date.parse(freeze.replayAsOf)) {
    throw new Error('Selected feedback does not match a frozen, unexpired development target');
  }
  if (decision.candidate === 'month-enumeration') {
    if (monthSelected || !monthEngine || entry.rule !== 'E1.4' || entry.doc.language !== 'en' ||
        event.source !== 'finding' || event.disposition !== 'false_positive' ||
        !entry.month?.before.length || entry.month.after.length || !entry.month.afterObservable) {
      throw new Error('Month feedback must reproduce a false positive removed by the frozen candidate');
    }
    monthSelected = true;
  } else {
    if (entry.rule !== durationRule || event.source !== 'unflagged_review' || event.disposition !== 'missed' ||
        entry.findings.length || !entry.candidate) {
      throw new Error('Selected feedback must reproduce an unflagged, unexpired development error');
    }
    if (candidateLanguages.has(entry.doc.language)) throw new Error('Duplicate candidate selection for language');
    candidateLanguages.add(entry.doc.language);
  }
}
if (Boolean(monthEngine) !== monthSelected) throw new Error('Expected a verified month feedback selection');
let packetHash = developmentHash;
let cases = developmentCases;
if (values.holdout) {
  const holdoutText = await readFile(values.holdout, 'utf8');
  packetHash = await contentHash(holdoutText);
  const holdout = packetSchema.parse(JSON.parse(holdoutText));
  if (holdout.split !== 'holdout' || packetHash !== freeze.holdoutHash || holdout.set === development.set ||
    holdout.documents.some(doc => lineage.has(doc.lineage) ||
      development.documents.some(base => base.revision === doc.revision || base.text === doc.text) ||
      doc.units.some(unit => developmentUnits.has(unit.id)))) {
    throw new Error('Holdout is unfrozen or overlaps development');
  }
  cases = await inspect(holdout);
}

const predictions: Prediction[] = cases.flatMap(entry => {
  const { doc, unit, rule, sourceHash, findings, candidate, context, source, status, month } = entry;
  if (month) {
    const cue = (arm: 'F0' | 'F1', evidence: Evidence[], cueStatus: string): Prediction => ({
      caseId: unit.caseId, lineage: doc.lineage, language: doc.language, rule, sourceHash, status: cueStatus, arm,
      alerts: evidence.map(item => ({ origin: 'engine', evidence: [item], messages: ['Normative wording signal.'] })),
      questions: [], validAlerts: evidence.filter(item =>
        item.path === source.path && item.line === source.line && item.text === source.text).length,
      validQuestions: 0, reviewItems: 1 + evidence.length,
    });
    return [cue('F0', month.before, status), cue('F1', month.after, month.status)];
  }
  const baseline = findings.map(finding => ({ origin: 'engine', evidence: finding.evidence, messages: [finding.message] }));
  const facts = { caseId: unit.caseId, lineage: doc.lineage, language: doc.language, rule, sourceHash, status };
  const baselineQuestions = baseline.length ? [question(doc.language, 'quantity', source)] : [];
  const improved = baseline.length ? [{
    origin: 'engine', evidence: baseline[0].evidence, messages: baseline.flatMap(alert => alert.messages),
  }] : [];
  if (!baseline.length && candidate && candidateLanguages.has(doc.language) && status !== 'unknown') {
    improved.push({ origin: 'candidate', evidence: [source], messages: [
      doc.language === 'en' ? 'Check whether the duration has an explicit bound.' : 'Comprueba si la duración tiene un límite explícito.',
    ] });
  }
  const contextualQuestions = contextQuestions(doc.language, context);
  const evidenceValid = (evidence: Evidence) => evidence.path === doc.path &&
    evidence.text === doc.text.split(/\r?\n/u)[evidence.line - 1]?.slice(0, 300) && evidence.text.length > 0;
  function prediction(arm: 'F0' | 'F1', alerts: typeof baseline, questions: Question[]): Prediction {
    return { ...facts, arm, alerts, questions, validAlerts: alerts.filter(alert =>
      alert.evidence.length > 0 && alert.evidence.every(evidenceValid)).length,
    validQuestions: questions.filter(item => evidenceValid(item.evidence)).length,
    reviewItems: 1 + alerts.length + questions.length };
  }
  return [prediction('F0', baseline, baselineQuestions), prediction('F1', improved, contextualQuestions)];
});
const receipt = {
  version: 2, engineSha: freeze.engineSha, engineSourceHash: freeze.engineSourceHash,
  engineVersion: ENGINE_VERSION, rubricVersion: RUBRIC_VERSION,
  split: values.holdout ? 'holdout' : 'development', packetHash, selectionHash,
  freezeHash: await contentHash(freezeText), candidateLanguages: [...candidateLanguages].sort(),
  ...(monthEngine ? { monthEnumerationEngine: monthEngine } : {}),
  selectedErrors: selections, predictions,
};
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
if (values.receipt) {
  const sealed = await readFile(values.receipt, 'utf8');
  if (sealed !== json(receipt) || await contentHash(sealed) !== receiptHash) {
    throw new Error('Sealed predictions do not match this replay and the recorded receipt hash');
  }
}
const labelText = values.labels ? await readFile(values.labels, 'utf8') : null;
const labelsHash = labelText !== null ? await contentHash(labelText) : null;
if (labelText !== null && !values.holdout && labelsHash !== freeze.developmentLabelsHash) {
  throw new Error('Development labels do not match the freeze manifest');
}
const labels = labelText !== null ? labelsSchema.parse(JSON.parse(labelText)) : null;
for (const label of labels ?? []) {
  const entry = cases.find(row => row.unit.caseId === label.caseId);
  const lines = entry?.doc.text.split(/\r?\n/u);
  if (label.provenance !== (values.holdout ? 'independent_adjudication' : 'synthetic_development') ||
      label.evidenceLines.some(line => !lines?.[line - 1]?.trim())) {
    throw new Error('Label provenance or evidence does not match this split');
  }
}
const metrics = labels ? compare(predictions, labels) : null;
await writeFile(values.out, json(labels ? { ...receipt, labelsHash, metrics,
  ...(receiptHash ? { predictionReceiptHash: receiptHash } : {}),
} : receipt), { flag: 'wx', mode: 0o600 });

async function inspect(packet: Packet) {
  const rows = [];
  const caseIds = new Set<string>();
  const unitIds = new Set<string>();
  for (const doc of packet.documents) {
    const lines = doc.text.split(/\r?\n/u);
    const artifact = classifyArtifact(doc.path, doc.text);
    const report = await analyze({ name: doc.lineage, artifacts: [artifact] });
    const sourceHash = report.artifacts[0].hash;
    const durationStatus = report.practices.find(practice => practice.id === durationRule)!.status;
    const monthReport = doc.units.some(unit => unit.rule === 'E1.4') && analyzeMonths
      ? await analyzeMonths({ name: doc.lineage, artifacts: [artifact] }) : undefined;
    // The unchanged engine checks scope on a probe. Only evidence from the original source is reported.
    const probeText = doc.text.replace(scopedPhrases[doc.language], doc.language === 'en' ? 'quickly' : 'rápido');
    const probe = probeText === doc.text ? null : await analyze({ name: doc.lineage,
      artifacts: [classifyArtifact(doc.path, probeText)] });
    const evidence = (line: number): Evidence => {
      const text = lines[line - 1]?.slice(0, 300);
      if (!text?.trim()) throw new Error('Evidence points to a missing or empty line');
      return { path: doc.path, line, text };
    };
    for (const unit of doc.units) {
      if (caseIds.has(unit.caseId) || unitIds.has(unit.id)) throw new Error('Duplicate replay unit');
      caseIds.add(unit.caseId);
      unitIds.add(unit.id);
      const findings = report.findings.filter(finding => finding.practiceId === durationRule &&
        finding.evidence.some(item => item.line === unit.line && item.path === doc.path));
      const rule = unit.rule ?? durationRule;
      let status: string = durationStatus;
      let month: { before: Evidence[]; after: Evidence[]; status: string; afterObservable: boolean } | undefined;
      if (rule === 'E1.4') {
        if (!monthReport) throw new Error('E1.4 targets require a frozen month engine');
        const signal = (assessment: typeof report) => {
          const practice = assessment.practices.find(item => item.id === rule)!;
          const hits = practice.evidence.filter(item => item.path === doc.path && item.line === unit.line);
          // The report exposes at most four spans. Further hits may be unobserved.
          const observable = hits.length > 0 || practice.evidence.length < 4;
          return { hits, observable, status: observable ? practice.status : 'unknown' };
        };
        const before = signal(report);
        const after = signal(monthReport);
        status = before.status;
        month = { before: before.hits, after: after.hits, status: after.status, afterObservable: after.observable };
      }
      rows.push({ doc, unit, rule, sourceHash, status, month, findings, source: evidence(unit.line),
        candidate: lines[unit.line - 1]?.replace(scopedPhrases[doc.language], '') !== lines[unit.line - 1] &&
          Boolean(probe?.findings.some(finding => finding.practiceId === durationRule &&
            finding.evidence.some(item => item.line === unit.line && item.path === doc.path))),
        context: unit.contextLines.map(evidence),
      });
    }
  }
  return rows;
}
