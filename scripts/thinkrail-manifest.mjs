// Checks a package's `thinkrail` manifest against the rules ThinkRail applies to extensions
// (https://thinkrail.ai/docs/build-an-extension/, "package.json and the manifest"): a package that
// breaks one is not listed in the gallery or refuses to load. Used by `pack-hosts.mjs` on the packed
// package and by tests on fixtures.
import { posix } from 'node:path';

// ThinkRail's built-in extension names and slots are reserved; a package cannot take them.
const RESERVED = new Set(['ask-user-question', 'hint-mode', 'next-steps', 'outputs', 'session-insights', 'visualize', 'web-access', 'mcp', 'tool-search']);
// The extension API this repository's server entry is written for; ThinkRail loads the same major with an equal or older minor.
export const THINKRAIL_API = '1.0';
const GALLERY_DESCRIPTION_LIMIT = 400;
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/u;
const FIELDS = new Set(['api', 'server', 'web', 'styles', 'title', 'image']);

/**
 * @param {Record<string, any>} pkg package.json contents
 * @param {Iterable<string>} files package-relative paths of the packed files
 * @returns {string[]} one message per broken rule; empty when ThinkRail accepts the manifest
 */
export function thinkrailProblems(pkg, files) {
  const packed = new Set(files);
  const problems = [];
  const manifest = pkg.thinkrail;
  if (!manifest || typeof manifest !== 'object') return ['package.json has no thinkrail manifest'];
  if (!pkg.keywords?.includes('thinkrail-extension')) problems.push('keywords lack thinkrail-extension, so the gallery skips the package');
  if (typeof pkg.name !== 'string' || !NPM_NAME.test(pkg.name) || RESERVED.has(pkg.name)) problems.push(`package name ${JSON.stringify(pkg.name)} is not a valid, unreserved npm name`);
  if (!pkg.description?.trim()) problems.push('package.json has no description, which the gallery card shows');
  else if (pkg.description.length > GALLERY_DESCRIPTION_LIMIT) problems.push(`description is ${pkg.description.length} characters; the gallery card shortens it to ${GALLERY_DESCRIPTION_LIMIT}`);
  if (manifest.api !== THINKRAIL_API) problems.push(`thinkrail.api must be "${THINKRAIL_API}", the version this entry was written for`);
  if (!manifest.title?.trim()) problems.push('thinkrail.title is missing; the package name would be shown');
  for (const field of Object.keys(manifest)) if (!FIELDS.has(field)) problems.push(`thinkrail.${field} is not a manifest field`);
  if ('image' in manifest) problems.push('thinkrail.image is unused by ThinkRail; leave it out');
  if (!manifest.server && !manifest.web) problems.push('thinkrail needs a server or a web entry');
  if (manifest.styles && !manifest.web) problems.push('thinkrail.styles is allowed only with web');
  for (const field of ['server', 'web', 'styles']) {
    const path = manifest[field];
    if (path === undefined) continue;
    const normal = typeof path === 'string' ? posix.normalize(path) : '';
    if (!normal || normal.startsWith('..') || posix.isAbsolute(normal)) problems.push(`thinkrail.${field} ${JSON.stringify(path)} must be a path inside the package`);
    else if (!packed.has(normal)) problems.push(`thinkrail.${field} ${JSON.stringify(path)} is not in the packed files`);
  }
  for (const peer of ['@earendil-works/pi-coding-agent', 'typebox']) {
    if (pkg.dependencies && peer in pkg.dependencies) problems.push(`${peer} must be a peer dependency, not a dependency`);
  }
  if (pkg.peerDependencies?.['@earendil-works/pi-coding-agent'] !== '*') problems.push('@earendil-works/pi-coding-agent must be a peer dependency of "*"');
  return problems;
}
