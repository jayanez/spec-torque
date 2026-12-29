// Verifies a published release: every GitHub release asset against its SHA256SUMS, and the five npm packages
// (`latest` dist-tag and tarball integrity against the release asset). Open VSX, the VS Code Marketplace and the MCP
// Registry are checked for the version as a stable listing, not byte for byte.
// With --write-measurements it records each surface's publication time in docs/listing-search-measurements.md.
// Usage: node scripts/release/verify-published.mjs <version> [--write-measurements] [--json]
// Reads public endpoints only; GITHUB_TOKEN, when set, raises the GitHub rate limit.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { escapeRegExp, isMain, NPM_PACKAGES, parseArgs, REPOSITORY, VERSION_PATTERN } from './cli.mjs';

const root = resolve(import.meta.dirname, '../..');
export const MEASUREMENTS = 'docs/listing-search-measurements.md';

const sha = (algorithm, bytes, encoding) => createHash(algorithm).update(bytes).digest(encoding);

/** `SHA256SUMS` lines as a map from file name to hex digest. */
export const parseSums = text => new Map(text.split(/\r?\n/u).filter(Boolean).map(line => {
  const [digest, name] = line.trim().split(/\s+\*?/u);
  return [name, digest];
}));

const TIMEOUT_MS = 30_000;

export async function verify(version, { fetch: rawFetch = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  // A stalled endpoint must fail the check, not hang an unattended job.
  const get = (url, init = {}) => rawFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const checks = [];
  const add = (id, ok, detail, at) => checks.push({ id, ok, detail, ...(at ? { publishedAt: at } : {}) });
  const json = async (url, init) => {
    const response = await get(url, init);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.json();
  };
  const bytes = async url => {
    const response = await get(url, { headers: { accept: 'application/octet-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const attempt = async (id, body) => {
    try { await body(); } catch (error) { add(id, false, error.message); }
  };

  const assets = new Map();
  await attempt('github-release', async () => {
    const release = await json(`https://api.github.com/repos/${REPOSITORY}/releases/tags/v${version}`, {
      headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    const sumsAsset = release.assets.find(asset => asset.name === 'SHA256SUMS');
    if (!sumsAsset) throw new Error('The release has no SHA256SUMS asset.');
    const sums = parseSums((await bytes(sumsAsset.browser_download_url)).toString('utf8'));
    if (!sums.size) throw new Error('SHA256SUMS lists no assets.');
    const mismatched = release.assets
      .filter(asset => asset.name !== 'SHA256SUMS' && !sums.has(asset.name))
      .map(asset => `${asset.name} is not in SHA256SUMS`);
    for (const [name, digest] of sums) {
      const asset = release.assets.find(a => a.name === name);
      if (!asset) { mismatched.push(`${name} missing`); continue; }
      const data = await bytes(asset.browser_download_url);
      assets.set(name, data);
      if (sha('sha256', data, 'hex') !== digest) mismatched.push(`${name} digest differs`);
    }
    add('github-release', !release.draft && !release.prerelease && !mismatched.length,
      mismatched.join('; ') || `v${version} is a stable release; ${sums.size} assets match SHA256SUMS.`, release.published_at);
  });

  for (const name of NPM_PACKAGES) {
    await attempt(`npm:${name}`, async () => {
      const packument = await json(`https://registry.npmjs.org/${name}`);
      const published = packument.versions?.[version];
      const tarball = assets.get(`${name}-${version}.tgz`);
      const integrity = tarball ? `sha512-${sha('sha512', tarball, 'base64')}` : undefined;
      const problems = [];
      if (!published) problems.push(`${version} is not published`);
      if (packument['dist-tags']?.latest !== version) problems.push(`latest is ${packument['dist-tags']?.latest}`);
      if (published && integrity && published.dist.integrity !== integrity) problems.push('tarball integrity differs from the GitHub asset');
      if (published && !integrity) problems.push('no GitHub asset to compare the tarball with');
      add(`npm:${name}`, !problems.length, problems.join('; ') || `latest ${version}; integrity matches the release asset.`, packument.time?.[version]);
    });
  }

  await attempt('open-vsx', async () => {
    const extension = await json(`https://open-vsx.org/api/jayanez/spectorque/${version}`);
    add('open-vsx', extension.version === version && !extension.preRelease, `Open VSX lists ${extension.version}${extension.preRelease ? ' as a pre-release' : ''}.`, extension.timestamp);
  });

  await attempt('vscode-marketplace', async () => {
    const result = await json('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json;api-version=7.2-preview.1' },
      body: JSON.stringify({ filters: [{ criteria: [{ filterType: 7, value: 'jayanez.spectorque' }] }], flags: 17 }),
    });
    const entry = result.results?.[0]?.extensions?.[0]?.versions?.find(v => v.version === version);
    const pre = entry?.properties?.some(p => p.key === 'Microsoft.VisualStudio.Code.PreRelease' && p.value === 'true');
    add('vscode-marketplace', Boolean(entry) && !pre, entry ? `Marketplace lists ${version}${pre ? ' as a pre-release' : ''}.` : `Marketplace does not list ${version}.`, entry?.lastUpdated);
  });

  await attempt('mcp-registry', async () => {
    // Follow the cursor: once there are many versions, this one may not be on the first page.
    let entry;
    let cursor;
    for (let page = 0; page < 20 && !entry; page++) {
      const query = `search=io.github.jayanez/spectorque${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const result = await json(`https://registry.modelcontextprotocol.io/v0/servers?${query}`);
      entry = result.servers?.find(s => s.server?.name === 'io.github.jayanez/spectorque' && s.server?.version === version);
      cursor = result.metadata?.nextCursor;
      if (!cursor) break;
    }
    const meta = entry?._meta?.['io.modelcontextprotocol.registry/official'];
    add('mcp-registry', Boolean(entry), entry ? `MCP Registry lists ${version}.` : `MCP Registry does not list ${version}.`, meta?.publishedAt);
  });

  return { version, ok: checks.every(c => c.ok), checks };
}

const MADRID = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
/** `2026-12-15 16:25:45 CET / 15:25:45Z`, the format of the measurements table. */
export function formatTime(iso) {
  const date = new Date(iso);
  const part = Object.fromEntries(MADRID.formatToParts(date).map(p => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}:${part.second} ${part.timeZoneName} / ${date.toISOString().slice(11, 19)}Z`;
}

export const addDays = (iso, days) => new Date(Date.parse(iso.slice(0, 10)) + days * 86_400_000).toISOString().slice(0, 10);

/** The measurement rows this verification can date, keyed by the surface name in the table. */
export function measurementRows(result) {
  const at = id => result.checks.find(c => c.id === id && c.ok)?.publishedAt;
  const npm = NPM_PACKAGES.map(name => at(`npm:${name}`)).filter(Boolean).sort();
  const v = result.version;
  const rows = [];
  const row = (surface, listing, iso, source) => iso && rows.push({ surface, cells: [listing, `${formatTime(iso)} (${source})`, 'Pending', addDays(iso, 7), addDays(iso, 30)] });
  if (npm.length === NPM_PACKAGES.length) row('npm packages', `${v}: ${NPM_PACKAGES.map(n => `\`${n}\``).join(', ')}`, npm[0], 'registry `time`, first package');
  row('VS Code Marketplace', `\`jayanez.spectorque\` ${v}`, at('vscode-marketplace'), 'gallery `lastUpdated`');
  row('Open VSX', `\`jayanez/spectorque\` ${v}`, at('open-vsx'), 'API `timestamp`');
  row('MCP Registry', `\`io.github.jayanez/spectorque\` ${v}`, at('mcp-registry'), '`publishedAt`');
  row('Pi package directory', `\`pi-spectorque\` ${v} (from npm)`, at('npm:pi-spectorque'), 'npm `time`');
  return rows;
}

/**
 * Writes rows into the schedule table: a surface row already naming this version is updated, a row still
 * `Pending` is filled, and otherwise a new row is added after that surface's last row, so earlier releases stay.
 */
export function writeRows(markdown, rows, version) {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/u);
  const header = lines.findIndex(line => line.startsWith('| Surface |') && line.includes('| +7 days |') && line.includes('| +30 days |'));
  if (header < 0) throw new Error(`${MEASUREMENTS} has no listing schedule table.`);
  for (const { surface, cells } of rows) {
    const text = `| ${surface} | ${cells.join(' | ')} |`;
    const indexes = [];
    for (let i = header + 2; lines[i]?.startsWith('|'); i++) {
      if (lines[i].startsWith(`| ${surface} |`)) indexes.push(i);
    }
    if (!indexes.length) throw new Error(`${MEASUREMENTS} has no "${surface}" row.`);
    const same = indexes.find(i => new RegExp(`(^|[^\\d.])${escapeRegExp(version)}([^\\d.]|$)`, 'u').test(lines[i]));
    const pending = indexes.find(i => lines[i].split('|')[3]?.trim() === 'Pending');
    if (same !== undefined) lines[same] = text;
    else if (pending !== undefined) lines[pending] = text;
    else lines.splice(indexes.at(-1) + 1, 0, text);
  }
  return lines.join(eol);
}

if (isMain(import.meta.url)) {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (positional.length !== 1 || !VERSION_PATTERN.test(positional[0])) {
    console.error('Usage: npm run release:verify-published -- <version> [--write-measurements] [--json]');
    process.exit(2);
  }
  const result = await verify(positional[0]);
  if (flags.has('json')) console.log(JSON.stringify(result, null, 2));
  else for (const c of result.checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.id}: ${c.detail}`);
  if (flags.has('write-measurements')) {
    const file = resolve(root, MEASUREMENTS);
    await writeFile(file, writeRows(await readFile(file, 'utf8'), measurementRows(result), positional[0]));
  }
  process.exitCode = result.ok ? 0 : 1;
}
