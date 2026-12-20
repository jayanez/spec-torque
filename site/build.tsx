import { copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { basePath, bookingReportPath, connectPath, demoVideo, languagePath, legacyHostedPath, languages, origin, outputDirectory, planningReportPath, termsPath } from './config.js';
import { buildDemo } from './demo.js';
import { copy, galleryShots } from './copy.js';
import { HostedPage, LegacyHostedPage, Page, TermsPage } from './page.js';
import { buildPlanning } from './planning.js';

/** The boxes of an MP4 between `start` and `end`: type, payload start and box end. */
function* mp4Boxes(bytes: Buffer, start: number, end: number) {
  for (let at = start; at + 8 <= end;) {
    let size = bytes.readUInt32BE(at);
    let header = 8;
    if (size === 1) { size = Number(bytes.readBigUInt64BE(at + 8)); header = 16; } else if (size === 0) size = end - at;
    if (size < header || at + size > end) throw new Error('A malformed box in the demo MP4.');
    yield { type: bytes.toString('latin1', at + 4, at + 8), body: at + header, end: at + size };
    at += size;
  }
}
/** The length in seconds of an MP4 file, from the movie header (moov → mvhd): duration over time scale. */
function mp4Seconds(bytes: Buffer) {
  const moov = [...mp4Boxes(bytes, 0, bytes.length)].find(box => box.type === 'moov');
  const mvhd = moov && [...mp4Boxes(bytes, moov.body, moov.end)].find(box => box.type === 'mvhd');
  if (!mvhd) throw new Error('No movie header in the demo MP4.');
  const version = bytes[mvhd.body];
  const scale = version === 1 ? bytes.readUInt32BE(mvhd.body + 20) : bytes.readUInt32BE(mvhd.body + 12);
  const duration = version === 1 ? Number(bytes.readBigUInt64BE(mvhd.body + 24)) : bytes.readUInt32BE(mvhd.body + 16);
  if (!scale || !duration) throw new Error('The demo MP4 has no duration.');
  return duration / scale;
}
/** The demo video's length, read from the file itself: the page's copy and the last subtitle cue use it. */
const videoSeconds = mp4Seconds(await readFile(new URL('../docs/assets/demo/' + demoVideo.mp4, import.meta.url)));
const timestamp = (seconds: number) => {
  const whole = Math.floor(seconds);
  return '00:' + String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0') + '.' + String(Math.round((seconds - whole) * 1000)).padStart(3, '0');
};
/** WebVTT cues from the transcript scenes: each runs from its `m:ss` start to the next one. */
function subtitles(scenes: { at: string; text: string }[], end: number) {
  const starts = scenes.map(({ at }) => { const [minutes, seconds] = at.split(':').map(Number); return minutes * 60 + seconds; });
  return ['WEBVTT', '', ...scenes.flatMap((scene, index) => [timestamp(starts[index]) + ' --> ' + timestamp(starts[index + 1] ?? end), scene.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), ''])].join('\n');
}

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
  // The hosted server's demo video (docs/assets/demo, from `npm run docs:capture -- --only demo`) and Spanish subtitles from the page's own transcript.
  await mkdir(join(assets, 'demo'));
  for (const file of [demoVideo.webm, demoVideo.mp4, demoVideo.poster]) {
    await copyFile(new URL('../docs/assets/demo/' + file, import.meta.url), join(assets, 'demo', file));
  }
  await writeFile(join(assets, 'demo', 'connect.es.vtt'), subtitles(copy.es.hosted.scenes, videoSeconds));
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
    const pageDirectory = join(directory, connectPath[language].slice(basePath.length));
    await mkdir(pageDirectory, { recursive: true });
    await writeFile(join(pageDirectory, 'index.html'), '<!doctype html>\n' + renderToStaticMarkup(<HostedPage language={language} tools={tools} videoSeconds={videoSeconds} />) + '\n');
    // The earlier address redirects to the connection page; it stays out of the sitemap.
    const legacyDirectory = join(directory, legacyHostedPath[language].slice(basePath.length));
    await mkdir(legacyDirectory, { recursive: true });
    await writeFile(join(legacyDirectory, 'index.html'), '<!doctype html>\n' + renderToStaticMarkup(<LegacyHostedPage language={language} />) + '\n');
  }

  for (const language of languages) {
    const pageDirectory = join(directory, termsPath[language].slice(basePath.length));
    await mkdir(pageDirectory, { recursive: true });
    await writeFile(join(pageDirectory, 'index.html'), '<!doctype html>\n' + renderToStaticMarkup(<TermsPage language={language} />) + '\n');
  }

  const pages = [languagePath, connectPath, termsPath];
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
