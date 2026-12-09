import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { thinkrailProblems } from '../scripts/thinkrail-manifest.mjs';

const pi = JSON.parse(await readFile('integrations/pi/package.json', 'utf8'));
// What `npm pack` ships from the `files` list, as far as the manifest rules can see.
const shipped = (pkg: typeof pi) => pkg.files.map((file: string) => file.replace(/\/$/u, ''));
const clone = () => structuredClone(pi);

test('the Pi package satisfies the ThinkRail manifest rules and keeps its Pi manifest', () => {
  assert.deepEqual(thinkrailProblems(pi, shipped(pi)), []);
  assert.deepEqual(pi.pi.extensions, ['./index.ts']);
  assert.deepEqual(pi.pi.skills, ['./skills']);
  assert.ok(pi.keywords.includes('pi-package'));
});

test('each ThinkRail rule is reported when broken', () => {
  const broken = (change: (pkg: typeof pi) => void, files = shipped(pi)) => { const pkg = clone(); change(pkg); return thinkrailProblems(pkg, files).join('\n'); };
  assert.match(broken(pkg => { pkg.keywords = ['pi-package']; }), /thinkrail-extension/);
  assert.match(broken(pkg => { delete pkg.thinkrail; }), /no thinkrail manifest/);
  assert.match(broken(pkg => { pkg.thinkrail.api = '2.0'; }), /thinkrail\.api/);
  assert.match(broken(pkg => { delete pkg.thinkrail.title; }), /title is missing/);
  assert.match(broken(pkg => { delete pkg.thinkrail.server; }), /server or a web entry/);
  assert.match(broken(pkg => { pkg.thinkrail.styles = './web.css'; pkg.thinkrail.server = './thinkrail.ts'; }), /styles is allowed only with web/);
  assert.match(broken(pkg => { pkg.thinkrail.server = '../thinkrail.ts'; }), /inside the package/);
  assert.match(broken(pkg => { pkg.thinkrail.server = 5; }), /inside the package/);
  assert.match(broken(pkg => { pkg.thinkrail.server = '/etc/thinkrail.ts'; }), /inside the package/);
  assert.match(broken(() => {}, ['index.ts']), /not in the packed files/);
  assert.match(broken(pkg => { pkg.thinkrail.image = 'https://example.test/a.png'; }), /image is unused/);
  assert.match(broken(pkg => { pkg.thinkrail.theme = 'dark'; }), /not a manifest field/);
  assert.match(broken(pkg => { pkg.name = 'mcp'; }), /unreserved npm name/);
  assert.match(broken(pkg => { pkg.description = ' '; }), /no description/);
  assert.match(broken(pkg => { pkg.description = 'x'.repeat(401); }), /401 characters/);
  assert.match(broken(pkg => { pkg.dependencies['@earendil-works/pi-coding-agent'] = '1.6.1'; }), /peer dependency, not a dependency/);
  assert.match(broken(pkg => { delete pkg.peerDependencies; }), /peer dependency of "\*"/);
});
