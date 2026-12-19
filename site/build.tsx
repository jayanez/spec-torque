import { copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { basePath, bookingReportPath, hostedPath, languagePath, languages, origin, outputDirectory, planningReportPath, termsPath } from './config.js';
import { buildDemo } from './demo.js';
import { galleryShots } from './copy.js';
import { HostedPage, Page, TermsPage } from './page.js';
import { buildPlanning } from './planning.js';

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
  await cp(fileURLToPath(new URL('logos', import.meta.url)), join(assets, 'logos'), { recursive: true, filter: source => !source.endsWith('.md') });
  await copyFile(new URL('../docs/assets/brand/icon.svg', import.meta.url), join(assets, 'logos', 'spectorque.svg'));
  for (const { image } of galleryShots) {
    await mkdir(join(assets, 'gallery', image, '..'), { recursive: true });
    await copyFile(new URL('../docs/assets/' + image, import.meta.url), join(assets, 'gallery', image));
  }

  for (const language of languages) {
    const cover = 'social-' + language + '.jpg';
    const demo = await buildDemo(language);
    const planning = await buildPlanning(language);
    const page = renderToStaticMarkup(<Page language={language} demo={demo} planning={planning} />);
    const document = language === 'en' ? 'index.html' : 'es/index.html';
    await copyFile(new URL(cover, import.meta.url), join(assets, cover));
    await writeFile(join(directory, document), '<!doctype html>\n' + page + '\n');
    await writeFile(join(directory, bookingReportPath(language, 'md')), demo.markdown);
    await writeFile(join(directory, bookingReportPath(language, 'json')), JSON.stringify(demo.report, null, 2) + '\n');
    await writeFile(join(directory, planningReportPath(language)), JSON.stringify(planning.report, null, 2) + '\n');
  }

  // The hosted server's tools as clients see them: the reviewed tools/list snapshot that the hosted server's tests pin.
  const { tools } = JSON.parse(await readFile(new URL('../tests/fixtures/remote/tools-list.json', import.meta.url), 'utf8')) as { tools: { name: string; title: string }[] };
  for (const language of languages) {
    const pageDirectory = join(directory, hostedPath[language].slice(basePath.length));
    await mkdir(pageDirectory, { recursive: true });
    await writeFile(join(pageDirectory, 'index.html'), '<!doctype html>\n' + renderToStaticMarkup(<HostedPage language={language} tools={tools} />) + '\n');
  }

  for (const language of languages) {
    const pageDirectory = join(directory, termsPath[language].slice(basePath.length));
    await mkdir(pageDirectory, { recursive: true });
    await writeFile(join(pageDirectory, 'index.html'), '<!doctype html>\n' + renderToStaticMarkup(<TermsPage language={language} />) + '\n');
  }

  const pages = [languagePath, hostedPath, termsPath];
  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...pages.flatMap(paths => languages.map(language => [
      '  <url><loc>' + origin + paths[language] + '</loc>',
      ...languages.map(locale => '    <xhtml:link rel="alternate" hreflang="' + locale + '" href="' + origin + paths[locale] + '"/>'),
      '    <xhtml:link rel="alternate" hreflang="x-default" href="' + origin + paths.en + '"/>',
      '  </url>',
    ].join('\n'))),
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
