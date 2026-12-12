import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { basePath, bookingReportPath, languagePath, languages, origin } from './config.js';
import { copy } from './copy.js';
import { buildDemo } from './demo.js';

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
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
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
    await expect(page.getByRole('link', { name: copy.es.demo.json })).toBeVisible();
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
