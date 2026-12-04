import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const registry = 'https://registry.npmjs.org';
const packages = ['spectorque', 'spectorque-claude', 'spectorque-codex', 'opencode-spectorque', 'pi-spectorque'];
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

type Tags = { next?: string; latest?: string };
type RegistryOperations = {
  readTags: (name: string) => Promise<Tags>;
  writeTag: (name: string, version: string) => void;
  checkOidc: (names: string[]) => Promise<void>;
};

function isOlder(candidate: string, current: string) {
  const parts = candidate.split('.').map(BigInt);
  const currentParts = current.split('.').map(BigInt);
  const difference = parts.findIndex((part, index) => part !== currentParts[index]);
  return difference !== -1 && parts[difference] < currentParts[difference];
}

async function getTags(name: string): Promise<Tags> {
  const response = await fetch(`${registry}/-/package/${name}/dist-tags`, {
    cache: 'no-store', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Could not read ${name} tags (${response.status}).`);
  return response.json();
}

function setLatest(name: string, version: string) {
  // npm requests package-scoped OIDC credentials from the runner for each write.
  execFileSync('npm', ['dist-tag', 'add', `${name}@${version}`, 'latest', '--registry', registry], {
    stdio: 'inherit', timeout: 45_000,
  });
}

async function verifyOidc(packageNames: string[]) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('GitHub Actions OIDC credentials are unavailable.');
  const request = new URL(url);
  request.searchParams.set('audience', 'npm:registry.npmjs.org');
  const identity = await fetch(request, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
  });
  if (!identity.ok) throw new Error(`GitHub OIDC request failed (${identity.status}).`);
  const { value } = await identity.json();
  if (!value) throw new Error('GitHub did not return an OIDC identity token.');
  for (const name of packageNames) {
    const response = await fetch(`${registry}/-/npm/v1/oidc/token/exchange/package/${name}`, {
      method: 'POST', headers: { Authorization: `Bearer ${value}` }, signal: AbortSignal.timeout(10_000),
    });
    // The response contains a credential. Never print it or write it to disk.
    await response.body?.cancel();
    if (response.status !== 201) throw new Error(`npm OIDC exchange failed for ${name} (${response.status}).`);
    console.log(`${name}: OIDC exchange accepted. No tag was modified.`);
  }
}

export async function runPromotion(
  mode: string, version: string,
  { readTags = getTags, writeTag = setLatest, checkOidc = verifyOidc }: Partial<RegistryOperations> = {},
) {
  if (!['preview', 'verify-oidc', 'promote'].includes(mode) || !stableVersion.test(version)) {
    throw new Error('Usage: node scripts/promote-npm.mts <preview|verify-oidc|promote> <major.minor.patch>');
  }
  const snapshot = await Promise.all(packages.map(async name => {
    const { next, latest } = await readTags(name);
    if (next !== version) throw new Error(`${name}: next is ${next ?? 'missing'}, expected ${version}.`);
    if (!latest || !stableVersion.test(latest) || isOlder(version, latest)) {
      throw new Error(`${name}: refusing to replace latest=${latest ?? 'missing'} with ${version}.`);
    }
    return { name, latest };
  }));
  for (const { name, latest } of snapshot) {
    console.log(`${name}: latest ${latest}${latest === version ? ' (already promoted)' : ` → ${version}`}`);
  }
  if (mode === 'verify-oidc') return checkOidc(packages);
  if (mode === 'preview') return;

  async function confirmLatest(name: string, expected: string) {
    for (let attempt = 0; attempt < 4; attempt++) {
      if ((await readTags(name)).latest === expected) return;
      if (attempt < 3) await delay(1_000);
    }
    throw new Error(`${name}: npm did not report latest=${expected} after the update.`);
  }

  const attempted = [];
  try {
    for (const { name, latest } of snapshot) {
      const current = await readTags(name);
      if (current.latest !== latest || current.next !== version) throw new Error(`${name}: dist-tags changed during promotion.`);
      if (latest === version) continue;
      attempted.push({ name, latest });
      writeTag(name, version);
      await confirmLatest(name, version);
    }
    await Promise.all(packages.map(name => confirmLatest(name, version)));
  } catch (error) {
    const rollbackFailures = [];
    for (const { name, latest } of attempted.reverse()) {
      try {
        const current = (await readTags(name)).latest;
        if (current === latest) continue;
        if (current !== version) throw new Error(`${name}: latest was changed externally to ${current}.`);
        writeTag(name, latest);
        await confirmLatest(name, latest);
      } catch (failure) {
        rollbackFailures.push(`${name}: ${failure instanceof Error ? failure.message : String(failure)}`);
      }
    }
    const status = rollbackFailures.length ? `Rollback incomplete: ${rollbackFailures.join(' | ')}` : 'No pending rollback.';
    throw new Error(`${error instanceof Error ? error.message : String(error)} ${status}`, { cause: error });
  }
  console.log(`All five packages have latest=${version}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runPromotion(process.argv[2], process.argv[3]);
}
