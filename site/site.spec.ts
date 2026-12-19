import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { statusReportSchema } from '../src/node/schemas.js';
import { basePath, bookingReportPath, hostedPath, hostedServerUrl, languagePath, languages, origin, planningReportPath } from './config.js';
import { copy, galleryShots } from './copy.js';
import { buildDemo } from './demo.js';
import toolsList from '../tests/fixtures/remote/tools-list.json' with { type: 'json' };

async function checkAccessibility(page: Page, selector?: string) {
  const audit = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (selector) audit.include(selector);
  expect((await audit.analyze()).violations).toEqual([]);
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
    await expect(page.getByRole('status')).toHaveText(text.install.copied);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npx -y spectorque@latest serve --root .');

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
  test(language + ' hosted MCP page lists the hosted tools and links home', async ({ page, baseURL }) => {
    const text = copy[language].hosted;
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (!response.ok() || new URL(response.url()).origin !== baseURL) errors.push(response.url());
    });
    await page.goto(hostedPath[language]);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + hostedPath[language]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.headline);
    await expect(page.locator('.terminal-command code')).toHaveText(hostedServerUrl);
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
    await page.getByRole('button', { name: text.copyUrl }).click();
    await expect(page.getByRole('status')).toHaveText(text.copiedUrl);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(hostedServerUrl);
    await checkAccessibility(page);
    await page.getByRole('link', { name: copy[language].integrationsLink }).click();
    await expect(page).toHaveURL(languagePath[language] + '#integrations');
    const setup = page.getByRole('link', { name: copy[language].hosts.setup + ' · ' + (language === 'en' ? 'Hosted MCP server' : 'Servidor MCP alojado') });
    await expect(setup).toHaveAttribute('href', hostedPath[language]);
    expect(errors).toEqual([]);
  });
}
