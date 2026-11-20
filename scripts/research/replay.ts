import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { analyze, classifyArtifact, createProposal } from '../../src/core.js';

const { values } = parseArgs({ options: { packet: { type: 'string' }, out: { type: 'string' } } });
if (!values.packet || !values.out) throw new Error('Provide --packet and --out');
const packet = await readFile(values.packet, 'utf8');
const cases = z.array(z.strictObject({
  id: z.string(), text: z.string().max(4096), language: z.enum(['en', 'es']),
  line: z.number().int().positive(), replacement: z.string().optional(),
})).parse(JSON.parse(packet));

const rows = [];
for (const item of cases) {
  const path = 'openspec/specs/demo/spec.md';
  const source = item.text.split(/\r?\n/u)[item.line - 1];
  if (source === undefined) throw new Error('Source line missing');
  const report = await analyze({ name: item.id, artifacts: [classifyArtifact(path, item.text)] });
  const findings = report.findings.filter(finding => finding.evidence.some(evidence => evidence.line === item.line));
  for (const arm of ['F0', 'F1']) {
    let proposal = 'absent';
    if (item.replacement !== undefined) {
      try {
        await createProposal(path, item.text, item.line, item.replacement, 'Operator draft');
        proposal = 'guard_passed';
      } catch {
        proposal = 'guard_rejected';
      }
    }
    const vague = findings.some(finding => finding.practiceId === 'E1.2');
    const question = arm === 'F1' && vague
      ? item.language === 'es'
        ? '¿Qué resultado observable y en qué condiciones debemos verificar para este requisito?'
        : 'What observable outcome and conditions should we verify for this requirement?'
      : null;
    rows.push({ caseId: item.id, arm, line: item.line, rules: findings.map(finding => finding.practiceId),
      proposal, question, sourceHash: report.artifacts[0].hash });
  }
}
await writeFile(values.out, JSON.stringify({
  version: 1, packetHash: createHash('sha256').update(packet).digest('hex'), rows,
}, null, 2) + '\n', { flag: 'wx' });
