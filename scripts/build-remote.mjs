// Bundles the hosted MCP server (src/remote/worker.ts) for Cloudflare Workers into artifacts/remote/worker.js.
// Fails when the bundle imports a `node:` module (the Worker would need a compatibility flag the design does not use) or exceeds the gzip budget.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

export const MAX_GZIP_BYTES = 3 * 1024 * 1024;
const outdir = 'artifacts/remote';
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
const { metafile } = await build({
  entryPoints: { worker: 'src/remote/worker.ts' },
  bundle: true,
  platform: 'neutral',
  conditions: ['workerd', 'worker', 'browser', 'import'],
  mainFields: ['module', 'main'],
  target: 'es2022',
  format: 'esm',
  minify: true,
  legalComments: 'none',
  metafile: true,
  outdir,
  define: { 'process.env.NODE_ENV': '"production"' },
  // src/version.ts imports package.json, which would bundle the whole manifest. A `define` cannot replace an import, so this swaps that one module for the same export with the version inlined (the workbench build injects it with `define` because its code reads a global).
  plugins: [{ name: 'inline-product-version', setup: b => b.onLoad({ filter: /src[\\/]version\.ts$/ }, () => ({ contents: `export const PRODUCT_VERSION = ${JSON.stringify(version)};`, loader: 'ts' })) }],
});
const nodeImports = Object.values(metafile.outputs).flatMap(output => output.imports.map(item => item.path)).filter(path => /^node:|^(?:fs|path|http|https|net|tls|crypto|child_process|os|stream|url|zlib|buffer|events|util)(?:\/|$)/u.test(path));
const external = Object.values(metafile.outputs).flatMap(output => output.imports.filter(item => item.external).map(item => item.path));
const bundle = await readFile(outdir + '/worker.js');
const gzip = gzipSync(bundle, { level: 9 }).byteLength;
const report = { version, bytes: bundle.byteLength, gzipBytes: gzip, gzipLimit: MAX_GZIP_BYTES, nodeImports, external };
await writeFile(outdir + '/build.json', JSON.stringify(report, null, 2) + '\n');
console.log(`remote bundle: ${bundle.byteLength} bytes, ${gzip} gzip (limit ${MAX_GZIP_BYTES})`);
if (nodeImports.length || external.length) throw new Error(`the remote bundle imports modules it must not: ${[...new Set([...nodeImports, ...external])].join(', ')}`);
if (gzip > MAX_GZIP_BYTES) throw new Error(`the remote bundle is ${gzip} bytes gzipped, over the ${MAX_GZIP_BYTES} limit`);
