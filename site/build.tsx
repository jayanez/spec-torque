import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { basePath, languagePath, languages, origin, outputDirectory } from './config.js';
import { buildDemo } from './demo.js';
import { Page } from './page.js';

await rm(outputDirectory, { recursive: true, force: true });
const assets = join(outputDirectory, 'assets');
const examples = join(assets, 'examples');
await mkdir(examples, { recursive: true });
await mkdir(join(outputDirectory, 'es'), { recursive: true });

await Promise.all([
  build({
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
  }),
  copyFile(new URL('../docs/assets/brand/icon-128.png', import.meta.url), join(assets, 'icon.png')),
  ...languages.map(language => {
    const cover = 'social-' + language + '.jpg';
    return copyFile(new URL(cover, import.meta.url), join(assets, cover));
  }),
]);

await Promise.all(languages.map(async (language) => {
  const demo = await buildDemo(language);
  const page = renderToStaticMarkup(<Page language={language} demo={demo} />);
  const document = language === 'en' ? 'index.html' : 'es/index.html';
  await Promise.all([
    writeFile(join(outputDirectory, document), '<!doctype html>\n' + page + '\n'),
    writeFile(join(examples, 'booking-' + language + '.md'), demo.markdown),
    writeFile(join(examples, 'booking-' + language + '.json'), JSON.stringify(demo.report, null, 2) + '\n'),
  ]);
}));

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
await writeFile(join(outputDirectory, 'sitemap.xml'), sitemap);
await writeFile(join(outputDirectory, '.nojekyll'), '');
console.log('SpecTorque Pages built at site/dist for ' + origin + basePath);
