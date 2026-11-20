import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { analyze, classifyArtifact, ENGINE_VERSION, isSpecCandidate } from '../../src/core.js';
import { linesOf } from '../../src/core/analyze.js';

const family = z.enum(['current_spec', 'change_delta', 'change_proposal', 'change_support', 'archive', 'configuration', 'other']);
const rootPath = z.string().refine(value =>
  /^(?:[^/\\:\x00-\x1f]+\/)*openspec$/u.test(value)
  && !value.split('/').some(part => part === '.' || part === '..'), 'Expected a literal repository-relative OpenSpec root');
const scope = z.strictObject({
  version: z.literal(1),
  snapshots: z.array(z.strictObject({
    repo: z.string().min(1),
    id: z.string().uuid(),
    revision: z.string().regex(/^[a-f0-9]{40}$/u),
    roots: z.array(rootPath).min(1),
    eligibleFamilies: z.array(family),
    languages: z.record(z.string(), z.enum(['en', 'es', 'mixed', 'other', 'unknown'])).optional(),
  })).min(1).max(3),
});
type Family = z.infer<typeof family>;

function classify(path: string): Family {
  if (path.startsWith('changes/archive/')) return 'archive';
  if (/^(?:config\.ya?ml|project\.md)$|(?:^|\/)\.openspec\.ya?ml$/iu.test(path)) return 'configuration';
  if (/^specs\/[^/]+\/spec\.md$/iu.test(path)) return 'current_spec';
  if (/^changes\/[^/]+\/specs\/[^/]+\/spec\.md$/iu.test(path)) return 'change_delta';
  if (/^changes\/[^/]+\/proposal\.md$/iu.test(path)) return 'change_proposal';
  if (path.startsWith('changes/')) return 'change_support';
  return 'other';
}

function git(repo: string, args: string[], maxBuffer: number): Buffer {
  // Do not inherit Git settings that redirect repository or object resolution.
  return execFileSync('/usr/bin/git', ['--no-replace-objects', '--literal-pathspecs', '-C', repo, ...args], {
    env: { PATH: '/usr/bin:/bin', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_ALLOW_PROTOCOL: '' },
    maxBuffer, timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const { values } = parseArgs({ options: {
  scope: { type: 'string' }, key: { type: 'string' }, out: { type: 'string' },
} });
if (!values.scope || !values.key || !values.out) throw new Error('Use --scope, --key and --out');
try {
  const config = scope.parse(JSON.parse(await readFile(values.scope, 'utf8')));
  const key = await readFile(values.key);
  if (key.length !== 32 || (await lstat(values.key)).mode & 0o077) throw new Error('Invalid private key');
  const targetDirectory = await realpath(dirname(resolve(values.out)));
  if ((await lstat(targetDirectory)).mode & 0o077) throw new Error('Output directory must be private');

  const snapshots = [];
  for (const snapshot of config.snapshots) {
    if (!isAbsolute(snapshot.repo)) throw new Error('Snapshot path must be absolute');
    const repo = await realpath(snapshot.repo);
    const fromRepo = relative(repo, targetDirectory);
    if (!fromRepo || (!fromRepo.startsWith('../') && !isAbsolute(fromRepo) && fromRepo !== '..')) {
      throw new Error('Keep output outside the source snapshot');
    }
    if (git(repo, ['cat-file', '-t', snapshot.revision], 4096).toString().trim() !== 'commit') {
      throw new Error('Revision must identify a commit');
    }
    const documents = [];
    const artifacts = [];
    const seen = new Set<string>();
    for (const root of new Set(snapshot.roots)) {
      const raw = git(repo, ['ls-tree', '-r', '-z', '-l', snapshot.revision, '--', root + '/'], 8_000_000);
      for (const entry of new TextDecoder('utf-8', { fatal: true }).decode(raw).split('\0').filter(Boolean)) {
        const tab = entry.indexOf('\t');
        const [mode, type, oid, size] = entry.slice(0, tab).trim().split(/ +/u);
        const path = entry.slice(tab + 1);
        if (!path.startsWith(root + '/')) throw new Error('Entry outside authorized root');
        if (seen.has(path)) continue;
        seen.add(path);
        if (documents.length >= 25_000) throw new Error('Inventory limit exceeded');
        const kind = classify(path.slice(root.length + 1));
        const id = createHmac('sha256', key).update(JSON.stringify([snapshot.id, snapshot.revision, path])).digest('hex');
        const language = snapshot.languages?.[path] ?? 'unknown';
        const eligible = snapshot.eligibleFamilies.includes(kind);
        let reason = 'eligible';
        if (type !== 'blob' || !['100644', '100755'].includes(mode)) reason = 'non_regular_git_entry';
        else if (!isSpecCandidate(path, true)) reason = 'not_discovered_by_engine';
        else if (Number(size) > 1_000_000) reason = 'engine_file_size_limit';
        let admitted: number | null = null;
        let role: string | null = null;
        let archived: boolean | null = null;
        if (reason === 'eligible') {
          if (artifacts.length >= 500) throw new Error('Engine artifact limit exceeded; narrow the snapshot roots');
          const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
            .decode(git(repo, ['cat-file', 'blob', oid], 1_000_000));
          const artifact = classifyArtifact(path, content);
          artifacts.push(artifact);
          role = artifact.role;
          archived = artifact.archived;
          admitted = archived ? 0 : linesOf(artifact).filter(line => line.requirement).length;
          if (archived) reason = 'archived_by_engine';
        }
        documents.push({ id, path, family: kind, language, eligible, eligibilityReason: eligible ? 'declared_family' : 'family_out_of_scope',
          engine: { discovered: role !== null, role, archived, admitted, reason } });
      }
    }
    const report = await analyze({ name: snapshot.id, artifacts });
    snapshots.push({ id: snapshot.id, repo, revision: snapshot.revision, roots: snapshot.roots, documents,
      assessment: { id: report.id, artifacts: report.artifacts.length, findings: report.findings.length,
        ruleStatus: Object.fromEntries(report.practices.map(practice => [practice.id, practice.status])) } });
  }
  await writeFile(resolve(values.out), JSON.stringify({ schemaVersion: 1, engineVersion: ENGINE_VERSION,
    snapshots }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
} catch {
  // Git errors and schema paths can disclose private input via terminal logs.
  console.error('Inventory failed. Check the local scope, commit availability, encoding, limits and private output paths.');
  process.exitCode = 1;
}
