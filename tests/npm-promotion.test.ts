import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runPromotion } from '../scripts/promote-npm.mjs';

const packages = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'];
const version = '0.3.2';

function registry() {
  const tags = new Map(packages.map(name => [name, { next: version, latest: '0.3.0' }]));
  const writes: [string, string][] = [];
  return {
    tags,
    writes,
    async readTags(name: string) { return { ...tags.get(name)! }; },
    writeTag(name: string, value: string) {
      writes.push([name, value]);
      tags.get(name)!.latest = value;
    },
  };
}

test('preview and OIDC verification do not change npm tags', async () => {
  const remote = registry();
  const verified: string[] = [];
  const checkOidc = async (names: string[]) => { verified.push(...names); };
  await runPromotion('preview', version, { ...remote, checkOidc });
  assert.deepEqual(verified, []);
  await runPromotion('verify-oidc', version, { ...remote, checkOidc });
  assert.deepEqual(verified, packages);
  assert.deepEqual(remote.writes, []);
});

test('promotion validates every next tag and rejects a downgrade before any write', async () => {
  const remote = registry();
  remote.tags.get('pi-spectorque')!.next = '0.3.1';
  await assert.rejects(runPromotion('promote', version, remote), /pi-spectorque: next is 0\.3\.1/);
  remote.tags.get('pi-spectorque')!.next = version;
  remote.tags.get('pi-spectorque')!.latest = '0.4.0';
  await assert.rejects(runPromotion('promote', version, remote), /refusing to replace latest=0\.4\.0/);
  assert.deepEqual(remote.writes, []);
});

test('promotion changes only latest and an identical retry is a no-op', async () => {
  const remote = registry();
  await runPromotion('promote', version, remote);
  await runPromotion('promote', version, remote);
  assert.deepEqual(remote.writes, packages.map(name => [name, version]));
  assert.deepEqual([...remote.tags.values()], packages.map(() => ({ next: version, latest: version })));
});

test('a write that may have committed rolls back this run and preserves previously promoted packages', async () => {
  const remote = registry();
  remote.tags.get('spectorque')!.latest = version;
  const writeTag = (name: string, value: string) => {
    remote.writeTag(name, value);
    if (name === 'spectorque-codex' && value === version) throw new Error('npm write timed out');
  };
  await assert.rejects(runPromotion('promote', version, { ...remote, writeTag }), /npm write timed out/);
  assert.deepEqual(remote.writes, [
    ['spectorque-claude', version], ['spectorque-codex', version],
    ['spectorque-codex', '0.3.0'], ['spectorque-claude', '0.3.0'],
  ]);
  assert.equal(remote.tags.get('spectorque')!.latest, version);
});

test('rollback cannot overwrite a concurrent external change', async () => {
  const remote = registry();
  const writeTag = (name: string, value: string) => {
    remote.writeTag(name, value);
    if (name === 'spectorque-claude' && value === version) {
      remote.tags.get('spectorque')!.latest = '0.4.0';
      throw new Error('npm write failed');
    }
  };
  await assert.rejects(runPromotion('promote', version, { ...remote, writeTag }), /Rollback incomplete.*externally to 0\.4\.0/);
  assert.equal(remote.tags.get('spectorque')!.latest, '0.4.0');
  assert.equal(remote.tags.get('spectorque-claude')!.latest, '0.3.0');
});
