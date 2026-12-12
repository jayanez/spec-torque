import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { basePath, bookingReportPath, languagePath, languages, origin, outputDirectory } from './config.js';
import { buildDemo } from './demo.js';
import { Page } from './page.js';

async function writeSite(directory: string) {
  const assets = join(directory, 'assets');
  await mkdir(join(assets, 'examples'), { recursive: true });
  await mkdir(join(directory, 'es'));

  await build({
    entryPoints: [
      { in: fileURLToPath(new URL('styles.css', import.meta.url)), out: 'site' },
      { in: fileURLToPath(new URL('client.ts', import.meta.url)), out: 'site' },
    ],
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    format: 'esm',
    minify: true,
    outdir: assets,
  });
  await copyFile(new URL('../docs/assets/brand/icon-128.png', import.meta.url), join(assets, 'icon.png'));

  for (const language of languages) {
    const cover = 'social-' + language + '.jpg';
    const demo = await buildDemo(language);
    const page = renderToStaticMarkup(<Page language={language} demo={demo} />);
    const document = language === 'en' ? 'index.html' : 'es/index.html';
    await copyFile(new URL(cover, import.meta.url), join(assets, cover));
    await writeFile(join(directory, document), '<!doctype html>\n' + page + '\n');
    await writeFile(join(directory, bookingReportPath(language, 'md')), demo.markdown);
    await writeFile(join(directory, bookingReportPath(language, 'json')), JSON.stringify(demo.report, null, 2) + '\n');
  }

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...languages.map(language => [
      '  <url><loc>' + origin + languagePath[language] + '</loc>',
      ...languages.map(locale => '    <xhtml:link rel="alternate" hreflang="' + locale + '" href="' + origin + languagePath[locale] + '"/>'),
      '    <xhtml:link rel="alternate" hreflang="x-default" href="' + origin + basePath + '"/>',
      '  </url>',
    ].join('\n')),
    '</urlset>',
    '',
  ].join('\n');
  await writeFile(join(directory, 'sitemap.xml'), sitemap);
  await writeFile(join(directory, '.nojekyll'), '');
}

const cache = new URL('../.spec-torque/', import.meta.url);
await mkdir(cache, { recursive: true });
const staging = await mkdtemp(fileURLToPath(new URL('pages-', cache)));
try {
  await writeSite(staging);
  await rm(outputDirectory, { recursive: true, force: true });
  await rename(staging, outputDirectory);
} finally {
  await rm(staging, { recursive: true, force: true });
}
console.log('SpecTorque Pages built at site/dist for ' + origin + basePath);
