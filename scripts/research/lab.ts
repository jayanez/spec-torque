import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, TextDecoder } from 'node:util';
import type { analyze, classifyArtifact } from '../../src/core.js';

type Label = 'positive' | 'negative' | 'unknown' | 'unsupported';
type Rule = 'E1.2' | 'E1.4';
type Arm = 'A' | 'B' | 'C0' | 'C1';
interface Unit { id: string; line: number; rule: Rule; reference: Label }
interface Document { path: string; role?: 'spec'; group: string; lang: 'en' | 'es'; text: string; units: Unit[] }
interface Passage { lang: Document['lang']; text: string }
interface Token {
  text: string; start: number; end: number; byteStart: number; byteEnd: number;
  words: { pos: string; lemma: string; relation: string | null; head: number | null }[];
}
interface Features { status: string; hash?: string; tokens?: Token[] }
interface Policy {
  admit(path: string, line: number, baseline: boolean): boolean;
  cue(rule: Rule, path: string, line: number, baseline: boolean): boolean;
  observe(rule: string, hits: { line: number }[]): void;
}
interface WorkerResult { features: Features[]; profile?: object }
const arms: Arm[] = ['A', 'B', 'C0', 'C1'];
const image = 'python@sha256:2d44738ebf4ce5f63b9d9ea871e9c7cfdc0426f7b0c97cac915fd88ded1d86bb';
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const { values } = parseArgs({ options: {
  protocol: { type: 'string' }, split: { type: 'string' }, engine: { type: 'string' },
  instrumented: { type: 'string' }, models: { type: 'string' }, runtime: { type: 'string' },
  lock: { type: 'string' }, out: { type: 'string' },
} });
if (!values.protocol || !values.engine || !values.instrumented || !values.out || values.split !== 'development') {
  throw new Error('Supply --protocol, --engine, --instrumented, --out and --split development');
}
const engine = await import(pathToFileURL(resolve(values.engine)).href) as { analyze: typeof analyze; classifyArtifact: typeof classifyArtifact };
const instrumented = await import(pathToFileURL(resolve(values.instrumented)).href) as {
  analyze: (set: Parameters<typeof analyze>[0], options: undefined, policy: Policy) => ReturnType<typeof analyze>;
};
const packet = await readFile(values.protocol);
const documents: Document[] = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(packet));
const uniqueUnits = new Set<string>();
for (const doc of documents) {
  for (const unit of doc.units) {
    if (uniqueUnits.has(unit.id) || !Number.isInteger(unit.line) || !doc.text.split(/\r?\n/)[unit.line - 1]?.trim()
      || !['E1.2', 'E1.4'].includes(unit.rule) || !['positive', 'negative', 'unknown', 'unsupported'].includes(unit.reference)) {
      throw new Error(`Invalid target: ${unit.id}`);
    }
    uniqueUnits.add(unit.id);
  }
}

async function verifyAssets(): Promise<string | undefined> {
  if (!values.models || !values.runtime || !values.lock) return 'resources_unavailable';
  try {
    const lock = JSON.parse(await readFile(values.lock, 'utf8'));
    const resources = [{ path: 'resources.json', sha256: lock.resourcesSha256 }, ...lock.models];
    for (const { path, sha256 } of resources) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(resolve(values.models, path))) hash.update(chunk);
      if (hash.digest('hex') !== sha256) return 'resources_corrupt';
    }
  } catch {
    return 'resources_unavailable';
  }
}

function validateFeatures(result: Features, passage: string): Features {
  if (!result || result.status !== 'ok' || result.hash !== digest(passage) || !Array.isArray(result.tokens)) {
    return { status: 'invalid_response' };
  }
  const codePoints = Array.from(passage);
  let previousEnd = 0;
  for (const token of result.tokens) {
    const prefix = codePoints.slice(0, token.start).join('');
    const text = codePoints.slice(token.start, token.end).join('');
    if (!Number.isInteger(token.start) || !Number.isInteger(token.end) || token.start < previousEnd
      || token.start >= token.end || token.end > codePoints.length || text !== token.text
      || Buffer.byteLength(prefix) !== token.byteStart || token.byteStart + Buffer.byteLength(text) !== token.byteEnd
      || !token.words?.length || token.words.some(word => typeof word.pos !== 'string' || typeof word.lemma !== 'string')) {
      return { status: 'invalid_alignment' };
    }
    Object.assign(token, { utf16Start: prefix.length, utf16End: prefix.length + text.length });
    previousEnd = token.end;
  }
  return result;
}

const assetFailure = await verifyAssets();
function stanza(arm: 'C0' | 'C1', passages: Passage[]): WorkerResult {
  if (!passages.length) return { features: [] };
  const failure = (status: string, profile?: object) => ({ features: passages.map(() => ({ status })), profile });
  if (assetFailure) return failure(assetFailure);
  const input = JSON.stringify(passages);
  if (passages.length > 64 || Buffer.byteLength(input) > 65536 || passages.some(p => Buffer.byteLength(p.text) > 4096)) {
    return failure('passage_limit');
  }
  const worker = fileURLToPath(new URL('./stanza_worker.py', import.meta.url));
  const mount = (source: string, target: string) => `type=bind,src=${resolve(source)},dst=${target},readonly`;
  const started = performance.now();
  const result = spawnSync('docker', ['run', '--rm', '--interactive', '--pull=never', '--platform=linux/arm64',
    '--network=none', '--read-only', '--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=64m', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user=65534:65534',
    '--memory=2g', '--memory-swap=2g', '--cpus=2', '--pids-limit=64',
    '--env=PYTHONDONTWRITEBYTECODE=1', '--env=PYTHONPATH=/runtime', '--env=OMP_NUM_THREADS=1',
    '--env=OPENBLAS_NUM_THREADS=1', '--env=MKL_NUM_THREADS=1', '--env=HF_HUB_OFFLINE=1',
    '--mount', mount(worker, '/worker.py'), '--mount', mount(values.runtime!, '/runtime'),
    '--mount', mount(values.models!, '/models'), image, 'python', '/worker.py', arm, '/models',
  ], { input, encoding: 'utf8', timeout: 105_000, maxBuffer: 4 * 1024 * 1024 });
  const elapsedMs = performance.now() - started;
  if (result.status !== 0) {
    const status = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ||
      result.stderr?.includes('TimeoutError: Worker time limit') ? 'timeout' : 'worker_failed';
    return failure(status, { elapsedMs, exitCode: result.status, stderr: result.stderr?.slice(-800) });
  }
  try {
    const { version, passages: output, ...profile } = JSON.parse(result.stdout);
    if (version !== 2 || output.length !== passages.length || !profile.stable) return failure('invalid_response');
    return { features: output.map((item: Features, i: number) => validateFeatures(item, passages[i].text)),
      profile: { ...profile, elapsedMs } };
  } catch {
    return failure('invalid_response');
  }
}

function context(text: string) {
  const lines = text.split(/\r?\n/);
  const offsets = [0];
  for (const match of text.matchAll(/\n/g)) offsets.push(match.index + 1);
  offsets.push(text.length);
  let fence: string | undefined;
  const headings: { level: number; text: string }[] = [];
  const frontMatterEnd = lines[0].replace(/^\uFEFF/u, '') === '---'
    ? lines.findIndex((line, index) => index > 0 && /^(?:---|\.\.\.)$/.test(line))
    : -1;
  return lines.map((line, index) => {
    if (index <= frontMatterEnd) return { line, excluded: true, passage: line, prefix: '', headings: [],
      first: index + 1, end: index + 1, passageStart: offsets[index] };
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    const inFence = Boolean(fence);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
    }
    const heading = !inFence && (index === 0 ? line.replace(/^\uFEFF/u, '') : line).match(/^ {0,3}(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      while (headings.length && headings.at(-1)!.level >= level) headings.pop();
      headings.push({ level, text: heading[2] });
    }
    const example = headings.some(h => /^(?:examples?|ejemplos?)\b/iu.test(h.text));
    const excluded = Boolean(inFence || marker || heading || example || /^ {0,3}>|^ {4}|^\t/.test(line));
    let first = index;
    let end = index + 1;
    const boundary = (candidate: string) => /^\s*$|^ {0,3}(?:#{1,6}\s|>|[~`]{3,}|[-*+]\s|\d+[.)]\s)/.test(candidate);
    if (!excluded) {
      while (first > 0 && !boundary(lines[first]) && !boundary(lines[first - 1])) first--;
      while (end < lines.length && !boundary(lines[end])) end++;
    }
    // The title is carried separately; inference sees the original paragraph bytes.
    const passageStart = offsets[first];
    const passage = text.slice(passageStart, offsets[end]).replace(/\r?\n$/u, '');
    const prefix = text.slice(passageStart, offsets[index]);
    return { line, excluded, passage, prefix, headings: headings.map(h => h.text), first: first + 1, end, passageStart };
  });
}

const corpus = documents.map(doc => ({ doc, contexts: context(doc.text) }));
const passages: Passage[] = [];
const passageKeys = new Map<string, number>();
for (const entry of corpus) {
  for (const item of entry.contexts) {
    const key = JSON.stringify([entry.doc.lang, item.passage]);
    if (!item.excluded && item.line.trim() && Buffer.byteLength(item.passage) <= 4096 && !passageKeys.has(key)) {
      passageKeys.set(key, passages.length);
      passages.push({ lang: entry.doc.lang, text: item.passage });
    }
  }
}
const batches: Passage[][] = [];
let bytes = 2;
for (const passage of passages) {
  const size = Buffer.byteLength(JSON.stringify(passage));
  if (!batches.length || batches.at(-1)!.length === 64 || bytes + size + 1 > 65536) {
    batches.push([]);
    bytes = 2;
  }
  bytes += size + Number(batches.at(-1)!.length > 0);
  batches.at(-1)!.push(passage);
}
function runBatches(arm: 'C0' | 'C1') {
  const results = batches.map(batch => stanza(arm, batch));
  return { features: results.flatMap(result => result.features), profile: results.map(result => result.profile ?? null) };
}
const workers = { C0: runBatches('C0'), C1: runBatches('C1') };
const results = [];
const rows = [];
for (const { doc, contexts } of corpus) {
  const artifact = engine.classifyArtifact(doc.path, doc.text);
  if (doc.role) artifact.role = doc.role;
  const set = { name: doc.group, artifacts: [artifact] };
  const exact = await engine.analyze(set);
  for (const arm of arms) {
    const admitted = new Set<number>();
    const hits = new Map<string, Set<number>>();
    const locations = new Map<number, Features>();
    for (const [index, item] of contexts.entries()) {
      if (arm === 'C0' || arm === 'C1') {
        const id = passageKeys.get(JSON.stringify([doc.lang, item.passage]));
        if (id !== undefined && !item.excluded) locations.set(index + 1, workers[arm].features[id]);
        else if (!item.excluded && Buffer.byteLength(item.passage) > 4096) locations.set(index + 1, { status: 'passage_limit' });
      }
    }
    const nonNormativeMay = (line: number) => {
      const item = contexts[line - 1];
      if (doc.lang !== 'en' || (item.line.match(/\bmay\b/giu) ?? []).length !== 1
        || /\b(?:must|shall|should|debe|puede|pueden)\b/iu.test(item.line)) return false;
      if (arm === 'B' || arm === 'C0' || arm === 'C1') {
        if (/\b(?:[Tt]he May|May drill)\b/u.test(item.line)) return true;
      }
      const token = locations.get(line)?.tokens?.find(token => token.text.toLowerCase() === 'may'
        && token.byteStart >= Buffer.byteLength(item.prefix)
        && token.byteEnd <= Buffer.byteLength(item.prefix + item.line));
      return Boolean(token?.words.length === 1 && ['PROPN', 'NOUN'].includes(token.words[0].pos)
        && (arm === 'C0' || /^(?:compound|nmod(?::.*)?|obl(?::.*)?|flat(?::.*)?|nsubj(?::.*)?|obj|appos)$/.test(token.words[0].relation ?? '')));
    };
    const admitId = /\b(?:FR|NFR|REQ)-\d+\b/iu;
    const report = await instrumented.analyze(set, undefined, {
      admit(_path, line, baseline) {
        const item = contexts[line - 1];
        const activeEars = /^\s*(?:[-*]\s+)?(?:[Ww]hen|[Cc]uando)\b[^,]+,\s+\S.*\b(?:SHALL|MUST|DEBE|DEBERÁ)\b/u.test(item.line)
          && item.headings.some(title => /^(?:requirements|requisitos)\b/iu.test(title));
        const admission = arm === 'A' ? baseline : !item.excluded &&
          ((baseline && (!nonNormativeMay(line) || admitId.test(item.line))) || activeEars);
        if (admission) admitted.add(line);
        return admission;
      },
      cue(rule, _path, line, baseline) {
        if (arm === 'A') return baseline;
        const text = contexts[line - 1].line.normalize('NFC');
        if (rule === 'E1.4') return baseline && !nonNormativeMay(line);
        if (/\b(?:fast|quickly|easily|user-friendly|scalable|etc|as needed|rápid[oa]s?|fácilmente|amigable|escalable|etcétera|cuando sea necesario)\b/iu.test(text)) return baseline;
        return baseline || /(?:[≤≥]\s*\d+(?:[.,]\d+)?\s*milliseconds?\b|\b\d+ avisos por hora como máximo\b)/iu.test(text);
      },
      observe(rule, evidence) { hits.set(rule, new Set(evidence.map(item => item.line))); },
    });
    const stable = (value: typeof exact) => JSON.stringify({ ...value, createdAt: null });
    if (arm === 'A' && stable(report) !== stable(exact)) throw new Error(`Instrumented A disagrees with exact A: ${doc.path}`);
    const statuses = Object.fromEntries(report.practices.map(practice => [practice.id, practice.status]));
    const findings = report.findings.map(({ practiceId, message, evidence }) => ({ practiceId, message, evidence }));
    results.push({ arm, path: doc.path, sourceSha256: digest(doc.text), admitted: [...admitted], statuses, findings,
      cueCounts: Object.fromEntries((['E1.2','E1.4'] as const).map(rule => [rule, hits.get(rule)?.size ?? 0])) });
    for (const unit of doc.units) {
      const item = contexts[unit.line - 1];
      const features = locations.get(unit.line);
      const prediction: Label = features && features.status !== 'ok' ? 'unknown'
        : hits.get(unit.rule)?.has(unit.line) ? 'positive'
          : arm === 'A' && statuses[unit.rule] === 'unknown' ? 'unknown' : 'negative';
      const selectedTokens = features?.tokens?.filter(token =>
        token.byteStart >= Buffer.byteLength(item.prefix) && token.byteEnd <= Buffer.byteLength(item.prefix + item.line));
      rows.push({ ...unit, path: doc.path, group: doc.group, lang: doc.lang, arm, prediction,
        admission: admitted.has(unit.line), worker: features?.status, text: item.line, headings: item.headings,
        span: { firstLine: item.first, lastLine: item.end, startUtf16: item.passageStart,
          startUtf8: Buffer.byteLength(doc.text.slice(0, item.passageStart)), passageSha256: digest(item.passage) },
        tokens: selectedTokens });
    }
  }
}
const output = { version: 2, packetSha256: digest(packet), engineSha256: digest(await readFile(values.engine)),
  instrumentationSha256: digest(await readFile(values.instrumented)), resourceLockSha256: values.lock && digest(await readFile(values.lock)),
  policySha256: digest(await readFile(fileURLToPath(import.meta.url))),
  workerSha256: digest(await readFile(new URL('./stanza_worker.py', import.meta.url))), runtimeImage: image,
  profiles: { C0: workers.C0.profile, C1: workers.C1.profile }, results, rows };
await writeFile(values.out, JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
