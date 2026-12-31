import { expect } from '@playwright/test';
import { noOverflow, tabTo, test } from './workspace-fixture.js';

const copy = {
  en: { sources: 'Sources', name: 'Connect a provider', hint: 'Read work items from Azure Boards, Jira Cloud or GitHub Projects.' },
  es: { sources: 'Fuentes', name: 'Conectar un proveedor', hint: 'Lee elementos de trabajo de Azure Boards, Jira Cloud o GitHub Projects.' },
};

test.describe('with the provider capability', () => {
  test.use({ providerConnections: true });

  for (const language of ['en', 'es'] as const) {
    test(`${language.toUpperCase()} an empty workspace reaches the provider choice with the keyboard, without a request`, async ({ page, workspace, browserName }) => {
      const words = copy[language];
      await page.goto(workspace.url + (language === 'es' ? '/?lang=es' : ''));
      const panel = page.locator('.empty-repository');
      const connect = panel.getByRole('button', { name: words.name, exact: true });
      await expect(connect).toHaveAccessibleDescription(words.hint);
      await noOverflow(page);
      await page.waitForLoadState('networkidle');
      const requests: string[] = [];
      page.on('request', request => requests.push(request.url()));

      await tabTo(page, connect, browserName);
      await page.keyboard.press('Enter');

      const sources = page.locator('.sources-page');
      await expect(sources).toBeVisible();
      await expect(page.getByRole('navigation').first().getByRole('button', { name: words.sources, exact: true }))
        .toHaveAttribute('aria-current', 'page');
      const first = sources.locator('[data-source-option="github-projects"]');
      await expect(first).toBeFocused();
      await expect(first).toBeInViewport();
      // The app's own focus ring, not the browser's.
      await expect(first).toHaveCSS('outline-color', 'rgb(25, 109, 131)');
      await expect(sources.locator('.provider-connection')).toHaveCount(0);
      await noOverflow(page);
      await page.waitForLoadState('networkidle');
      expect(requests).toEqual([]);

      // The next choices follow, and choosing one opens the assistant Sources already has.
      await tabTo(page, sources.locator('[data-source-option="azure-devops"]'), browserName);
      await page.keyboard.press('Enter');
      await expect(sources.locator('.provider-connection')).toBeVisible();
    });
  }

  test('the Sources tab still opens at its heading after the direct action was used', async ({ page, workspace }) => {
    await page.goto(workspace.url);
    const navigation = page.getByRole('navigation').first();
    await page.locator('.empty-repository').getByRole('button', { name: copy.en.name, exact: true }).click();
    const first = page.locator('[data-source-option="github-projects"]');
    await expect(first).toBeFocused();
    // Drawn after a mouse click too: nothing else on the page points to the providers.
    await expect(first).toHaveCSS('outline-style', 'solid');
    await navigation.getByRole('button', { name: 'Analyze', exact: true }).click();
    await navigation.getByRole('button', { name: 'Sources', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sources', exact: true })).toBeFocused();
  });
});

test('a server without the provider capability offers no provider action', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  const panel = page.locator('.empty-repository');
  await expect(panel.getByRole('button', { name: 'Open an example', exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: copy.en.name, exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button')).toHaveCount(3);
});
