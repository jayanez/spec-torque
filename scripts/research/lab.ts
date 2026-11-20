import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { analyze, classifyArtifact } from '../../src/core.js';

type Label = 'positive' | 'negative' | 'unknown';
interface Unit { id: string; group: string; lang: 'en' | 'es'; rule: 'E1.2' | 'E1.4'; text: string; reference: Label }
interface Token { text: string; start: number; end: number; byteStart: number; byteEnd: number;
  words: { pos: string; lemma: string; relation: string | null }[] }
interface Features { status: string; hash?: string; tokens?: Token[] }

const { values } = parseArgs({ options: {
  protocol: { type: 'string' }, arms: { type: 'string' }, split: { type: 'string' },
  engine: { type: 'string' }, python: { type: 'string' }, models: { type: 'string' }, out: { type: 'string' },
} });
if (!values.protocol || !values.engine || !values.out || values.split !== 'development') {
  throw new Error('Supply --protocol, --engine, --out and --split development');
}
const engine = await import(pathToFileURL(resolve(values.engine)).href) as
  { analyze: typeof analyze; classifyArtifact: typeof classifyArtifact };
const packet = await readFile(values.protocol, 'utf8');
const units = JSON.parse(packet) as Unit[];
const arms = (values.arms ?? 'A,B,C0,C1').split(',');
if (arms.some(arm => !['A', 'B', 'C0', 'C1'].includes(arm))) throw new Error('Unknown arm');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function stanza(arm: string, unit: Unit): Features {
  if (!values.python || !values.models) return { status: 'resources_unavailable' };
  if (Buffer.byteLength(unit.text) > 4096) return { status: 'passage_limit' };
  // Run under the host's network-denial sandbox or fail closed.
  const run = spawnSync('/usr/bin/sandbox-exec', [
    '-p', '(version 1) (allow default) (deny network*)', resolve(values.python),
    new URL('./stanza_worker.py', import.meta.url).pathname, arm, resolve(values.models),
  ], { input: JSON.stringify([unit]), encoding: 'utf8', timeout: 60_000, maxBuffer: 1024 * 1024 });
  if (run.status !== 0) return { status: (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timeout' : 'worker_failed' };
  try {
    const output = JSON.parse(run.stdout);
    const result = output.passages[0] as Features;
    if (output.version !== 1 || result.status !== 'ok' || result.hash !== digest(unit.text)) {
      return { status: 'invalid_response' };
    }
    const points = Array.from(unit.text);
    if (!result.tokens?.every(token => Number.isInteger(token.start) && Number.isInteger(token.end)
      && token.start >= 0 && token.start < token.end && token.end <= points.length
      && points.slice(token.start, token.end).join('') === token.text
      && Buffer.byteLength(points.slice(0, token.start).join('')) === token.byteStart
      && Buffer.byteLength(points.slice(0, token.end).join('')) === token.byteEnd)) {
      return { status: 'invalid_alignment' };
    }
    return result;
  } catch {
    return { status: 'invalid_response' };
  }
}

const rows = [];
for (const unit of units) {
  const artifact = engine.classifyArtifact('openspec/specs/demo/spec.md', unit.text);
  const report = await engine.analyze({ name: 'probe', artifacts: [artifact] });
  const practice = report.practices.find(practice => practice.id === unit.rule);
  const baseline: Label = practice?.status === 'unknown' || !practice ? 'unknown'
    : practice.evidence.length ? 'positive' : 'negative';
  let deterministic = baseline;
  if (unit.rule === 'E1.4' && /\b(?:the May|May drill)\b/u.test(unit.text)) deterministic = 'negative';
  if (unit.rule === 'E1.2' && baseline === 'negative'
    && /(?:[≤≥]\s*\d+(?:[.,]\d+)?\s*milliseconds?\b|\b\d+ avisos por hora como máximo\b)/iu.test(unit.text)) {
    deterministic = 'positive';
  }
  for (const arm of arms) {
    const started = performance.now();
    const features = arm.startsWith('C') ? stanza(arm, unit) : undefined;
    let prediction = arm === 'A' ? baseline : deterministic;
    if (features) {
      if (features.status !== 'ok') prediction = 'unknown';
      else if (unit.rule === 'E1.4') {
        const may = features.tokens?.filter(token => token.text.toLowerCase() === 'may') ?? [];
        if (may.length === 1 && deterministic === 'positive') {
          const words = may[0].words;
          if (words.every(word => word.pos === 'PROPN' || word.pos === 'NOUN')) prediction = 'negative';
          if (arm === 'C1' && words.some(word => word.pos === 'AUX' && word.relation === 'aux')) prediction = 'positive';
        }
      }
    }
    rows.push({ id: unit.id, group: unit.group, lang: unit.lang, rule: unit.rule,
      arm, reference: unit.reference, prediction, fallback: features ? deterministic : undefined,
      worker: features?.status, elapsedMs: performance.now() - started });
  }
}
await writeFile(values.out, JSON.stringify({ version: 1, packetHash: digest(packet), rows }, null, 2) + '\n', { flag: 'wx' });
