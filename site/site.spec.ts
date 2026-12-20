import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConnectClients } from './page.js';
import { statusReportSchema } from '../src/node/schemas.js';
import { basePath, bookingReportPath, channels, claudeCodeCommand, connectPath, demoVideo, hostedServerUrl, languagePath, languages, legacyHostedPath, origin, planningReportPath, termsPath } from './config.js';
import { copy, galleryShots } from './copy.js';
import { buildDemo } from './demo.js';
import toolsList from '../tests/fixtures/remote/tools-list.json' with { type: 'json' };

/** The channels band: Integrations' groups in the same order, a card per listing, a link only on published ones. */
async function expectChannelsBand(page: Page, language: typeof languages[number]) {
  const text = copy[language].channels;
  const band = page.locator('#channels');
  await expect(band.getByRole('heading', { level: 2 })).toHaveText(text.title);
  const integrationGroups = await page.locator('#integrations .host-group').evaluateAll(groups => groups.map(group => group.getAttribute('data-group')));
  const channelGroups = await band.locator('.host-group').evaluateAll(groups => groups.map(group => group.getAttribute('data-group')));
  expect(channelGroups).toEqual(integrationGroups.filter(group => channels.some(channel => channel.group === group)));
  for (const group of channelGroups) {
    const label = page.locator('#integrations .host-group[data-group="' + group + '"] .host-group-label');
    await expect(band.locator('.host-group[data-group="' + group + '"] .host-group-label')).toHaveText((await label.textContent())!);
  }
  const cards = band.locator('.channel-cards > li');
  expect(await cards.evaluateAll(items => items.map(item => item.getAttribute('data-channel')))).toEqual(
    channelGroups.flatMap(group => channels.filter(channel => channel.group === group).map(channel => channel.id)));
  for (const channel of channels) {
    const card = band.locator('[data-channel="' + channel.id + '"]');
    await expect(card.locator('h4')).toHaveText(channel.name[language]);
    await expectLogo(card.locator('h4'), channel.logo);
    await expect(card.locator('p')).toHaveText(text.descriptions[channel.id]);
    await expect(card.locator('.channel-state')).toHaveText(text.status[channel.status]);
    if (channel.status !== 'published') {
      await expect(card.locator('a')).toHaveCount(0);
      await expect(card).not.toContainText(text.open);
    }
    else await expect(card.getByRole('link', { name: (channel.json ? text.openJson : text.open) + ' · ' + channel.name[language], exact: true })).toHaveAttribute('href', channel.href);
  }
  expect(channels.find(channel => channel.id === 'claude')?.href).toBe('https://claude.ai/directory/spectorque');
  await checkAccessibility(page, '#channels');
}

/** A channel's logo: decorative (alt=""), served from assets/logos and loaded; none when the channel has no logo. */
async function expectLogo(scope: ReturnType<Page['locator']>, logo: string | undefined) {
  const image = scope.locator('img.channel-logo');
  if (!logo) { await expect(image).toHaveCount(0); return; }
  await expect(image).toHaveAttribute('alt', '');
  await expect(image).toHaveAttribute('src', basePath + 'assets/logos/' + logo);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
}

/** The connection page shows only the assistant directories that list the hosted server. */
async function expectConnectorChips(page: Page, language: typeof languages[number]) {
  const text = copy[language].channels;
  const strip = page.locator('.channels');
  await expect(strip.locator('.channels-label')).toHaveText(text.directories);
  const directories = channels.filter(channel => channel.connector);
  expect(directories.map(channel => channel.id)).toEqual(['claude', 'chatgpt']);
  const items = strip.locator('.channel-list > li');
  await expect(items).toHaveCount(directories.length);
  for (const [index, channel] of directories.entries()) {
    const item = items.nth(index);
    await expectLogo(item, channel.logo);
    if (channel.status !== 'published') {
      await expect(item.getByRole('link')).toHaveCount(0);
      await expect(item).toHaveText(channel.name[language] + ' ' + text.status[channel.status]);
    } else {
      await expect(item.getByRole('link', { name: channel.name[language] })).toHaveAttribute('href', channel.href);
    }
  }
}

/** The band tone rule: dark only for statements (.hero, #trust, #privacy); no two adjacent bands, footer included,
 * share a tone; a band holding a dark card is never dark; each band's background is its tone's colour. */
async function checkBandTones(page: Page) {
  const bands = await page.locator('main > section, body > .site-footer').evaluateAll(elements => {
    const root = getComputedStyle(document.documentElement);
    const token = (name: string) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = root.getPropertyValue(name);
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    };
    const colors: Record<string, string> = { light: token('--band-light'), tint: token('--band-tint'), dark: token('--band-dark') };
    return elements.map(element => ({
      name: element.id || element.className,
      tone: element.getAttribute('data-tone') ?? '',
      background: getComputedStyle(element).backgroundColor,
      expected: colors[element.getAttribute('data-tone') ?? ''] ?? 'none',
      darkCard: element.querySelector('.install-terminal') !== null,
      statement: element.matches('.hero, #trust, #privacy'),
    }));
  });
  expect(bands.length).toBeGreaterThan(2);
  expect(bands.at(-1)!.tone).toBe('light');
  for (const [index, band] of bands.entries()) {
    expect(['light', 'tint', 'dark'], band.name).toContain(band.tone);
    expect(band.background, band.name).toBe(band.expected);
    expect(band.tone === 'dark', band.name).toBe(band.statement);
    if (band.darkCard) expect(band.tone, band.name).not.toBe('dark');
    if (index > 0) expect(band.tone, bands[index - 1].name + ' then ' + band.name).not.toBe(bands[index - 1].tone);
  }
}

async function checkAccessibility(page: Page, selector?: string) {
  const audit = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (selector) audit.include(selector);
  expect((await audit.analyze()).violations).toEqual([]);
}

/** The icon rule in styles.css: a leading icon names what a control does; a trailing arrow only when it navigates. */
for (const language of languages) {
  test(language + ' buttons use their icon set', async ({ page }) => {
    const text = copy[language];
    const icons = async (scope: Page | ReturnType<Page['locator']>, name: string) => {
      const control = scope.getByRole(name.startsWith('button:') ? 'button' : 'link', { name: name.replace(/^button:/, ''), exact: true, includeHidden: true });
      return control.evaluate(element => Array.from(element.children).map(child =>
        child.getAttribute('data-icon') ?? (child.classList.contains('arrow') ? 'arrow' + (child.classList.contains('arrow-down') ? '-down' : child.classList.contains('arrow-external') ? '-external' : '') : child.tagName)));
    };
    await page.goto(languagePath[language]);
    const hero = page.locator('.hero');
    expect(await icons(hero, text.demoAction)).toEqual(['inspect', 'arrow-down']);
    expect(await icons(hero, text.installAction)).toEqual(['terminal', 'arrow-down']);
    const demo = page.locator('#demo');
    expect(await icons(demo, text.demo.markdown)).toEqual(['document', 'download']);
    expect(await icons(demo, text.demo.json)).toEqual(['braces', 'download']);
    const hosted = page.locator('#hosted-mcp');
    expect(await icons(hosted, text.hostedSection.guide)).toEqual(['plug', 'arrow']);
    expect(await icons(hosted, text.hostedSection.video)).toEqual(['play']);
    expect(await icons(hosted, 'button:' + text.hosted.copyUrl)).toEqual(['copy']);
    expect(await icons(page.locator('#install'), 'button:' + text.install.copy)).toEqual(['copy']);
    for (const svg of await page.locator('svg.icon').all()) await expect(svg).toHaveAttribute('aria-hidden', 'true');

    await page.goto(connectPath[language]);
    const k = text.hosted.clients;
    const claude = channels.find(channel => channel.id === 'claude')!;
    if (claude.status === 'published') expect(await icons(page.locator('[data-client="claude"]'), k.claude.button)).toEqual(['plug', 'arrow-external']);
    expect(await icons(page.locator('.hosted-header'), 'button:' + text.hosted.copyUrl)).toEqual(['copy']);
    expect(await icons(page.locator('[data-client="claude-code"]'), 'button:' + text.install.copy)).toEqual(['copy']);
    expect(await icons(page.locator('[data-client="other"]'), 'button:' + text.hosted.copyUrl)).toEqual(['copy']);
    expect(await icons(page.locator('#demo figcaption'), text.hosted.videoDownload)).toEqual(['download']);
    for (const svg of await page.locator('svg.icon').all()) await expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
}

for (const language of languages) {
  test(language + ' page shows evidence, supports keyboard review and exports the engine report', async ({ page, request, baseURL }) => {
    const text = copy[language];
    const sample = await buildDemo(language);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (!response.ok() || new URL(response.url()).origin !== baseURL) errors.push(response.url());
    });

    await page.goto(languagePath[language]);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + languagePath[language]);
    await expect(page.locator('link[hreflang="es"]')).toHaveAttribute('href', origin + languagePath.es);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.headline + ' ' + text.headlineAccent);
    await expect(page.locator('.evidence-frame .source-line-active code')).toHaveText(sample.evidence.text);
    await expect(page.locator('.finding-title')).toHaveText(sample.findingText);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    const [brand, actions] = await Promise.all([
      page.locator('.site-header .brand').boundingBox(),
      page.locator('.header-actions').boundingBox(),
    ]);
    if (!brand || !actions) throw new Error('The header controls are hidden.');
    const sideBySide = brand.x + brand.width <= actions.x;
    const wrapped = brand.y + brand.height <= actions.y;
    expect(sideBySide || wrapped).toBe(true);

    await page.getByRole('link', { name: text.demoAction }).click();
    const initial = page.getByRole('tab', { name: text.demo.steps[0] });
    const compare = page.getByRole('tab', { name: text.demo.steps[1] });
    const report = page.getByRole('tab', { name: text.demo.steps[2] });
    await expect(initial).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('link', { name: text.sourceLink })).toHaveAttribute('href', sample.sourceUrl);
    await checkAccessibility(page, '#review-0');
    await initial.press('ArrowRight');
    await expect(compare).toBeFocused();
    await expect(compare).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#review-1 del')).toHaveText(sample.proposal.original);
    await expect(page.locator('#review-1 ins')).toHaveText(sample.proposal.replacement);
    await checkAccessibility(page, '#review-1');
    await compare.press('End');
    await expect(report).toBeFocused();
    await expect(page.locator('#demo').getByRole('tabpanel')).toHaveCount(1);
    await expect(page.locator('#review-2 > .report-card > p')).toHaveText(sample.decision.text);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: text.demo.markdown }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('booking-' + language + '.md');
    expect(await readFile(await download.path(), 'utf8')).toBe(sample.markdown);
    const json = await request.get(basePath + bookingReportPath(language, 'json'));
    expect(json.ok()).toBe(true);
    expect(await json.json()).toMatchObject({
      id: sample.report.id, engineVersion: sample.report.engineVersion, decisions: sample.report.decisions,
    });

    const planning = page.locator('#planning');
    const status = planning.getByRole('tab', { name: text.planning.steps[0] });
    const roadmap = planning.getByRole('tab', { name: text.planning.steps[1] });
    await status.press('ArrowRight');
    await expect(roadmap).toBeFocused();
    await expect(roadmap).toHaveAttribute('aria-selected', 'true');
    // A horizontal tab list ignores the up and down arrows.
    await roadmap.press('ArrowDown');
    await expect(roadmap).toBeFocused();
    await expect(roadmap).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#planning-1 .planning-level').first()).toBeVisible();
    await checkAccessibility(page, '#planning-1');
    await roadmap.press('End');
    await expect(planning.getByRole('tabpanel')).toHaveCount(1);
    await expect(page.locator('#planning-2 h3')).toHaveText(text.planning.impactTitle);
    const statusReport = await request.get(basePath + planningReportPath(language));
    expect(statusReport.ok()).toBe(true);
    const parsed = statusReportSchema.parse(await statusReport.json());
    expect(parsed.groups.length).toBeGreaterThan(1);

    const gallery = page.locator('#gallery');
    await expect(gallery.getByRole('tab')).toHaveCount(galleryShots.length);
    await gallery.getByRole('tab').first().press('ArrowRight');
    await expect(gallery.getByRole('tab').nth(1)).toBeFocused();
    await expect(gallery.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
    await gallery.getByRole('tab').nth(1).press('ArrowDown');
    await expect(gallery.getByRole('tab').nth(2)).toBeFocused();
    await expect(gallery.getByRole('tab').nth(2)).toHaveAttribute('aria-selected', 'true');
    await gallery.getByRole('tab').nth(2).press('ArrowUp');
    await expect(gallery.getByRole('tab').nth(1)).toBeFocused();
    await expect(gallery.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    // The tabs come before the panels, so keyboard focus reaches them first.
    expect(await gallery.locator('.gallery-viewer > *').first().getAttribute('role')).toBe('tablist');
    for (const [index, item] of text.gallery.items.entries()) {
      await gallery.getByRole('tab', { name: item.tab, exact: true }).click();
      await expect(gallery.getByRole('tabpanel')).toHaveCount(1);
      const image = page.locator('#gallery-' + index + ' img');
      await expect(image).toHaveAttribute('alt', item.alt);
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth)).toBe(galleryShots[index].width);
      expect(await image.evaluate((element: HTMLImageElement) => element.naturalHeight)).toBe(galleryShots[index].height);
    }
    await checkAccessibility(page, '#gallery');
    const logos = page.locator('.host-logos img, .gallery-tab img');
    for (const logo of await logos.all()) {
      await expect.poll(() => logo.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    }
    await expect(page.locator('main')).not.toContainText(/\bbadge\b|distintivo|insignia/i);

    await page.getByRole('button', { name: text.install.copy }).click();
    await expect(page.locator('#install').getByRole('status')).toHaveText(text.install.copied);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npx -y spectorque@latest serve --root .');

    // The hosted MCP section follows the integrations and leads to the connection page.
    const hosted = page.locator('#hosted-mcp');
    const order = await page.locator('main > section').evaluateAll(sections => sections.map(section => section.id));
    expect(order.indexOf('hosted-mcp')).toBe(order.indexOf('integrations') + 1);
    await expect(page.locator('.main-nav').getByRole('link', { name: text.connectLink })).toHaveAttribute('href', '#hosted-mcp');
    await expect(hosted.getByRole('heading', { level: 2 })).toHaveText(text.hostedSection.title);
    await expect(hosted.locator('.hosted-points li')).toHaveCount(text.hostedSection.points.length);
    await expect(hosted.getByRole('link', { name: text.hostedSection.guide })).toHaveAttribute('href', connectPath[language]);
    await expect(hosted.getByRole('link', { name: text.hostedSection.video })).toHaveAttribute('href', connectPath[language] + '#demo');
    await expect(hosted.locator('.terminal-command code')).toHaveText(hostedServerUrl);
    await hosted.getByRole('button', { name: text.hosted.copyUrl }).click();
    await expect(hosted.getByRole('status')).toHaveText(text.hosted.copiedUrl);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(hostedServerUrl);
    await checkAccessibility(page, '#hosted-mcp');
    await expectChannelsBand(page, language);
    expect(order.indexOf('channels')).toBe(order.indexOf('install') - 1);
    await checkBandTones(page);

    await checkAccessibility(page);
    expect(errors).toEqual([]);
  });
}

test('locale navigation and Pages assets work without client JavaScript', async ({ browser, baseURL, request }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(basePath);
    await page.getByRole('link', { name: 'ES Español', exact: true }).click();
    await expect(page).toHaveURL(languagePath.es);
    await expect(page.getByRole('heading', { name: copy.es.demo.compareTitle })).toBeVisible();
    await expect(page.locator('#demo').getByRole('link', { name: copy.es.demo.json })).toBeVisible();
    await expect(page.getByRole('heading', { name: copy.es.planning.impactTitle })).toBeVisible();
    await expect(page.locator('.gallery-panel')).toHaveCount(galleryShots.length);
    await expect(page.locator('.gallery-panel').last()).toBeVisible();
    await page.getByRole('link', { name: 'EN English', exact: true }).click();
    await expect(page).toHaveURL(languagePath.en);
    const sitemap = await request.get(basePath + 'sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).toContain(origin + languagePath.es);
    for (const language of languages) {
      const share = await request.get(basePath + 'assets/social-' + language + '.jpg');
      expect(share.ok()).toBe(true);
      expect(share.headers()['content-type']).toBe('image/jpeg');
    }
    expect((await request.get('/assets/site.css')).status()).toBe(404);
  } finally {
    await context.close();
  }
});

for (const language of languages) {
  test(language + ' connection page lists the hosted tools, shows the demo video and links home', async ({ page, baseURL, request }) => {
    const text = copy[language].hosted;
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (!response.ok() || new URL(response.url()).origin !== baseURL) errors.push(response.url());
    });
    await page.goto(connectPath[language]);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + connectPath[language]);
    await expect(page).toHaveTitle(text.title);
    await expectConnectorChips(page, language);
    // The breadcrumb leads home; without a page of this site to return to, the back link opens the home section.
    const breadcrumb = page.getByRole('navigation', { name: copy[language].breadcrumb });
    await expect(breadcrumb.getByRole('link', { name: 'SpecTorque' })).toHaveAttribute('href', languagePath[language]);
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(copy[language].connectLink);
    await expect(page.locator('.main-nav').getByRole('link', { name: copy[language].connectLink })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.main-nav').getByRole('link', { name: copy[language].connectLink })).toHaveAttribute('href', connectPath[language]);
    const back = page.getByRole('link', { name: copy[language].back });
    await expect(back).toHaveAttribute('href', languagePath[language] + '#hosted-mcp');
    await checkAccessibility(page, '.hosted-header');
    await checkBandTones(page);
    // The index links every section of the page, and the terms page.
    const index = page.getByRole('navigation', { name: text.onThisPage }).getByRole('link');
    expect(await index.evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual(['#demo', '#connect', '#tools', '#limits', '#privacy', termsPath[language]]);
    for (const anchor of ['demo', 'connect', 'tools', 'limits', 'privacy']) await expect(page.locator('#' + anchor)).toHaveCount(1);
    const video = page.locator('#demo video');
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('preload', 'metadata');
    await expect(video).toHaveAttribute('aria-label', text.videoLabel);
    await expect(video.locator('source')).toHaveCount(2);
    for (const [file, type] of [[demoVideo.webm, 'video/webm'], [demoVideo.mp4, 'video/mp4'], [demoVideo.poster, 'image/jpeg']]) {
      const asset = await request.head(basePath + 'assets/demo/' + file);
      expect(asset.ok(), file).toBe(true);
      expect(asset.headers()['content-type']).toBe(type);
    }
    // The intro states the length the build read from the MP4; the browser reads the same file.
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState >= 1 ? element.duration : 0)).toBeGreaterThan(0);
    const seconds = await video.evaluate((element: HTMLVideoElement) => element.duration);
    await expect(page.locator('#demo .section-intro')).toContainText(text.videoDuration(seconds));
    if (language === 'es') await expect(video.locator('track')).toHaveAttribute('default', '');
    await expect(page.locator('.transcript li')).toHaveCount(text.scenes.length);
    if (language === 'es') {
      const subtitles = await request.get(basePath + 'assets/demo/connect.es.vtt');
      expect(subtitles.ok()).toBe(true);
      const cues = await subtitles.text();
      expect(cues.startsWith('WEBVTT')).toBe(true);
      for (const scene of text.scenes) expect(cues).toContain(scene.text);
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.headline);
    await expect(page.locator('.hosted-header .terminal-command code')).toHaveText(hostedServerUrl);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    // One row per tool of the hosted server's reviewed tools/list, each with its title and a summary in this language.
    const rows = page.locator('.hosted-table tbody tr');
    await expect(rows).toHaveCount(toolsList.tools.length);
    for (const [index, tool] of toolsList.tools.entries()) {
      await expect(rows.nth(index).locator('th')).toHaveText(tool.name);
      await expect(rows.nth(index).locator('td').first()).toHaveText(tool.title);
      expect(text.tools[tool.name], tool.name).toBeTruthy();
      await expect(rows.nth(index).locator('td').nth(1)).toHaveText(text.tools[tool.name]);
    }
    await expect(page.getByRole('link', { name: text.supportLink })).toHaveAttribute('href', 'https://github.com/jayanez/spec-torque/issues');
    await expect(page.locator('main')).not.toContainText(/\bbadge\b|distintivo|insignia/i);
    const header = page.locator('.hosted-header');
    await header.getByRole('button', { name: text.copyUrl }).click();
    await expect(header.getByRole('status')).toHaveText(text.copiedUrl);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(hostedServerUrl);

    // Connect: one card per client, Claude and ChatGPT following their directory listings.
    const connect = page.locator('#connect');
    const k = text.clients;
    await expect(connect.getByRole('heading', { level: 2 })).toHaveText(text.connectTitle);
    expect(await connect.locator('.client-card').evaluateAll(cards => cards.map(card => card.getAttribute('data-client')))).toEqual(['claude', 'claude-code', 'chatgpt', 'other']);
    for (const card of await connect.locator('.client-card').all()) await expect(card.locator('h3 img')).toHaveAttribute('alt', '');
    const claude = channels.find(channel => channel.id === 'claude')!;
    const chatgpt = channels.find(channel => channel.id === 'chatgpt')!;
    const claudeCard = connect.locator('[data-client="claude"]');
    await expect(claudeCard.locator('.channel-state')).toHaveText(k.claude.tag[claude.status]);
    if (claude.status === 'published') await expect(claudeCard.getByRole('link', { name: k.claude.button })).toHaveAttribute('href', claude.href);
    await expect(claudeCard.locator('.client-steps li')).toHaveCount(k.claude.steps.length);
    const chatgptCard = connect.locator('[data-client="chatgpt"]');
    await expect(chatgptCard.locator('.channel-state')).toHaveText(k.chatgpt.tag[chatgpt.status]);
    if (chatgpt.status !== 'published') {
      await expect(chatgptCard.getByRole('link')).toHaveCount(0);
      await expect(chatgptCard.locator('.client-note')).toHaveText(k.chatgpt.pending);
    }
    for (const [client, button, copied, value] of [
      ['claude-code', copy[language].install.copy, copy[language].install.copied, claudeCodeCommand],
      ['other', text.copyUrl, text.copiedUrl, hostedServerUrl],
    ]) {
      const card = connect.locator('[data-client="' + client + '"]');
      await expect(card.locator('code')).toHaveText(value);
      await card.getByRole('button', { name: button }).click();
      await expect(card.getByRole('status')).toHaveText(copied);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value);
    }
    await checkAccessibility(page, '#connect');
    await checkAccessibility(page);
    await page.getByRole('link', { name: copy[language].back }).click();
    await expect(page).toHaveURL(languagePath[language] + '#hosted-mcp');
    await page.goBack();
    await page.getByRole('link', { name: copy[language].integrationsLink }).click();
    await expect(page).toHaveURL(languagePath[language] + '#integrations');
    const setup = page.getByRole('link', { name: copy[language].hosts.setup + ' · ' + (language === 'en' ? 'Hosted MCP server' : 'Servidor MCP alojado') });
    await expect(setup).toHaveAttribute('href', connectPath[language]);
    expect(errors).toEqual([]);
  });

  test(language + ' back link returns to the page and position the visitor came from', async ({ page }) => {
    await page.goto(languagePath[language] + '#gallery');
    await page.locator('#hosted-mcp').getByRole('link', { name: copy[language].hostedSection.guide }).click();
    await expect(page).toHaveURL(connectPath[language]);
    await page.getByRole('link', { name: copy[language].back }).click();
    await expect(page).toHaveURL(languagePath[language] + '#gallery');
  });

  test(language + ' back link steps over jumps inside the connection page', async ({ page }) => {
    await page.goto(languagePath[language] + '#integrations');
    await page.locator('#hosted-mcp').getByRole('link', { name: copy[language].hostedSection.guide }).click();
    await expect(page).toHaveURL(connectPath[language]);
    await page.getByRole('navigation', { name: copy[language].hosted.onThisPage }).getByRole('link', { name: copy[language].hosted.index.tools }).click();
    await expect(page).toHaveURL(connectPath[language] + '#tools');
    await page.getByRole('navigation', { name: copy[language].hosted.onThisPage }).getByRole('link', { name: copy[language].hosted.index.limits }).click();
    await page.getByRole('link', { name: copy[language].back }).click();
    await expect(page).toHaveURL(languagePath[language] + '#integrations');
  });

  test(language + ' back link opens the home section after a language switch', async ({ page }) => {
    const other = language === 'en' ? 'es' : 'en';
    await page.goto(connectPath[other]);
    await page.getByRole('link', { name: language === 'en' ? 'EN English' : 'ES Español', exact: true }).click();
    await expect(page).toHaveURL(connectPath[language]);
    await page.getByRole('link', { name: copy[language].back }).click();
    await expect(page).toHaveURL(languagePath[language] + '#hosted-mcp');
  });

  test(language + ' back link opens the home section after the earlier address redirects', async ({ page }) => {
    await page.goto(legacyHostedPath[language], { referer: 'https://claude.ai/directory/spectorque' });
    await expect(page).toHaveURL(connectPath[language]);
    await page.getByRole('link', { name: copy[language].back }).click();
    await expect(page).toHaveURL(languagePath[language] + '#hosted-mcp');
  });

  test(language + ' earlier hosted MCP address redirects to the connection page', async ({ page, request }) => {
    const legacy = await request.get(legacyHostedPath[language]);
    expect(legacy.ok()).toBe(true);
    const html = await legacy.text();
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toContain('href="' + connectPath[language] + '"');
    await page.goto(legacyHostedPath[language]);
    await expect(page).toHaveURL(connectPath[language]);
    // A section anchor survives the redirect.
    await page.goto(legacyHostedPath[language] + '#tools');
    await expect(page).toHaveURL(connectPath[language] + '#tools');
    const sitemap = await (await request.get(basePath + 'sitemap.xml')).text();
    expect(sitemap).toContain(origin + connectPath[language]);
    expect(sitemap).not.toContain('hosted-mcp/');
  });
}

// Both branches of a directory card, rendered from changed listings: published links to the directory and keeps the
// steps as the fallback; not published shows the steps and the pending note with no directory link.
test('connection cards follow each directory listing state', () => {
  const flipped = channels.map(channel => channel.id === 'chatgpt'
    ? { ...channel, status: 'published' as const, href: 'https://chatgpt.com/example' }
    : channel.id === 'claude' ? { id: channel.id, group: channel.group, name: channel.name, logo: channel.logo, connector: channel.connector, status: 'in-review' as const } : channel);
  for (const language of languages) {
    const k = copy[language].hosted.clients;
    const html = renderToStaticMarkup(createElement(ConnectClients, { language, list: flipped }));
    // Each card's markup runs from its data-client attribute to the next card.
    const cards = Object.fromEntries(html.split('<li class="client-card" ').slice(1).map(part => [/^data-client="([^"]+)"/.exec(part)![1], part]));
    const card = (id: string) => cards[id];
    const chatgpt = card('chatgpt');
    expect(chatgpt).toContain('href="https://chatgpt.com/example"');
    expect(chatgpt).toContain(k.chatgpt.button);
    expect(chatgpt).toContain(k.chatgpt.fallbackTitle);
    expect(chatgpt).toContain(k.chatgpt.tag.published);
    expect(chatgpt).not.toContain(k.chatgpt.pending);
    const claude = card('claude');
    expect(claude).not.toContain('<a ');
    expect(claude).toContain(k.claude.tag['in-review']);
    expect(claude).toContain(k.claude.pending);
  }
});

test('the connection cards have the same structure in English and Spanish', () => {
  const shape = (language: typeof languages[number]) => renderToStaticMarkup(createElement(ConnectClients, { language }))
    .replace(/>[^<]*</g, '><').replace(/ (aria-label|data-copy|data-copy-error)="[^"]*"/g, '');
  expect(shape('es')).toBe(shape('en'));
});
