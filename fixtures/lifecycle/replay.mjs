import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [entry] = process.argv.slice(2);
if (!entry || process.argv.length !== 3) {
  throw new Error('Usage: node fixtures/lifecycle/replay.mjs /path/to/installed/spectorque/dist/cli.js');
}
const cli = resolve(entry);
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

try {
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

      // The hybrid local and common captures represent the synthetic 30-minute baseline.
      const common = structuredClone(current);
      const baseline = common.items.find(item => item.id === itemId).fields.find(field => field.id === fieldId).evidence;
      baseline.original = baseline.original.replace(sample.remote, sample.base);
      baseline.revision.value = 'demo-1';
      common.revision.value = 'demo-1';
      write('common.json', common);
      write('local.json', { ...common, mode: 'hybrid' });
      write('profile.json', {
        schemaVersion: '1.0', mode: 'hybrid', source: current.source, scope: current.scope,
        fields: [{ itemKind: 'requirement', fieldId, role: 'criteria', authority: 'local' }],
        bindings: [{ itemId }],
      });
      const report = run('lifecycle-reconcile', 'local.json', 'provider.json', '--profile', 'profile.json',
        '--base-snapshot', 'common.json', '--json');
      const field = report.items.find(item => item.id === itemId)?.fields.find(field => field.fieldId === fieldId);
      assert.equal(field?.state, 'external-change');
      assert.equal(field.authority, 'local');
      assert.equal(field.proposalTo, 'local');

      const plan = run('lifecycle-reconcile', 'local.json', 'provider.json', '--profile', 'profile.json',
        '--base-snapshot', 'common.json', '--plan-for', 'demo-reviewer');
      assert.deepEqual(plan.operations, []);
      assert.ok(plan.blockers.some(blocker => blocker.itemId === itemId && blocker.reason === 'unobserved-predecessor'));
      console.log(provider, language, 'external-only: inspected; hybrid: external-change, unobserved-predecessor');
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
