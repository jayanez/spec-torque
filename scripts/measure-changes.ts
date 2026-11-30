/**
 * Share of text to review (#130 "Done when"): runs the real change report on consecutive revision pairs of a history.
 *
 *   node --import tsx scripts/measure-changes.ts <clone> <folder>[,<folder>…] <rev> <rev> [<rev>…]
 *
 * `<clone>` is a disposable clone (it is checked out at each newer revision; use `git clone --shared` or a sparse
 * clone). Each pair compares the older revision (base) with the newer one (work tree) over the folders, as
 * `spectorque changes --base <older> --path <folder>…` would, and prints one Markdown table row. Nothing is written
 * outside the clone, and no model or network call is made beyond what git needs to read the clone's objects.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { indexWorkspace } from '../src/node/scope.js';
import { readChanges } from '../src/node/workspace.js';
import { reviewShare } from '../src/core/changes.js';

const exec = promisify(execFile);
const [clone, folders, ...revisions] = process.argv.slice(2);
if (!clone || !folders || revisions.length < 2) throw new Error('usage: measure-changes.ts <clone> <folder>[,<folder>…] <rev> <rev> [<rev>…]');
const paths = folders.split(',');
console.log('| pair | total | changed | to check | union | share % | definitions changed |');
console.log('|---|---:|---:|---:|---:|---:|---:|');
for (let i = 1; i < revisions.length; i++) {
  const [base, head] = [revisions[i - 1], revisions[i]];
  await exec('git', ['-C', clone, 'checkout', '-q', '--detach', head]);
  const report = await readChanges(await indexWorkspace(clone), { base, paths });
  const { total, changed, impacted } = report.lines;
  console.log(`| \`${base.slice(0, 8)}..${head.slice(0, 8)}\` | ${total} | ${changed} | ${impacted} | ${changed + impacted} | ${(reviewShare(report) * 100).toFixed(1)} | ${report.definitions.length} |`);
}
