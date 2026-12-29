import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [entry] = process.argv.slice(2);
if (!entry || process.argv.length !== 3) {
  throw new Error('Usage: node fixtures/lifecycle/replay.mjs /path/to/installed/spectorque/dist/cli.js');
}
const cli = resolve(entry);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const sums = new Map(readFileSync(new URL('SHA256SUMS', import.meta.url), 'utf8').trim().split('\n')
  .map(line => line.trim().split(/\s+/)).map(([hash, name]) => [name.replace(/^\.\//, ''), hash]));
for (const [name, hash] of sums) {
  assert.equal(sha256(readFileSync(new URL(name, import.meta.url))), hash, 'Checksum mismatch: ' + name);
}
const dir = mkdtempSync(join(tmpdir(), 'spectorque-booking-'));
const readFixture = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const write = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value), { mode: 0o600 });
const offline = join(dir, 'offline.cjs');
writeFileSync(offline, [
  'const deny = () => { throw new Error("Network disabled for the offline demo"); };',
  'require("node:net").Socket.prototype.connect = deny;',
  'require("node:dgram").Socket.prototype.send = deny;',
  'globalThis.fetch = deny;',
].join('\n'), { mode: 0o600 });
const run = (...args) => JSON.parse(execFileSync(process.execPath, ['--require', offline, cli, ...args], {
  cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}));

// Commit the Git side of one language to a throwaway repository and read it back from the commit.
function readGitSide(language) {
  const root = join(dir, 'git-' + language);
  const config = join(dir, 'gitconfig');
  writeFileSync(config, '');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  // XDG_CONFIG_HOME too: Git reads a personal ignore and attributes file from there.
  Object.assign(env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: dir });
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=Fixture',
    '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args],
  { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const names = ['spec.md', 'plan.md', 'tasks.md'].map(name => 'specs/booking/' + name);
  mkdirSync(join(root, 'specs', 'booking'), { recursive: true });
  for (const name of names) {
    const fixture = 'git/' + language + '/' + name;
    assert.ok(sums.has(fixture), 'No checksum for ' + fixture);
    writeFileSync(join(root, name), readFileSync(new URL(fixture, import.meta.url)));
  }
  git('init', '--quiet');
  git('add', '--', ...names);
  git('commit', '--quiet', '--no-verify', '-m', 'Synthetic booking baseline');
  const [spec, plan, tasks] = names.map(name => git('show', 'HEAD:' + name));
  return { spec, plan, tasks };
}

try {
  const gitSides = { en: readGitSide('en'), es: readGitSide('es') };
  const cases = [
    ['azure-devops', '42', 'Microsoft.VSTS.Common.AcceptanceCriteria'],
    ['jira-cloud', '10042', 'customfield_10032'],
    ['github-projects', 'PVTI_booking', 'body'],
  ];
  for (const [provider, itemId, fieldId] of cases) {
    for (const language of ['en', 'es']) {
      const current = readFixture(provider + '-' + language + '.json');
      const booking = current.items.find(item => item.id === itemId);
      const criteria = booking.fields.find(field => field.id === fieldId).evidence;
      const sample = readFixture('reference.json').language[language];
      assert.ok(criteria.original.includes(sample.remote) && criteria.original.includes(sample.negative));

      write('provider.json', current);
      const inspection = run('lifecycle-snapshot', 'provider.json', '--item', itemId, '--language', language, '--json');
      assert.ok(JSON.stringify(inspection).includes(sample.remote));
      assert.ok(current.items.some(item => item.coverage === 'unknown'));

      // The hybrid side is the Git fixture: the 30-minute rule, its negation, billing, design and task.
      const { spec, plan: design, tasks } = gitSides[language];
      const rules = spec.split('\n').slice(2, 4);
      assert.deepEqual(rules, ['- ' + sample.base, '- ' + sample.negative], 'Git criteria differ from the baseline');
      assert.ok(spec.includes('- ' + sample.billing) && spec.includes(sample.dependency),
        'Git billing or dependency differs from the reference');
      assert.ok(tasks.includes('- [ ] ' + sample.task), 'Git task differs from the reference');
      assert.ok(current.items.some(item => item.kind === 'task' &&
        item.fields.some(field => field.evidence?.original === sample.task)));
      const gitRule = rules[0].slice(2);

      // The common capture is the provider capture with the Git rule. Azure and Jira keep their own markup.
      const common = structuredClone(current);
      const baseline = common.items.find(item => item.id === itemId).fields.find(field => field.id === fieldId).evidence;
      baseline.original = baseline.original.replace(sample.remote, gitRule);
      baseline.revision.value = 'demo-1';
      common.revision.value = 'demo-1';
      write('common.json', common);
      const local = structuredClone({ ...common, mode: 'hybrid' });
      const localField = (id, field) => local.items.find(item => item.id === id).fields.find(entry => entry.id === field);
      const criteriaEvidence = localField(itemId, fieldId).evidence;
      criteriaEvidence.revision = { kind: 'sha256', value: sha256(spec) };
      if (criteriaEvidence.format === 'markdown') {
        assert.equal(criteriaEvidence.original, rules.join('\n'));
        criteriaEvidence.firstLine = 3;
      }
      const designItem = current.items.find(item => item.kind === 'specification');
      localField(designItem.id, 'design').evidence = { format: 'markdown', original: design.split('\n')[2], firstLine: 3,
        revision: { kind: 'sha256', value: sha256(design) } };
      write('local.json', local);
      write('profile.json', {
        schemaVersion: '1.0', mode: 'hybrid', source: current.source, scope: current.scope,
        fields: [{ itemKind: 'requirement', fieldId, role: 'criteria', authority: 'local' },
          { itemKind: 'specification', fieldId: 'design', role: 'design' }],
        bindings: [{ itemId, localPath: 'specs/booking/spec.md' },
          { itemId: designItem.id, localPath: 'specs/booking/plan.md' }],
      });
      const report = run('lifecycle-reconcile', 'local.json', 'provider.json', '--profile', 'profile.json',
        '--base-snapshot', 'common.json', '--json');
      const field = report.items.find(item => item.id === itemId)?.fields.find(field => field.fieldId === fieldId);
      assert.equal(field?.state, 'external-change');
      assert.equal(field.authority, 'local');
      assert.equal(field.proposalTo, 'local');
      const designReport = report.items.find(item => item.id === designItem.id)?.fields[0];
      assert.equal(designReport?.state, 'unchanged', 'Git design differs from the provider design');
      assert.equal(designReport.authority, 'local');

      const plan = run('lifecycle-reconcile', 'local.json', 'provider.json', '--profile', 'profile.json',
        '--base-snapshot', 'common.json', '--plan-for', 'demo-reviewer');
      assert.deepEqual(plan.operations, []);
      assert.ok(plan.blockers.some(blocker => blocker.itemId === itemId && blocker.reason === 'unobserved-predecessor'));
      console.log(provider, language, 'external-only: inspected; hybrid from Git: external-change, unobserved-predecessor');
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
