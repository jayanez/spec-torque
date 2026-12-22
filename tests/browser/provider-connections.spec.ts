import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { test } from './workspace-fixture.js';

test.use({ providerConnections: true });

for (const language of ['en', 'es'] as const) {
  test(`${language} selects a source, connects explicitly, reads and discards late results`, async ({ page, workspace: { url } }) => {
    const es = language === 'es';
    const calls: string[] = [];
    let secondRead = false;
    let releaseRead!: () => void;
    const waitForSwitch = new Promise<void>(resolve => { releaseRead = resolve; });
    const fixture = JSON.parse(await readFile(`fixtures/lifecycle/github-projects-${language}.json`, 'utf8'));
    const connectionId = 'c'.repeat(64);
    try {
      await page.route('**/api/lifecycle/*', async route => {
        const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
        calls.push(path);
        if (path === 'connect') {
          expect(route.request().postDataJSON()).toEqual({
            provider: 'github-projects', language, tenant: 'sample-owner', project: '7', token: 'fixture-only-test-secret',
          });
          return route.fulfill({ json: { connectionId, expiresAt: new Date(Date.now() + 60_000).toISOString(),
            account: 'fixture-viewer', scope: 'sample-owner#7' } });
        }
        expect(route.request().postDataJSON()).toEqual({ connectionId });
        if (path === 'read') {
          if (secondRead) await waitForSwitch;
          secondRead = true;
          return route.fulfill({ json: { connectionId, snapshot: fixture } });
        }
        return route.fulfill({ json: { disconnected: true } });
      });
      await page.goto(url + '?lang=' + language);
      const selector = page.getByRole('combobox', { name: es ? 'Fuente de specs' : 'Spec source', exact: true });
      await expect(selector).toHaveValue('repository');
      await selector.selectOption('github-projects');
      await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
      expect(calls).toEqual([]);

      await page.getByLabel(es ? 'Propietario del proyecto personal' : 'Personal Project owner').fill('sample-owner');
      await page.getByLabel(es ? 'Número del proyecto personal' : 'Personal Project number').fill('7');
      const token = page.getByLabel(es ? 'Token de acceso' : 'Access token', { exact: true });
      await token.fill('fixture-only-test-secret');
      await token.press('Enter');
      await expect(page.getByText(/fixture-viewer/)).toBeVisible();
      await expect(token).toHaveValue('');
      expect(calls).toEqual(['connect']);

      await page.getByRole('button', { name: es ? 'Leer elementos' : 'Read items' }).click();
      const evidence = page.locator('.provider-connection pre');
      await expect(evidence).toContainText('github-projects');
      await expect(evidence).toContainText(fixture.revision.value);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole('button', { name: es ? 'Actualizar elementos' : 'Refresh items' }).click();
      await expect.poll(() => calls).toEqual(['connect', 'read', 'read']);
      await selector.selectOption('jira-cloud');
      releaseRead();
      await expect.poll(() => calls).toEqual(['connect', 'read', 'read', 'disconnect']);
      await expect(page.getByRole('heading', { name: 'Jira Cloud' })).toBeVisible();
      await expect(page.locator('.provider-connection pre')).toHaveCount(0);
      await selector.selectOption('azure-devops');
      await expect(page.getByLabel(es ? 'Ruta de área exacta' : 'Exact Area Path')).toBeVisible();
      await selector.selectOption('repository');
      await expect(page.getByRole('button', { name: es ? 'Recargar proyecto local' : 'Reload local workspace' })).toBeVisible();
      await selector.selectOption('snapshot');
      await expect(page.locator('details.lifecycle-snapshot')).toBeVisible();
    } finally {
      releaseRead();
    }
  });
}

test('the source selector groups the local reload and public GitHub search without duplicate controls', async ({ page, workspace: { url } }) => {
  const calls: string[] = [];
  await page.route('**/api/github', route => {
    calls.push(route.request().postDataJSON().source);
    return route.fulfill({ json: { name: 'Imported fixture', artifacts: [] } });
  });
  await page.goto(url);
  const bar = page.locator('.source-bar');
  const selector = bar.getByRole('combobox', { name: 'Spec source', exact: true });
  await expect(bar.getByRole('button', { name: 'Reload local workspace' })).toBeVisible();
  await expect(page.locator('.source-panel').getByRole('button', { name: 'Reload local workspace' })).toHaveCount(0);
  await selector.selectOption('public-github');
  await expect(bar.getByRole('button', { name: 'Reload local workspace' })).toHaveCount(0);
  const repository = bar.getByRole('textbox', { name: 'Public GitHub repository or folder' });
  await repository.fill('fixture-owner/fixture-repo');
  expect(calls).toEqual([]);
  await repository.press('Enter');
  await expect.poll(() => calls).toEqual(['fixture-owner/fixture-repo']);
  await selector.selectOption('github-projects');
  await expect(repository).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
});

for (const provider of ['azure-devops', 'jira-cloud'] as const) {
  test(`${provider} validates form input, exposes denied and expired states, and imports offline`, async ({ page, workspace: { url } }) => {
    const azure = provider === 'azure-devops';
    const calls: string[] = [];
    const external: string[] = [];
    const credential = 'fixture-only-test-secret';
    const selected = azure
      ? { provider, language: 'en', tenant: 'sandbox', project: 'Lab', token: credential, ids: ['4', '5'], area: 'Lab\\Booking', auth: 'pat' }
      : { provider, language: 'en', tenant: 'sandbox', project: 'LAB', token: credential, ids: ['LAB-1', 'LAB-2'],
        email: 'reader@example.invalid', criteriaField: 'customfield_12345' };
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === url) return route.fallback();
      external.push(route.request().url());
      return route.abort();
    });
    let connectAttempts = 0;
    await page.route('**/api/lifecycle/*', route => {
      const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
      calls.push(path);
      if (path === 'connect') {
        expect(route.request().postDataJSON()).toEqual(selected);
        if (++connectAttempts === 1) return route.fulfill({ status: 403,
          json: { error: 'Access denied.', reason: 'provider-access-denied' } });
        return route.fulfill({ json: { connectionId: 'c'.repeat(64), account: 'fixture-reader',
          scope: selected.project, expiresAt: new Date(Date.now() + 60_000).toISOString() } });
      }
      if (path === 'read') return route.fulfill({ status: 410,
        json: { error: 'Session expired.', reason: 'session-expired' } });
      return route.fulfill({ json: { disconnected: true } });
    });
    await page.goto(url);
    const selector = page.getByRole('combobox', { name: 'Spec source', exact: true });
    await selector.selectOption(provider);
    await page.getByLabel(azure ? 'Organization name' : 'Site name (before .atlassian.net)').fill(selected.tenant);
    await page.getByLabel('Project name or ID').fill(selected.project);
    await page.getByLabel('Item IDs, separated by commas').fill(selected.ids.join(', '));
    if ('area' in selected) {
      await page.getByLabel('Exact Area Path').fill(selected.area!);
      await page.getByRole('combobox', { name: 'Credential type' }).selectOption('pat');
    } else {
      await page.getByLabel('Jira account email').fill(selected.email);
      await page.getByLabel('Acceptance criteria field ID').fill(selected.criteriaField);
    }
    const token = page.getByLabel('Access token', { exact: true });
    expect(calls).toEqual([]);
    await token.fill(credential);
    await token.press('Enter');
    await expect(page.getByRole('alert')).toContainText('provider denied access');
    await expect(token).toHaveValue('');
    await token.fill(credential);
    await token.press('Enter');
    await expect(page.getByText(/fixture-reader/)).toBeVisible();
    await page.getByRole('button', { name: 'Read items' }).press('Enter');
    await expect(page.getByRole('alert')).toContainText('session expired');
    await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();

    await selector.selectOption('snapshot');
    await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles(`fixtures/lifecycle/${provider}-en.json`);
    await expect(page.locator('.lifecycle-snapshot pre')).toContainText('Imported observation');
    expect(external).toEqual([]);
    expect(calls).toEqual(['connect', 'connect', 'read', 'disconnect']);
  });
}
